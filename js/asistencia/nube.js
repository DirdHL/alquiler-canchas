// =======================================================
// ASISTENCIA: descarga y guardado del personal, los horarios y las marcaciones
// Las horas dependen de los horarios: sin haber leído las dos cosas no se calcula ni se guarda nada.
// =======================================================
const RECORDS_TABLE = 'asistencias_v2';

const cloudState = {
    workersVerified: true, // La última lectura de personal y horarios salió bien
    recordsVerified: true, // La última lectura de marcaciones salió bien
    recordsLoaded: false,  // Ya hay marcaciones para mostrar, aunque sean de una lectura anterior
    verifiedAt: null       // Cuándo se leyeron
};

const hasVerifiedAttendanceData = () => dbMode !== 'supabase' || (cloudState.workersVerified && cloudState.recordsVerified);

let changedSince = null; // Fecha más antigua que se cambió desde este equipo

const cloudRecords = createLiveTable({
    table: RECORDS_TABLE,
    orderBy: ['date', 'check_in'],
    newestFirst: true,
    // Las horas y la deuda se calculan por mes: al actualizar se vuelve a pedir desde el día 1 (o una semana atrás),
    // o desde más atrás si aquí se cambió algo más antiguo
    getRecentStart: () => [`${getLocalDateString().slice(0, 7)}-01`, addDays(getLocalDateString(), -7), changedSince]
        .filter(Boolean).sort()[0],
    onStatus: loaded => showDownloadedRecords(loaded),
    listeners: { personal_asistencia_v2: () => loadAllData(), horarios_personal_v2: () => loadAllData() }
});

function initDatabase() {
    // Datos de una versión anterior de esta página, que ya no se usan
    ['asistencias', 'personal', 'horarios', 'workers', 'schedules'].forEach(name => localStorage.removeItem(`canchapro_${name}`));

    const url = localStorage.getItem('canchapro_supabase_url');
    const key = localStorage.getItem('canchapro_supabase_key');
    if (url && key && window.supabase) {
        try {
            supabaseClient = window.supabase.createClient(url, key);
            dbMode = 'supabase';
            cloudState.workersVerified = cloudState.recordsVerified = false;
        } catch (error) {
            console.warn('No se pudo iniciar la conexión:', error);
        }
    }
    updateConnectionStatus(false);
    if (!isCloudMode()) {
        loadAllData();
        return;
    }
    loadWorkersAndSchedules();
    cloudRecords.connect('realtime_asistencias_v2').then(() => autoCheckoutActiveShifts());
}

function updateConnectionStatus(connected) {
    const isCloud = dbMode === 'supabase';
    const dotClass = `status-dot ${connected ? 'connected' : 'disconnected'}`;
    byId('statusDot').className = byId('dbStatusDot').className = dotClass;
    byId('btnOpenDbSettings').classList.toggle('needs-connection', !connected && !isCloud);
    if (connected) {
        setTexts({
            statusText: 'Conectado a la Nube (Supabase)',
            statusDesc: 'Las asistencias están sincronizadas en tiempo real.',
            dbStatusLabel: 'Nube conectada'
        });
    } else if (isCloud) {
        setTexts({
            statusText: 'Nube pendiente de verificar',
            statusDesc: 'Se conservan los últimos datos disponibles. Se vuelve a intentar solo.',
            dbStatusLabel: 'Nube sin verificar'
        });
    } else {
        setTexts({
            statusText: 'Modo Local (Sin Conexión)',
            statusDesc: 'Los registros se guardan en este navegador.',
            dbStatusLabel: 'Ingresar a la base de datos'
        });
    }
}

// Vuelve a leer todo. Responde true si quedó verificado.
async function loadAllData() {
    const workersLoading = loadWorkersAndSchedules();
    await loadAttendanceRecords();
    await workersLoading;
    if (!hasVerifiedAttendanceData()) return false;
    await autoCheckoutActiveShifts();
    return true;
}

// ------------------------------------------
// Copia de la última lectura, para poder consultar sin señal
// ------------------------------------------
const getCacheKey = name => `canchapro_cloud_${name}_v2:${localStorage.getItem('canchapro_supabase_url') || 'default'}`;

