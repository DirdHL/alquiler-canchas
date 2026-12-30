// =======================================================
// BUNGALOWS: tarifas y cálculo del precio
// =======================================================

// Por día o noche. La casa completa son los 6 bungalows juntos. El fin de semana va de viernes a domingo.
const RATES = {
    weekday: { bungalow: 160, house: 800 },
    weekend: { bungalow: 180, house: 900 }
};

// Fechas con tarifa especial (de "from" a "to", incluidas las dos): reemplazan a las de arriba
const SPECIAL_RATES = [
    { from: '2026-12-24', to: '2026-12-27', bungalow: 250, house: 1500 }, // Navidad
    { from: '2026-12-31', to: '2027-01-03', bungalow: 250, house: 1500 }  // Año Nuevo
];

const MORNING_PRICE = 250;    // Turno 9am a 12pm, por bungalow
const EXTRA_GUEST_FEE = 30;   // Por persona adicional y noche
const EXTRA_CHILD_FEE = 25;   // Por niño adicional y noche

function isWeekend(dateStr) {
    return [5, 6, 0].includes(new Date(`${dateStr}T12:00:00`).getDay());
}

function getDailyRate(dateStr, isWeekendRate, unit) {
    const special = SPECIAL_RATES.find(({ from, to }) => dateStr >= from && dateStr <= to);
    return (special || RATES[isWeekendRate ? 'weekend' : 'weekday'])[unit];
}

function daysBetween(from, to) {
    return Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);
}

// Noches de la estadía (1 como mínimo; Full Day cuenta como 1)
function calculateNights(checkIn, checkOut, horario) {
    if (!checkIn || !checkOut) return 0;
    return horario === 'Full Day' ? 1 : Math.abs(daysBetween(checkIn, checkOut)) || 1;
}

// Precio de un bungalow o, con wholeHouse, de la casa completa
function calculateBasePrice(checkIn, checkOut, horario, wholeHouse = false) {
    if (!checkIn || !checkOut) return 0;
    if (horario === '9am a 12pm') {
        return isWeekend(checkIn) ? 0 : MORNING_PRICE * (wholeHouse ? BUNGALOWS.length : 1); // Solo de lunes a jueves
    }

    const isExtended = horario === 'Horario Extendido';
    // Horario Extendido cobra todos los días, incluido el de salida; Día y Noche, solo las noches
    const days = horario === 'Full Day' ? 1 : daysBetween(checkIn, checkOut) + (isExtended ? 1 : 0);
    let price = 0;
    let day = checkIn;
    for (let count = 0; count < Math.max(1, days); count++) {
        // En Horario Extendido, el lunes que sigue a un domingo de la misma estadía se cobra como fin de semana
        const isLongWeekend = isExtended && count > 0 && new Date(`${day}T12:00:00`).getDay() === 1;
        price += getDailyRate(day, isWeekend(day) || isLongWeekend, wholeHouse ? 'house' : 'bungalow');
        day = addDays(day, 1);
    }
    return price;
}

const isWholeHouse = bungalowCount => bungalowCount >= BUNGALOWS.length;

// Precio de una reserva: todos sus bungalows juntos
function computeBookingPricing({ checkIn, checkOut, horario, numBungalows = 1, adicionales = 0, ninosAdicionales = 0, extraHours = 0, extraHoursPrice = 0 }) {
    const count = Math.max(1, numBungalows);
    const wholeHouse = isWholeHouse(count);
    const basePrice = calculateBasePrice(checkIn, checkOut, horario, wholeHouse) * (wholeHouse ? 1 : count);
    const nights = calculateNights(checkIn, checkOut, horario);
    const guestsFee = (adicionales * EXTRA_GUEST_FEE + ninosAdicionales * EXTRA_CHILD_FEE) * nights;
    const extrasTotal = extraHours * extraHoursPrice * count;
    return { nights, basePrice, guestsFee, extrasTotal, total: basePrice + guestsFee + extrasTotal, wholeHouse };
}

// Divide un monto en dos partes que suman exactamente el total
function splitInHalf(total) {
    const first = Math.round(total / 2 * 100) / 100;
    return [first, Math.round((total - first) * 100) / 100];
}
