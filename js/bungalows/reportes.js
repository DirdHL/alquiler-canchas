// =======================================================
// BUNGALOWS: resumen del día y ventana de estadísticas
// =======================================================

const getTotal = row => toNumber(row.monto_total);
const getExtras = row => toNumber(row.adicional_personas) + getExtraHoursAmount(row); // Personas adicionales y horas extra
const countBookings = rows => new Set(rows.map(getBookingGroupKey)).size; // La de varios bungalows cuenta una sola vez

// ------------------------------------------
// Resumen del día (en el menú)
// ------------------------------------------

// Parte del total que corresponde a un día: Día y Noche y 9am a 12pm se cobran por noche (el día de salida no es otra
// noche); Horario Extendido, por día (cuentan el ingreso y la salida); y Full Day es un solo día.
function getDailyIncomeShare(row, date) {
    const { fecha_ingreso: checkIn, fecha_salida: checkOut, horario } = row;
    if (horario === 'Full Day') return date === checkIn ? getTotal(row) : 0;
    const isExtended = horario === 'Horario Extendido';
    const isOver = isExtended ? date > checkOut : date >= checkOut;
    if (date < checkIn || isOver) return 0;
    return getTotal(row) / (calculateNights(checkIn, checkOut, horario) + (isExtended ? 1 : 0));
}

function updateDashboardStats() {
    const today = getLocalDateString();
    const active = bookings.filter(row => !isBlocked(row) && row.fecha_ingreso && row.fecha_salida);
    // Los que salen hoy al mediodía también cuentan como ocupados
    const occupied = active.filter(row => row.fecha_ingreso <= today && row.fecha_salida >= today);
    setTexts({
        statTodayOccupied: `${new Set(occupied.map(row => row.bungalow_numero)).size} / ${BUNGALOWS.length}`,
        statTodayIncome: formatMoney(sumBy(active, row => getDailyIncomeShare(row, today))),
        statMonthReservations: countBookings(active.filter(row => row.fecha_ingreso.startsWith(today.slice(0, 7))))
    });
}

// ------------------------------------------
// Ventana de estadísticas: reservas que ingresan en el mes, la semana o el día de hoy
// ------------------------------------------
const STATS_PERIODS = {
    month: { name: 'Mes', when: 'Este mes', income: 'Ganancia Estimada del Mes' },
    week: { name: 'Semana', when: 'Esta semana', income: 'Ganancia de la Semana' },
    day: { name: 'Hoy', when: 'Hoy', income: 'Ganancia Hoy' }
};
const SHIFT_COLORS = { DayNight: '#a78bfa', FullDay: '#fbbf24', Extended: '#e879f9' };
const isInCategory = category => row => getShift(row.horario).category === category;

function setupStats() {
    setupStatsWindow(loadStatsDashboard);
    document.querySelectorAll('.filter-period-btn').forEach(button =>
        button.addEventListener('click', () => loadStatsDashboard(button.dataset.period)));
}

function getStatsRange(period) {
    const today = getLocalDateString();
    if (period === 'day') return { from: today, to: today, days: 1, text: 'hoy' };
    if (period === 'week') {
        const monday = getMonday(today);
        const sunday = addDays(monday, 6);
        return { from: monday, to: sunday, days: 7, text: `semana: ${formatShortDate(monday)} al ${formatShortDate(sunday)}` };
    }
    const days = getDaysInMonth(today);
    const from = `${today.slice(0, 8)}01`;
    return { from, to: addDays(from, days - 1), days, text: `mes: ${formatShortDate(from)} al ${formatShortDate(today)}` };
}

