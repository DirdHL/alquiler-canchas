// =======================================================
// POLIDEPORTIVO (polideportivo.html): canchas, tarifas y reglas propias de esta sede
// Lo demás está en los archivos que comparten las tres sedes (ver base.js).
// =======================================================

// Las reservas antiguas se guardaron solo con el tipo de cancha ("Cancha Grande"); las nuevas indican su número.
const polideportivoCourtCategories = {
    'Cancha Grande': ['Cancha Grande 1', 'Cancha Grande 2', 'Cancha Grande 3'],
    'Cancha Pequeña': ['Cancha Pequeña 1', 'Cancha Pequeña 2', 'Cancha Pequeña 3', 'Cancha Pequeña 4'],
    'Cancha de Vóley': ['Cancha de Vóley 1', 'Cancha de Vóley 2', 'Cancha de Vóley 3', 'Cancha de Vóley 4']
};
const POLI_CATEGORIES = Object.keys(polideportivoCourtCategories);

const HISTORY = { tag: '[Polideportivo]', key: 'canchapro_historial_poli', formatTime: formatTimeAgo };

const VENUE = {
    placeName: 'El polideportivo',
    cloudName: 'la nube del Polideportivo',
    cloudSuffix: '_poli', // Las llaves del link y la clave de Supabase terminan así: puede usar otra base de datos
    localKeys: ['canchapro_reservas_poli'],

    courts: ['Todas', ...POLI_CATEGORIES, ...Object.values(polideportivoCourtCategories).flat()],
    allCourts: { value: 'Todas', label: 'Todas las Canchas' }, // Solo para bloqueos
    defaultCourt: 'Cancha Grande 1',
    courtLabel: court => court,
    courtStyle: court => court.includes('Pequeña') ? 'pequena' : court.includes('Vóley') ? 'voley' : 'grande',
    // Grupos para las tarjetas de hoy, las casillas del menú y las estadísticas
    courtGroups: [
        { name: 'Cancha Grande', cardId: 'statFutbolGrande', filterId: 'filterCanchaGrande', has: court => court.includes('Grande') },
        { name: 'Cancha Pequeña', cardId: 'statFutbolChico', filterId: 'filterCanchaPequena', has: court => court.includes('Pequeña') },
        { name: 'Cancha de Vóley', cardId: 'statVoley', filterId: 'filterCanchaVoley', has: court => court.includes('Vóley') }
    ],
    sportFilters: { filterFutbol: 'Fútbol', filterVoley: 'Vóley' },
    sportFromCourt: true,     // Cada cancha es de un solo deporte
    allowShortBookings: true, // Al tocar un horario se propone exactamente ese, aunque sea de media hora
    capacity: { courts: 11, hoursPerDay: 19 },
    eventDetail: booking => booking.court,
    gridCellStyle: 'padding: 6px 8px; vertical-align: top;',

    // Tarifas por hora, y precio de la pelota y los chalecos
    rateKey: name => `canchapro_rate_${name}_poli`,
    rates: { grande: 30, pequena: 30, voley: 30, pelota: 5, chaleco: 5 },
    rateSections: [{
        fields: {
            grande: 'Hora Cancha Grande', pequena: 'Hora Cancha Pequeña', voley: 'Hora Cancha de Vóley',
            pelota: 'Alquiler de Pelota', chaleco: 'Alquiler de Chalecos'
        }
    }],

    whatsapp: {
        title: 'POLIDEPORTIVO',
        courtLabel: 'Cancha',
        courtName: court => ['Cancha Grande', 'Cancha Pequeña'].includes(court) ? `${court} de Fútbol` : court,
        showSport: false
    },
    excel: {
        title: 'REPORTE GENERAL DE RESERVAS Y ESTADÍSTICAS - POLIDEPORTIVO',
        courtHeader: 'Cancha',
        fileName: 'Reporte_Reservas_Polideportivo.xlsx'
    },

    // El deporte depende de la cancha y no se puede cambiar
    applyFormRules(field) {
        if (field !== 'court') return;
        bookingSportInput.value = getCourtSport(bookingCourtInput.value);
        bookingSportInput.disabled = true;
    },
    // Una reserva antigua sin número de cancha necesita su propia opción en la lista
    prepareForm(booking) {
        bookingCourtInput.querySelectorAll('option[data-legacy-court]').forEach(option => option.remove());
        if (booking && POLI_CATEGORIES.includes(booking.court)) {
            addOption(bookingCourtInput, booking.court, `${booking.court} (reserva anterior)`).dataset.legacyCourt = 'true';
        }
    }
};

// Con la promoción, la primera hora es gratis
function calculateBookingIncome({ court, startTime, endTime, sport, pelota, chaleco, isPromo = false }) {
    if (sport === 'Bloqueo') return NO_INCOME;
    const hours = getBookingHours(startTime, endTime);
    const rate = getRate(VENUE.courtStyle(String(court || '')));
    const freeHours = isPromo ? Math.min(hours, 1) : 0;
    return createIncome(hours, (hours - freeHours) * rate, { pelota, chaleco, isPromo, promoDiscount: freeHours * rate });
}

