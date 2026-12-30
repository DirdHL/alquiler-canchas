// =======================================================
// NUBE: descarga de las tablas de Supabase y datos siempre al día
// Cada página declara dbMode ('local' o 'supabase') y supabaseClient.
// =======================================================

function isCloudMode() {
    return dbMode === 'supabase' && Boolean(supabaseClient);
}

// ------------------------------------------
// Descarga de una tabla
// ------------------------------------------
const CLOUD_PAGE_ROWS = 1000;                 // Supabase entrega como máximo 1000 filas por consulta
const CLOUD_RECENT_DAYS = 7;                  // Al actualizar se vuelven a pedir los últimos días y todo lo futuro
const CLOUD_FULL_EVERY_MS = 10 * 60 * 1000;   // Cada tanto se repite la descarga completa
const CLOUD_READ_ATTEMPTS = 3;

// Trae todas las filas de una consulta. La primera página dice cuántas hay y las demás se piden a la vez.
// buildQuery debe usar select('*', { count: 'exact' }) y un orden que no se repita (terminar en id).
async function fetchAllRows(buildQuery) {
    for (let attempt = 0; attempt < CLOUD_READ_ATTEMPTS; attempt++) {
        const { rows, count } = await fetchPages(buildQuery);
        // Si alguien guardó o borró algo entre una página y otra, una fila puede faltar o repetirse: se lee otra vez
        const ids = new Set(rows.map(row => row.id));
        if (count === null || count === undefined || (ids.size === rows.length && rows.length === count)) return rows;
    }
    throw new Error('Los datos cambiaron mientras se descargaban.');
}

async function fetchPages(buildQuery) {
    const first = await buildQuery().range(0, CLOUD_PAGE_ROWS - 1);
    if (first.error) throw first.error;
    const rows = first.data || [];
    const pageSize = rows.length;
    const pages = [];
    for (let from = pageSize; pageSize && from < (first.count || 0); from += pageSize) {
        pages.push(buildQuery().range(from, from + pageSize - 1));
    }
    for (const page of await Promise.all(pages)) {
        if (page.error) throw page.error;
        rows.push(...page.data);
    }
    return { rows, count: first.count };
}

const getCloudRecentStart = () => addDays(getLocalDateString(), -CLOUD_RECENT_DAYS);

// Copia en memoria de una tabla: la primera vez se descarga completa y después solo se vuelve a pedir lo reciente
// (los últimos 7 días y todo lo futuro, o desde la fecha indicada), que es lo que suele cambiar.
//   orderBy: columnas de orden; la primera es la de la fecha.
//   newestFirst: del más reciente al más antiguo.
//   filter:  condiciones extra de la consulta (por ejemplo, solo las canchas de una sede).
//   getRecentStart: desde qué fecha se vuelve a pedir al actualizar, si no son los últimos 7 días.
function createCloudRows({ table, orderBy, newestFirst = false, filter = query => query, getRecentStart = getCloudRecentStart }) {
    const dateColumn = orderBy[0];
    let rows = null;
    let loadedAt = 0;
    let fullLoadedAt = 0;
    let failed = false;
    let running = null; // Descarga en curso
    let queued = null;  // Descarga pedida mientras había otra en curso
    let version = 0;    // Cambia con reset(): lo que se estaba descargando ya no sirve

    async function download(since) {
        const client = supabaseClient;
        const startVersion = version;
        const isCurrent = () => version === startVersion && client === supabaseClient;
        const full = !rows || Date.now() - fullLoadedAt > CLOUD_FULL_EVERY_MS;
        const from = full ? null : [getRecentStart(), since].filter(Boolean).sort()[0];
        const isRefreshed = row => full || row[dateColumn] >= from;

        let fresh;
        try {
            fresh = await fetchAllRows(() => {
                let query = filter(client.from(table).select('*', { count: 'exact' }));
                if (from) query = query.gte(dateColumn, from);
                orderBy.forEach(column => { query = query.order(column, { ascending: !newestFirst }); });
                return query.order('id', { ascending: true });
            });
        } catch (error) {
            if (isCurrent()) failed = true;
            throw error;
        }
        if (!isCurrent()) return false;

        failed = false;
        loadedAt = Date.now();
        if (full) fullLoadedAt = loadedAt;
        if (rows && JSON.stringify(rows.filter(isRefreshed)) === JSON.stringify(fresh)) return false;
        const older = full ? [] : rows.filter(row => !isRefreshed(row));
        rows = newestFirst ? [...fresh, ...older] : [...older, ...fresh];
        return true;
    }

    function start(since) {
        const current = download(since).finally(() => { if (running === current) running = null; });
        running = current;
        return current;
    }

    return {
        get rows() { return rows; },     // null hasta la primera descarga; es la misma lista mientras nada cambie
        get failed() { return failed; }, // La última descarga falló: lo que se ve puede no estar al día
        isOlderThan: ms => Date.now() - loadedAt > ms,
        idle: () => running ? running.catch(() => {}) : Promise.resolve(),
        // Primera carga: si ya hay una descarga en curso, espera esa misma.
        load: () => running || start(),
        // Vuelve a pedir lo reciente. Responde true si algo cambió. Si hay una descarga en curso se hace otra
        // al terminar, porque la primera pudo leer la tabla antes del cambio que se busca.
        refresh(since) {
            if (!running) return start(since);
            if (!queued) {
                const request = { since };
                request.done = running.catch(() => {}).then(() => {
                    if (queued === request) queued = null;
                    return start(request.since);
                });
                queued = request;
            } else {
                queued.since = [queued.since, since].filter(Boolean).sort()[0];
            }
            return queued.done;
        },
        reset() {
            version++;
            rows = null;
            loadedAt = fullLoadedAt = 0;
            failed = false;
            running = queued = null;
        }
    };
}

