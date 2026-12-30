// =======================================================
// BUNGALOWS: reservas en memoria, guardar y conexión con Supabase
// =======================================================
const BOOKINGS_TABLE = 'reservas_bungalows';
const LOCAL_BOOKINGS_KEY = 'canchapro_reservas_bungalows';
const REFRESH_MS = 15 * 1000;

// ------------------------------------------
// Reservas en memoria
// ------------------------------------------
const cloudBookings = createLiveTable({
    table: BOOKINGS_TABLE,
    orderBy: ['fecha_ingreso'],
    onChange: () => showBookings(), // Dentro de una función: showBookings necesita que la página termine de cargar
    onStatus: (connected, error) => showCloudStatus(connected, error),
    listeners: { historial: () => fetchAndRenderHistory(), personal_asesores: () => fetchAdvisors() }
});

function initDatabase() {
    // Si no hay conexión propia, sirve la del Polideportivo
    const [url, key] = ['url', 'key'].map(name =>
        localStorage.getItem(`canchapro_supabase_${name}`) || localStorage.getItem(`canchapro_supabase_${name}_poli`));
    dbMode = 'local';
    supabaseClient = null;
    if (url && key) {
        try {
            supabaseClient = supabase.createClient(url, key);
            // Con credenciales se trabaja siempre con la nube: si no responde, se avisa y no se guarda solo en este equipo
            dbMode = 'supabase';
        } catch (e) {
            console.error('Fallo al inicializar Supabase client:', e); // aviso-nube.js pide recargar la página
        }
    } else {
        setConnectionStatus('local');
    }

    if (isCloudMode()) cloudBookings.connect('realtime_db_bungalows').then(showBookings);
    fetchAdvisors();
    fetchWineInventory();
}

// Además de escuchar los cambios, con la página a la vista se vuelve a revisar cada cierto tiempo
setInterval(() => { if (!document.hidden) cloudBookings.refresh(); }, REFRESH_MS);

// Pone en pantalla las reservas que hay en memoria
function showBookings() {
    bookings = isCloudMode() ? cloudBookings.rows || [] : getLocalBookings();
    fillAdvisorFilter();
    calendar.refetchEvents();
    updateDashboardStats();
    updateAvailabilityChecker();
}

// Vuelve a pedir las reservas (las recientes, o desde la fecha indicada)
function refreshBookings(since) {
    if (isCloudMode()) cloudBookings.refresh(since);
    else showBookings();
}

// Sin conexión configurada, las reservas se guardan solo en este equipo
function getLocalBookings() {
    try {
        return JSON.parse(localStorage.getItem(LOCAL_BOOKINGS_KEY) || '[]');
    } catch (e) {
        console.error('El respaldo local de reservas está dañado:', e);
        return [];
    }
}

// Guarda los cambios de una reserva o de un bloqueo: primero las filas nuevas y al final las que se quitan, para que
// un corte de la señal no borre nada. Si falla después de guardar una parte, el error lleva partial = true.
async function saveBookingRows({ inserts = [], updates = [], deletes = [] }) {
    if (!isCloudMode()) {
        saveLocalRows({ inserts, updates, deletes });
        return;
    }
    const table = () => supabaseClient.from(BOOKINGS_TABLE);
    let partial = false;
    const run = async requests => {
        const results = await Promise.all(requests);
        const failed = results.find(({ error }) => error);
        partial = partial || results.some(({ error }) => !error);
        if (failed) throw Object.assign(failed.error, { partial });
    };
    if (inserts.length) await run([table().insert(inserts)]);
    if (updates.length) await run(updates.map(({ id, row }) => table().update(row).eq('id', id)));
    if (deletes.length) await run([table().delete().in('id', deletes)]);
}

function saveLocalRows({ inserts, updates, deletes }) {
    const createdAt = new Date().toISOString();
    const isSame = (a, b) => String(a) === String(b);
    const kept = getLocalBookings().filter(row => !deletes.some(id => isSame(id, row.id)));
    localStorage.setItem(LOCAL_BOOKINGS_KEY, JSON.stringify([
        ...kept.map(row => ({ ...row, ...(updates.find(({ id }) => isSame(id, row.id)) || {}).row })),
        ...inserts.map(row => ({ created_at: createdAt, ...row, id: `local_${Date.now()}_${Math.random().toString(36).slice(2)}` }))
    ]));
}

// ------------------------------------------
// Estado de la conexión: en el menú lateral y, si hay un problema, en un aviso arriba de la página
// (en el celular el menú está oculto y no se notaba que faltaba la conexión)
// ------------------------------------------
let isOffline = false;

