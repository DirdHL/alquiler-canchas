// =======================================================
// CANCHAS: calendario, tarjetas del día, consulta de disponibilidad y cuadro de horarios
// =======================================================

const CALENDAR_AFTERNOON = '14:00:00'; // Normalmente el calendario empieza a las 2:00 p. m.
const CALENDAR_FULL_DAY = '06:00:00';
let isFullDayCalendar = false;

function initCalendar() {
    calendar = new FullCalendar.Calendar(document.getElementById('calendar'), {
        initialView: getDefaultView(),
        locale: 'es',
        firstDay: 1,
        headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' },
        buttonText: { today: 'Hoy', month: 'Mes', week: 'Semana', day: 'Día', list: 'Lista' },
        slotMinTime: CALENDAR_AFTERNOON,
        slotMaxTime: '25:00:00', // La jornada termina a la 1:00 a. m. del día siguiente
        allDaySlot: false,
        slotDuration: '00:30:00',
        snapDuration: '00:30:00',
        slotLabelInterval: '01:00',
        slotLabelContent: ({ date }) => formatTimeHHMM(`${date.getHours()}:${date.getMinutes()}`),
        eventTimeFormat: { hour: 'numeric', minute: '2-digit', hour12: true, meridiem: 'short' },
        expandRows: true,
        stickyHeaderDates: true,
        selectable: true,
        selectMirror: true,
        editable: false,
        height: 'auto',
        nowIndicator: true,
        datesSet: showCalendarDate,
        events(range, onSuccess, onFailure) {
            fetchBookings().then(bookings => {
                const changed = bookings !== allEvents;
                allEvents = bookings;
                updateStats();
                if (changed) {
                    updateDailySummary();
                    updateCourtAvailabilityChecker();
                    if (isModalOpen(modalStats)) updateStatsDashboard();
                }
                onSuccess(filterEvents(getBookingsInRange(bookings, range)).map(toCalendarEvent));
            }).catch(err => {
                console.error("Error cargando reservas:", err);
                onFailure(err);
            });
        },
        // En computadora se marca el horario con el mouse; en celular basta con tocarlo
        select: ({ startStr, endStr }) => openBookingAt(startStr, endStr),
        dateClick: ({ dateStr }) => { if (window.innerWidth < 768) openBookingAt(dateStr); },
        eventClick({ event, jsEvent }) {
            if (jsEvent) jsEvent.stopPropagation();
            openBookingModal(event.extendedProps);
        }
    });
    calendar.render();
}

function getDefaultView() {
    return window.innerWidth < 768 ? 'timeGridDay' : 'timeGridWeek';
}

function showCalendarDate({ view }) {
    updateDailySummary();
    const date = view.calendar.getDate();
    highlightSelectedDay(getLocalDateString(date));

    // Como la jornada termina a la 1:00 a. m., el calendario pondría dos fechas en el título de un solo día
    const title = document.querySelector('.fc-toolbar-title');
    if (view.type !== 'timeGridDay' || !title) return;
    const text = date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    if (title.firstChild) title.firstChild.nodeValue = text;
    else title.textContent = text;
}

// Al calendario solo se le pasan las reservas de los días que muestra
function getBookingsInRange(bookings, { start, end }) {
    if (!start || !end) return bookings;
    const from = addDays(getLocalDateString(start), -1);
    const to = addDays(getLocalDateString(end), 1);
    return bookings.filter(booking => booking.date >= from && booking.date <= to);
}

function toCalendarEvent(booking) {
    const { start, end } = getStartAndEndDates(booking.date, booking.start_time, booking.end_time);
    const isBlock = booking.sport === 'Bloqueo';
    const extras = [
        isYes(booking.pelota) && getSportEmoji(booking.sport),
        isYes(booking.chaleco) && '🎽',
        isPromoReservation(booking) && '🏷️'
    ].filter(Boolean).map(emoji => ` ${emoji}`).join('');
    return {
        id: booking.id,
        title: isBlock ? booking.name : `${booking.name} (${VENUE.eventDetail(booking)})${extras}`,
        start: formatISOString(start),
        end: formatISOString(end),
        className: isBlock
            ? 'event-sport-bloqueo'
            : `event-cancha-${VENUE.courtStyle(booking.court)} ${booking.sport === 'Fútbol' ? 'event-sport-futbol' : 'event-sport-voley'}`,
        extendedProps: booking
    };
}

