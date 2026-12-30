// =======================================================
// CANCHAS: reservas en memoria y configuración de la conexión con Supabase
// =======================================================

// ------------------------------------------
// Reservas en memoria
// ------------------------------------------
const cloudBookings = createLiveTable({
    table: 'reservas',
    orderBy: ['date', 'start_time'],
    filter: query => query.in('court', VENUE.courts), // La tabla es de todas las sedes: solo se piden las canchas de esta
    isOwnRow: booking => VENUE.courts.includes(booking.court),
    onChange: () => { if (calendar) calendar.refetchEvents(); },
    onStatus: connected => {
        if (connected) updateDatabaseStatusUI(true);
        else if (!cloudBookings.rows) updateDatabaseStatusUI(false, 'Configurado, pero no pudimos conectar a la tabla "reservas". ¿Ejecutaste el SQL?');
    },
    listeners: { historial: () => fetchAndRenderHistory() }
});

// Reservas que se dibujan. Se muestran las que ya están en memoria y, si tienen más de unos segundos, se actualizan aparte.
async function fetchBookings() {
    if (isCloudMode()) {
        if (cloudBookings.rows) {
            cloudBookings.refreshIfOld();
            return cloudBookings.rows;
        }
        try {
            await cloudBookings.load();
            return cloudBookings.rows || [];
        } catch (err) {
            console.error("Fallo al obtener de Supabase, usando respaldo local:", err);
        }
    }
    return getLocalBookings().filter(booking => VENUE.courts.includes(booking.court));
}

// Vuelve a pedir las reservas (las recientes, o desde la fecha indicada) y redibuja si algo cambió
function refreshBookings(since) {
    if (isCloudMode()) cloudBookings.refresh(since);
    else if (calendar) calendar.refetchEvents();
}

// Sin conexión configurada, las reservas se guardan solo en este equipo. Las Brisas tiene dos copias, de versiones
// anteriores de la página: se leen juntas y, si una reserva está en las dos, vale la de la primera.
function getLocalBookings() {
    const bookings = new Map();
    [...VENUE.localKeys].reverse().forEach(key => {
        JSON.parse(localStorage.getItem(key) || '[]').forEach(booking => bookings.set(booking.id, booking));
    });
    return [...bookings.values()];
}

function saveLocalBookings(bookings) {
    VENUE.localKeys.forEach(key => localStorage.setItem(key, JSON.stringify(bookings)));
}

// Guarda una reserva nueva o editada en la nube, o en este equipo si no hay conexión configurada
async function saveBookingRow(booking, isNew) {
    if (isCloudMode()) {
        const { id, ...newBooking } = booking; // En la nube, el id de una reserva nueva lo pone la base de datos
        const { error } = isNew
            ? await supabaseClient.from('reservas').insert([newBooking])
            : await supabaseClient.from('reservas').update(booking).eq('id', id);
        if (error) throw error;
        return;
    }
    const bookings = getLocalBookings();
    saveLocalBookings(isNew ? [...bookings, booking] : bookings.map(item => item.id === booking.id ? booking : item));
}

async function deleteBookingRow(id) {
    if (isCloudMode()) {
        const { error } = await supabaseClient.from('reservas').delete().eq('id', id);
        if (error) throw error;
        return;
    }
    saveLocalBookings(getLocalBookings().filter(booking => booking.id !== id));
}

// ------------------------------------------
// Link y clave de Supabase
// ------------------------------------------
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const statusDesc = document.getElementById('statusDesc');
const btnOpenSettings = document.getElementById('btnOpenSettings');
const modalSettings = document.getElementById('modalSettings');
const supabaseUrlInput = document.getElementById('supabaseUrl');
const supabaseKeyInput = document.getElementById('supabaseKey');
const settingsFeedback = document.getElementById('settingsFeedback');