// ------------------------------------------
// Qué cancha ocupa cada reserva
// ------------------------------------------
// Canchas que puede ocupar una reserva: la suya, o todas las de su tipo si no tiene número
function getPolideportivoCourtOptions(court) {
    const allCourts = Object.values(polideportivoCourtCategories).flat();
    if (court === 'Todas') return allCourts;
    if (POLI_CATEGORIES.includes(court)) return polideportivoCourtCategories[court];
    return allCourts.includes(court) ? [court] : [];
}

// Elige una cancha para cada reserva antigua sin número, entre las que se cruzan con ella (component).
// Recorre los inicios y los fines en orden guardando cada reparto posible: con 4 canchas por tipo son pocos.
function assignPolideportivoCourtComponent(component, courts) {
    const points = [];
    component.forEach((record, index) => {
        points.push({ time: record.start.getTime(), isStart: true, record, index });
        points.push({ time: record.end.getTime(), isStart: false, record, index });
    });
    points.sort((a, b) => a.time - b.time || Number(a.isStart) - Number(b.isStart) || a.index - b.index);
    let states = [{ occupied: courts.map(() => null), path: null }];
    for (const point of points) {
        const next = new Map();
        const saveState = state => {
            const key = state.occupied.map(index => index === null ? '-' : index).join(',');
            if (!next.has(key)) next.set(key, state);
        };
        for (const state of states) {
            if (!point.isStart) {
                saveState({ occupied: state.occupied.map(index => index === point.index ? null : index), path: state.path });
                continue;
            }
            if (POLI_CATEGORIES.includes(point.record.event.court)) {
                courts.forEach((court, index) => {
                    if (state.occupied[index] !== null) return;
                    const occupied = state.occupied.slice();
                    occupied[index] = point.index;
                    saveState({ occupied, path: { previous: state.path, record: point.record, court } });
                });
            } else {
                const indexes = courts.map((court, index) => point.record.courts.includes(court) ? index : -1).filter(index => index >= 0);
                if (indexes.some(index => state.occupied[index] !== null)) continue;
                const occupied = state.occupied.slice();
                indexes.forEach(index => { occupied[index] = point.index; });
                saveState({ occupied, path: state.path });
            }
        }
        states = Array.from(next.values());
        // Si no hay reparto posible, esas reservas siguen ocupando todas las canchas de su tipo
        if (!states.length) return;
    }
    for (let choice = states[0].path; choice; choice = choice.previous) {
        choice.record.courts = [choice.court];
    }
}

// Reservas con su inicio, su fin y las canchas que ocupa cada una
function getPolideportivoCourtAssignments(events) {
    const records = events.map(event => {
        const courts = getPolideportivoCourtOptions(event.court);
        const { start, end } = getStartAndEndDates(event.date, event.start_time, event.end_time);
        return { event, start, end, courts };
    }).filter(record => record.courts.length && Number.isFinite(record.start.getTime()) && Number.isFinite(record.end.getTime()));

    Object.entries(polideportivoCourtCategories).forEach(([category, courts]) => {
        const categoryRecords = records.filter(record => record.event.court === category || record.courts.some(court => courts.includes(court)))
            .sort((a, b) => a.start - b.start || a.end - b.end || String(a.event.id).localeCompare(String(b.event.id)));
        let component = [];
        let componentEnd = -Infinity;
        const assignComponent = () => {
            if (component.some(record => record.event.court === category)) assignPolideportivoCourtComponent(component, courts);
        };
        categoryRecords.forEach(record => {
            if (record.start.getTime() >= componentEnd) {
                assignComponent();
                component = [];
            }
            component.push(record);
            componentEnd = Math.max(componentEnd, record.end.getTime());
        });
        assignComponent();
    });
    return records;
}

// Lo mismo, con las reservas cercanas a un día
function getAssignmentsNear(dateStr, ignoreId) {
    return getPolideportivoCourtAssignments(getBookingsNear(dateStr).map(({ booking }) => booking).filter(({ id }) => id !== ignoreId));
}

// Canchas de una lista que están libres en un horario
function getFreeCourts(courts, assignments, start, end) {
    const active = assignments.filter(record => overlaps(start, end, record.start, record.end));
    return courts.filter(court => !active.some(record => record.courts.includes(court)));
}

