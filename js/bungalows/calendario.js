// =======================================================
// BUNGALOWS: calendario, pestañas de bungalow y consulta de disponibilidad
// =======================================================
let shownBungalow = null;             // Pestaña elegida: 1 a 6, o null para ver todos
let activeDate = getLocalDateString(); // Último día que se tocó, o el del mes que se está viendo

function setupCalendarControls() {
    const tabs = document.querySelectorAll('.bungalow-tab');
    tabs.forEach(tab => tab.addEventListener('click', () => {
        tabs.forEach(other => other.classList.toggle('active', other === tab));
        shownBungalow = Number(tab.dataset.bungalow) || null;
        byId('mainPageTitle').textContent = `Calendario - ${shownBungalow ? `Bungalow ${shownBungalow}` : 'Todos los Bungalows'}`;
        calendar.refetchEvents();
    }));
    setupTouchScroll();
}

function initCalendar() {
    calendar = new FullCalendar.Calendar(byId('calendar'), {
        initialView: 'dayGridMonth',
        locale: 'es',
        firstDay: 1,
        headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth' },
        buttonText: { today: 'Hoy', month: 'Mes' },
        selectable: true,
        events: ({ startStr, endStr }, onSuccess) => onSuccess(getCalendarEvents(startStr.slice(0, 10), endStr.slice(0, 10))),
        eventContent: ({ event }) => ({ html: getEventHTML(event.extendedProps.row) }),
        datesSet: ({ view }) => { activeDate = getLocalDateString(view.calendar.getDate()); },
        // Al marcar varios días, la salida es el último: la reserva queda pintada en los mismos días
        select: ({ startStr, end }) => {
            const lastDay = addDays(getLocalDateString(end), -1);
            activeDate = startStr;
            openBookingModal(lastDay > startStr ? { checkIn: startStr, checkOut: lastDay } : { checkIn: startStr });
        },
        eventClick: ({ event }) => openSavedBooking(event.id)
    });
    calendar.render();
}

// Reservas y bloqueos que se ven entre dos fechas ("to" no se incluye), según la pestaña y el asesor elegidos
function getCalendarEvents(from, to) {
    const advisor = byId('filterAsesor').value;
    const isShown = row => {
        const name = (row.asesor_registro || '').trim();
        const isFromAdvisor = advisor === 'TODOS' || (advisor === 'SIN_ASESOR' ? ['', 'Sin Asesor'].includes(name) : name === advisor);
        return isFromAdvisor && (!shownBungalow || row.bungalow_numero === shownBungalow) &&
            row.fecha_ingreso < to && row.fecha_salida >= from;
    };
    return bookings.filter(isShown).map(row => {
        const { icon, className } = getShift(row.horario);
        const name = `B${row.bungalow_numero}: ${isBlocked(row) ? getBlockReason(row) : row.nombre_cliente}`;
        return {
            id: row.id,
            title: `${isBlocked(row) ? '🔒' : icon} ${name}`, // No se ve, pero ordena las reservas de un mismo día
            start: row.fecha_ingreso,
            end: addDays(row.fecha_salida, 1), // El calendario no pinta el día en que termina
            allDay: true,
            className: isBlocked(row) ? 'event-bungalow-blocked' : `event-bungalow-${row.bungalow_numero} ${className}`,
            extendedProps: { row }
        };
    });
}

function getEventHTML(row) {
    if (isBlocked(row)) {
        return `<div class="fc-event-custom-card multi-line">
            <div class="fc-event-line-1">🔒 <strong>B${row.bungalow_numero} BLOQUEADO</strong></div>
            <div class="fc-event-line-2">${escapeHTML(getBlockReason(row) || 'Bloqueado')}</div>
            ${row.bloqueo_inicio ? `<div class="fc-event-line-3">🕒 ${formatRowRange(row)}</div>` : ''}
        </div>`;
    }
    const icons = [getShift(row.horario).icon, getServiceIcons(getRowNotes(row))].filter(Boolean).join(' ');
    const { start, end } = getScheduleHours(row.horario, getRowExtraHours(row));
    const name = escapeHTML(row.nombre_cliente);
    // En la pestaña de un bungalow hay espacio para todos los datos; con todos juntos, van en una línea
    return shownBungalow
        ? `<div class="fc-event-custom-card multi-line">
            <div class="fc-event-line-1">${icons} <strong>${name}</strong></div>
            <div class="fc-event-line-2">${escapeHTML(row.horario)}</div>
            <div class="fc-event-line-3">🕒 ${start} a ${end}</div>
        </div>`
        : `<div class="fc-event-custom-card compact">
            <div class="fc-event-line-compact"><strong>${icons} B${row.bungalow_numero}:</strong> ${name} (${start} - ${end})</div>
        </div>`;
}

// El calendario se queda con los toques: un deslizamiento horizontal se atiende antes, para poder moverlo en el celular
function setupTouchScroll() {
    const wrapper = document.querySelector('.calendar-scroll-wrapper');
    let start = null;
    let isHorizontal = null; // null: todavía no se sabe hacia dónde va
    wrapper.addEventListener('touchstart', ({ touches: [touch] }) => {
        start = { x: touch.clientX, y: touch.clientY, scroll: wrapper.scrollLeft };
        isHorizontal = null;
    }, { passive: true, capture: true });
    wrapper.addEventListener('touchmove', event => {
        const [x, y] = [event.touches[0].clientX - start.x, event.touches[0].clientY - start.y];
        if (isHorizontal === null && (Math.abs(x) > 6 || Math.abs(y) > 6)) isHorizontal = Math.abs(x) > Math.abs(y);
        if (!isHorizontal) return;
        event.preventDefault();
        event.stopPropagation();
        wrapper.scrollLeft = start.scroll - x;
    }, { passive: false, capture: true });
}