function setupSettings() {
    btnOpenSettings.addEventListener('click', () => {
        closeSidebar();
        showSettingsMessage('');
        openModal(modalSettings);
    });
    document.getElementById('btnCloseSettings').addEventListener('click', () => closeModal(modalSettings));
    document.getElementById('btnTestSupabase').addEventListener('click', testSupabaseConnection);
    document.getElementById('formSettings').addEventListener('submit', handleSaveSettings);

    const btnCopySql = document.getElementById('btnCopySql');
    btnCopySql.addEventListener('click', () => {
        copyText(document.getElementById('sqlCode').innerText, btnCopySql, 'Copiado');
    });
}

function showSettingsMessage(message, type = '') {
    settingsFeedback.className = `settings-feedback ${type}`.trim();
    settingsFeedback.textContent = message;
}

// El Polideportivo guarda su link y su clave aparte, porque puede usar otra base de datos
function loadDatabaseSettings() {
    const url = localStorage.getItem(`canchapro_supabase_url${VENUE.cloudSuffix}`);
    const key = localStorage.getItem(`canchapro_supabase_key${VENUE.cloudSuffix}`);
    if (!url || !key) {
        setLocalMode();
        return;
    }
    supabaseUrlInput.value = url;
    supabaseKeyInput.value = key;
    try {
        useCloudClient(supabase.createClient(url, key));
    } catch (e) {
        console.error("Error de inicialización de Supabase client:", e);
        setLocalMode();
    }
}

function setLocalMode() {
    dbMode = 'local';
    supabaseClient = null;
    updateDatabaseStatusUI(false);
}

function useCloudClient(client) {
    supabaseClient = client;
    dbMode = 'supabase';
    return cloudBookings.connect(`realtime_db${VENUE.cloudSuffix}`);
}

let shownStatus = '';

function updateDatabaseStatusUI(connected, errorMsg = '') {
    const status = connected ? 'connected' : `disconnected ${errorMsg}`;
    if (status === shownStatus) return;
    shownStatus = status;

    statusDot.className = `status-dot ${connected ? 'connected' : 'disconnected'}`;
    if (connected) {
        statusText.textContent = 'Conectado a la Nube (Supabase)';
        statusDesc.textContent = `Las reservas están sincronizadas con ${VENUE.cloudName} y compartidas en tiempo real.`;
    } else if (errorMsg) {
        statusText.textContent = 'Error de Conexión (Supabase)';
        statusDesc.textContent = errorMsg;
    } else {
        statusText.textContent = 'Modo Sin Conexión (Local)';
        statusDesc.textContent = 'Accede con el link y la contraseña para poder compartir la informacion con los demas asesores';
    }
    btnOpenSettings.className = `btn ${connected ? 'btn-secondary' : 'btn-attention'} btn-sm`;
    btnOpenSettings.innerHTML = `<i data-lucide="database"></i> ${connected ? 'Configuración de Base de Datos' : 'Ingresa aquí para ver la info'}`;
    lucide.createIcons();
}

async function testSupabaseConnection() {
    showSettingsMessage('Probando conexión...');
    const url = supabaseUrlInput.value.trim();
    const key = supabaseKeyInput.value.trim();
    if (!url || !key) {
        showSettingsMessage("Ingresa la URL y la Key antes de probar.", 'error');
        return;
    }
    const urlCheck = checkSupabaseUrl(url);
    if (urlCheck) {
        if (urlCheck.suggestion) supabaseUrlInput.value = urlCheck.suggestion;
        showSettingsMessage(urlCheck.message + (urlCheck.suggestion ? '\n\nEl campo fue corregido. Intenta de nuevo.' : ''), 'error');
        return;
    }
    const keyError = getSupabaseKeyError(key);
    if (keyError) {
        showSettingsMessage(keyError, 'error');
        return;
    }

    showSettingsMessage('Verificando que el proyecto Supabase existe...');
    try {
        await fetch(`${url}/rest/v1/`, { method: 'HEAD' }); // Cualquier respuesta significa que el servidor existe
    } catch (e) {
        showSettingsMessage(`❌ No se pudo alcanzar el servidor Supabase.\n\nVerifica que:\n• La URL sea correcta: ${url}\n• Tengas conexión a Internet\n• El proyecto no esté pausado en Supabase`, 'error');
        return;
    }

    showSettingsMessage('Conectando a la base de datos...');
    try {
        const { error } = await supabase.createClient(url, key).from('reservas').select('id').limit(1);
        if (error) throw new Error(error.message);
        showSettingsMessage('¡Conexión Exitosa! ✅ La tabla "reservas" existe y es accesible.', 'success');
    } catch (err) {
        if (err.message.includes('relation') || err.message.includes('does not exist')) {
            showSettingsMessage(`❌ La tabla "reservas" no existe todavía.\n\nEjecuta el SQL del recuadro de abajo en el SQL Editor de Supabase.`, 'error');
        } else if (err.message.includes('permission') || err.message.includes('policy') || err.message.includes('RLS')) {
            showSettingsMessage(`❌ Error de permisos RLS.\n\nEjecuta esto en el SQL Editor de Supabase:\nALTER TABLE reservas ENABLE ROW LEVEL SECURITY;\nCREATE POLICY "Acceso publico" ON reservas FOR ALL USING (true) WITH CHECK (true);`, 'error');
        } else {
            showSettingsMessage(`❌ Error: ${err.message}`, 'error');
        }
    }
}

