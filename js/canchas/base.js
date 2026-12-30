// =======================================================
// CANCHAS (Los Pinos, Las Brisas y Polideportivo): arranque, ventanas y horas
//
// Las tres sedes usan estos mismos archivos:
//   base.js        arranque de la página, menú, ventanas, identidad del operador, fechas y horas
//   nube.js        reservas en memoria y configuración de la conexión con Supabase
//   reserva.js     formulario de reserva: precio, guardar, eliminar y copiar para WhatsApp
//   calendario.js  calendario, tarjetas del día, consulta de disponibilidad y cuadro de horarios
//   reportes.js    estadísticas, clientes y tarifas
//   excel.js       reporte en Excel
//
// Lo que cambia de una sede a otra (canchas, precios, reglas) está en el archivo de la sede
// (los-pinos.js, brisas.js o polideportivo.js), que define VENUE y sus propias funciones.
// =======================================================

let dbMode = 'local'; // 'local' (solo este equipo) o 'supabase' (la nube)
let supabaseClient = null;
let calendar = null;
let allEvents = []; // Todas las reservas de la sede

document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    if (!localStorage.getItem('canchapro_user_name')) openOperatorModal(); // La primera vez se pide el nombre
    loadDatabaseSettings(); // Empieza a descargar las reservas antes de dibujar el calendario
    initCalendar();
    initSidebarState();
    setupEventListeners();
    initCourtAvailabilityChecker();
});

function setupEventListeners() {
    setupSidebar();
    setupOperator();
    setupSettings();
    setupHistory();
    setupBookingForm();
    setupTarifario();
    setupCalendarControls();
    setupAvailabilityTabs();
    setupStats();
    setupDateIcons();
}

// ------------------------------------------
// Íconos de fecha y contraseña
// ------------------------------------------

// El ícono de la izquierda de cada fecha también abre el selector de fecha
function setupDateIcons() {
    document.querySelectorAll('.input-wrapper').forEach(wrapper => {
        const input = wrapper.querySelector('input[type="date"]');
        if (!input) return;
        wrapper.addEventListener('click', event => {
            const icon = wrapper.querySelector('svg');
            if (!icon || !icon.contains(event.target)) return;
            try {
                input.showPicker();
            } catch (err) {
                console.error("showPicker no está soportado en este navegador:", err);
            }
        });
    });
}

let bookingModalIsAdmin = false; // Dentro de una misma ventana de reserva, la contraseña se pide una sola vez

function requestAdminPassword(actionDescription) {
    if (bookingModalIsAdmin) return true;
    if (prompt(`Ingresa la contraseña de administrador para ${actionDescription}:`) === ADMIN_PASSWORD) {
        bookingModalIsAdmin = true;
        return true;
    }
    alert("Contraseña incorrecta. No tienes permiso para esta acción.");
    return false;
}

// ------------------------------------------
// Fechas y horas
// ------------------------------------------
function parseTimeToMinutes(timeStr) {
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
}

function formatMinutes(minutes) {
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Una hora después de la indicada. Las reservas de madrugada terminan como máximo a la 1:00 a. m., que es el cierre.
function oneHourLater(time) {
    const start = parseTimeToMinutes(time);
    return formatMinutes(start < 60 ? 60 : (start + 60) % 1440);
}

// Duración en minutos; si la hora de fin es menor o igual a la de inicio, termina al día siguiente
function getDurationInMinutes(startTime, endTime) {
    const duration = parseTimeToMinutes(endTime) - parseTimeToMinutes(startTime);
    return duration > 0 ? duration : duration + 1440;
}

// "18:00" o "18:00:00" → "6:00 pm"
function formatTimeHHMM(time) {
    if (!time) return '';
    const [hour, minute] = time.split(':');
    return `${hour % 12 || 12}:${minute.padStart(2, '0')} ${hour >= 12 ? 'pm' : 'am'}`;
}

// "2026-12-31" → "31/12/2026"
function formatDateDDMMYYYY(date) {
    return (date || '').split('-').reverse().join('/');
}

// Inicio y fin de una reserva como fechas, considerando las que terminan después de medianoche
function getStartAndEndDates(dateStr, startTimeStr, endTimeStr) {
    const start = new Date(`${dateStr}T${startTimeStr}`);
    const end = new Date(`${dateStr}T${endTimeStr}`);
    if (end <= start) end.setDate(end.getDate() + 1);
    return { start, end };
}

function overlaps(startA, endA, startB, endB) {
    return startA < endB && endA > startB;
}

// Motivo por el que un horario no sirve, o null si sirve
function getBookingTimeError(date, startTime, endTime) {
    const isTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value || '');
    const isDate = /^\d{4}-\d{2}-\d{2}$/.test(date || '') &&
        getLocalDateString(new Date(`${date}T12:00:00`)) === date; // Descarta fechas como el 31 de febrero
    if (!isDate || !isTime(startTime) || !isTime(endTime)) return 'Por favor ingresa una fecha y horarios válidos.';

    const start = parseTimeToMinutes(startTime);
    const end = start + getDurationInMinutes(startTime, endTime);
    if (end - start === 1440) return 'La hora de inicio y fin deben ser diferentes.';
    // Está cerrado de 1:00 a 6:00 a. m., tanto ese día como el siguiente
    const isClosed = [60, 1440 + 60].some(closing => overlaps(start, end, closing, closing + 5 * 60));
    return isClosed ? `${VENUE.placeName} está cerrado de 01:00 AM a 06:00 AM. Por favor elige otro horario.` : null;
}

