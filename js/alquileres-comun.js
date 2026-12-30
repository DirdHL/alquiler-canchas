// =======================================================
// ALQUILERES (Carritos e Inflables, y Locales): lo que las dos páginas hacen igual
//
// Lo propio de cada una está en su archivo (carritos.js o locales.js), que define:
//   HISTORY                       etiqueta y nombre del historial (ver historial.js)
//   RENTAL                        tabla, textos y columnas (ver los comentarios en cada archivo)
//   setupPageListeners()          botones y filtros propios
//   updatePageFilters()           pone al día los filtros que dependen de las reservas
//   fillPageFields(booking)       llena los campos propios del formulario; booking es null si la reserva es nueva
//   getFormBookings(common)       reservas que se van a guardar, o { error } si falta algo
//   getHistoryDetails(bookings)   resumen de lo guardado para el historial
//   getCalendarEvent(booking)     reserva como evento del calendario, o null si está filtrada
//   getTooltip(booking)           título, color y datos del recuadro que sale al pasar el mouse
//   getWhatsAppText()             texto del botón "Copiar"
//   renderPageStats(records)      estadísticas propias
// =======================================================

let dbMode = 'local'; // 'local' (solo este equipo) o 'supabase' (la nube)
let supabaseClient = null;
let calendar = null;
let bookings = [];

document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initSidebarState();
    setupEventListeners();
    initDatabase(); // Empieza a descargar las reservas antes de dibujar el calendario
    initCalendar();
    if (!isCloudMode()) showBookings();
});

function setupEventListeners() {
    onClick({
        btnNewReservation: () => openBookingModal(),
        btnCloseBooking: () => closeModal('modalBooking'),
        btnDeleteBooking: handleDeleteBooking,
        btnCopyReservation: handleCopyReservation,
        btnOpenSettings: () => openModal('modalSettings'),
        btnCloseSettings: () => closeModal('modalSettings'),
        btnTestSupabase: testConnection
    });
    byId('formSettings').addEventListener('submit', handleSaveSettings);
    byId('formBooking').addEventListener('submit', handleSaveBooking);

    byId('bookingDni').addEventListener('input', keepDigits);
    ['bookingTotal', 'bookingAdelanto'].forEach(id => byId(id).addEventListener('input', updatePendingAmount));
    byId('bookingFecha').addEventListener('change', updateEndDate);
    byId('bookingFechaFin').addEventListener('change', event => {
        if (event.target.value < byId('bookingFecha').value) event.target.value = byId('bookingFecha').value;
    });
    setupTimeFields();
    setupSidebar();
    setupOperator();
    setupHistory();
    setupStatsWindow(loadStatsDashboard);
    setupPageListeners();
}

// ------------------------------------------
// Conexión y reservas en memoria
// ------------------------------------------

// Lo que necesita createLiveTable (nube.js) además de la tabla
const RENTAL_CLOUD = {
    orderBy: ['fecha_reserva', 'hora_inicio'],
    onChange: () => showBookings(), // Dentro de una función: showBookings necesita que la página termine de cargar
    onStatus: connected => showConnectionStatus(connected),
    listeners: { historial: () => fetchAndRenderHistory() }
};

function initDatabase() {
    const url = localStorage.getItem('canchapro_supabase_url');
    const key = localStorage.getItem('canchapro_supabase_key');
    if (!url || !key) return;
    try {
        supabaseClient = supabase.createClient(url, key);
    } catch (e) {
        console.error('Supabase init error:', e);
        return;
    }
    dbMode = 'supabase';
    cloudBookings.connect(`custom-all-channel-${RENTAL.table}`).then(showBookings);
}

function showConnectionStatus(connected) {
    if (!connected && cloudBookings.rows) return; // Ya hay datos en pantalla: el aviso rojo indica que falta actualizar
    byId('statusDot').className = `status-dot ${connected ? 'connected' : 'disconnected'}`;
    setTexts({
        statusText: connected ? 'Conectado a la Nube (Supabase)' : 'Error de Conexión (Supabase)',
        statusDesc: connected ? 'Sincronización en tiempo real activa.' : 'No se pudieron traer las reservas. Se vuelve a intentar solo.'
    });
}