async function handleSaveSettings(e) {
    e.preventDefault();
    showSettingsMessage('Verificando e intentando guardar...');
    const url = supabaseUrlInput.value.trim();
    const key = supabaseKeyInput.value.trim();
    if (!url || !key) {
        showSettingsMessage("Ambos campos son obligatorios.", 'error');
        return;
    }
    const urlCheck = checkSupabaseUrl(url);
    if (urlCheck) {
        if (urlCheck.suggestion) supabaseUrlInput.value = urlCheck.suggestion;
        showSettingsMessage(urlCheck.suggestion
            ? `URL corregida automáticamente a: ${urlCheck.suggestion}\n\nAhora haz clic en "Guardar Credenciales" nuevamente.`
            : urlCheck.message, 'error');
        return;
    }

    try {
        const client = supabase.createClient(url, key);
        const { error } = await client.from('reservas').select('id').limit(1);
        if (error) throw new Error(`Conexión correcta pero error en la tabla: ${error.message}`);

        localStorage.setItem(`canchapro_supabase_url${VENUE.cloudSuffix}`, url);
        localStorage.setItem(`canchapro_supabase_key${VENUE.cloudSuffix}`, key);
        useCloudClient(client).then(() => { if (calendar) calendar.refetchEvents(); });
        showSettingsMessage('¡Conexión guardada y establecida con éxito!', 'success');
        setTimeout(() => closeModal(modalSettings), 1500);
    } catch (err) {
        console.error(err);
        showSettingsMessage(`Error de conexión: ${err.message}`, 'error');
    }
}

// Devuelve null si la dirección sirve; si no, el mensaje y, cuando se puede, la dirección corregida
function checkSupabaseUrl(url) {
    const dashboard = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/);
    if (dashboard) {
        const suggestion = `https://${dashboard[1]}.supabase.co`;
        return { suggestion, message: `❌ Pegaste la URL del panel de Supabase.\nLa URL correcta es: ${suggestion}` };
    }
    if (!url.includes('.supabase.co')) {
        return { suggestion: '', message: `❌ La URL debe tener el formato:\nhttps://XXXXXXXXXXXXXXXX.supabase.co` };
    }
    return null;
}

function getSupabaseKeyError(key) {
    if (key.startsWith('sb_secret_') || key.startsWith('sb_live_')) {
        return `❌ Pegaste la CLAVE SECRETA. Esta clave NUNCA debe usarse en un navegador.\n\n✅ Ve a Configuración → Claves API → pestaña "Legacy anon" y copia la clave "anon | public" (empieza con eyJ...)`;
    }
    if (key.startsWith('sb_publishable_') || key.startsWith('eyJ')) return '';
    return `❌ La clave no parece correcta.\n\nDebe empezar con "eyJ..." (Clave anon heredada).\nVe a Configuración → Claves API → pestaña "Legacy anon".`;
}
