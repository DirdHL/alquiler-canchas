// =======================================================
// LOCALES (Los Pinos grande y pequeño, y Polideportivo grande)
// Lo que comparte con Carritos está en alquileres-comun.js.
// =======================================================

const HISTORY = { tag: '[Locales]', key: 'canchapro_historial_locales', formatTime: formatHour };

const RENTAL = {
    table: 'reservas_locales',
    localKey: 'canchapro_reservas_locales', // Donde se guardan las reservas si no hay conexión configurada
    newTitle: 'Nueva Reserva de Local',
    blockedTitle: 'Espacio Bloqueado',
    unitName: 'Locales',
    defaultHours: ['10:00', '12:00'],
    requiresDocument: false, // El DNI o RUC es opcional
    keepsAdvisor: false,     // Al editar, la reserva pasa a nombre de quien la edita
    getItemName: booking => `${booking.sede || 'Desconocida'} - ${booking.espacio || 'Grande'}`,
    getFavoriteName: booking => booking.espacio || 'Grande',
    excel: {
        fileName: 'Reporte_Reservas_Locales.xlsx',
        title: 'REPORTE GENERAL DE RESERVAS Y ESTADÍSTICAS - LOCALES',
        itemsTitle: 'INGRESOS POR SEDE Y LOCAL',
        itemsHeaders: ['Sede / Local', 'Reservas', 'Monto Reservas'],
        columns: [
            { header: 'Sede', key: 'sede', width: 16 },
            { header: 'Espacio', key: 'espacio', width: 14 }
        ]
    }
};

const LOCALES = [
    { name: 'Los Pinos - Grande', filterId: 'filterLosPinosGrande', title: '[Pinos-G]', color: '#10b981', className: 'event-pinos-g' },
    { name: 'Los Pinos - Pequeño', filterId: 'filterLosPinosPequeno', title: '[Pinos-P]', color: '#f59e0b', className: 'event-pinos-p' },
    { name: 'Polideportivo - Grande', filterId: 'filterPolideportivoGrande', title: '[Polidep]', color: '#8b5cf6', className: 'event-polidep' }
];
const OTHER_LOCAL = { title: '', color: '#3b82f6', className: '' };

const cloudBookings = createLiveTable({ table: RENTAL.table, ...RENTAL_CLOUD });

function setupPageListeners() {
    LOCALES.forEach(({ filterId }) => byId(filterId).addEventListener('change', renderCalendarEvents));
}

function updatePageFilters() {} // Los locales son siempre los mismos

function fillPageFields(booking) {
    if (!booking) return;
    byId('bookingLocal').value = `${booking.sede}|${booking.espacio}`;
    byId('bookingTipoEvento').value = booking.tipo_evento || '';
}

function getFormBookings(common) {
    const [sede, espacio] = byId('bookingLocal').value.split('|');
    return { rows: [{ ...common, sede, espacio, tipo_evento: byId('bookingTipoEvento').value }] };
}

function getHistoryDetails([booking]) {
    return `reserva para ${booking.nombre_cliente} (${RENTAL.getItemName(booking)}) el ${booking.fecha_reserva} de ${booking.hora_inicio} a ${booking.hora_fin}`;
}

function getCalendarEvent(booking) {
    const local = LOCALES.find(({ name }) => name === RENTAL.getItemName(booking)) || OTHER_LOCAL;
    if (local.filterId && !byId(local.filterId).checked) return null;
    return {
        title: `${local.title} ${booking.nombre_cliente} - ${booking.tipo_evento}`,
        blockTitle: local.title,
        color: local.color,
        className: local.className
    };
}

function getTooltip(booking) {
    const { sede = 'Locales', espacio = '', tipo_evento: eventType } = booking;
    return {
        icon: '📍',
        title: `${sede} - ${espacio}`,
        className: `tooltip-sede-${sede.toLowerCase().replace(/\s+/g, '-')}`,
        place: ['Sede', `${sede} (${espacio})`],
        details: [['Evento', eventType || 'Sin especificar']]
    };
}

function getWhatsAppText() {
    const local = byId('bookingLocal').value;
    if (!local) {
        alert('Por favor seleccione un local primero.');
        return '';
    }
    const title = local.includes('Los Pinos') ? '*ALQUILER DE LOCAL CAMPESTRE - LOS PINOS*' : '*ALQUILER DE LOCAL POLIDEPORTIVO*';
    const clientDoc = getClientDocumentInputs();
    const hours = ['bookingHoraInicio', 'bookingHoraFin'].map(id => formatTime12h(byId(id).value).replace(' ', '')).filter(Boolean).join(' - ');
    return [
        title,
        '',
        `*Cliente:* ${byId('bookingName').value}`,
        `*${clientDoc.tipo}:* ${clientDoc.numero}`,
        `*Tipo de evento:* ${byId('bookingTipoEvento').value}`,
        `*Fecha de evento:* ${formatShortDate(byId('bookingFecha').value)}`,
        `*Hora:* ${hours}`,
        `*Medio:* ${byId('bookingSource').value}`,
        `*Asesora:* ${byId('bookingNotes').value}`,
        '',
        `*Saldo pendiente:* S/${byId('bookingPendiente').value || '0.00'}`,
        '',
        '*¡Gracias por tu elección!* 💫'
    ].join('\n');
}

// Desde 8 horas, un alquiler cuenta como día completo ("full day")
function isFullDay(booking) {
    const toMinutes = time => {
        const [hours, minutes] = time.split(':').map(Number);
        return hours * 60 + minutes;
    };
    const duration = toMinutes(booking.hora_fin) - toMinutes(booking.hora_inicio);
    return (duration > 0 ? duration : duration + 1440) >= 8 * 60;
}

function renderPageStats(records) {
    const isPartial = booking => !isFullDay(booking);
    setTexts({
        statsDayNightCount: records.filter(isPartial).length,
        statsDayNightRevenue: formatMoney(sumBy(records.filter(isPartial), getTotal)),
        statsFullDayCount: records.filter(isFullDay).length,
        statsFullDayRevenue: formatMoney(sumBy(records.filter(isFullDay), getTotal))
    });

    const locales = LOCALES.map(({ name }) => ({ name, rows: records.filter(booking => RENTAL.getItemName(booking) === name) }));
    const describe = rows => `${rows.length} (${formatMoney(sumBy(rows, getTotal))})`;
    renderStatsRows('tableStatsReport', locales.map(({ name, rows }) => [
        [name, 'font-weight: 500;'],
        [rows.length],
        [describe(rows.filter(isPartial))],
        [describe(rows.filter(isFullDay))],
        [formatMoney(0)], // Los locales no cobran extras
        [formatMoney(sumBy(rows, getTotal)), 'font-weight: 600; color: #34d399;']
    ]));
    renderOccupancy(new Map(locales.map(({ name, rows }) => [name, rows.length])));
}