// Pone en pantalla las reservas que hay en memoria
function showBookings() {
    const rows = isCloudMode() ? cloudBookings.rows || [] : getLocalBookings();
    bookings = RENTAL.prepareRows ? RENTAL.prepareRows(rows) : rows;
    updatePageFilters();
    renderCalendarEvents();
}

// Vuelve a pedir las reservas (las recientes, o desde la fecha indicada)
function refreshBookings(since) {
    if (isCloudMode()) cloudBookings.refresh(since);
    else showBookings();
}

// Sin conexión configurada, las reservas se guardan solo en este equipo
function getLocalBookings() {
    try {
        return JSON.parse(localStorage.getItem(RENTAL.localKey) || '[]');
    } catch (e) {
        return [];
    }
}

// Guarda una reserva editada (id) o una o varias nuevas
async function saveBookings(rows, id) {
    if (isCloudMode()) {
        const table = supabaseClient.from(RENTAL.table);
        const { error } = id ? await table.update(rows[0]).eq('id', id) : await table.insert(rows);
        if (error) throw error;
        return;
    }
    const saved = getLocalBookings();
    const newRows = rows.map(row => ({ ...row, id: `${Date.now()}${Math.random()}` }));
    localStorage.setItem(RENTAL.localKey, JSON.stringify(id
        ? saved.map(booking => String(booking.id) === id ? { ...booking, ...rows[0] } : booking)
        : [...saved, ...newRows]));
}

async function deleteBooking(id) {
    if (isCloudMode()) {
        const { error } = await supabaseClient.from(RENTAL.table).delete().eq('id', id);
        if (error) throw error;
        return;
    }
    localStorage.setItem(RENTAL.localKey, JSON.stringify(getLocalBookings().filter(booking => String(booking.id) !== id)));
}

function handleSaveSettings(e) {
    e.preventDefault();
    localStorage.setItem('canchapro_supabase_url', byId('supabaseUrl').value.trim());
    localStorage.setItem('canchapro_supabase_key', byId('supabaseKey').value.trim());
    window.location.reload();
}

async function testConnection() {
    const feedback = byId('settingsFeedback');
    const show = (message, type = '') => {
        feedback.className = `settings-feedback ${type}`.trim();
        feedback.textContent = message;
    };
    const url = byId('supabaseUrl').value.trim();
    const key = byId('supabaseKey').value.trim();
    if (!url || !key) {
        show('Ingresa el link y la clave antes de probar.', 'error');
        return;
    }
    show('Probando conexión...');
    try {
        const { error } = await supabase.createClient(url, key).from(RENTAL.table).select('id').limit(1);
        if (error) throw error;
        show('✅ Conexión exitosa.', 'success');
    } catch (e) {
        show(`❌ Error de conexión: ${e.message}`, 'error');
    }
}

// ------------------------------------------
// Formulario de reserva
// ------------------------------------------
function openBookingModal(booking = null, date = getLocalDateString()) {
    byId('formBooking').reset();
    showBookingError('');
    byId('bookingId').value = booking ? booking.id : '';
    byId('modalTitle').textContent = booking ? 'Editar Reserva' : RENTAL.newTitle;
    byId('btnDeleteBooking').classList.toggle('hidden', !booking);
    setClientDocumentInputs(booking ? booking.telefono_cliente : '');
    fillAdvisors(booking);

    byId('bookingFecha').value = booking ? booking.fecha_reserva : date;
    const [startTime, endTime] = booking ? [booking.hora_inicio, booking.hora_fin] : RENTAL.defaultHours;
    setTime('start', startTime);
    setTime('end', endTime);
    updateEndDate();

    if (booking) {
        byId('bookingName').value = booking.nombre_cliente || '';
        byId('bookingSource').value = booking.medio_contacto || 'Msg masivo';
        byId('bookingTotal').value = booking.monto_total;
        byId('bookingAdelanto').value = booking.monto_adelanto;
        byId('bookingComment').value = booking.notas || '';
        byId('bookingIsBlock').checked = booking.estado_reserva === 'Bloqueado';
    }
    fillPageFields(booking);
    updatePendingAmount();
    openModal('modalBooking');
}