// ------------------------------------------
// Consulta de disponibilidad por fecha y turno
// ------------------------------------------
function setupAvailabilityChecker() {
    byId('checkDateIn').addEventListener('change', () => checkAvailability());
    byId('checkHorario').addEventListener('change', () => checkAvailability());
    byId('checkDateOut').addEventListener('change', updateAvailabilityChecker);
    const checkNights = (date, nights) => {
        byId('checkDateIn').value = date;
        byId('checkHorario').value = 'Día y Noche';
        checkAvailability(nights);
    };
    onClick({
        btnQuickToday: () => checkNights(getLocalDateString(), 1),
        btnQuickTomorrow: () => checkNights(addDays(getLocalDateString(), 1), 1),
        // Del próximo sábado al lunes
        btnQuickWeekend: () => checkNights(addDays(getLocalDateString(), 6 - new Date().getDay() || 7), 2)
    });
    checkNights(getLocalDateString(), 1);
}

// Pone la fecha de salida según el turno y muestra qué bungalows están libres
function checkAvailability(nights = 1) {
    const checkIn = byId('checkDateIn').value;
    const isFullDay = byId('checkHorario').value === 'Full Day';
    if (checkIn) byId('checkDateOut').value = addDays(checkIn, isFullDay ? 0 : nights);
    byId('checkDateOut').disabled = isFullDay;
    updateAvailabilityChecker();
}

function updateAvailabilityChecker() {
    const [checkIn, checkOut, horario] = ['checkDateIn', 'checkDateOut', 'checkHorario'].map(id => byId(id).value);
    const showMessage = (message, style) => {
        byId('checkerResultsGrid').innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 10px; ${style}">${message}</div>`;
    };
    if (!checkIn || !checkOut) {
        showMessage('Seleccione una fecha válida', 'color: var(--text-muted);');
        return;
    }
    const dateError = getBookingDateError(checkIn, checkOut, horario);
    if (dateError) {
        showMessage(dateError, 'color: #ef4444; font-weight: bold;');
        return;
    }

    const price = formatMoney(calculateBasePrice(checkIn, checkOut, horario));
    const interval = getBookingInterval(checkIn, checkOut, horario);
    byId('checkerResultsGrid').innerHTML = BUNGALOWS.map(bungalow => {
        const row = findCollision(bungalow, interval);
        const card = row ? getBusyCard(row) : {
            className: 'available',
            action: `openBookingModal({ checkIn: '${checkIn}', checkOut: '${checkOut}', horario: '${horario}', bungalow: ${bungalow} })`,
            title: `Clic para reservar Bungalow ${bungalow}`,
            badge: '<span class="checker-status-badge free">Libre</span>',
            body: `<strong>Tarifa base:</strong><br>${price}`,
            button: '<button type="button" class="btn-book"><i data-lucide="plus"></i> Reservar</button>'
        };
        return `
            <div class="checker-bungalow-card ${card.className}" onclick="${card.action}" title="${card.title}">
                <div class="checker-card-header">
                    <div class="checker-card-name">
                        <span class="tab-color-dot color-b${bungalow}"></span>
                        <span>B${bungalow}</span>
                    </div>
                    ${card.badge}
                </div>
                <div class="checker-card-body">
                    ${card.body}
                </div>
                <div class="checker-card-action">
                    ${card.button}
                </div>
            </div>`;
    }).join('');
    lucide.createIcons();
}

// Tarjeta de un bungalow que ya tiene una reserva o un bloqueo en esas fechas
function getBusyCard(row) {
    const name = escapeHTML(getBlockReason(row) || 'Ocupado');
    return {
        className: 'occupied',
        action: `openSavedBooking('${row.id}')`,
        title: `Ocupado por ${name} - Clic para ver detalles`,
        badge: `<span class="checker-status-badge busy">${isBlocked(row) ? 'Bloqueo' : 'Ocupado'}</span>`,
        body: `<strong>${name}</strong><br>
                    <small style="color: var(--text-muted); font-size: 10px;">${escapeHTML(row.horario)}</small>`,
        button: '<span style="font-size: 10px; color: var(--text-secondary); font-weight: 600;">Ver reserva &rarr;</span>'
    };
}

// ------------------------------------------
// Sugerencia de girar el celular. Si se cierra, no vuelve a salir hasta abrir la página otra vez.
// ------------------------------------------
const ORIENTATION_ALERT_KEY = 'canchapro_mobile_orient_dismissed_session';

function setupOrientationAlert() {
    const box = byId('mobileOrientationAlert');
    const update = () => {
        const isUpright = window.innerWidth <= 850 && window.innerHeight >= window.innerWidth;
        const isClosed = sessionStorage.getItem(ORIENTATION_ALERT_KEY) === 'true';
        box.style.display = isUpright && !isClosed ? 'flex' : 'none';
    };
    update();
    window.addEventListener('resize', update);
    byId('btnCloseMobileAlert').addEventListener('click', () => {
        sessionStorage.setItem(ORIENTATION_ALERT_KEY, 'true');
        Object.assign(box.style, { transition: 'opacity 0.25s ease, transform 0.25s ease', opacity: '0', transform: 'translateY(-6px)' });
        setTimeout(update, 250);
    });
}