// ------------------------------------------
// Datos siempre al día
// ------------------------------------------
const CLOUD_FRESH_MS = 15 * 1000; // Con datos más viejos que esto, al volver a la página se actualizan solos
const CLOUD_RETRY_MS = 10 * 1000; // Espera para reintentar cuando falla la señal
const CLOUD_BATCH_MS = 300;       // Los cambios que llegan casi a la vez se juntan en una sola descarga

// Las filas que usa una página: las descarga, escucha los cambios hechos en otros equipos (tiempo real), reintenta
// cuando falla la señal y se actualiza al volver a la página.
//   table, orderBy...: como en createCloudRows
//   isOwnRow:  si una fila que llega por tiempo real es de esta página
//   onChange:  se llama cuando cambian las filas
//   onStatus:  se llama al terminar cada descarga: onStatus(true) si salió bien, o onStatus(false, error).
//              Si responde false, se vuelve a intentar.
//   listeners: qué hacer cuando cambian otras tablas: { tabla: función }
function createLiveTable({ table, orderBy, isOwnRow = () => true, onChange = () => {}, onStatus, listeners = {}, ...options }) {
    const cloudRows = createCloudRows({ table, orderBy, ...options });
    let channel = null;
    let channelName = '';
    let channelClient = null;
    let retryTimer = null;
    let pendingChanges = [];

    // Espera una descarga y avisa cómo terminó. Nunca lanza errores: si falla, la página se queda con lo que tenía
    // y se vuelve a intentar.
    async function follow(download) {
        let changed = false;
        let failure = null;
        try {
            changed = await download;
        } catch (error) {
            failure = error;
            console.warn(`No se pudo descargar "${table}":`, error.message);
        }
        const accepted = await onStatus(!failure, failure);
        if (!failure && channelName && !channel) listen();
        if ((failure || accepted === false) && !retryTimer) {
            retryTimer = setTimeout(() => {
                retryTimer = null;
                refresh();
            }, CLOUD_RETRY_MS);
        }
        return changed;
    }

    // Vuelve a pedir las filas (las recientes, o desde la fecha indicada) y avisa si algo cambió
    async function refresh(since) {
        if (isCloudMode() && await follow(cloudRows.refresh(since))) onChange();
    }

    function refreshIfOld() {
        if (!document.hidden && isCloudMode() && cloudRows.isOlderThan(CLOUD_FRESH_MS)) refresh();
    }

    function listen() {
        channelClient = supabaseClient;
        channel = channelClient.channel(channelName)
            .on('postgres_changes', { event: '*', schema: 'public', table }, change => {
                pendingChanges.push(change);
                if (pendingChanges.length === 1) setTimeout(applyChanges, CLOUD_BATCH_MS);
            });
        Object.entries(listeners).forEach(([name, action]) =>
            channel.on('postgres_changes', { event: '*', schema: 'public', table: name }, () => action()));
        // Al conectarse, o al volver después de perder la señal, trae lo que se movió mientras tanto
        channel.subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
    }

    async function applyChanges() {
        await cloudRows.idle(); // Una descarga en curso puede traer ya estos cambios
        const changes = pendingChanges;
        pendingChanges = [];
        const dates = changes.flatMap(getChangedDates).filter(Boolean).sort();
        if (dates.length) refresh(dates[0]);
    }

    // Fechas que hay que volver a pedir por un cambio. Ninguna si es de otra sede o si ya está en memoria.
    function getChangedDates(change) {
        const row = change.new || {};
        const id = row.id ?? change.old?.id; // Al eliminar solo llega el id
        if (id === undefined) return [getLocalDateString()];
        const current = (cloudRows.rows || []).find(known => known.id === id);
        const updated = row.id !== undefined && isOwnRow(row) ? row : null;
        const isKnown = current && updated && Object.keys(updated).every(field =>
            field === 'created_at' || String(current[field]) === String(updated[field]));
        return isKnown ? [] : [current, updated].filter(Boolean).map(changed => changed[orderBy[0]]);
    }

    document.addEventListener('visibilitychange', refreshIfOld);
    window.addEventListener('online', refreshIfOld);

    return {
        get rows() { return cloudRows.rows; },
        get failed() { return cloudRows.failed; },
        load: cloudRows.load,
        refresh,
        refreshIfOld,
        // Espera la primera descarga, o la intenta otra vez si falló. Responde si ya hay filas en memoria.
        async ready() {
            if (!cloudRows.rows && await follow(cloudRows.load())) onChange();
            return Boolean(cloudRows.rows);
        },
        // Empieza a trabajar con supabaseClient: descarga las filas y escucha los cambios
        connect(name) {
            if (channel) channelClient.removeChannel(channel);
            channel = null;
            channelName = name;
            cloudRows.reset();
            return follow(cloudRows.load());
        }
    };
}