function showBookingError(message) {
    byId('bookingError').textContent = message;
}

function fillAdvisors(booking) {
    const advisors = [getOperatorName()];
    const original = RENTAL.keepsAdvisor && booking ? booking.asesor_registro || 'No asignado' : advisors[0];
    if (!advisors.includes(original)) advisors.push(original);
    byId('bookingNotes').innerHTML = advisors.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join('');
    byId('bookingNotes').value = original;
}

async function handleSaveBooking(e) {
    e.preventDefault();
    const id = byId('bookingId').value;
    const isBlock = byId('bookingIsBlock').checked;
    const clientDoc = getClientDocumentInputs();
    const { error, rows } = getFormBookings({
        nombre_cliente: byId('bookingName').value,
        telefono_cliente: clientDoc.valor,
        fecha_reserva: byId('bookingFecha').value,
        hora_inicio: byId('bookingHoraInicio').value,
        hora_fin: byId('bookingHoraFin').value,
        monto_total: readNumber('bookingTotal'),
        monto_adelanto: readNumber('bookingAdelanto'),
        medio_contacto: byId('bookingSource').value,
        estado_reserva: isBlock ? 'Bloqueado' : 'Confirmado',
        notas: byId('bookingComment').value,
        asesor_registro: byId('bookingNotes').value
    }, id);
    const problem = error || getClientDocumentError(clientDoc, { required: RENTAL.requiresDocument && !isBlock });
    if (problem) {
        showBookingError(problem);
        return;
    }

    showBookingError('');
    await whileSaving(async () => {
        const previous = bookings.find(booking => String(booking.id) === id);
        await saveBookings(rows, id);
        await addHistoryEntry(id ? 'editar' : 'crear', `${id ? 'Editó' : 'Creó'} ${getHistoryDetails(rows)}`);
        closeModal('modalBooking');
        refreshBookings([previous && previous.fecha_reserva, rows[0].fecha_reserva].filter(Boolean).sort()[0]);
    }, 'Error al guardar: ');
}

async function handleDeleteBooking() {
    if (!confirm('¿Estás seguro de eliminar esta reserva?')) return;
    const id = byId('bookingId').value;
    const booking = bookings.find(item => String(item.id) === id);
    await whileSaving(async () => {
        await deleteBooking(id);
        await addHistoryEntry('eliminar', booking
            ? `Eliminó reserva para ${booking.nombre_cliente} (${RENTAL.getItemName(booking)}) del ${booking.fecha_reserva}`
            : `Eliminó reserva ID: ${id}`);
        closeModal('modalBooking');
        refreshBookings(booking && booking.fecha_reserva);
    }, 'Error al eliminar: ');
}

// Mientras se guarda o se elimina, los botones quedan desactivados: así un doble toque no guarda dos veces
async function whileSaving(action, errorPrefix) {
    const buttons = ['btnSaveBooking', 'btnDeleteBooking'].map(byId);
    buttons.forEach(button => { button.disabled = true; });
    try {
        await action();
    } catch (error) {
        console.error(error);
        showBookingError(errorPrefix + error.message);
    } finally {
        buttons.forEach(button => { button.disabled = false; });
    }
}

function updatePendingAmount() {
    const total = readNumber('bookingTotal');
    const advance = readNumber('bookingAdelanto');
    byId('bookingPendiente').value = Math.max(0, total - advance).toFixed(2);
}

async function handleCopyReservation() {
    const text = getWhatsAppText();
    if (!text) return;
    const button = byId('btnCopyReservation');
    const originalHTML = button.dataset.originalHtml || button.innerHTML;
    button.dataset.originalHtml = originalHTML;
    try {
        await navigator.clipboard.writeText(text);
        button.innerHTML = '<i data-lucide="check"></i> ¡Copiado!';
        setTimeout(() => {
            button.innerHTML = originalHTML;
            lucide.createIcons();
        }, 2000);
        lucide.createIcons();
    } catch (err) {
        console.error('Error al copiar: ', err);
        alert('No se pudo copiar el texto. Verifica los permisos de tu navegador.');
    }
}