function saveCache(name, data) {
    try {
        localStorage.setItem(getCacheKey(name), JSON.stringify(data));
    } catch (error) {
        console.warn('No se pudo guardar la copia de consulta:', error); // Este navegador no tiene espacio
    }
}

function readCache(name) {
    try {
        return JSON.parse(localStorage.getItem(getCacheKey(name)) || 'null');
    } catch (error) {
        return null;
    }
}

// ------------------------------------------
// Personal y horarios
// ------------------------------------------
let workersLoading = null; // Lectura en curso

function loadWorkersAndSchedules() {
    const current = isCloudMode() ? downloadWorkers() : loadLocalWorkersAndSchedules();
    workersLoading = current;
    return current.finally(() => { if (workersLoading === current) workersLoading = null; });
}

async function downloadWorkers() {
    let workers, schedules, error;
    try {
        [workers, schedules] = await Promise.all([
            supabaseClient.from('personal_asistencia_v2').select('*').eq('is_active', true).order('name', { ascending: true }),
            supabaseClient.from('horarios_personal_v2').select('*')
        ]);
        error = workers.error || schedules.error;
        if (!error && !(Array.isArray(workers.data) && Array.isArray(schedules.data))) error = new Error('Respuesta incompleta.');
    } catch (failure) {
        error = failure;
    }

    cloudState.workersVerified = !error;
    if (error) {
        console.warn('No se pudo leer el personal y los horarios; se conserva la última lectura:', error);
        const cached = activeWorkers.length ? null : readCache('workers');
        if (Array.isArray(cached?.workers) && cached.schedules) {
            activeWorkers = cached.workers;
            workerSchedules = cached.schedules;
            renderWorkerDropdowns();
        }
        showVerification();
        return false;
    }

    workerSchedules = Object.fromEntries(schedules.data.map(row => [row.employee_name, row.schedule_data]));
    activeWorkers = workers.data.map(worker => ({
        name: worker.name,
        emoji: extractEmojiFromName(worker.name) || worker.emoji || '🌸',
        is_active: worker.is_active,
        created_at: workerSchedules[worker.name]?.created_at || worker.created_at?.slice(0, 10)
    }));
    saveCache('workers', { workers: activeWorkers, schedules: workerSchedules, verifiedAt: new Date().toISOString() });
    showWorkers();
    showVerification();
    return true;
}

async function loadLocalWorkersAndSchedules() {
    try {
        activeWorkers = JSON.parse(localStorage.getItem('canchapro_workers_v2') || '[]');
        workerSchedules = JSON.parse(localStorage.getItem('canchapro_schedules_v2') || '{}');
    } catch (error) {
        activeWorkers = [];
        workerSchedules = {};
    }
    showWorkers();
    return true;
}

function saveLocalWorkersAndSchedules() {
    localStorage.setItem('canchapro_workers_v2', JSON.stringify(activeWorkers));
    localStorage.setItem('canchapro_schedules_v2', JSON.stringify(workerSchedules));
}

// Si se dio de baja a quien estaba elegido, se quita la selección
function showWorkers() {
    renderWorkerDropdowns();
    renderTeamLiveStatus();
    if (!selectedWorker) return;
    const worker = activeWorkers.find(({ name }) => name === selectedWorker.name);
    byId('employeeSelect').value = worker ? worker.name : '';
    handleWorkerChange();
}

function extractEmojiFromName(name) {
    return (name || '').match(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u)?.[0] || '';
}

// ------------------------------------------
// Marcaciones
// ------------------------------------------
const withLunchChoice = record => ({ ...record, lunch: getRecordLunchChoice(record) });

// Vuelve a pedir las marcaciones recientes. Responde true si quedaron verificadas.
async function loadAttendanceRecords() {
    if (isCloudMode()) {
        await cloudRecords.refresh();
        return hasVerifiedAttendanceData();
    }
    attendanceRecords = getLocalAttendance();
    await repairAttendanceRecords();
    showAttendanceRecords();
    return true;
}

