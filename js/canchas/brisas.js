// =======================================================
// CANCHAS LAS BRISAS (brisas.html): canchas, tarifas y reglas propias de esta sede
// Lo demás está en los archivos que comparten las tres sedes (ver base.js).
// =======================================================

const BRISAS_COURTS = ['Cancha 1 (10 jug)', 'Cancha 2 (12 jug)', 'Cancha 3 (16 jug)', 'Cancha Vóley 1', 'Cancha Vóley 2'];
const BRISAS_ALL_COURTS = 'Brisas Ambas'; // Con este nombre se guardan los bloqueos de todas las canchas

const HISTORY = { tag: '[Canchas]', key: 'canchapro_historial_canchas', formatTime: formatTimeAgo }; // Comparte el historial con Los Pinos

const VENUE = {
    placeName: 'El local',
    cloudName: 'la nube',
    cloudSuffix: '', // Usa la misma conexión que Los Pinos
    localKeys: ['canchapro_reservas_brisas', 'canchapro_reservas_brisas_v2'],

    courts: [...BRISAS_COURTS, BRISAS_ALL_COURTS],
    allCourts: { value: BRISAS_ALL_COURTS, label: 'Todas las canchas' }, // Solo para bloqueos
    defaultCourt: BRISAS_COURTS[0],
    courtLabel: court => court,
    courtStyle: court => court.includes('Vóley') ? 'pequena' : 'grande',
    // Grupos para las tarjetas de hoy, las casillas del menú y las estadísticas
    courtGroups: [
        {
            name: 'Canchas Fútbol', cardId: 'statCanchaFutbol', filterId: 'filterCanchaFutbol',
            has: court => BRISAS_COURTS.includes(court) && !court.includes('Vóley')
        },
        {
            name: 'Canchas Vóley', cardId: 'statCanchaVoley', filterId: 'filterCanchaVoley',
            has: court => court.includes('Vóley')
        }
    ],
    sportFilters: {},
    sportHidden: true,    // Cada cancha es de un solo deporte: el campo no se muestra
    sportFromCourt: true,
    capacity: { courts: 5, hoursPerDay: 19 },
    eventDetail: booking => booking.sport,
    gridCellStyle: 'padding: 6px 12px; text-align: center;',

    // Tarifas por hora, y precio de la pelota y los chalecos
    rateKey: name => `canchapro_brisas_rate_${name}`,
    rates: {
        cancha3: 25, canchas12: 25, voley: 25, pelota: 5, chaleco: 5,
        viedom_36_cancha3: 50, viedom_36_canchas12: 40,
        viedom_612_cancha3: 60, viedom_612_canchas12: 50
    },
    rateSections: [
        {
            title: 'Tarifas Base de Las Brisas', icon: 'calendar', color: 'var(--primary)',
            note: 'Fútbol: lunes a jueves y viernes a domingo antes de las 3:00 PM. Vóley: todos los días.',
            fields: {
                cancha3: 'Hora Cancha 3 (16 jug)', canchas12: 'Hora Canchas 1 y 2', voley: 'Hora Canchas Vóley 1 y 2',
                pelota: 'Alquiler de Pelota', chaleco: 'Alquiler de Chalecos'
            }
        },
        {
            title: 'Tarifas Viernes a Domingo (3:00 PM a 6:00 PM)', icon: 'clock', color: '#f59e0b',
            note: 'Incluye pelota y chalecos sin costo adicional.',
            fields: { viedom_36_cancha3: 'Cancha 3 (16 jug)', viedom_36_canchas12: 'Canchas 1 y 2' }
        },
        {
            title: 'Tarifas Viernes a Domingo (6:00 PM hasta el cierre)', icon: 'moon', color: '#ec4899',
            note: 'Incluye pelota y chalecos sin costo adicional.',
            fields: { viedom_612_cancha3: 'Cancha 3 (16 jug)', viedom_612_canchas12: 'Canchas 1 y 2' }
        }
    ],

    whatsapp: {
        title: 'LAS BRISAS',
        courtLabel: 'Cancha',
        courtName: court => court.replace('Vóley ', ''),
        showSport: true
    },
    excel: {
        title: 'REPORTE GENERAL DE RESERVAS Y ESTADÍSTICAS - CANCHAS',
        courtHeader: 'Cancha / Tamaño',
        fileName: 'Reporte_Reservas_Canchas.xlsx',
        // Si no se indican, el reporte usa los grupos de arriba
        courts: BRISAS_COURTS.map(name => ({ name, has: court => court === name }))
    },

    // El deporte depende de la cancha. En una reserva nueva se marcan solos la pelota y los chalecos que ya están incluidos.
    applyFormRules(field) {
        if (field === 'sport') return;
        const court = bookingCourtInput.value;
        const sport = getCourtSport(court);
        bookingSportInput.value = sport;
        if (bookingIdInput.value) return;
        const { equipmentIncluded } = calculateBookingIncome({
            date: bookingDateInput.value,
            startTime: bookingStartTimeInput.value,
            endTime: bookingEndTimeInput.value,
            court,
            sport
        });
        setToggleValue('pelota', sport === 'Vóley' || equipmentIncluded);
        setToggleValue('chaleco', sport === 'Fútbol' && equipmentIncluded);
    }
};