// "2026-12-31" → "31/12/26"
function formatShortDate(date) {
    const [year, month, day] = (date || '').split('-');
    return day ? `${day}/${month}/${year.slice(2)}` : '';
}

// "18:00" → "6:00 pm"
function formatTime12h(time) {
    if (!time) return '';
    const [hour, minute] = time.split(':');
    return `${hour % 12 || 12}:${minute} ${hour >= 12 ? 'pm' : 'am'}`;
}

// ------------------------------------------
// Fechas y horas del formulario
// ------------------------------------------

// Una reserva que termina antes de la hora en que empieza (o a la misma) acaba al día siguiente
function getEndDate(date, startTime, endTime) {
    return startTime && endTime && endTime <= startTime ? addDays(date, 1) : date;
}

function updateEndDate() {
    const date = byId('bookingFecha').value;
    if (!date) return;
    byId('bookingFechaFin').min = date;
    byId('bookingFechaFin').value = getEndDate(date, byId('bookingHoraInicio').value, byId('bookingHoraFin').value);
}

// Cada hora se escribe en tres campos (hora, minuto y am/pm) y se guarda en un campo oculto como "HH:MM".
// part: 'start' o 'end'
function getTimeFields(part) {
    return {
        hour: byId(`${part}HourSelect`),
        minute: byId(`${part}MinSelect`),
        ampm: byId(`${part}AmpmSelect`),
        value: byId(part === 'start' ? 'bookingHoraInicio' : 'bookingHoraFin')
    };
}

function setTime(part, time) {
    const { hour, minute, ampm, value } = getTimeFields(part);
    const [hours, minutes] = time.split(':');
    value.value = `${hours}:${minutes}`;
    hour.value = hours % 12 || 12;
    minute.value = minutes;
    ampm.value = hours >= 12 ? 'pm' : 'am';
}

function syncTime(part) {
    const { hour, minute, ampm, value } = getTimeFields(part);
    if (!hour.value || !minute.value) return;
    const hours = Number(hour.value) % 12 + (ampm.value === 'pm' ? 12 : 0);
    value.value = `${String(hours).padStart(2, '0')}:${minute.value.padStart(2, '0')}`;
    updateEndDate();
}

function setupTimeFields() {
    ['start', 'end'].forEach(part => {
        const { hour, minute, ampm } = getTimeFields(part);
        hour.addEventListener('input', event => {
            keepDigits(event);
            if (Number(hour.value) > 12) hour.value = '12';
            if (hour.value.length === 2) minute.focus();
            syncTime(part);
        });
        hour.addEventListener('blur', () => {
            if (!Number(hour.value)) hour.value = '12';
            syncTime(part);
        });
        minute.addEventListener('input', event => {
            keepDigits(event);
            if (Number(minute.value) > 59) minute.value = '59';
            syncTime(part);
        });
        minute.addEventListener('blur', () => {
            minute.value = minute.value.padStart(2, '0');
            syncTime(part);
        });
        ampm.addEventListener('change', () => syncTime(part));
    });
}

// ------------------------------------------
// Calendario
// ------------------------------------------

// Opciones que cambian entre celular y computadora
function getCalendarLayout() {
    const isMobile = window.innerWidth < 768;
    return {
        multiMonthMaxColumns: isMobile ? 1 : 2,
        dayMaxEvents: isMobile ? false : 2,
        headerToolbar: {
            left: isMobile ? 'prev,next' : 'prev,next today',
            center: 'title',
            right: isMobile ? 'multiMonthYear,dayGridMonth' : 'multiMonthYear,dayGridMonth,timeGridWeek,timeGridDay'
        }
    };
}