// Se llama al terminar cada descarga de marcaciones. Si responde false, se vuelve a intentar en unos segundos.
async function showDownloadedRecords(loaded) {
    if (loaded) {
        if (workersLoading) await workersLoading;
        if (!cloudState.workersVerified) await loadWorkersAndSchedules();
    }
    cloudState.recordsVerified = loaded && cloudState.workersVerified;
    if (cloudState.recordsVerified) {
        attendanceRecords = cloudRecords.rows.map(withLunchChoice);
        cloudState.recordsLoaded = true;
        cloudState.verifiedAt = new Date().toISOString();
        await repairAttendanceRecords();
        saveCache('attendance', { records: attendanceRecords, verifiedAt: cloudState.verifiedAt });
        showAttendanceRecords();
    } else if (!cloudState.recordsLoaded && !attendanceRecords.length) {
        const cached = readCache('attendance');
        if (Array.isArray(cached?.records) && Number.isFinite(Date.parse(cached.verifiedAt))) {
            attendanceRecords = cached.records.map(withLunchChoice);
            cloudState.recordsLoaded = true;
            cloudState.verifiedAt = cached.verifiedAt;
            showAttendanceRecords();
        }
    }
    showVerification();
    return cloudState.recordsVerified;
}

// Corrige jornadas que quedaron mal calculadas o sin cerrar en versiones anteriores
async function repairAttendanceRecords() {
    await repairInvalidAutomaticCheckouts();
    await repairRegularizedAbsences();
    await repairMissingLunchExtras();
}

function showAttendanceRecords() {
    populateMonthFilter();
    renderAttendanceTable();
    updateWorkerStats();
    updatePunchButtonState();
    renderTeamLiveStatus();
}

// Estado de la conexión y del botón de marcar, que solo se usa con los datos verificados
function showVerification() {
    updateConnectionStatus(dbMode === 'supabase' && hasVerifiedAttendanceData());
    updatePunchButtonState();
    if (!hasVerifiedAttendanceData()) byId('btnToggleAttendance').disabled = true;
}

function getLocalAttendance() {
    try {
        return JSON.parse(localStorage.getItem('canchapro_asistencias_v2') || '[]').map(withLunchChoice);
    } catch (error) {
        return [];
    }
}

function saveLocalAttendance(records) {
    localStorage.setItem('canchapro_asistencias_v2', JSON.stringify(records));
}

function createRecord(workerName, date, type) {
    return {
        id: generateUUID(), employee_name: workerName, date, check_in: null, check_out: null, type,
        hours_credited: 0, late_minutes: 0, extra_minutes: 0, owed_minutes: 0
    };
}

// Guarda registros nuevos (la elección de refrigerio va escrita en las notas)
async function insertRecords(records) {
    if (isCloudMode()) {
        const { error } = await supabaseClient.from(RECORDS_TABLE).insert(records.map(({ lunch, ...record }) => record));
        if (error) throw error;
    } else {
        saveLocalAttendance([...records, ...getLocalAttendance()]);
    }
    attendanceRecords = [...records, ...attendanceRecords.filter(({ id }) => !records.some(record => record.id === id))];
    records.forEach(rememberChange);
}

async function deleteRecord(record) {
    if (isCloudMode()) {
        const { error } = await supabaseClient.from(RECORDS_TABLE).delete().eq('id', record.id);
        if (error) throw error;
    } else {
        saveLocalAttendance(getLocalAttendance().filter(({ id }) => id !== record.id));
    }
    rememberChange(record);
}

function rememberChange({ date }) {
    if (!changedSince || date < changedSince) changedSince = date;
}

// Cambia un registro solo si los campos indicados siguen como se ven en este equipo.
// Responde false si no se guardó porque alguien lo cambió antes en otro.
async function updateRecord(record, changes, unchangedFields) {
    const isUnchanged = current => current.id === record.id &&
        unchangedFields.every(field => (current[field] ?? null) === (record[field] ?? null));
    if (isCloudMode()) {
        let query = supabaseClient.from(RECORDS_TABLE).update(changes).eq('id', record.id);
        unchangedFields.forEach(field => {
            query = record[field] == null ? query.is(field, null) : query.eq(field, record[field]);
        });
        const { data, error } = await query.select('id');
        if (error) throw error;
        if (!data?.length) return false;
    } else {
        const local = getLocalAttendance();
        if (!local.some(isUnchanged)) return false;
        saveLocalAttendance(local.map(current => isUnchanged(current) ? { ...current, ...changes } : current));
    }
    attendanceRecords = attendanceRecords.map(current => isUnchanged(current) ? { ...current, ...changes } : current);
    rememberChange(record);
    return true;
}
