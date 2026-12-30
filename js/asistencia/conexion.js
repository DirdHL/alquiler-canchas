// =======================================================
// ASISTENCIA: ventana para conectar la base de datos desde este equipo
// =======================================================
const DB_CONNECT_TIMEOUT_MS = 15000;

// Acepta lo que la gente suele pegar: el link del panel, sin https, con "/" al final o con /rest/v1.
// Devuelve '' si no es el link de un proyecto de Supabase.
function normalizeSupabaseUrl(rawUrl) {
    let url = String(rawUrl || '').replace(/\s+/g, '');
    if (!url) return '';
    const dashboard = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
    if (dashboard) return `https://${dashboard[1].toLowerCase()}.supabase.co`;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    url = url.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
    try {
        const parsed = new URL(url);
        if (!parsed.hostname.endsWith('.supabase.co')) return '';
        return `https://${parsed.hostname.toLowerCase()}`;
    } catch (error) {
        return '';
    }
}

function getSupabaseKeyError(key) {
    const secretMessage = 'Esa es la clave SECRETA y nunca debe usarse aquí. Pide al administrador la clave pública (anon).';
    if (!key) return 'Ingresa la contraseña de la base de datos.';
    if (/^sb_secret_/i.test(key)) return secretMessage;
    if (/^sb_publishable_/i.test(key)) return '';
    if (!/^eyJ/.test(key) || key.split('.').length !== 3) {
        return 'La contraseña no parece correcta: debe empezar con "eyJ...". Cópiala completa otra vez.';
    }
    try {
        const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload.role === 'service_role') return secretMessage;
    } catch (error) {
        // Si no se puede leer, lo dirá la prueba de conexión
    }
    return '';
}

function describeDbConnectionError(error) {
    const message = String(error?.message || error || '');
    const text = `${message} ${error?.code || ''}`;
    if (/^timeout$/i.test(message)) return 'La conexión tardó demasiado. Revisa tu internet e inténtalo otra vez.';
    if (/invalid api key|jwt|jws|unauthorized|no api key|PGRST301/i.test(text)) {
        return 'La contraseña no es correcta. Cópiala completa otra vez o pídela al administrador.';
    }
    if (/permission denied|42501/i.test(text)) {
        return 'Esa contraseña no tiene permiso para ver las asistencias. Pide la correcta al administrador.';
    }
    if (/does not exist|schema cache|42P01|PGRST205/i.test(text)) {
        return 'Esa base de datos no tiene el control de asistencias. Revisa que el link sea el correcto.';
    }
    if (/failed to fetch|networkerror|network request failed|load failed/i.test(text)) {
        return 'No se pudo llegar a la base de datos. Revisa el link y tu conexión a internet.';
    }
    return 'No se pudo conectar: ' + message;
}

function setDbSettingsFeedback(message, type = '') {
    const feedback = byId('dbSettingsFeedback');
    feedback.textContent = message;
    feedback.className = 'db-settings-feedback' + (type ? ' ' + type : '');
}

function openDbSettingsModal() {
    byId('dbSettingsUrl').value = localStorage.getItem('canchapro_supabase_url') || '';
    byId('dbSettingsKey').value = localStorage.getItem('canchapro_supabase_key') || '';
    setDbSettingsFeedback('');
    openModal('modalDbSettings');
}

// Prueba los datos antes de guardarlos: un link o una contraseña equivocados nunca reemplazan una conexión que funciona
async function handleSaveDbSettings(event) {
    event?.preventDefault();
    if (byId('btnSaveDbSettings').disabled) return;

    const url = normalizeSupabaseUrl(byId('dbSettingsUrl').value);
    const key = String(byId('dbSettingsKey').value || '').replace(/\s+/g, '');
    if (!url) {
        setDbSettingsFeedback('El link no es correcto. Debe ser como: https://xxxxxx.supabase.co', 'error');
        byId('dbSettingsUrl').focus();
        return;
    }
    byId('dbSettingsUrl').value = url;
    const keyError = getSupabaseKeyError(key);
    if (keyError) {
        setDbSettingsFeedback(keyError, 'error');
        byId('dbSettingsKey').focus();
        return;
    }
    if (!window.supabase?.createClient) {
        setDbSettingsFeedback('No cargó la librería de conexión. Revisa tu internet y recarga la página.', 'error');
        return;
    }

    byId('btnSaveDbSettings').disabled = true;
    setDbSettingsFeedback('Conectando con la base de datos...');
    let timeoutId = null;
    try {
        const testClient = window.supabase.createClient(url, key, { auth: { persistSession: false } });
        const query = testClient.from('personal_asistencia_v2').select('name').limit(1);
        const timeout = new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('timeout')), DB_CONNECT_TIMEOUT_MS);
        });
        const { error } = await Promise.race([query, timeout]);
        if (error) throw error;

        localStorage.setItem('canchapro_supabase_url', url);
        localStorage.setItem('canchapro_supabase_key', key);
        setDbSettingsFeedback('¡Conectado! Cargando la información...', 'success');
        // Se recarga para que todo empiece con los datos de la nube
        setTimeout(() => window.location.reload(), 900);
    } catch (error) {
        console.warn('No se pudo validar la base de datos:', error);
        setDbSettingsFeedback(describeDbConnectionError(error), 'error');
        byId('btnSaveDbSettings').disabled = false;
    } finally {
        clearTimeout(timeoutId);
    }
}

function setupDbSettingsModal() {
    onClick({ btnOpenDbSettings: openDbSettingsModal, btnCloseDbSettings: () => closeModal('modalDbSettings') });
    byId('formDbSettings').addEventListener('submit', handleSaveDbSettings);
}