function initCalendar() {
    calendar = new FullCalendar.Calendar(byId('calendar'), {
        locale: 'es',
        firstDay: 1,
        height: 'auto',
        initialView: 'multiMonthYear',
        buttonText: { today: 'Hoy', month: 'Mes', week: 'Semana', day: 'Día', multiMonthYear: 'Año' },
        ...getCalendarLayout(),
        ...RENTAL.calendarOptions,
        dateClick: info => openBookingModal(null, info.dateStr.substring(0, 10)),
        eventClick: info => {
            hideTooltip();
            openBookingModal(info.event.extendedProps.booking);
        },
        eventMouseEnter: info => showTooltip(info.el, info.event.extendedProps.booking),
        eventMouseLeave: hideTooltip,
        events: []
    });
    calendar.render();

    let shownWidth = window.innerWidth;
    window.addEventListener('resize', () => {
        const changesLayout = (shownWidth < 768) !== (window.innerWidth < 768);
        shownWidth = window.innerWidth;
        if (changesLayout) Object.entries(getCalendarLayout()).forEach(([name, value]) => calendar.setOption(name, value));
    });
}

function renderCalendarEvents() {
    const events = bookings.map(booking => {
        const event = getCalendarEvent(booking);
        if (!event) return null;
        const isBlocked = booking.estado_reserva === 'Bloqueado';
        const color = isBlocked ? '#ef4444' : event.color;
        return {
            id: booking.id,
            title: isBlocked ? `🔒 BLOQUEADO ${event.blockTitle}` : event.title,
            start: `${booking.fecha_reserva}T${booking.hora_inicio}`,
            end: `${getEndDate(booking.fecha_reserva, booking.hora_inicio, booking.hora_fin)}T${booking.hora_fin}`,
            backgroundColor: color,
            borderColor: color,
            classNames: [isBlocked ? 'event-bloqueado' : event.className],
            extendedProps: { booking }
        };
    }).filter(Boolean);
    calendar.batchRendering(() => {
        calendar.removeAllEventSources();
        calendar.addEventSource(events);
    });

    const today = getLocalDateString();
    byId('statTodayOccupied').textContent = `${bookings.filter(booking => booking.fecha_reserva === today).length} ${RENTAL.unitName}`;
}

// Recuadro con el resumen de la reserva al pasar el mouse
function showTooltip(element, booking) {
    let tooltip = byId('calendar-tooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'calendar-tooltip';
        tooltip.className = 'calendar-tooltip';
        document.body.appendChild(tooltip);
    }
    const isBlocked = booking.estado_reserva === 'Bloqueado';
    const { icon, title, className, place, details = [] } = getTooltip(booking);
    const advisor = booking.asesor_registro || 'No asignado';
    const hours = `${(booking.hora_inicio || '').substring(0, 5)} - ${(booking.hora_fin || '').substring(0, 5)}`;
    const lines = isBlocked
        ? [place, ['Horario', hours], ['Motivo', booking.notas], ['Asesor', advisor]]
        : [['Cliente', shortenName(booking.nombre_cliente)], ['Horario', hours], ...details, ['Asesor@', advisor]];
    tooltip.innerHTML = `
        <div class="tooltip-header ${isBlocked ? 'tooltip-blocked' : className}">
            <span class="tooltip-icon">${isBlocked ? '🔒' : icon}</span>
            <strong>${escapeHTML(isBlocked ? RENTAL.blockedTitle : title)}</strong>
        </div>
        <div class="tooltip-body">
            ${lines.filter(([, value]) => value).map(([label, value]) => `<p><strong>${label}:</strong> ${escapeHTML(value)}</p>`).join('')}
        </div>
    `;
    tooltip.classList.add('show');

    // Encima de la reserva y centrado; debajo, si arriba no entra
    const rect = element.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    const left = Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 10);
    const top = rect.top - height - 10 < 10 ? rect.bottom + 10 : rect.top - height - 10;
    tooltip.style.left = `${Math.max(10, left) + window.scrollX}px`;
    tooltip.style.top = `${top + window.scrollY}px`;
}

