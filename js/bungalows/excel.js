// =======================================================
// BUNGALOWS: reporte en Excel (resumen, clientes y una hoja por mes)
// =======================================================

const REPORT_SINCE = '2026-10-01'; // El reporte cuenta las reservas que ingresan desde este día
const EXCEL_CLIENT_COLUMNS = [
    { header: 'Nombre del Cliente', key: 'nombre', width: 35 },
    { header: 'DNI / RUC', key: 'dni', width: 18, align: 'center' },
    { header: 'Asesores que lo atendieron', key: 'asesores', width: 35 },
    { header: 'Medios de Contacto', key: 'medios', width: 30 },
    { header: 'Número de Reservas', key: 'num_reservas', width: 20, align: 'center' },
    { header: 'Fechas de Reservas', key: 'fechas_reservas', width: 30, align: 'center' },
    { header: 'Total Bungalows Reservados', key: 'total_bungalows', width: 24, align: 'center' }
];
const EXCEL_BOOKING_COLUMNS = [
    { header: 'Bungalow(s)', key: 'bungalow_numero', width: 16 },
    { header: 'Fecha Entrada', key: 'fecha_ingreso', width: 14, align: 'center' },
    { header: 'Fecha Salida', key: 'fecha_salida', width: 14, align: 'center' },
    { header: 'Horario', key: 'horario', width: 16, align: 'center' },
    { header: 'Cliente', key: 'cliente', width: 28 },
    { header: 'DNI / RUC', key: 'dni', width: 18, align: 'center' },
    { header: 'Teléfono', key: 'telefono', width: 14, align: 'center' },
    { header: 'Asesor', key: 'asesor', width: 18 },
    { header: 'Medio de Contacto', key: 'medio', width: 18, align: 'center' },
    { header: 'Tipo de Pago', key: 'tipo_pago', width: 16, align: 'center' },
    { header: 'Monto Total (S/.)', key: 'monto_total', width: 18, align: 'right', money: true },
    { header: 'Adelanto (S/.)', key: 'monto_adelanto', width: 18, align: 'right', money: true },
    { header: 'Saldo Pendiente (S/.)', key: 'saldo', width: 18, align: 'right', money: true },
    { header: 'Depósito (S/.)', key: 'deposito_y_efectivo', width: 18, align: 'right', money: true },
    { header: 'Yape (S/.)', key: 'monto_yape', width: 18, align: 'right', money: true },
    { header: 'Extra Personas (S/.)', key: 'extra_personas', width: 20, align: 'right', money: true },
    { header: 'Extra Horas (S/.)', key: 'extra_horas', width: 20, align: 'right', money: true },
    { header: 'Estado', key: 'estado', width: 14, align: 'center' },
    { header: 'Observaciones', key: 'observaciones', width: 32 },
    { header: 'Fecha Registro', key: 'registro', width: 22 }
];

function exportAllDataToExcel() {
    if (!bookings.length) {
        alert("No hay reservas registradas para exportar.");
        return;
    }
    const rows = bookings.filter(row => row.fecha_ingreso >= REPORT_SINCE);
    if (!rows.length) {
        alert("No hay reservas registradas a partir del 1 de Octubre de 2026 para exportar.");
        return;
    }
    downloadExcel('Reporte_Reservas_Bungalows_Octubre.xlsx', byId('btnExportStatsExcel'), workbook => {
        const records = consolidateBookingRows(rows).sort((a, b) => a.fecha_ingreso.localeCompare(b.fecha_ingreso));
        const active = records.filter(record => !isBlocked(record));
        const months = groupBy(records, record => getExcelMonthLabel(record.fecha_ingreso));
        addIncomeSheet(workbook, months, active);
        addClientsSheet(workbook, active);
        months.forEach((monthRecords, label) => addMonthSheet(workbook, label, monthRecords));
    });
}

// ------------------------------------------
// Montos de cada reserva
// ------------------------------------------

// Lo cobrado en una fila según el tipo de pago. En "Depósito" y "Dividido", el depósito se guarda en monto_efectivo
// (el campo conserva su nombre antiguo).
function getPaymentBreakdown(row) {
    const type = row.tipo_pago;
    const total = getTotal(row);
    const cash = toNumber(row.monto_efectivo) || (['Depósito', 'Efectivo'].includes(type) ? total : 0);
    const isDeposit = ['Depósito', 'Dividido'].includes(type);
    return {
        deposito: isDeposit ? cash : 0,
        efectivo: isDeposit ? 0 : cash,
        yape: toNumber(row.monto_yape) || (type === 'Yape' ? total : 0)
    };
}