// Motivo por el que no se puede guardar una reserva, o null si se puede
function checkOverlaps(id, court, date, startTime, endTime) {
    const timeError = getBookingTimeError(date, startTime, endTime);
    if (timeError) return timeError;
    const courts = getPolideportivoCourtOptions(court);
    if (!courts.length) return 'Selecciona una cancha válida.';
    const { start, end } = getStartAndEndDates(date, startTime, endTime);
    const free = getFreeCourts(courts, getAssignmentsNear(date, id), start, end);
    if (free.length >= (court === 'Todas' ? courts.length : 1)) return null;
    return `Conflicto de horario: La cancha "${court}" ya está ocupada o bloqueada en este horario.`;
}

// ------------------------------------------
// Consulta rápida: las canchas van en grupos que se abren y se cierran
// ------------------------------------------
const CHECKER_GROUPS = [
    { title: '⚽ Canchas Grandes de Fútbol (3 canchas)', category: 'Cancha Grande', courtName: 'Cancha Grande' },
    { title: '⚽ Canchas Pequeñas de Fútbol (4 canchas)', category: 'Cancha Pequeña', courtName: 'Cancha Pequeña' },
    { title: '🏐 Canchas de Vóley (4 canchas)', category: 'Cancha de Vóley', courtName: 'Cancha Vóley' }
];
const openCheckerGroups = new Set(['checkerGroup-0']);

function toggleCheckerGroup(groupId) {
    const isOpen = !openCheckerGroups.delete(groupId);
    if (isOpen) openCheckerGroups.add(groupId);
    document.getElementById(groupId).classList.toggle('collapsed', !isOpen);
}

function renderCheckerCourts(query) {
    const { date, start, end } = query;
    const active = getAssignmentsNear(date).filter(record => overlaps(start, end, record.start, record.end));
    return `<div class="checker-groups-container">${CHECKER_GROUPS.map(({ title, category, courtName }, index) => {
        const groupId = `checkerGroup-${index}`;
        const courts = polideportivoCourtCategories[category].map((id, position) => ({
            id,
            name: `${position + 1} ${courtName}`,
            record: active.find(record => record.courts.includes(id))
        }));
        const free = courts.filter(({ record }) => !record).length;
        return `
        <div class="checker-group-section ${openCheckerGroups.has(groupId) ? '' : 'collapsed'}" id="${groupId}">
            <div class="checker-group-header" onclick="toggleCheckerGroup('${groupId}')" title="Clic para expandir / contraer">
                <span class="checker-group-title">${title}</span>
                <div class="checker-group-header-right">
                    <span class="checker-group-count${free ? '' : ' none-free'}">${free} / ${courts.length} libres</span>
                    <i data-lucide="chevron-down" class="checker-group-chevron"></i>
                </div>
            </div>
            <div class="checker-group-body">
                <div class="checker-cards-subgrid">
                    ${courts.map(court => court.record
                        ? renderBusyCourt(court, court.record.event)
                        : renderFreeCourt(court, query, { sport: getCourtSport(court.id) })).join('')}
                </div>
            </div>
        </div>`;
    }).join('')}</div>`;
}

// ------------------------------------------
// Cuadro de horarios: una columna por tipo de cancha
// ------------------------------------------
function getGridColumns(records) {
    const assignments = getPolideportivoCourtAssignments(records.map(({ booking }) => booking));
    return VENUE.courtGroups.map(({ name: category, has }) => {
        const courtRecords = records.filter(({ booking }) => booking.court === 'Todas' || has(booking.court));
        return slot => {
            const bookings = getActiveBookings(courtRecords, slot.start, slot.end);
            const totalBlock = bookings.find(booking => booking.court === 'Todas');
            if (totalBlock) return renderTotalBlock(totalBlock);

            const badges = bookings.map(booking =>
                renderGridBadge(booking, { courtName: booking.court.replace('Cancha ', ''), isStacked: true })).join('');
            const free = getFreeCourts(polideportivoCourtCategories[category], assignments, slot.start, slot.end).length;
            return badges + (free
                ? renderGridButton(slot, category, { label: `+ Reservar (${free} Libres)`, free, handler: 'openFreeCourtFromGrid' })
                : '<div style="font-size: 10px; color: var(--danger); font-weight: 700; text-align: center; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.5px;">🔴 Completo</div>');
        };
    });
}

function renderTotalBlock(booking) {
    const text = `🔒 Bloqueo Total: ${escapeHTML(getBlockReason(booking.name) || 'Bloqueado')}`;
    return `<span class="availability-blocked-badge" onclick="openEditFromSummary('${booking.id}')" title="${text}" style="margin-bottom: 4px;">${text}</span>`;
}

// El cuadro solo indica el tipo de cancha: se reserva la primera que esté libre
function openFreeCourtFromGrid(date, startTime, endTime, category) {
    const { start, end } = getStartAndEndDates(date, startTime, endTime);
    const [court] = getFreeCourts(polideportivoCourtCategories[category], getAssignmentsNear(date), start, end);
    if (!court) {
        alert('No hay canchas libres en este horario. Actualiza la disponibilidad.');
        return;
    }
    openBookingFromGrid(date, startTime, endTime, court);
}