// Fecha y hora local para el calendario: "2026-12-31T18:00:00"
function formatISOString(date) {
    return `${getLocalDateString(date)}T${formatMinutes(date.getHours() * 60 + date.getMinutes())}:00`;
}

// Día de trabajo: lo que empieza entre las 12:00 y las 5:59 a. m. cuenta para el día anterior
function getBusinessDate(dateStr, startTimeStr) {
    return parseInt(startTimeStr, 10) < 6 ? addDays(dateStr, -1) : dateStr;
}

function getCurrentBusinessDate() {
    const now = new Date();
    if (now.getHours() < 6) now.setDate(now.getDate() - 1);
    return getLocalDateString(now);
}

// ------------------------------------------
// Campos de hora (hora, minuto y am/pm)
// ------------------------------------------
const BOOKING_TIME = {
    start: ['startHourSelect', 'startMinSelect', 'startAmpmSelect'],
    end: ['endHourSelect', 'endMinSelect', 'endAmpmSelect'],
    enableAm: 'checkEnableAm'
};
const CHECKER_TIME = {
    start: ['checkCourtStartHour', 'checkCourtStartMin', 'checkCourtStartAmpm'],
    end: ['checkCourtEndHour', 'checkCourtEndMin', 'checkCourtEndAmpm'],
    enableAm: 'checkEnableAmChecker'
};

// Devuelve "HH:MM" en formato de 24 horas, o "" si falta algo o no es una hora válida
function readTimeFields(ids) {
    const [hour, minute, ampm] = ids.map(id => String(document.getElementById(id)?.value ?? '').trim());
    const isValid = /^\d{1,2}$/.test(hour) && /^\d{1,2}$/.test(minute) && ['am', 'pm'].includes(ampm) &&
        Number(hour) >= 1 && Number(hour) <= 12 && Number(minute) <= 59;
    if (!isValid) return '';
    return formatMinutes((Number(hour) % 12 + (ampm === 'pm' ? 12 : 0)) * 60 + Number(minute));
}

function writeTimeFields(fields, part, value) {
    const [hourInput, minuteInput, ampmInput] = fields[part].map(id => document.getElementById(id));
    const [hourText, minuteText = '00'] = (value || '').split(':');
    const hour = parseInt(hourText, 10);
    const isAm = Boolean(value) && hour < 12;
    if (isAm) setAmOptions(fields, true);
    hourInput.value = value ? String(hour % 12 || 12) : '';
    minuteInput.value = value ? minuteText.padStart(2, '0') : '';
    ampmInput.value = isAm ? 'am' : 'pm';
}

// La opción "am" está oculta para evitar errores: solo aparece con la casilla de habilitar AM
// o cuando la hora que se muestra es de la mañana.
function setAmOptions(fields, enabled) {
    const checkbox = document.getElementById(fields.enableAm);
    if (checkbox) checkbox.checked = enabled;
    [fields.start[2], fields.end[2]].forEach(id => {
        const select = document.getElementById(id);
        const amOption = select.querySelector('option[value="am"]');
        if (enabled && !amOption) {
            const pmOption = select.querySelector('option[value="pm"]');
            const option = document.createElement('option');
            option.value = 'am';
            option.textContent = pmOption && pmOption.textContent === 'PM' ? 'AM' : 'am';
            select.appendChild(option);
        } else if (!enabled) {
            if (amOption) amOption.remove();
            select.value = 'pm';
        }
    });
}

function setupAmCheckbox(fields, onChange) {
    const checkbox = document.getElementById(fields.enableAm);
    checkbox.addEventListener('change', () => {
        setAmOptions(fields, checkbox.checked);
        onChange();
    });
}

// Permite tratar los tres campos de una hora como si fueran uno solo: .value y .disabled
function createTimeInput(fields, part) {
    return {
        get value() { return readTimeFields(fields[part]); },
        set value(value) { writeTimeFields(fields, part, value); },
        get disabled() { return document.getElementById(fields[part][0]).disabled; },
        set disabled(disabled) { fields[part].forEach(id => { document.getElementById(id).disabled = disabled; }); }
    };
}
