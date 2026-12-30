// =======================================================
// ASISTENCIA: datos en memoria, reloj y arranque de la página
// =======================================================
let dbMode = 'local';       // 'local' (se guarda en este navegador) o 'supabase'
let supabaseClient = null;
let activeWorkers = [];     // Personal activo: { name, emoji, created_at }
let workerSchedules = {};   // Horario de cada uno: { nombre: { lunes: {...}, ..., history: [versiones anteriores] } }
let attendanceRecords = []; // Marcaciones, permisos, feriados, faltas y ajustes, del más reciente al más antiguo
let selectedWorker = null;
let lastAttendanceMinute = '';

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']; // Como se guardan en los horarios
const DAYS_CAP = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

document.addEventListener('DOMContentLoaded', () => {
    setupAccessibleModals();
    updateLiveClock();
    setInterval(updateLiveClock, 1000);
    lucide.createIcons();

    byId('employeeSelect').addEventListener('change', handleWorkerChange);
    byId('btnToggleAttendance').addEventListener('click', handleAttendancePunch);
    ['filterEmployee', 'filterMonth', 'filterWeek', 'filterType'].forEach(id =>
        byId(id).addEventListener('change', renderAttendanceTable));

    setupAddWorkerWizard();
    setupEditWorkerSchedule();
    setupReduceDebt();
    setupDeleteWorker();
    setupAdminRegisterModal();
    setupManualPunchModal();
    setupForgottenExtraModal();
    setupConfirmModal();
    setupExcelExport();
    setupDbSettingsModal();
    initDatabase();
});

// Ejecuta la acción si en este equipo ya se ingresó la contraseña de administrador; si no, la pide
function requireAdmin(callback) {
    if (localStorage.getItem('canchapro_admin_auth') !== 'true') {
        const input = prompt('Se requiere contraseña de administrador para realizar esta acción:');
        if (input === null) return;
        if (input !== ADMIN_PASSWORD) {
            alert('Contraseña incorrecta.');
            return;
        }
        localStorage.setItem('canchapro_admin_auth', 'true');
        alert('Autenticación exitosa.');
    }
    callback();
}

// Cada segundo mueve el reloj; al cambiar el minuto actualiza lo que depende de la hora
function updateLiveClock() {
    const now = new Date();
    const [hours, minutes, seconds] = [now.getHours(), now.getMinutes(), now.getSeconds()].map(part => String(part).padStart(2, '0'));
    byId('liveClock').textContent = `${hours}:${minutes}:${seconds}`;
    byId('liveDate').textContent = capitalizeFirst(now.toLocaleDateString('es-PE', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    }));

    const minuteKey = `${getLocalDateString(now)} ${hours}:${minutes}`;
    if (minuteKey === lastAttendanceMinute) return;
    lastAttendanceMinute = minuteKey;
    renderTeamLiveStatus();
    const activeShift = selectedWorker && getOpenShift(selectedWorker.name);
    if (activeShift) updateShiftDurationTimer(activeShift.check_in);
    updateWeeklyGoalProgress(now);
    autoCheckoutActiveShifts();
}

// ------------------------------------------
// Horas y textos
// ------------------------------------------
const capitalizeFirst = text => text.charAt(0).toUpperCase() + text.slice(1);
const getMonthLabel = date => capitalizeFirst(date.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' }));
const formatDate = dateStr => dateStr.split('-').reverse().join('/'); // "2026-12-30" → "30/12/2026"

// "08:30" → 510
function timeStringToMinutes(time) {
    const [hours, minutes] = (time || '').split(':').map(part => parseInt(part, 10) || 0);
    return hours * 60 + (minutes || 0);
}

// 510 → "08:30"
function minutesToTimeString(minutes) {
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const getMinutesOfDay = date => date.getHours() * 60 + date.getMinutes();

// 510 → "8h 30m"
function minutesToHoursMinutes(totalMinutes) {
    if (!(totalMinutes > 0)) return '0h 00m';
    return `${Math.floor(totalMinutes / 60)}h ${String(Math.round(totalMinutes % 60)).padStart(2, '0')}m`;
}

// 510 → "8:30"
function minutesToColonFormat(totalMinutes) {
    if (!(totalMinutes > 0)) return '0:00';
    return `${Math.floor(totalMinutes / 60)}:${String(Math.round(totalMinutes % 60)).padStart(2, '0')}`;
}

// "16:30:00" → "4:30 PM"
function formatTimeTo12H(time) {
    if (!time) return '';
    const [hours, minutes = '00'] = time.split(':');
    return `${Number(hours) % 12 || 12}:${minutes} ${Number(hours) >= 12 ? 'PM' : 'AM'}`;
}

function generateUUID() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
        const random = Math.random() * 16 | 0;
        return (character === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
    });
}