function loadStatsDashboard(period = 'month') {
    openModal('modalStats');
    document.querySelectorAll('.filter-period-btn').forEach(button =>
        button.classList.toggle('active', button.dataset.period === period));

    const { from, to, days, text } = getStatsRange(period);
    const { name, when, income } = STATS_PERIODS[period];
    const rows = bookings.filter(row => !isBlocked(row) && row.fecha_ingreso >= from && row.fecha_ingreso <= to);
    // En un pago "Dividido", la parte del depósito está en monto_efectivo
    const getDeposit = row => toNumber({ 'Depósito': row.monto_total, 'Dividido': row.monto_efectivo }[row.tipo_pago]);
    const getOther = row => toNumber({ 'Yape': row.monto_total, 'Efectivo': row.monto_total, 'Dividido': row.monto_yape }[row.tipo_pago]);

    setTexts({
        labelIncome: income,
        labelDeposito: `Cobrado en Depósito (${name})`,
        labelOtros: `Yape / Otros Pagos (${name})`,
        labelExtras: `Extras / Adicionales (${name})`,
        labelOccupancy: `Grado de ocupación por cada Bungalow ${when.toLowerCase()}:`,
        labelAsesores: `Rendimiento de Asesores (${when}):`,
        statsIncomeMonth: formatMoney(sumBy(rows, getTotal)),
        statsCountMonth: `${countBookings(rows)} reservas registradas (${text})`,
        statsDepositoMonth: formatMoney(sumBy(rows, getDeposit)),
        statsOtrosMonth: formatMoney(sumBy(rows, getOther)),
        statsExtrasMonth: formatMoney(sumBy(rows, getExtras))
    });
    Object.keys(SHIFT_COLORS).forEach(category => {
        const inCategory = rows.filter(isInCategory(category));
        setTexts({
            [`stats${category}Count`]: countBookings(inCategory),
            [`stats${category}Revenue`]: formatMoney(sumBy(inCategory, getTotal))
        });
    });
    renderBungalowStats(rows, days);
    renderClientStats(rows);
    renderAdvisorStats(rows);
}

// Aquí cada fila cuenta: es la reserva de ese bungalow
function renderBungalowStats(rows, totalDays) {
    const getRows = bungalow => rows.filter(row => Number(row.bungalow_numero) === bungalow);

    renderStatsRows('tableStatsReport', BUNGALOWS.map(bungalow => {
        const own = getRows(bungalow);
        return [
            [`Bungalow ${bungalow}`, 'font-weight: 600; color: var(--text-primary);'],
            [`${own.length} reservas`],
            ...Object.entries(SHIFT_COLORS).map(([category, color]) => {
                const inCategory = own.filter(isInCategory(category));
                return [`${inCategory.length} res. (${formatMoney(sumBy(inCategory, getTotal))})`, `color: ${color};`];
            }),
            [formatMoney(sumBy(own, getExtras)), 'color: #22d3ee;'],
            [formatMoney(sumBy(own, getTotal)), 'font-weight: 700; color: #34d399;']
        ];
    }));

    renderOccupancyBars(BUNGALOWS.map(bungalow => {
        const days = sumBy(getRows(bungalow), row => calculateNights(row.fecha_ingreso, row.fecha_salida, row.horario));
        return { name: `Bungalow ${bungalow}`, days, text: `${days} días ocupados` };
    }), totalDays, 'linear-gradient(90deg, #f59e0b, #fbbf24)');
}

function renderClientStats(rows) {
    const getClient = row => (row.dni_cliente || '').trim() || (row.nombre_cliente || '').trim();
    const clients = [...groupBy(rows.filter(getClient), getClient).values()]
        .map(own => ({ first: own[0], count: countBookings(own) }))
        .sort((a, b) => b.count - a.count);
    renderStatsRows('tableStatsClients', clients.map(({ first, count }) => [
        [first.nombre_cliente, 'font-weight: 600; color: var(--text-primary);'],
        [first.dni_cliente || 'N/A'],
        [first.telefono_cliente || 'N/A'],
        [`${count} reserva(s)`, 'font-weight: 700; color: #fbbf24;']
    ]), 'No hay directorio compilado este mes.');
}

function renderAdvisorStats(rows) {
    const advisors = [...groupBy(rows, row => (row.asesor_registro || '').trim() || 'Sin Asesor')]
        .map(([name, own]) => ({ name, own, income: sumBy(own, getTotal) }))
        .sort((a, b) => b.income - a.income);
    renderStatsRows('tableStatsAsesores', advisors.map(({ name, own, income }) => {
        const favorites = [...groupBy(own, row => row.bungalow_numero)]
            .sort(([bungalowA, a], [bungalowB, b]) => b.length - a.length || bungalowA - bungalowB)
            .slice(0, 3);
        return [
            [name, name === 'Sin Asesor' ? 'color: var(--text-muted); font-style: italic;' : 'font-weight: 600; color: var(--text-primary);'],
            [countBookings(own)],
            [formatMoney(income), 'font-weight: 700; color: #10b981;'],
            [favorites.map(([bungalow, { length }]) => `B${bungalow} (${length})`).join(', '), 'font-size: 13px; color: var(--text-secondary);']
        ];
    }), 'No hay registros de asesores este mes.');
}