function hideTooltip() {
    const tooltip = byId('calendar-tooltip');
    if (tooltip) tooltip.classList.remove('show');
}

const MIDDLE_NAMES = ('maria maría carlos jose josé luis ana juan antonio manuel francisco jesus jesús miguel angel ángel pedro ' +
    'javier david daniel fernando andres andrés ramon ramón jorge alberto eduardo alejandro enrique diego sergio victor víctor ' +
    'carmen pilar isabel dolores teresa rosa sofia sofía elena margarita lucia lucía patricia laura marta cristina mercedes ' +
    'raquel irene beatriz sandra monica mónica de del la las los').split(' ');

// Primer nombre y primer apellido: "Carlos Alberto Soto Vega" → "Carlos Soto"
function shortenName(fullName) {
    const parts = (fullName || '').trim().split(/\s+/);
    const isMiddleName = index => MIDDLE_NAMES.includes((parts[index] || '').toLowerCase());
    let lastName = 1;
    if (parts.length > 2 && isMiddleName(1)) lastName = parts.length > 3 && isMiddleName(2) ? 3 : 2;
    return [parts[0], parts[lastName]].filter(Boolean).join(' ');
}

// ------------------------------------------
// Estadísticas del mes
// ------------------------------------------
const getTotal = booking => toNumber(booking.monto_total);
const getAdvance = booking => toNumber(booking.monto_adelanto);

function loadStatsDashboard() {
    openModal('modalStats');
    showStatsTab(getStatsTabs()[0]);

    const month = getLocalDateString().substring(0, 7);
    const records = bookings.filter(booking => booking.estado_reserva !== 'Bloqueado' && (booking.fecha_reserva || '').startsWith(month));
    setTexts({
        statsIncomeMonth: formatMoney(sumBy(records, getTotal)),
        statsCountMonth: `${records.length} reservas`,
        statsDepositoMonth: formatMoney(sumBy(records, getAdvance)),
        statsOtrosMonth: formatMoney(sumBy(records, booking => Math.max(0, getTotal(booking) - getAdvance(booking))))
    });

    renderPageStats(records);
    renderTopClients(records);
    renderAdvisorStats(records);
}

// Barras con los días del mes en que se alquiló cada cosa. days: Map nombre → número de días
function renderOccupancy(days) {
    const daysInMonth = getDaysInMonth(getLocalDateString());
    renderOccupancyBars([...days].map(([name, count]) => ({ name, days: count, text: `${count} / ${daysInMonth} días` })), daysInMonth);
}

function renderTopClients(records) {
    const clients = [...groupBy(records, booking => `${booking.nombre_cliente || 'Desconocido'}|${booking.telefono_cliente || ''}`)];
    const rows = clients.sort((a, b) => b[1].length - a[1].length).slice(0, 10).map(([, [first, ...others]]) => [
        [first.nombre_cliente || 'Desconocido', 'font-weight: 500;'],
        [first.telefono_cliente || '-', 'color: var(--text-secondary);'],
        [`${others.length + 1} reservas`, 'font-weight: 600; text-align: right; color: var(--primary);']
    ]);
    renderStatsRows('tableStatsClients', rows, 'Sin datos de clientes este mes');
}

function renderAdvisorStats(records) {
    const advisors = [...groupBy(records, booking => booking.asesor_registro || 'Invitado')]
        .map(([name, rows]) => ({ name, rows, income: sumBy(rows, getTotal) }))
        .sort((a, b) => b.income - a.income);
    const rows = advisors.map(({ name, rows: own, income }) => {
        const [favorite] = [...groupBy(own, RENTAL.getFavoriteName)].sort((a, b) => b[1].length - a[1].length);
        return [
            [name, 'font-weight: 500;'],
            [own.length],
            [formatMoney(income), 'font-weight: 600; color: #34d399;'],
            [favorite[0], 'color: var(--text-secondary);']
        ];
    });
    renderStatsRows('tableStatsAsesores', rows, 'Sin datos de asesores este mes');
}