// El vóley cuesta lo mismo todos los días e incluye pelota y chalecos
function calculateBookingIncome(params) {
    const { startTime, endTime, sport } = params;
    const court = String(params.court || '');
    if (sport === 'Bloqueo') return NO_INCOME;
    if (sport === 'Vóley' || court.includes('Vóley')) {
        const hours = getBookingHours(startTime, endTime);
        return hours ? createIncome(hours, hours * getRate('voley'), { equipmentIncluded: true }) : NO_INCOME;
    }
    return calculateFootballIncome(params, court.includes('Cancha 3') ? 'cancha3' : 'canchas12');
}

// Primera reserva o bloqueo que ocupa una cancha en un horario
function findCourtBooking(records, court, start, end, ignoreId) {
    return getActiveBookings(records, start, end).find(booking =>
        booking.id !== ignoreId && (court === BRISAS_ALL_COURTS || [court, BRISAS_ALL_COURTS].includes(booking.court)));
}

// Motivo por el que no se puede guardar una reserva, o null si se puede
function checkOverlaps(id, court, date, startTime, endTime) {
    const timeError = getBookingTimeError(date, startTime, endTime);
    if (timeError) return timeError;
    const { start, end } = getStartAndEndDates(date, startTime, endTime);
    const other = findCourtBooking(getBookingsNear(date), court, start, end, id);
    if (!other) return null;
    const getName = name => name === BRISAS_ALL_COURTS ? VENUE.allCourts.label : name;
    return `Conflicto de horario: Hay un bloqueo o reserva activa (${other.name} en ${getName(other.court)}) que interfiere con este horario en ${getName(court)} (${other.date} ${other.start_time} - ${other.end_time}).`;
}

// ------------------------------------------
// Consulta rápida y cuadro de horarios
// ------------------------------------------
function renderCheckerCourts(query) {
    return BRISAS_COURTS.map(id => {
        const court = { id, name: id.replace(/ \(.*/, '') }; // "Cancha 1 (10 jug)" se muestra como "Cancha 1"
        const booking = findCourtBooking(query.records, id, query.start, query.end);
        return booking ? renderBusyCourt(court, booking) : renderFreeCourt(court, query, { sport: getCourtSport(id) });
    }).join('');
}

function getGridColumns(records) {
    return BRISAS_COURTS.map(court => slot => {
        const booking = findCourtBooking(records, court, slot.start, slot.end);
        return booking ? renderGridBadge(booking) : renderGridButton(slot, court);
    });
}
