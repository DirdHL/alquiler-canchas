// =======================================================
// BUNGALOWS DE TOMAYQUICHUA: arranque de la página
//
//   base.js        arranque y lo que usan los demás archivos
//   registros.js   cómo se lee una reserva guardada: turnos, horas extra, notas, grupos y cruces
//   precios.js     tarifas y cálculo del precio
//   nube.js        reservas en memoria, guardar, y conexión con Supabase
//   asesores.js    lista de asesores
//   vino.js        inventario de vino
//   reserva.js     formulario de reserva: abrir, calcular y copiar para WhatsApp
//   guardar.js     guardar y eliminar reservas
//   bloqueos.js    bloqueo de un bungalow
//   calendario.js  calendario, pestañas y consulta de disponibilidad
//   reportes.js    resumen del día y estadísticas
//   excel.js       reporte en Excel
//
// Una reserva de varios bungalows se guarda como una fila por bungalow, con el mismo cliente, fechas y turno.
// =======================================================

const HISTORY = { tag: '[Bungalows]', key: 'canchapro_historial_bungalows', formatTime: formatHour };
const BUNGALOWS = [1, 2, 3, 4, 5, 6];

let dbMode = 'local'; // 'local' (solo este equipo) o 'supabase' (la nube)
let supabaseClient = null;
let calendar = null;
let bookings = []; // Todas las reservas y bloqueos: una fila por bungalow

document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initSidebarState();
    setupEventListeners();
    if (!localStorage.getItem('canchapro_user_name')) openOperatorModal(); // La primera vez se pide el nombre
    initDatabase(); // Empieza a descargar las reservas antes de dibujar el calendario
    initCalendar();
    if (!isCloudMode()) showBookings();
});

function setupEventListeners() {
    setupSidebar();
    setupOperator();
    setupHistory();
    setupSettings();
    setupAdvisors();
    setupWine();
    setupBookingForm();
    setupBlocks();
    setupCalendarControls();
    setupAvailabilityChecker();
    setupOrientationAlert();
    setupStats();
}

// Muestra un aviso dentro de una ventana, o lo quita si está vacío. Puede llevar HTML: los datos van con escapeHTML.
function showFormError(id, html = '') {
    byId(id).innerHTML = html;
    byId(id).style.display = html ? 'block' : 'none';
}

const readInteger = id => parseInt(byId(id).value, 10) || 0;

// Mientras se guarda o se elimina no se puede volver a tocar el botón: así un doble toque no guarda dos veces
let isSaving = false;

async function whileSaving(button, action, label) {
    if (isSaving) return;
    const originalText = button.textContent;
    isSaving = true;
    button.disabled = true;
    if (label) button.textContent = label;
    try {
        await action();
    } finally {
        isSaving = false;
        button.disabled = false;
        if (label) button.textContent = originalText;
    }
}
