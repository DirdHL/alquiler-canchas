// =======================================================
// HISTORIAL de movimientos de los últimos 7 días
//
// Las páginas de reservas comparten la tabla "historial": cada registro empieza con la etiqueta de su página,
// por ejemplo "[Canchas] ". Cada página define HISTORY = { tag, key, formatTime }: su etiqueta, el nombre con que
// se guarda en este equipo cuando no hay conexión y cómo se muestra la hora (formatHour o formatTimeAgo).
// =======================================================
const HISTORY_MS = 7 * 24 * 60 * 60 * 1000;
const HISTORY_ACTIONS = {
    crear: { label: 'Crear', color: '#10b981', background: 'rgba(16, 185, 129, 0.1)' },
    editar: { label: 'Editar', color: '#f59e0b', background: 'rgba(245, 158, 11, 0.1)' },
    eliminar: { label: 'Eliminar', color: '#ef4444', background: 'rgba(239, 68, 68, 0.1)' }
};

const modalHistory = document.getElementById('modalHistory');
const activityList = document.getElementById('activityList');
const btnClearHistoryLocal = document.getElementById('btnClearHistoryLocal');
const historySearchInput = document.getElementById('historySearchInput');
let historyEntries = [];
let oldHistoryDeleted = false;

function setupHistory() {
    document.getElementById('btnOpenHistory').addEventListener('click', () => {
        historySearchInput.value = '';
        activityList.innerHTML = '<p class="no-activity">Cargando historial...</p>';
        openModal(modalHistory);
        fetchAndRenderHistory();
    });
    document.getElementById('btnCloseHistory').addEventListener('click', () => closeModal(modalHistory));
    btnClearHistoryLocal.addEventListener('click', clearHistoryLocal);
    historySearchInput.addEventListener('input', renderHistory);
}

// action: 'crear', 'editar' o 'eliminar'
async function addHistoryEntry(action, details) {
    const entry = {
        action,
        user_name: getOperatorName(),
        details: `${HISTORY.tag} ${details}`,
        created_at: new Date().toISOString()
    };
    if (isCloudMode()) {
        try {
            const { error } = await supabaseClient.from('historial').insert([entry]);
            if (error) throw error;
            return;
        } catch (e) {
            console.error("Fallo al guardar log en Supabase, guardando localmente:", e);
        }
    }
    localStorage.setItem(HISTORY.key, JSON.stringify([entry, ...getHistoryLocal()].slice(0, 50)));
    fetchAndRenderHistory();
}

function getHistoryLocal() {
    try {
        const history = JSON.parse(localStorage.getItem(HISTORY.key) || '[]');
        return history.filter(entry => Date.now() - new Date(entry.created_at).getTime() < HISTORY_MS);
    } catch (e) {
        return [];
    }
}

function clearHistoryLocal() {
    if (!confirm("¿Estás seguro de que deseas limpiar el historial local? Esto no afectará la base de datos Supabase.")) return;
    localStorage.removeItem(HISTORY.key);
    fetchAndRenderHistory();
}

// Se descarga solo mientras la ventana del historial está abierta
async function fetchAndRenderHistory() {
    if (!modalHistory.classList.contains('active')) return;
    let entries = null;
    if (isCloudMode()) {
        try {
            entries = await fetchCloudHistory();
        } catch (e) {
            console.warn("Fallo al obtener historial de Supabase, usando local:", e);
        }
    }
    const isLocal = entries === null;
    if (isLocal) entries = getHistoryLocal();
    btnClearHistoryLocal.style.display = isLocal && entries.length ? 'inline-block' : 'none';
    historyEntries = entries.filter(entry => (entry.details || '').startsWith(HISTORY.tag));
    renderHistory();
}

async function fetchCloudHistory() {
    const since = new Date(Date.now() - HISTORY_MS).toISOString();
    if (!oldHistoryDeleted) {
        // Los registros de más de 7 días se borran de la base de datos una vez por visita
        oldHistoryDeleted = true;
        supabaseClient.from('historial').delete().lt('created_at', since)
            .then(({ error }) => { if (error) throw error; })
            .catch(error => console.warn("No se pudo limpiar el historial antiguo:", error));
    }
    const { data, error } = await supabaseClient
        .from('historial')
        .select('*')
        .like('details', `${HISTORY.tag}%`)
        .gt('created_at', since)
        .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
}

// Los registros de Bungalows no guardan la acción: se reconoce por el texto
function getHistoryAction({ action, details }) {
    if (HISTORY_ACTIONS[action]) return HISTORY_ACTIONS[action];
    if (/edit|actualiz/i.test(details)) return HISTORY_ACTIONS.editar;
    return /elimin|borrar/i.test(details) ? HISTORY_ACTIONS.eliminar : HISTORY_ACTIONS.crear;
}

function renderHistory() {
    const search = historySearchInput.value.trim().toLowerCase();
    const entries = historyEntries.filter(entry =>
        [entry.user_name, entry.details, entry.action].some(text => (text || '').toLowerCase().includes(search)));
    if (!entries.length) {
        activityList.innerHTML = '<p class="no-activity">No se encontraron registros en el historial.</p>';
        return;
    }

    let html = '';
    let lastDay = '';
    entries.forEach(entry => {
        const day = getDayGroupLabel(entry.created_at);
        if (day !== lastDay) {
            html += `<div class="activity-day-group" style="font-weight: 700; margin-top: 16px; margin-bottom: 8px; color: var(--primary); font-size: 12px; text-transform: uppercase;">${day}</div>`;
            lastDay = day;
        }
        const action = getHistoryAction(entry);
        html += `
                <div class="activity-item" style="margin-bottom: 8px; border-radius: var(--radius-lg); flex-direction: column; align-items: stretch; gap: 8px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                            <span style="font-size: 10px; font-weight: 600; text-transform: uppercase; padding: 2px 6px; border-radius: 6px; background: ${action.background}; color: ${action.color}; border: 1px solid rgba(255,255,255,0.03);">
                                ${action.label}
                            </span>
                            <span class="user-highlight" style="font-weight: 600; font-size: 13px; color: var(--text-primary);">${escapeHTML(entry.user_name)}</span>
                        </div>
                        <span class="activity-time" style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">${HISTORY.formatTime(new Date(entry.created_at))}</span>
                    </div>
                    <div class="activity-text" style="font-size: 13px; color: var(--text-secondary); line-height: 1.4;">
                        ${escapeHTML(entry.details.slice(HISTORY.tag.length).trim())}
                    </div>
                </div>
            `;
    });
    activityList.innerHTML = html;
}

// Cómo se muestra la hora de cada movimiento (HISTORY.formatTime)
function formatHour(date) {
    return date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function formatTimeAgo(date) {
    const seconds = Math.floor((Date.now() - date) / 1000);
    if (seconds < 0) return 'Ahora mismo';
    if (seconds < 60) return `Hace ${seconds} seg`;
    if (seconds < 3600) return `Hace ${Math.floor(seconds / 60)} min`;
    if (seconds < 86400) return `Hace ${Math.floor(seconds / 3600)} h`;
    return date.toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}
