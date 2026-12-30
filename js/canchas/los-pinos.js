// =======================================================
// CANCHAS LOS PINOS (index.html): canchas, tarifas y reglas propias de esta sede
// Lo demás está en los archivos que comparten las tres sedes (ver base.js).
// =======================================================

const HISTORY = { tag: '[Canchas]', key: 'canchapro_historial_canchas', formatTime: formatTimeAgo };

const VENUE = {
    placeName: 'El local',
    cloudName: 'la nube',
    cloudSuffix: '', // Las llaves del link y la clave de Supabase terminan así
    localKeys: ['canchapro_reservas'],

    courts: ['Grande', 'Pequeña', 'Ambas'],
    allCourts: { value: 'Ambas', label: 'Ambas Canchas' }, // Solo para bloqueos
    defaultCourt: 'Grande',
    courtLabel: court => `Cancha ${court}`,
    courtStyle: court => court === 'Grande' ? 'grande' : 'pequena',
    // Grupos para las tarjetas de hoy, las casillas del menú y las estadísticas
    courtGroups: [
        { name: 'Cancha Grande', cardId: 'statCanchaGrande', filterId: 'filterCanchaGrande', has: court => court === 'Grande' },
        { name: 'Cancha Pequeña', cardId: 'statCanchaPequena', filterId: 'filterCanchaPequena', has: court => court === 'Pequeña' }
    ],
    sportFilters: { filterFutbol: 'Fútbol', filterVoley: 'Vóley' },
    capacity: { courts: 2, hoursPerDay: 17 },
    eventDetail: booking => booking.sport,
    gridCellStyle: 'padding: 6px 12px; text-align: center;',

    // Tarifas por hora, y precio de la pelota y los chalecos
    rateKey: name => `canchapro_rate_${name}`,
    rates: {
        grande: 25, pequena: 25, voley: 25, pelota: 5, chaleco: 5,
        viedom_36_grande: 50, viedom_36_pequena: 40,
        viedom_612_grande: 60, viedom_612_pequena: 50
    },
    rateSections: [
        {
            title: 'Tarifas Lunes a Jueves (y General)', icon: 'calendar', color: 'var(--primary)',
            note: 'Precios base por hora y equipamiento extra.',
            fields: { grande: 'Hora Cancha Grande', pequena: 'Hora Cancha Pequeña', pelota: 'Alquiler de Pelota', chaleco: 'Alquiler de Chalecos' }
        },
        {
            title: 'Tarifas Viernes a Domingo (3:00 PM a 6:00 PM)', icon: 'clock', color: '#f59e0b',
            note: 'Incluye pelota y chalecos sin costo adicional.',
            fields: { viedom_36_grande: 'Cancha Grande', viedom_36_pequena: 'Cancha Pequeña' }
        },
        {
            title: 'Tarifas Viernes a Domingo (6:00 PM a 12:00 AM)', icon: 'moon', color: '#ec4899',
            note: 'Incluye pelota y chalecos sin costo adicional.',
            fields: { viedom_612_grande: 'Cancha Grande', viedom_612_pequena: 'Cancha Pequeña' }
        }
    ],

    whatsapp: {
        title: 'LOS PINOS',
        courtLabel: 'Cancha (Chica o Grande)',
        courtName: court => court === 'Pequeña' ? 'Chica' : 'Grande',
        showSport: true
    },
    excel: {
        title: 'REPORTE GENERAL DE RESERVAS Y ESTADÍSTICAS - CANCHAS',
        courtHeader: 'Cancha / Tamaño',
        fileName: 'Reporte_Reservas_Canchas.xlsx'
    },

    // En una reserva nueva, el vóley ya incluye la pelota
    applyFormRules(field) {
        if (field !== 'sport' || bookingIdInput.value) return;
        setToggleValue('pelota', bookingSportInput.value === 'Vóley');
        setToggleValue('chaleco', false);
    }
};

// El vóley cuesta lo mismo todos los días y ya incluye la pelota
function calculateBookingIncome(params) {
    const { startTime, endTime, court, sport, chaleco } = params;
    if (sport === 'Bloqueo') return NO_INCOME;
    if (sport === 'Vóley') {
        const hours = getBookingHours(startTime, endTime);
        return hours ? createIncome(hours, hours * getRate('voley'), { chaleco }) : NO_INCOME;
    }
    return calculateFootballIncome(params, VENUE.courtStyle(court));
}

// ------------------------------------------
// Cruce de horarios
// ------------------------------------------

// La cancha pequeña, cuando se arma para vóley, tiene espacio para 2 partidos
// a la vez. Fútbol y bloqueos siguen ocupando la cancha completa.
const PEQUENA_VOLEY_MAX = 2;

function isPequenaVoley(court, sport) {
    return court === 'Pequeña' && sport === 'Vóley';
}

// Mayor cantidad de reservas que coinciden en un mismo momento dentro de [start, end).
function maxSimultaneousBookings(events, start, end) {
    const points = [];
    events.forEach(event => {
        const range = getStartAndEndDates(event.date, event.start_time, event.end_time);
        const from = Math.max(range.start.getTime(), start.getTime());
        const to = Math.min(range.end.getTime(), end.getTime());
        if (from < to) points.push([from, 1], [to, -1]);
    });
    // A la misma hora, primero sale una reserva y después entra la otra.
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let current = 0;
    let max = 0;
    points.forEach(([, delta]) => {
        current += delta;
        if (current > max) max = current;
    });
    return max;
}