// ------------------------------------------
// Reporte en Excel: un resumen y una hoja por mes
// ------------------------------------------
const RENTAL_COLUMNS = [
    { header: 'Cliente', key: 'cliente', width: 25 },
    { header: 'DNI / RUC', key: 'documento', width: 18, align: 'center' },
    { header: 'Fecha Reserva', key: 'fecha_reserva', width: 14, align: 'center' },
    { header: 'Hora Inicio', key: 'hora_inicio', width: 12, align: 'center' },
    { header: 'Hora Fin', key: 'hora_fin', width: 12, align: 'center' },
    { header: 'Tipo Evento', key: 'tipo_evento', width: 20 },
    { header: 'Monto Total (S/.)', key: 'monto_total', width: 18, align: 'right', money: true },
    { header: 'Adelanto (S/.)', key: 'monto_adelanto', width: 18, align: 'right', money: true },
    { header: 'Medio de Contacto', key: 'medio_contacto', width: 18, align: 'center' },
    { header: 'Estado', key: 'estado_reserva', width: 14, align: 'center' },
    { header: 'Asesor', key: 'asesor', width: 16 },
    { header: 'Notas / Observaciones', key: 'notas', width: 30 },
    { header: 'Fecha Registro', key: 'registro', width: 22 }
];

function exportAllDataToExcel() {
    if (!bookings.length) {
        alert("No hay reservas registradas para exportar.");
        return;
    }
    downloadExcel(RENTAL.excel.fileName, byId('btnExportStatsExcel'), workbook => {
        const months = groupBy(bookings.filter(booking => booking.fecha_reserva), booking => getExcelMonthLabel(booking.fecha_reserva));
        addRentalSummary(workbook, months);
        months.forEach((rows, label) => addListSheet(workbook, label, [...RENTAL.excel.columns, ...RENTAL_COLUMNS], rows.map(booking => ({
            ...booking,
            cliente: capitalizeName(booking.nombre_cliente),
            documento: booking.telefono_cliente || '',
            tipo_evento: booking.tipo_evento || '',
            monto_total: getTotal(booking),
            monto_adelanto: getAdvance(booking),
            medio_contacto: booking.medio_contacto || '',
            estado_reserva: booking.estado_reserva || '',
            asesor: capitalizeName(booking.asesor_registro),
            notas: booking.notas || '',
            registro: booking.created_at ? new Date(booking.created_at).toLocaleString('es-PE') : ''
        }))));
    });
}

function addRentalSummary(workbook, months) {
    const { writeTitle, writeTable, writeValues, skipRows } = addSummarySheet(workbook, [30, 20, 20, 20, 20]);
    const isActive = booking => booking.estado_reserva !== 'Bloqueado';
    const getAmounts = rows => [
        sumBy(rows, booking => Math.max(0, getTotal(booking) - getAdvance(booking))),
        sumBy(rows, getAdvance),
        sumBy(rows, getTotal)
    ];

    writeTitle(RENTAL.excel.title, 5, { fill: EXCEL_TEAL, size: 14, height: 40 });
    skipRows(1);

    writeTable("INGRESOS Y USOS MENSUALES", ["Mes / Período", "Reservas", "Monto Cobrado", "Monto Adelanto", "Total Facturado"]);
    [...months].forEach(([label, rows], index) => {
        const active = rows.filter(isActive);
        writeValues(label, active.length, getAmounts(active), { fill: EXCEL_ROW_COLORS[index % 2] });
    });
    const allActive = [...months.values()].flat().filter(isActive);
    writeValues("TOTAL GENERAL", allActive.length, getAmounts(allActive), { fill: EXCEL_TEAL, height: 22, isTotal: true });
    skipRows(2);

    writeTable(RENTAL.excel.itemsTitle, RENTAL.excel.itemsHeaders);
    [...groupBy(bookings.filter(isActive), RENTAL.getItemName)]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .forEach(([name, rows], index) => writeValues(name, rows.length, [sumBy(rows, getTotal)], { fill: EXCEL_ROW_COLORS[index % 2] }));
}
