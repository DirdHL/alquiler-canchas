// =======================================================
// CANCHAS: reporte general en Excel (resumen, clientes y una hoja por mes)
// =======================================================

const EXCEL_CLIENT_COLUMNS = [
    { header: 'Nombre del Cliente', key: 'nombre', width: 35 },
    { header: 'DNI', key: 'dni', width: 16, align: 'center' },
    { header: 'Asesores que lo atendieron', key: 'asesores', width: 35 },
    { header: 'Medios de Contacto', key: 'medios', width: 30 },
    { header: 'Veces Alquiladas', key: 'cantidad', width: 18, align: 'center' }
];
const EXCEL_BOOKING_COLUMNS = [
    { header: 'Fecha', key: 'fecha', width: 14, align: 'center' },
    { header: 'Hora Inicio', key: 'hora_inicio', width: 12, align: 'center' },
    { header: 'Hora Fin', key: 'hora_fin', width: 12, align: 'center' },
    { header: 'Cliente', key: 'cliente', width: 25 },
    { header: 'DNI', key: 'dni', width: 12, align: 'center' },
    { header: 'Cancha', key: 'cancha', width: 16 },
    { header: 'Deporte', key: 'deporte', width: 12 },
    { header: 'Asesor', key: 'asesor', width: 16 },
    { header: 'Pelota', key: 'pelota', width: 10, align: 'center' },
    { header: 'Chaleco', key: 'chaleco', width: 10, align: 'center' },
    { header: 'Medio de Contacto', key: 'medio', width: 18, align: 'center' },
    { header: 'Duracion (Horas)', key: 'duracion', width: 16, align: 'right' },
    { header: 'Monto Cancha (S/.)', key: 'monto_cancha', width: 18, align: 'right', money: true },
    { header: 'Monto Pelota (S/.)', key: 'monto_pelota', width: 18, align: 'right', money: true },
    { header: 'Monto Chaleco (S/.)', key: 'monto_chaleco', width: 18, align: 'right', money: true },
    { header: 'Yape (S/.)', key: 'yape', width: 16, align: 'right', money: true },
    { header: 'Efectivo (S/.)', key: 'efectivo', width: 16, align: 'right', money: true },
    { header: 'Monto Total (S/.)', key: 'monto_total', width: 18, align: 'right', money: true }
];

function exportAllDataToExcel() {
    if (!allEvents.length) {
        alert("No hay reservas registradas para exportar.");
        return;
    }
    downloadExcel(VENUE.excel.fileName, document.getElementById('btnExportStatsExcel'), workbook => {
        const months = getExcelMonths();
        addIncomeSheet(workbook, months);
        addClientsSheet(workbook, months.flatMap(({ records }) => records));
        months.forEach(({ label, records }) => addBookingsSheet(workbook, label, records));
    });
}

// Reservas agrupadas por mes, cada una con su ingreso y sus pagos ya calculados. Los bloqueos no se cuentan.
function getExcelMonths() {
    const months = new Map();
    allEvents.forEach(booking => {
        if (!booking.date) return;
        const label = getExcelMonthLabel(booking.date);
        if (!months.has(label)) months.set(label, []);
        if (booking.sport === 'Bloqueo') return;
        const income = getEventIncome(booking);
        months.get(label).push({ booking, income, payments: getPayments(booking, income.total) });
    });
    return [...months].map(([label, records]) => ({ label, records }));
}

