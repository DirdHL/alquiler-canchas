// =======================================================
// BUNGALOWS: cómo se lee una reserva guardada (turnos, horas extra, notas, grupos y cruces)
// =======================================================

// ------------------------------------------
// Turnos
// ------------------------------------------

// start y end: horas normales de ingreso y de salida. Full Day sale el mismo día; los demás, en la fecha de salida.
const SHIFTS = {
    'Día y Noche': { start: 15, end: 12, icon: '☀️🌙', className: 'event-horario-dianoche', category: 'DayNight' },
    'Full Day': { start: 9, end: 18, icon: '☀️', className: 'event-horario-fullday', category: 'FullDay' },
    'Horario Extendido': { start: 9, end: 18, icon: '✨', className: 'event-horario-extendido', category: 'Extended' },
    '9am a 12pm': { start: 9, end: 12, icon: '🌅', className: 'event-horario-dianoche', category: 'Extended' }
};

const getShift = horario => SHIFTS[horario] || SHIFTS['Día y Noche'];

// 15 → "3:00 PM"
function formatHour12(hour) {
    const hour24 = ((hour % 24) + 24) % 24;
    return `${hour24 % 12 || 12}:00 ${hour24 >= 12 ? 'PM' : 'AM'}`;
}

// Horas de ingreso y de salida para mostrar. before y after: horas extra antes del ingreso y después de la salida.
function getScheduleHours(horario, { before = 0, after = 0 } = {}) {
    const { start, end } = getShift(horario);
    return { start: formatHour12(start - before), end: formatHour12(end + after) };
}

// Motivo por el que las fechas no sirven para el turno, o '' si están bien
function getBookingDateError(checkIn, checkOut, horario) {
    if (!checkIn || !checkOut) return '⚠️ Ingresa la fecha de ingreso y la fecha de salida.';
    if (horario === 'Full Day') return '';
    if (checkOut <= checkIn) return '⚠️ La fecha de salida debe ser posterior a la fecha de ingreso.';
    if (horario !== '9am a 12pm') return '';
    if (isWeekend(checkIn)) {
        return '⚠️ El turno de 9:00 AM a 12:00 PM del día siguiente solo está disponible para ingresos de Lunes a Jueves.';
    }
    return checkOut === addDays(checkIn, 1)
        ? ''
        : '⚠️ El turno de 9:00 AM a 12:00 PM termina al día siguiente: la salida debe ser el día después del ingreso.';
}

// ------------------------------------------
// Horas extra
// ------------------------------------------

// "horas_extras" es el total y una marca en las notas dice cuántas son antes del ingreso
function getRowExtraHours(row) {
    const total = Math.max(0, parseInt(row.horas_extras, 10) || 0);
    const before = Math.min(total, parseServiceNotes(getRowNotes(row)).horasAntes);
    return { before, after: total - before };
}

// Desde cambios-229 (2026-10-06) "adicional_horas" es el precio por hora y va en todas las filas del grupo.
// Antes era el monto de todas las horas extra, y solo iba en la fila principal.
const EXTRA_HOURS_PRICE_SINCE = '2026-10-06';

function isLegacyExtraHoursRow(row) {
    return Boolean(row.created_at) && String(row.created_at) < EXTRA_HOURS_PRICE_SINCE;
}

function getExtraHoursAmount(row) {
    const value = toNumber(row.adicional_horas);
    return isLegacyExtraHoursRow(row) ? value : (parseInt(row.horas_extras, 10) || 0) * value;
}

// ------------------------------------------
// Notas: los servicios y la promoción se guardan al inicio, antes del comentario:
// "🍷 (x2) 🎂 🏍️ 💑 PROMO PAREJA ⏰ INGRESO 2H ANTES - comentario"
// ------------------------------------------

// El título y lo que incluye cada promoción salen en el mensaje de WhatsApp. button: su botón en el formulario.
const PROMOS = {
    pareja: { title: 'PROMO PAREJA', detail: '1 BOTELLA DE VINO + 50% EN 1 CUATRIMOTO', icon: '💑', button: 'btnPromoPareja' },
    cumpleanera: { title: 'PROMO CUMPLEAÑERA', detail: '1 BOTELLA DE VINO', icon: '🎉', button: 'btnPromoCumpleanera' }
};

const getPromoNote = promo => `${PROMOS[promo].icon} ${PROMOS[promo].title}`;
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SERVICE_NOTE = ['🍷\\s*\\(x\\d+\\)', '🍷', '🎂', '🏍\\uFE0F?', '⏰ INGRESO \\d+H ANTES',
    ...Object.keys(PROMOS).map(promo => escapeRegExp(getPromoNote(promo)))].join('|');
const SERVICE_NOTES = new RegExp(`^((?:${SERVICE_NOTE})(?:\\s+(?:${SERVICE_NOTE}))*)(?:\\s+-\\s+([\\s\\S]*)|\\s*)$`, 'u');

const getRowNotes = row => row.notas || row.observaciones || '';