// Desde esta fecha, el total de una reserva se reparte entre sus bungalows. Antes podía guardarse completo en cada fila:
// se reconoce porque todas tienen el mismo total, de al menos ~N veces su precio base.
const SPLIT_TOTALS_SINCE = '2026-09-30';

function hasRepeatedTotal(rows) {
    const total = getTotal(rows[0]);
    const basePrice = toNumber(rows[0].precio_base);
    return rows.length > 1 && basePrice > 0 && total >= basePrice * rows.length * 0.8 &&
        rows.every(row => row.created_at && String(row.created_at) < SPLIT_TOTALS_SINCE && Math.abs(getTotal(row) - total) < 0.05);
}

// Junta las filas de cada reserva (una por bungalow) y suma sus montos
function consolidateBookingRows(rows) {
    return [...groupBy(rows, getBookingGroupKey).values()].map(group => {
        const counted = hasRepeatedTotal(group) ? group.slice(0, 1) : group;
        const payments = counted.map(getPaymentBreakdown);
        const [deposit, cash, yape] = ['deposito', 'efectivo', 'yape'].map(type => sumBy(payments, payment => payment[type]));
        const total = sumBy(counted, getTotal);
        const advance = sumBy(counted, row => toNumber(row.monto_adelanto));
        const extras = sumBy(group, getExtras);
        return {
            ...group[0],
            bungalow_numero: group.map(row => row.bungalow_numero).sort((a, b) => a - b).join(', '),
            bungalow_count: group.length,
            monto_total: total,
            monto_adelanto: advance,
            saldo: total - advance,
            monto_deposito: deposit,
            monto_efectivo: cash,
            deposito_y_efectivo: deposit + cash, // Columna "Depósito" de cada mes: incluye el efectivo de registros antiguos
            monto_yape: yape,
            extra_personas: sumBy(group, row => toNumber(row.adicional_personas)),
            extra_horas: sumBy(group, getExtraHoursAmount),
            adicionales: extras,
            hospedaje: Math.max(0, total - extras)
        };
    });
}

// ------------------------------------------
// Hoja de resumen
// ------------------------------------------
function addIncomeSheet(workbook, months, active) {
    const { writeRow, writeTitle, writeTable, writeValues, skipRows, getRow } = addSummarySheet(workbook, [32, 20, 22, 22, 22]);
    const sum = (records, key) => sumBy(records, record => record[key]);

    writeTitle("REPORTE GENERAL DE RESERVAS Y ESTADÍSTICAS - BUNGALOWS (DESDE OCTUBRE 2026)", 5, { fill: EXCEL_TEAL, size: 13, height: 40 });
    skipRows(1);

    writeTable("INGRESOS Y USOS MENSUALES (OCTUBRE 2026 EN ADELANTE)", ["Mes / Período", "Reservas", "Monto Hospedaje", "Monto Adicionales", "Total Facturado"]);
    const firstRow = getRow();
    [...months].forEach(([label, records], index) => {
        const own = records.filter(record => !isBlocked(record));
        const total = { formula: `C${getRow()}+D${getRow()}`, result: sum(own, 'monto_total') };
        writeValues(label, own.length, [sum(own, 'hospedaje'), sum(own, 'adicionales'), total], { fill: EXCEL_ROW_COLORS[index % 2] });
    });
    const sumColumn = (letter, result) => ({ formula: `SUM(${letter}${firstRow}:${letter}${getRow() - 1})`, result });
    writeValues("TOTAL GENERAL", sumColumn('B', active.length),
        [sumColumn('C', sum(active, 'hospedaje')), sumColumn('D', sum(active, 'adicionales')), sumColumn('E', sum(active, 'monto_total'))],
        { fill: EXCEL_TEAL, height: 22, isTotal: true });

    const writeConcepts = (title, concepts) => {
        skipRows(2);
        writeTable(title, ["Concepto", "Monto"], { columns: 3, fill: EXCEL_TEAL });
        concepts.forEach(([concept, amount], index) => {
            const fill = EXCEL_ROW_COLORS[index % 2];
            writeRow(20, [
                [concept, excelStyle({ color: EXCEL_DARK, fill })],
                [roundMoney(amount), excelStyle({ color: EXCEL_TEAL, fill, align: 'right', money: true })]
            ]);
        });
    };
    const getShiftIncome = category => sum(active.filter(isInCategory(category)), 'monto_total');
    writeConcepts("INGRESO DE DINERO EN BUNGALOWS (OCTUBRE 2026 / PERÍODO VIGENTE)", [
        ["Ganancia Total Facturada", sum(active, 'monto_total')],
        ["Cobrado en Depósitos Bancarios", sum(active, 'monto_deposito')],
        ["Cobrado en Efectivo", sum(active, 'monto_efectivo')],
        ["Cobrado en Yape / Plin", sum(active, 'monto_yape')],
        ["Ganancia por Turno Día y Noche", getShiftIncome('DayNight')],
        ["Ganancia por Turno Full Day", getShiftIncome('FullDay')],
        ["Ganancia por Horario Extendido / 9am a 12pm", getShiftIncome('Extended')],
        ["Ganancia por Personas Adicionales", sum(active, 'extra_personas')],
        ["Ganancia por Horas Extras", sum(active, 'extra_horas')]
    ]);
    const getPeriodConcepts = (records, totalLabel) => [
        ["Ganancias de Hospedaje Base", sum(records, 'hospedaje')],
        ["Ganancias de Adicionales", sum(records, 'adicionales')],
        [totalLabel, sum(records, 'monto_total')]
    ];
    const today = getLocalDateString();
    const isThisWeek = record => getMonday(record.fecha_ingreso) === getMonday(today);
    writeConcepts("INGRESO DE DINERO EN BUNGALOWS (SEMANA ACTUAL)", getPeriodConcepts(active.filter(isThisWeek), "Total Semana"));
    writeConcepts("INGRESO DE DINERO EN BUNGALOWS (DÍA DE HOY)",
        getPeriodConcepts(active.filter(record => record.fecha_ingreso === today), "Total Hoy"));
}