// ------------------------------------------
// Hoja de resumen
// ------------------------------------------
function addIncomeSheet(workbook, months) {
    const { writeRow, writeTitle, writeTable, writeValues, skipRows } = addSummarySheet(workbook, [30, 20, 20, 20, 20, 20, 20]);
    const writeMonthName = label => {
        const plain = { fill: excelFill('FFF1F5F9'), border: excelBorder(EXCEL_LINE) };
        writeRow(22, [[`📅 ${label.toUpperCase()}`, excelStyle({ color: EXCEL_TEAL, fill: 'FFF1F5F9' })], [null, plain], [null, plain]]);
    };
    const incomeHeaders = first => [first, "Reservas", "Monto Cancha", "Monto Accesorios", "Total Facturado", "Efectivo", "Yape"];
    const getIncomeAmounts = records => [
        ({ income }) => income.courtIncome,
        ({ income }) => income.pelotaIncome + income.chalecoIncome,
        ({ income }) => income.total,
        ({ payments }) => payments.efectivo || 0,
        ({ payments }) => payments.yape || 0
    ].map(getAmount => records.reduce((sum, record) => sum + getAmount(record), 0));

    writeTitle(VENUE.excel.title, 7, { fill: EXCEL_TEAL, size: 14, height: 40 });
    skipRows(1);

    writeTable("INGRESOS Y USOS MENSUALES", incomeHeaders("Mes / Período"));
    months.forEach(({ label, records }, index) => {
        writeValues(label, records.length, getIncomeAmounts(records), { fill: EXCEL_ROW_COLORS[index % 2] });
    });
    const allRecords = months.flatMap(({ records }) => records);
    writeValues("TOTAL GENERAL", allRecords.length, getIncomeAmounts(allRecords), { fill: EXCEL_TEAL, height: 22, isTotal: true });
    skipRows(2);

    writeTable("INGRESOS POR TIPO DE CANCHA Y MES", [VENUE.excel.courtHeader, "Reservas", "Monto Canchas"]);
    months.forEach(({ label, records }) => {
        writeMonthName(label);
        (VENUE.excel.courts || VENUE.courtGroups).forEach(({ name, has }, index) => {
            const courtRecords = records.filter(({ booking }) => has(booking.court));
            const income = courtRecords.reduce((sum, record) => sum + record.income.courtIncome, 0);
            writeValues(name, courtRecords.length, [income], { fill: EXCEL_ROW_COLORS[index % 2] });
        });
    });
    skipRows(2);

    writeTable("ADICIONALES Y ACCESORIOS POR MES", ["Accesorio", "Usos", "Monto Alquiler"]);
    months.forEach(({ label, records }) => {
        writeMonthName(label);
        [['⚽ Pelota', 'pelota', 'pelotaIncome'], ['🎽 Chalecos', 'chaleco', 'chalecoIncome']].forEach(([name, field, incomeField], index) => {
            const used = records.filter(({ booking }) => isYes(booking[field]));
            writeValues(name, used.length, [used.reduce((sum, { income }) => sum + income[incomeField], 0)], { fill: EXCEL_ROW_COLORS[index % 2] });
        });
    });
    skipRows(3);

    const today = getLocalDateString(new Date());
    const monday = getMonday(today);
    const weekRecords = allRecords.filter(({ booking }) => getMonday(booking.date) === monday);
    writeTable("INGRESOS Y USOS DE LA SEMANA ACTUAL", incomeHeaders("Semana / Período"));
    writeValues(getWeekLabel(monday), weekRecords.length, getIncomeAmounts(weekRecords), { height: 22 });
    skipRows(3);

    const todayRecords = allRecords.filter(({ booking }) => booking.date === today);
    writeTable("INGRESOS Y USOS DEL DÍA DE HOY (DÍA DE LA DESCARGA)", incomeHeaders("Fecha / Día"));
    writeValues(formatLongDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), todayRecords.length, getIncomeAmounts(todayRecords), { height: 22 });
}

function formatLongDate(dateStr, options) {
    return new Date(`${dateStr}T12:00:00`).toLocaleDateString('es-ES', options).replace(/(^\w|\s\w)/g, letter => letter.toUpperCase());
}

function getWeekLabel(monday) {
    const sunday = addDays(monday, 6);
    const options = { day: 'numeric', month: 'long' };
    const years = [...new Set([monday, sunday].map(date => date.substring(0, 4)))].join('/');
    return `Lunes ${formatLongDate(monday, options)} - Domingo ${formatLongDate(sunday, options)} ${years}`;
}

// ------------------------------------------
// Hojas con listas: clientes y reservas de cada mes
// ------------------------------------------
function addClientsSheet(workbook, records) {
    const clients = groupClients(records, ({ booking }) => ({ name: booking.name, dni: booking.dni, advisor: booking.notes, medio: booking.medio }));
    const rows = clients.sort((a, b) => b.rows.length - a.rows.length)
        .map(client => ({ ...client, dni: client.dni || 'Sin DNI', cantidad: client.rows.length }));
    addListSheet(workbook, '👥 CLIENTES', EXCEL_CLIENT_COLUMNS, rows, { headerColor: EXCEL_GREEN, properties: { tabColor: { argb: EXCEL_GREEN } } });
}

function addBookingsSheet(workbook, label, records) {
    const rows = records.map(({ booking, income, payments }) => ({
        fecha: booking.date || '',
        hora_inicio: booking.start_time || '',
        hora_fin: booking.end_time || '',
        cliente: capitalizeName(booking.name || ''),
        dni: booking.dni || '',
        cancha: booking.court || '',
        deporte: booking.sport || '',
        asesor: capitalizeName(booking.notes || ''),
        pelota: isYes(booking.pelota) ? 'Sí' : 'No',
        chaleco: isYes(booking.chaleco) ? 'Sí' : 'No',
        medio: booking.medio || '',
        duracion: roundMoney(income.durationHours),
        monto_cancha: roundMoney(income.courtIncome),
        monto_pelota: roundMoney(income.pelotaIncome),
        monto_chaleco: roundMoney(income.chalecoIncome),
        yape: payments.yape > 0 ? roundMoney(payments.yape) : '-',
        efectivo: payments.efectivo > 0 ? roundMoney(payments.efectivo) : '-',
        monto_total: roundMoney(income.total)
    }));
    addListSheet(workbook, label, EXCEL_BOOKING_COLUMNS, rows);
}