function parseServiceNotes(notes) {
    const text = (notes || '').trim();
    const match = text.match(SERVICE_NOTES);
    if (!match) return { vino: 0, torta: false, cuatrimoto: false, promo: '', horasAntes: 0, comment: text };
    const [, services, comment = ''] = match;
    const wineCount = services.match(/🍷\s*\(x(\d+)\)/u);
    const earlyHours = services.match(/⏰ INGRESO (\d+)H ANTES/u);
    return {
        vino: wineCount ? Number(wineCount[1]) : Number(services.includes('🍷')),
        torta: services.includes('🎂'),
        cuatrimoto: services.includes('🏍'),
        promo: Object.keys(PROMOS).find(promo => services.includes(getPromoNote(promo))) || '',
        horasAntes: earlyHours ? Number(earlyHours[1]) : 0,
        comment: comment.trim()
    };
}

function buildServiceNotes({ vino, torta, cuatrimoto, promo, horasAntes, comment }) {
    const services = [
        vino > 0 && `🍷 (x${vino})`,
        torta && '🎂',
        cuatrimoto && '🏍️',
        promo && getPromoNote(promo),
        horasAntes > 0 && `⏰ INGRESO ${horasAntes}H ANTES`
    ].filter(Boolean).join(' ');
    return [services, comment.trim()].filter(Boolean).join(' - ');
}

function getServiceIcons(notes) {
    const { vino, torta, cuatrimoto, promo } = parseServiceNotes(notes);
    return [vino > 0 && '🍷', torta && '🎂', cuatrimoto && '🏍️', promo && PROMOS[promo].icon].filter(Boolean).join('');
}

// ------------------------------------------
// Grupos: las filas de una misma reserva, una por bungalow
// ------------------------------------------
const GROUP_FIELDS = ['dni_cliente', 'nombre_cliente', 'fecha_ingreso', 'fecha_salida', 'horario'];

const isBlocked = row => row.estado_reserva === 'Bloqueado';
const byBungalow = (a, b) => a.bungalow_numero - b.bungalow_numero;

function getBookingGroup(booking) {
    const rows = bookings.filter(row => !isBlocked(row) && !isBlocked(booking) &&
        GROUP_FIELDS.every(field => row[field] === booking[field]));
    return (rows.length ? rows : [booking]).sort(byBungalow);
}

function getBookingGroupKey(row) {
    return [...GROUP_FIELDS, 'estado_reserva'].map(field => String(row[field] ?? '').trim()).join('|');
}

// Empareja las filas guardadas con los bungalows elegidos para actualizarlas en su lugar (conservan su id), en vez de
// borrar todo y volver a crear: si la conexión falla a la mitad, la reserva no se pierde.
function planGroupUpdate(savedRows, newRows) {
    const available = [...savedRows];
    const updates = [];
    const inserts = [];
    const update = (index, row) => updates.push({ id: available.splice(index, 1)[0].id, row });

    const changed = [];
    newRows.forEach(row => {
        const index = available.findIndex(saved => Number(saved.bungalow_numero) === row.bungalow_numero);
        if (index >= 0) update(index, row);
        else changed.push(row);
    });
    // Si se cambió de bungalow, se reutiliza una fila que quedó libre
    changed.forEach(row => {
        if (available.length) update(0, row);
        else inserts.push(row);
    });
    return { inserts, updates, deletes: available.map(row => row.id) };
}

// ------------------------------------------
// Cruces entre reservas y bloqueos
// ------------------------------------------
const CLEANING_HOURS = 1; // Tiempo de limpieza después de cada salida

// Desde cuándo y hasta cuándo una reserva ocupa el bungalow
function getBookingInterval(checkIn, checkOut, horario, { before = 0, after = 0 } = {}) {
    const shift = getShift(horario);
    const start = new Date(`${checkIn}T00:00:00`);
    const end = new Date(`${horario === 'Full Day' ? checkIn : checkOut}T00:00:00`);
    start.setHours(shift.start - before);
    end.setHours(shift.end + after + CLEANING_HOURS);
    return { start, end };
}

const rowIntervals = new WeakMap(); // Ya calculados: se comparan con todas las reservas en cada cambio del formulario

// Los bloqueos guardan su hora exacta de inicio y de fin
function getRowInterval(row) {
    if (!rowIntervals.has(row)) {
        rowIntervals.set(row, row.bloqueo_inicio && row.bloqueo_fin
            ? { start: new Date(row.bloqueo_inicio), end: new Date(row.bloqueo_fin) }
            : getBookingInterval(row.fecha_ingreso, row.fecha_salida, row.horario, getRowExtraHours(row)));
    }
    return rowIntervals.get(row);
}

// Reserva o bloqueo que se cruza con un horario en un bungalow. ignoredIds: las filas que se están editando.
function findCollision(bungalow, { start, end }, ignoredIds = []) {
    const ignored = ignoredIds.map(String);
    return bookings.find(row => {
        if (Number(row.bungalow_numero) !== bungalow || ignored.includes(String(row.id))) return false;
        const other = getRowInterval(row);
        return start < other.end && end > other.start;
    });
}

// "2026-12-30" → "30 dic"
function formatShortDate(dateStr) {
    return new Date(`${dateStr}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

// "30 dic, 08:00 a. m. – 31 dic, 08:00 p. m."
function formatRowRange(row) {
    const format = date => date.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
    const { start, end } = getRowInterval(row);
    return `${format(start)} – ${format(end)}`;
}

function getBlockReason(row) {
    return (row.nombre_cliente || '').replace(/^🔒 Bloqueo:\s*/, '');
}