function showCloudStatus(connected, error) {
    setConnectionStatus(connected ? 'connected' : 'offline', error);
    if (connected && isOffline) {
        fetchAdvisors();
        fetchWineInventory();
    }
    isOffline = !connected;
}

// Falla de internet, y no de la base de datos
function isNetworkError(error) {
    return /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet|timed? ?out|aborted/i
        .test(String((error && (error.message || error.details)) || error || ''));
}

// state: 'connected', 'offline' (hay credenciales, pero la nube no responde) o 'local' (sin credenciales)
function setConnectionStatus(state, error) {
    const { status, description, title = '', alert = '' } = {
        connected: {
            status: 'Conectado a la Nube (Supabase)',
            description: 'Las reservas de Bungalows se sincronizan automáticamente en tiempo real.'
        },
        offline: {
            status: 'Sin conexión con la nube',
            description: 'No se pudo conectar con la base de datos. Mientras tanto las reservas no se pueden guardar. Se vuelve a intentar solo.',
            title: '⚠️ Sin conexión con la nube',
            alert: isNetworkError(error)
                ? 'No hay internet o la señal es muy débil. Mientras veas este aviso <strong>las reservas NO se pueden guardar</strong> y el calendario puede no estar al día. Se vuelve a intentar solo.'
                : `No se pudo leer la tabla de reservas (${escapeHTML((error && error.message) || error)}). Mientras veas este aviso <strong>las reservas NO se pueden guardar</strong>. Revisa las credenciales en Menú → Ingresar Credenciales.`
        },
        local: {
            status: 'Modo Local (Sin Conexión)',
            description: 'Los datos se guardan en este navegador. Configura la base de datos para compartir con otros asesores.',
            title: '⚠️ Este dispositivo no está conectado a la nube',
            alert: 'Las reservas que registres aquí se guardan <strong>solo en este dispositivo</strong> y los demás asesores no las verán. Conéctalo en Menú → Ingresar Credenciales.'
        }
    }[state];

    byId('statusDot').className = `status-dot ${state === 'connected' ? 'connected' : 'disconnected'}`;
    setTexts({ statusText: status, statusDesc: description, connectionAlertTitle: title });
    byId('connectionAlert').style.display = alert ? 'flex' : 'none';
    byId('connectionAlertText').innerHTML = alert;
}

// ------------------------------------------
// Link y clave de Supabase
// ------------------------------------------
function setupSettings() {
    onClick({
        btnOpenSettings: openSettingsModal,
        btnCloseSettings: () => closeModal('modalSettings'),
        btnTestSupabase: testSupabaseConnection
    });
    byId('formSettings').addEventListener('submit', handleSaveSettings);
}

function openSettingsModal() {
    byId('supabaseUrl').value = localStorage.getItem('canchapro_supabase_url') || '';
    byId('supabaseKey').value = localStorage.getItem('canchapro_supabase_key') || '';
    byId('settingsFeedback').textContent = '';
    openModal('modalSettings');
}

function showSettingsMessage(message, color) {
    byId('settingsFeedback').textContent = message;
    byId('settingsFeedback').style.color = color;
}

function getFormCredentials() {
    return { url: byId('supabaseUrl').value.trim().replace(/\/+$/, ''), key: byId('supabaseKey').value.trim() };
}

// Prueba la conexión escrita en la ventana y muestra el resultado. Responde true si funciona.
async function checkFormCredentials(waitingMessage, successMessage, errorPrefix) {
    showSettingsMessage(waitingMessage, '#fbbf24');
    try {
        const { url, key } = getFormCredentials();
        const { error } = await supabase.createClient(url, key).from(BOOKINGS_TABLE).select('id').limit(1);
        if (error) throw error;
        showSettingsMessage(successMessage, '#34d399');
        return true;
    } catch (error) {
        showSettingsMessage(`${errorPrefix}: ${error.message || error}`, '#ef4444');
        return false;
    }
}

function testSupabaseConnection() {
    const { url, key } = getFormCredentials();
    if (!url || !key) {
        showSettingsMessage('❌ Ingrese ambos campos para probar.', '#ef4444');
        return;
    }
    checkFormCredentials('⏳ Probando conexión...', '✅ Conexión exitosa con la base de datos Supabase.', '❌ Error de conexión');
}

async function handleSaveSettings(e) {
    e.preventDefault();
    const isValid = await checkFormCredentials('⏳ Conectando con Supabase...', '✅ Credenciales válidas. Conexión establecida.', '❌ Fallo en la conexión');
    if (!isValid) return;
    const { url, key } = getFormCredentials();
    localStorage.setItem('canchapro_supabase_url', url);
    localStorage.setItem('canchapro_supabase_key', key);
    setTimeout(() => {
        closeModal('modalSettings');
        initDatabase();
    }, 800);
}