function getSportEmoji(sport) {
    return sport === 'Vóley' ? '🏐' : '⚽';
}

// Reserva nueva en el horario tocado. En la vista de mes solo llega la fecha.
function openBookingAt(startStr, endStr) {
    const [date, time] = startStr.split('T');
    const start_time = time ? time.substring(0, 5) : '14:00';
    const end_time = time && endStr ? endStr.split('T')[1].substring(0, 5) : oneHourLater(start_time);
    openBookingModal(null, { date, start_time, end_time });
}

function highlightSelectedDay(dateStr) {
    document.querySelectorAll('.fc-day-selected').forEach(element => element.classList.remove('fc-day-selected'));
    document.querySelectorAll(`[data-date="${dateStr}"]`).forEach(element => element.classList.add('fc-day-selected'));
}

// Casillas del menú para mostrar u ocultar canchas y deportes. Los bloqueos no dependen del deporte.
function filterEvents(bookings) {
    const isChecked = id => document.getElementById(id).checked;
    const shownCourts = VENUE.courtGroups.filter(({ filterId }) => isChecked(filterId));
    const hiddenSports = Object.keys(VENUE.sportFilters).filter(id => !isChecked(id)).map(id => VENUE.sportFilters[id]);
    return bookings.filter(({ court, sport }) => {
        const isCourtShown = court === VENUE.allCourts.value ? shownCourts.length > 0 : shownCourts.some(({ has }) => has(court));
        return isCourtShown && !hiddenSports.includes(sport);
    });
}

function setupCalendarControls() {
    [...VENUE.courtGroups.map(({ filterId }) => filterId), ...Object.keys(VENUE.sportFilters)].forEach(id => {
        document.getElementById(id).addEventListener('change', () => calendar.refetchEvents());
    });

    // Al girar el celular o achicar la ventana se cambia entre la vista de un día y la de la semana
    let currentView = getDefaultView();
    window.addEventListener('resize', () => {
        if (window.innerWidth >= 900) closeSidebar();
        if (getDefaultView() === currentView) return;
        currentView = getDefaultView();
        calendar.changeView(currentView);
    });

    const btnHours = document.getElementById('btnToggleCalendarHours');
    btnHours.addEventListener('click', () => {
        isFullDayCalendar = !isFullDayCalendar;
        calendar.setOption('slotMinTime', isFullDayCalendar ? CALENDAR_FULL_DAY : CALENDAR_AFTERNOON);
        btnHours.classList.toggle('active', isFullDayCalendar);
        document.getElementById('textToggleHours').textContent = isFullDayCalendar
            ? 'Ver solo tarde y noche (desde las 2:00 PM)'
            : 'Ver todo el día (desde las 6:00 AM)';
        document.getElementById('iconToggleHours').setAttribute('data-lucide', isFullDayCalendar ? 'moon' : 'sun-dim');
        lucide.createIcons();
    });

    // Al tocar el encabezado de un día, sus reservas se muestran debajo del calendario
    document.addEventListener('click', event => {
        const header = event.target.closest('.fc-col-header-cell[data-date]');
        if (!header) return;
        const date = header.getAttribute('data-date');
        calendar.gotoDate(date);
        updateDailySummary();
        highlightSelectedDay(date);
    });
}

// ------------------------------------------
// Tarjetas de arriba: reservas y horas de hoy
// ------------------------------------------
function updateStats() {
    const today = getCurrentBusinessDate();
    const bookings = allEvents.filter(booking => booking.sport !== 'Bloqueo' && getBusinessDate(booking.date, booking.start_time) === today);
    document.getElementById('statTodayReservations').textContent = bookings.length;
    VENUE.courtGroups.forEach(({ cardId, has }) => {
        const minutes = bookings
            .filter(booking => has(booking.court))
            .reduce((total, booking) => total + getDurationInMinutes(booking.start_time, booking.end_time), 0);
        document.getElementById(cardId).textContent = `${(minutes / 60).toFixed(1)} h`;
    });
}