// Qué ocupa una cancha en un horario. records: reservas cercanas, de getBookingsNear.
// blocker: la reserva que impide reservar, o null si se puede.
// voleyMates: reservas de vóley con las que se compartiría la cancha pequeña.
// used: cuántas de ellas coinciden a la vez como máximo.
function getCourtOccupancy(records, court, sport, start, end, ignoreId) {
    const active = getActiveBookings(records, start, end).filter(booking =>
        booking.id !== ignoreId && (court === 'Ambas' || [court, 'Ambas'].includes(booking.court)));
    const other = active.find(booking => !isPequenaVoley(court, sport) || !isPequenaVoley(booking.court, booking.sport));
    if (other) return { blocker: other, voleyMates: [], used: 0, full: false };

    const used = maxSimultaneousBookings(active, start, end);
    const full = used >= PEQUENA_VOLEY_MAX;
    return { blocker: full ? active[0] : null, voleyMates: active, used, full };
}

// Motivo por el que no se puede guardar una reserva, o null si se puede
function checkOverlaps(id, court, date, startTime, endTime, sport) {
    const timeError = getBookingTimeError(date, startTime, endTime);
    if (timeError) return timeError;
    const { start, end } = getStartAndEndDates(date, startTime, endTime);
    const records = getBookingsNear(date);
    const { blocker, voleyMates, full } = getCourtOccupancy(records, court, sport, start, end, id);
    if (!blocker) return null;

    if (full) {
        const names = voleyMates
            .map(booking => `${booking.name} ${formatTimeHHMM(booking.start_time)} - ${formatTimeHHMM(booking.end_time)}`)
            .join(', ');
        return `Conflicto de horario: La Cancha Pequeña ya tiene ${PEQUENA_VOLEY_MAX} reservas de vóley en este horario (${names}). En vóley caben como máximo ${PEQUENA_VOLEY_MAX} a la vez.`;
    }

    const courtNames = { Ambas: 'Ambas Canchas', Grande: 'Cancha Grande', 'Pequeña': 'Cancha Pequeña' };
    let message = `Conflicto de horario: Hay un bloqueo o reserva activa (${blocker.name} en ${courtNames[blocker.court]}) que interfiere con este horario en ${courtNames[court]} (${blocker.date} ${blocker.start_time} - ${blocker.end_time}).`;
    // Si solo hay vóley y aún queda espacio, el problema es que se eligió fútbol
    if (court === 'Pequeña' && sport === 'Fútbol' && !getCourtOccupancy(records, court, 'Vóley', start, end, id).blocker) {
        message += ' Si la nueva reserva también es de vóley, cambia el deporte a Vóley: en la Cancha Pequeña caben 2 partidos de vóley a la vez.';
    }
    return message;
}

// ------------------------------------------
// Consulta rápida y cuadro de horarios
// ------------------------------------------
function renderCheckerCourts(query) {
    const { sport, start, end, records } = query;
    return ['Grande', 'Pequeña'].map(id => {
        const court = { id, name: VENUE.courtLabel(id) };
        const { blocker, voleyMates, used, full } = getCourtOccupancy(records, id, sport, start, end);
        if (!blocker) {
            const mates = voleyMates.map(booking => `${escapeHTML(booking.name)} (${formatCheckerTime(booking.start_time, booking.end_time)})`).join(', ');
            return renderFreeCourt(court, query, !mates ? { sport } : {
                sport,
                badge: 'Libre para vóley',
                note: `🏐 Queda ${PEQUENA_VOLEY_MAX - used} de ${PEQUENA_VOLEY_MAX} espacios de vóley. Ya reservó: ${mates}`
            });
        }
        if (full) {
            const names = voleyMates.map(booking => escapeHTML(booking.name)).join(', ');
            return renderBusyCourt(court, blocker, { note: `🏐 Vóley completo (${PEQUENA_VOLEY_MAX} de ${PEQUENA_VOLEY_MAX}): ${names}`, noteColor: '#f87171' });
        }
        // Se busca fútbol, pero en la pequeña solo hay vóley: aún entra otro partido de vóley
        const voleyFits = id === 'Pequeña' && sport !== 'Vóley' && !getCourtOccupancy(records, id, 'Vóley', start, end).blocker;
        return renderBusyCourt(court, blocker, voleyFits ? { note: '🏐 Para vóley aún queda espacio (elige Deporte: Vóley)' } : {});
    }).join('');
}

function getGridColumns(records) {
    return ['Grande', 'Pequeña'].map(court => {
        const courtRecords = records.filter(({ booking }) => [court, 'Ambas'].includes(booking.court));
        return slot => {
            const bookings = getActiveBookings(courtRecords, slot.start, slot.end);
            if (!bookings.length) return renderGridButton(slot, court);
            if (!bookings.every(booking => isPequenaVoley(booking.court, booking.sport))) return renderGridBadge(bookings[0]);

            // Cancha pequeña solo con vóley: se muestran todas y, si queda espacio, el botón para otro partido
            const free = PEQUENA_VOLEY_MAX - maxSimultaneousBookings(bookings, slot.start, slot.end);
            const badges = bookings.map(booking => renderGridBadge(booking, { extraClass: ' is-voley', isStacked: true })).join('');
            return badges + (free > 0 ? renderGridButton(slot, court, {
                sport: 'Vóley',
                label: `Vóley (${free} libre)`,
                free,
                attributes: ' data-voley="1" title="Aún entra otro partido de vóley en la Cancha Pequeña"'
            }) : '');
        };
    });
}