// ------------------------------------------
// Hojas con listas: clientes y reservas de cada mes
// ------------------------------------------
function addClientsSheet(workbook, active) {
    const getClient = ({ nombre_cliente, dni_cliente, asesor_registro, medio_contacto }) =>
        ({ name: nombre_cliente, dni: dni_cliente, advisor: asesor_registro, medio: medio_contacto });
    const rows = groupClients(active, getClient).map(({ rows: own, dni, ...client }) => {
        const dates = [...groupBy(own, record => record.fecha_ingreso)].sort(([a], [b]) => a.localeCompare(b));
        return {
            ...client,
            dni: dni || 'Sin DNI / RUC',
            num_reservas: dates.length, // Las que ingresan el mismo día cuentan como una
            fechas_reservas: dates.map(([date, { length }]) => {
                const [year, month, day] = date.split('-');
                return `${day}/${month}/${year.slice(2)}(${length})`;
            }).join(', '),
            total_bungalows: sumBy(own, record => record.bungalow_count)
        };
    }).sort((a, b) => b.num_reservas - a.num_reservas);
    addListSheet(workbook, '👥 CLIENTES', EXCEL_CLIENT_COLUMNS, rows, { headerColor: EXCEL_GREEN, properties: { tabColor: { argb: EXCEL_GREEN } } });
}

function addMonthSheet(workbook, label, records) {
    const sheet = addListSheet(workbook, label, EXCEL_BOOKING_COLUMNS, records.map((record, index) => ({
        ...record,
        cliente: capitalizeName(record.nombre_cliente),
        dni: record.dni_cliente || '',
        telefono: record.telefono_cliente || '',
        asesor: capitalizeName(record.asesor_registro),
        medio: record.medio_contacto || '',
        tipo_pago: record.tipo_pago || '',
        saldo: { formula: `K${index + 2}-L${index + 2}`, result: record.saldo },
        estado: record.estado_reserva || '',
        observaciones: getRowNotes(record),
        registro: record.created_at ? new Date(record.created_at).toLocaleString('es-PE') : ''
    })));

    // Última fila: la suma de cada columna de dinero
    const lastRow = records.length + 1;
    EXCEL_BOOKING_COLUMNS.forEach(({ key, money }, index) => {
        const cell = sheet.getCell(lastRow + 1, index + 1);
        const letter = getColLetter(index + 1);
        cell.style = excelStyle({ color: EXCEL_WHITE, fill: EXCEL_TEAL, align: money ? 'right' : 'center', border: EXCEL_TEAL, money });
        if (money) cell.value = { formula: `SUM(${letter}2:${letter}${lastRow})`, result: sumBy(records, record => record[key]) };
    });
    sheet.getCell(lastRow + 1, 1).value = 'TOTAL';
    sheet.mergeCells(lastRow + 1, 1, lastRow + 1, EXCEL_BOOKING_COLUMNS.findIndex(({ money }) => money));
    sheet.getRow(lastRow + 1).height = 24;
}