// ------------------------------------------
// Resumen del día elegido en el calendario
// ------------------------------------------
function updateDailySummary() {
    if (!calendar) return;
    const date = calendar.getDate();
    const dateStr = getLocalDateString(date);
    const label = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('summaryDateLabel').textContent = label.charAt(0).toUpperCase() + label.slice(1);
    updateAvailabilityGrid();

    const bookings = allEvents
        .filter(booking => getBusinessDate(booking.date, booking.start_time) === dateStr)
        .sort((a, b) => new Date(`${a.date}T${a.start_time}`) - new Date(`${b.date}T${b.start_time}`));
    document.getElementById('dailySummaryList').innerHTML = bookings.map(renderSummaryCard).join('') ||
        '<p class="no-activity" style="width: 100%;">No hay reservas programadas para este día.</p>';
    lucide.createIcons();
}

function renderSummaryCard(booking) {
    const time = `${formatTimeHHMM(booking.start_time)} - ${formatTimeHHMM(booking.end_time)}`;
    const court = booking.court === VENUE.allCourts.value ? VENUE.allCourts.label : VENUE.courtLabel(booking.court);
    if (booking.sport === 'Bloqueo') {
        return `
                <div class="summary-item-card event-sport-bloqueo" onclick="openEditFromSummary('${booking.id}')" style="cursor: pointer; border-left: 5px solid #ef4444 !important;">
                    <div class="summary-item-header">
                        <span class="summary-item-time" style="color: #e5e7eb;">${time}</span>
                        <span class="summary-item-court court-badge-bloqueo" style="background: #ef4444; color: white; padding: 2px 6px; border-radius: 4px; font-size: 11px;">Bloqueo: ${court}</span>
                    </div>
                    <div class="summary-item-client" style="color: #ffffff; font-weight: bold;">${escapeHTML(booking.name)}</div>
                    <div class="summary-item-details" style="color: #d1d5db;">
                        <span class="summary-detail-tag" style="color: #e5e7eb;"><i data-lucide="user"></i> ${escapeHTML(booking.notes || 'Sin detalle')}</span>
                    </div>
                </div>
            `;
    }

    const style = VENUE.courtStyle(booking.court);
    const extras = [
        isYes(booking.pelota) && `<span class="summary-detail-tag" style="color:#34d399;">${getSportEmoji(booking.sport)} Pelota</span>`,
        isYes(booking.chaleco) && `<span class="summary-detail-tag" style="color:#34d399;">🎽 Chaleco</span>`,
        isPromoReservation(booking) && `<span class="summary-detail-tag" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); font-weight: 600;"><i data-lucide="tag"></i> Promo 1h Gratis</span>`
    ].filter(Boolean).join('');
    return `
                <div class="summary-item-card card-${style}" onclick="openEditFromSummary('${booking.id}')" style="cursor: pointer;">
                    <div class="summary-item-header">
                        <span class="summary-item-time">${time}</span>
                        <span class="summary-item-court court-badge-${style}">${court}</span>
                    </div>
                    <div class="summary-item-client">${escapeHTML(booking.name)}</div>
                    ${extras && `<div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: -4px; margin-bottom: 2px;">${extras}</div>`}
                    <div class="summary-item-details" style="flex-direction: column; align-items: flex-start; gap: 8px;">
                        <div style="display: flex; flex-wrap: wrap; gap: 12px;">
                            <span class="summary-detail-tag">DNI: ${escapeHTML(booking.dni || '-')}</span>
                            <span class="summary-detail-tag"><i data-lucide="user"></i> ${escapeHTML(booking.notes || 'Sin asesor')}</span>
                        </div>
                        <div style="display: flex; flex-wrap: wrap; gap: 12px;">
                            <span class="summary-detail-tag"><i data-lucide="share-2"></i> ${escapeHTML(booking.medio || 'Otro')}</span>
                            <span class="summary-detail-tag"><i data-lucide="wallet"></i> ${escapeHTML(getCleanPaymentType(booking.tipo_pago))}</span>
                        </div>
                    </div>
                </div>
            `;
}

function openEditFromSummary(id) {
    const booking = allEvents.find(item => item.id === id);
    if (booking) openBookingModal(booking);
}

// ------------------------------------------
// Pestañas del día: reservas y cuadro de horarios
// ------------------------------------------
let availabilityTimeFilter = 'pico'; // 'pico' (desde la 1:00 p. m.) o 'all' (todo el día)

function setupAvailabilityTabs() {
    const tabs = [
        { button: document.getElementById('btnTabReservations'), content: document.getElementById('tabReservationsContent') },
        { button: document.getElementById('btnTabAvailability'), content: document.getElementById('tabAvailabilityContent') }
    ];
    tabs.forEach(selected => selected.button.addEventListener('click', () => {
        tabs.forEach(tab => {
            tab.button.classList.toggle('active', tab === selected);
            tab.content.style.display = tab === selected ? 'block' : 'none';
        });
        updateAvailabilityGrid();
    }));

    const hourButtons = { pico: document.getElementById('btnHoursPico'), all: document.getElementById('btnHoursAll') };
    Object.keys(hourButtons).forEach(filter => hourButtons[filter].addEventListener('click', () => {
        availabilityTimeFilter = filter;
        Object.keys(hourButtons).forEach(key => hourButtons[key].classList.toggle('active', key === filter));
        updateAvailabilityGrid();
    }));
}

// Reservas cercanas a un día, con su inicio y su fin ya calculados: así no se revisan las de todo el año
function getBookingsNear(dateStr) {
    const from = addDays(dateStr, -2);
    const to = addDays(dateStr, 2);
    return allEvents.filter(booking => booking.date >= from && booking.date <= to).map(withDates);
}

function withDates(booking) {
    return { booking, ...getStartAndEndDates(booking.date, booking.start_time, booking.end_time) };
}

// De esas reservas, las que ocupan algo de un horario
function getActiveBookings(records, start, end) {
    return records.filter(record => overlaps(start, end, record.start, record.end)).map(({ booking }) => booking);
}

// Una fila por cada media hora y una columna por cancha. Cada sede arma sus columnas en getGridColumns.
function updateAvailabilityGrid() {
    if (!calendar || document.getElementById('tabAvailabilityContent').style.display === 'none') return;
    const date = getLocalDateString(calendar.getDate());
    const columns = getGridColumns(getBookingsNear(date));
    document.getElementById('availabilityTableBody').innerHTML = getGridSlots(date).map(slot => `<tr>
        <td style="padding: 10px 16px; font-weight: 600; color: var(--text-primary); border-bottom: 1px solid rgba(255, 255, 255, 0.04);">${formatTimeHHMM(slot.startTime)} - ${formatTimeHHMM(slot.endTime)}</td>
        ${columns.map(renderCell => `<td style="${VENUE.gridCellStyle} border-bottom: 1px solid rgba(255, 255, 255, 0.04);">${renderCell(slot)}</td>`).join('')}
    </tr>`).join('');
    lucide.createIcons();
}

// Medias horas del día, hasta la 1:00 a. m. del siguiente
function getGridSlots(dateStr) {
    const slots = [];
    for (let minutes = availabilityTimeFilter === 'pico' ? 13 * 60 : 6 * 60; minutes < 25 * 60; minutes += 30) {
        const date = minutes < 1440 ? dateStr : addDays(dateStr, 1);
        const startTime = formatMinutes(minutes % 1440);
        const endTime = formatMinutes((minutes + 30) % 1440);
        slots.push({ date, startTime, endTime, ...getStartAndEndDates(date, startTime, endTime) });
    }
    return slots;
}

// Reserva o bloqueo que ocupa un casillero. courtName: para las columnas que juntan varias canchas.
function renderGridBadge(booking, { courtName = '', extraClass = '', isStacked = false } = {}) {
    const isBlock = booking.sport === 'Bloqueo';
    const name = escapeHTML(isBlock ? getBlockReason(booking.name) || 'Bloqueado' : booking.name);
    const title = isBlock
        ? `🔒 Bloqueo: ${name}${courtName && ` (${booking.court})`}`
        : `Reservado: ${name}${courtName && ` - ${booking.court}`} (${escapeHTML(booking.sport)})`;
    const className = isBlock ? 'availability-blocked-badge' : `availability-booked-badge court-${VENUE.courtStyle(booking.court)}${extraClass}`;
    const style = isStacked ? ' style="margin-bottom: 4px; display: block;"' : '';
    return `<span class="${className}" onclick="openEditFromSummary('${booking.id}')" title="${title}"${style}>${isBlock ? '🔒' : getSportEmoji(booking.sport)} ${courtName && `${courtName}: `}${name}</span>`;
}

// Botón de un casillero con espacio. handler: función que abre la reserva con esa cancha.
function renderGridButton(slot, court, { sport = '', label = 'Reservar', free = 1, attributes = '', handler = 'openBookingFromGrid' } = {}) {
    const args = [slot.date, slot.startTime, slot.endTime, court, sport].filter(Boolean).map(value => `'${value}'`).join(', ');
    return `<button type="button" class="availability-slot-btn" data-free="${free}"${attributes} onclick="${handler}(${args})">
                    <i data-lucide="plus" style="width: 11px; height: 11px;"></i> ${label}
                </button>`;
}

function openBookingFromGrid(date, start_time, end_time, court, sport) {
    openBookingModal(null, { date, start_time, end_time, court, sport });
}

// ------------------------------------------
// Consulta rápida de disponibilidad
// ------------------------------------------
const checkerDateInput = document.getElementById('checkCourtDate');
const checkerStartTimeInput = createTimeInput(CHECKER_TIME, 'start');
const checkerEndTimeInput = createTimeInput(CHECKER_TIME, 'end');

function initCourtAvailabilityChecker() {
    // Empieza en la tarde aunque la página se abra en la mañana
    checkerDateInput.value = getLocalDateString(new Date());
    setAmOptions(CHECKER_TIME, false);
    checkerStartTimeInput.value = '14:00';
    checkerEndTimeInput.value = '15:00';

    setupCheckerTimeGroup('groupCourtStartTime', CHECKER_TIME.start);
    setupCheckerTimeGroup('groupCourtEndTime', CHECKER_TIME.end);
    setupAmCheckbox(CHECKER_TIME, updateCourtAvailabilityChecker);
    CHECKER_TIME.start.forEach(id => document.getElementById(id).addEventListener('change', () => {
        if (checkerStartTimeInput.value) checkerEndTimeInput.value = oneHourLater(checkerStartTimeInput.value);
        updateCourtAvailabilityChecker();
    }));
    [...CHECKER_TIME.end, 'checkCourtDate', 'checkCourtSport'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.addEventListener('change', updateCourtAvailabilityChecker);
    });

    const quickDates = {
        btnCourtQuickToday: () => 0,
        btnCourtQuickTomorrow: () => 1,
        btnCourtQuickWeekend: today => 6 - today.getDay() || 7 // El próximo sábado
    };
    Object.entries(quickDates).forEach(([id, getDays]) => document.getElementById(id).addEventListener('click', () => {
        const today = new Date();
        checkerDateInput.value = addDays(getLocalDateString(today), getDays(today));
        updateCourtAvailabilityChecker();
    }));

    updateCourtAvailabilityChecker();
}

// Los campos de hora se escriben de corrido: al completar uno se pasa al siguiente
function setupCheckerTimeGroup(groupId, [hourId, minuteId, ampmId]) {
    const hour = document.getElementById(hourId);
    const minute = document.getElementById(minuteId);
    const ampm = document.getElementById(ampmId);
    document.getElementById(groupId).addEventListener('click', event => {
        if (event.target === minute || event.target === ampm) return;
        hour.focus();
        hour.select();
    });

    const setupNumber = (input, max, next, previous) => {
        input.addEventListener('focus', () => input.select());
        input.addEventListener('click', event => {
            event.stopPropagation();
            input.select();
        });
        input.addEventListener('input', () => {
            input.value = input.value.replace(/[^0-9]/g, '');
            if (Number(input.value) > max) input.value = String(max);
            if (input.value.length === 2) {
                next.focus();
                if (next.select) next.select();
            }
            updateCourtAvailabilityChecker();
        });
        input.addEventListener('keydown', event => {
            if (event.key !== 'Backspace' || input.value !== '' || !previous) return;
            previous.focus();
            previous.select();
        });
        input.addEventListener('blur', () => {
            if (input.value.length === 1) input.value = `0${input.value}`;
        });
    };
    setupNumber(hour, 12, minute, null);
    setupNumber(minute, 59, ampm, hour);
}

// Muestra si cada cancha está libre en el horario elegido. Cada sede arma sus tarjetas en renderCheckerCourts.
function updateCourtAvailabilityChecker() {
    const results = document.getElementById('checkerCourtResultsGrid');
    const sportSelect = document.getElementById('checkCourtSport');
    const date = checkerDateInput.value;
    const startTime = checkerStartTimeInput.value;
    const endTime = checkerEndTimeInput.value;

    if (!date || !startTime || !endTime) {
        results.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 14px; background: rgba(255,255,255,0.02); border: 1px dashed rgba(255,255,255,0.1); border-radius: var(--radius-sm);"><i data-lucide="clock" style="width: 18px; height: 18px; vertical-align: middle; margin-right: 6px; color: var(--primary);"></i> Ingrese la fecha, hora de inicio y salida para ver la disponibilidad en vivo.</div>';
        lucide.createIcons();
        return;
    }
    const timeError = getBookingTimeError(date, startTime, endTime);
    if (timeError) {
        results.innerHTML = `<div class="checker-time-error" style="grid-column: 1/-1; text-align: center; padding: 14px; color: #f87171;">${escapeHTML(timeError)}</div>`;
        return;
    }
    results.innerHTML = renderCheckerCourts({
        date, startTime, endTime,
        sport: (sportSelect && sportSelect.value) || 'Fútbol',
        ...getStartAndEndDates(date, startTime, endTime),
        records: getBookingsNear(date)
    });
    lucide.createIcons();
}

function formatCheckerTime(startTime, endTime) {
    return `${formatTimeHHMM(startTime)} - ${formatTimeHHMM(endTime)}`.toUpperCase();
}

// court: { id, name }. note: aviso adicional de la sede.
function renderFreeCourt(court, { date, startTime, endTime }, { sport, badge = 'Libre', note = '' }) {
    const hours = getDurationInMinutes(startTime, endTime) / 60;
    const { total } = calculateBookingIncome({ date, startTime, endTime, court: court.id, sport });
    return `
            <div class="checker-court-card available" onclick="quickBookCourtFromChecker('${court.id}', '${date}', '${startTime}', '${endTime}', '${sport}')" title="Clic para reservar ${court.name}">
                <div class="checker-card-header">
                    <div class="checker-card-name">
                        <span class="court-dot dot-${VENUE.courtStyle(court.id)}"></span>
                        <span>${court.name}</span>
                    </div>
                    <span class="checker-status-badge free"><i data-lucide="check-circle-2"></i> ${badge}</span>
                </div>
                <div class="checker-card-body">
                    <div class="checker-price-row">
                        <span class="checker-price-label">Tarifa estimada:</span>
                        <span class="checker-price-value">S/. ${total.toFixed(2)}</span>
                    </div>
                    <div class="checker-time-info">
                        <i data-lucide="clock" style="width: 12px; height: 12px; color: var(--primary);"></i>
                        ${formatCheckerTime(startTime, endTime)} (${Number(hours.toFixed(1))}h)
                    </div>${note && `
                    <div class="checker-time-info" style="color: #fbbf24;">${note}</div>`}
                </div>
                <div class="checker-card-action">
                    <button type="button" class="btn-book"><i data-lucide="plus"></i> Reservar</button>
                </div>
            </div>`;
}

function renderBusyCourt(court, booking, { note = '', noteColor = '#fbbf24' } = {}) {
    const name = escapeHTML(getBlockReason(booking.name) || 'Ocupado');
    return `
            <div class="checker-court-card occupied" onclick="openEditFromSummary('${booking.id}')" title="Ocupado por ${name} - Clic para ver detalles">
                <div class="checker-card-header">
                    <div class="checker-card-name">
                        <span class="court-dot dot-${VENUE.courtStyle(court.id)}"></span>
                        <span>${court.name}</span>
                    </div>
                    <span class="checker-status-badge busy">${booking.sport === 'Bloqueo' ? '<i data-lucide="lock"></i> Bloqueo' : '<i data-lucide="x-circle"></i> Ocupado'}</span>
                </div>
                <div class="checker-card-body">
                    <div class="checker-occupied-info">
                        <strong>${name}</strong>
                    </div>
                    <div class="checker-time-info" style="color: #f87171;">
                        <i data-lucide="calendar" style="width: 12px; height: 12px;"></i>
                        ${formatCheckerTime(booking.start_time, booking.end_time)}
                        <span style="font-size: 10px; background: rgba(239, 68, 68, 0.2); padding: 1px 5px; border-radius: 4px; margin-left: 4px;">${escapeHTML(booking.sport || 'Fútbol')}</span>
                    </div>${note && `
                    <div class="checker-time-info" style="color: ${noteColor};">${note}</div>`}
                </div>
                <div class="checker-card-action">
                    <span class="checker-view-link">Ver reserva &rarr;</span>
                </div>
            </div>`;
}

function quickBookCourtFromChecker(court, date, start_time, end_time, sport) {
    openBookingModal(null, { court, date, start_time, end_time, sport });
    setTimeout(() => bookingNameInput.focus(), 150);
}
