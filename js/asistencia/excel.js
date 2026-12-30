function createAttendanceExcelWorkbook(records, options = {}) {
    const { month = byId('filterMonth').value, employee = byId('filterEmployee').value,
        week = byId('filterWeek').value, type = byId('filterType').value, now = new Date(),
        monthlyRecords = getCombinedAttendanceRecords(month) } = options;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Nuevo Horizonte';
    workbook.title = 'Control de asistencias';
    workbook.subject = 'Resumen y detalle de asistencias del personal';
    workbook.created = now;
    workbook.modified = now;
    workbook.calcProperties = { fullCalcOnLoad: true };
    workbook.views = [{ activeTab: 0 }];

    const colors = { ink: 'FF263343', accent: 'FF9D174D', light: 'FFFDF2F8',
        stripe: 'FFF7F8FA', line: 'FFE3E7ED', muted: 'FF64748B', white: 'FFFFFFFF',
        red: 'FFB42318', green: 'FF087F5B', amber: 'FF9A6700' };
    const hoursFormat = '#,##0.00;[Red](#,##0.00);"—"';
    const countFormat = '#,##0;[Red](#,##0);"—"';
    const monthIsValid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '');
    const period = monthIsValid
        ? new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)
            .toLocaleDateString('es-PE', { month: 'long', year: 'numeric' }) : 'Todos los meses';
    const monthDays = monthIsValid ? new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate() : 31;
    const weekText = week && week !== 'todas'
        ? `Días ${(Number(week) - 1) * 7 + 1}–${Math.min(Number(week) * 7, monthDays)}` : 'Todos los días';
    const typeNames = { todos: 'Todos los movimientos', Trabajo: 'Trabajo', Tardanza: 'Tardanzas',
        Extra: 'Horas extras', Falta: 'Faltas', Permiso: 'Permisos', Feriado: 'Feriados', Ajuste: 'Ajustes' };
    const scope = `Personal: ${!employee || employee === 'todos' ? 'Todos' : employee}. ${weekText}. ${typeNames[type] || type || 'Todos los movimientos'}.`;
    const issued = now.toLocaleString('es-PE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
    const sorted = records.filter(record => !isCorrectedAbsence(record)).slice().sort((a, b) =>
        (a.date || '').localeCompare(b.date || '') || (a.employee_name || '').localeCompare(b.employee_name || '', 'es') ||
        (a.check_in || '').localeCompare(b.check_in || '') || String(a.id || '').localeCompare(String(b.id || '')));
    const closedWork = record => record.type === 'Trabajo' && record.check_in && record.check_out &&
        timeStringToMinutes(record.check_out) >= timeStringToMinutes(record.check_in);
    const openCount = sorted.filter(record => record.type === 'Trabajo' && !record.check_out).length;
    const invalidCount = sorted.filter(record => record.type === 'Trabajo' && record.check_out && !closedWork(record)).length;
    const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
    const numericHours = record => record.hours_credited != null && record.hours_credited !== '' &&
        Number.isFinite(Number(record.hours_credited)) ? Number(record.hours_credited) : null;
    const total = (rows, key) => rows.reduce((sum, row) => sum + number(row[key]), 0);
    const fill = color => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: color } });

    function configureSheet(name, columns, headerRow) {
        const sheet = workbook.addWorksheet(name, { properties: { tabColor: { argb: name === 'Resumen' ? colors.accent : colors.muted } } });
        sheet.columns = columns;
        sheet.properties.defaultRowHeight = 21;
        sheet.views = [{ state: 'frozen', xSplit: name === 'Detalle' ? 3 : 1, ySplit: headerRow,
            topLeftCell: `${name === 'Detalle' ? 'D' : 'B'}${headerRow + 1}`, showGridLines: false, zoomScale: 90 }];
        sheet.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true,
            fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
            margins: { left: 0.25, right: 0.25, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
            printTitlesRow: `${headerRow}:${headerRow}` };
        sheet.headerFooter = {
            oddHeader: '&L&"Arial,Bold"&9Nuevo Horizonte&C&"Arial,Regular"&9Control de asistencias',
            oddFooter: `&L&"Arial,Regular"&8${period.replace(/&/g, '&&')}&C${name}&RPágina &P de &N`
        };
        const lastColumn = String.fromCharCode(64 + columns.length);
        sheet.mergeCells(`A2:${lastColumn}2`);
        const title = sheet.getCell('A2');
        title.value = name === 'Resumen' ? 'NUEVO HORIZONTE · RESUMEN DE ASISTENCIAS' : 'NUEVO HORIZONTE · DETALLE DE ASISTENCIAS';
        title.font = { name: 'Arial', size: 16, bold: true, color: { argb: colors.ink } };
        title.border = { bottom: { style: 'medium', color: { argb: colors.accent } } };
        sheet.getRow(2).height = 31;
        for (const [row, text] of [[3, `${period.charAt(0).toUpperCase() + period.slice(1)}. Emitido: ${issued}`], [4, scope]]) {
            sheet.mergeCells(`A${row}:${lastColumn}${row}`);
            sheet.getCell(`A${row}`).value = text;
            sheet.getCell(`A${row}`).font = { name: 'Arial', size: 10, color: { argb: colors.muted } };
            sheet.getRow(row).height = 21;
        }
        sheet.getRow(headerRow).values = columns.map(column => column.label);
        sheet.getRow(headerRow).height = 32;
        sheet.getRow(headerRow).eachCell(cell => {
            cell.fill = fill(colors.ink);
            cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: colors.white } };
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            cell.border = { right: { style: 'thin', color: { argb: colors.white } } };
        });
        return sheet;
    }

    function styleDataRow(row, index, textColumns = []) {
        row.height = 24;
        row.eachCell({ includeEmpty: true }, (cell, col) => {
            cell.font = { name: 'Arial', size: 10, color: { argb: colors.ink } };
            cell.alignment = { vertical: 'middle', horizontal: textColumns.includes(col) ? 'left' : 'right' };
            if (index % 2) cell.fill = fill(colors.stripe);
        });
    }

    function addTotal(sheet, rows, first, keys, columns) {
        const last = first + rows.length - 1;
        const values = { [columns[0].key]: 'TOTAL' };
        for (const key of keys) {
            const col = String.fromCharCode(65 + columns.findIndex(column => column.key === key));
            values[key] = { formula: `SUBTOTAL(109,${col}${first}:${col}${last})`, result: total(rows, key) };
        }
        const row = sheet.addRow(values);
        row.height = 27;
        row.eachCell({ includeEmpty: true }, cell => {
            cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: colors.accent } };
            cell.fill = fill(colors.light);
            cell.border = { top: { style: 'thin', color: { argb: colors.accent } } };
            cell.alignment = { vertical: 'middle', horizontal: typeof cell.value === 'string' ? 'left' : 'right' };
        });
        return row.number;
    }

    const summaryColumns = [
        { key: 'colaborador', label: 'Colaborador', width: 23 },
        { key: 'presenciales', label: 'Presenciales (h)', width: 12, style: { numFmt: hoursFormat } },
        { key: 'tardanzas', label: 'Tardanzas (veces)', width: 11, style: { numFmt: countFormat } },
        { key: 'minutos', label: 'Tardanza (min)', width: 11, style: { numFmt: countFormat } },
        { key: 'faltas', label: 'Faltas (días)', width: 10, style: { numFmt: countFormat } },
        { key: 'ausencias', label: 'Ausencias (h)', width: 11, style: { numFmt: hoursFormat } },
        { key: 'justificadas', label: 'Permisos y feriados (h)', width: 13, style: { numFmt: hoursFormat } },
        { key: 'recuperadas', label: 'Recuperadas (h)', width: 12, style: { numFmt: hoursFormat } },
        { key: 'ajustes', label: 'Ajustes de deuda (h)', width: 12, style: { numFmt: hoursFormat } },
        { key: 'saldo', label: 'Saldo mensual (h)', width: 12, style: { numFmt: hoursFormat } },
        { key: 'extras', label: 'Extras (h)', width: 11, style: { numFmt: hoursFormat } }
    ];
    const summary = configureSheet('Resumen', summaryColumns, 12);
    summary.mergeCells('A5:K5');
    summary.getCell('A5').value = `El saldo mensual considera todos los registros del mes. Los demás indicadores corresponden a los filtros elegidos. ${openCount} turno(s) en curso.${invalidCount ? ` ${invalidCount} registro(s) requieren revisar su horario.` : ''}`;
    summary.getCell('A5').font = { name: 'Arial', size: 10, color: { argb: colors.muted } };
    summary.getCell('A5').alignment = { wrapText: true, vertical: 'middle' };
    summary.getRow(5).height = 32;
    const names = [...new Set(sorted.map(record => record.employee_name))].sort((a, b) => a.localeCompare(b, 'es'));
    const summaryRows = names.map(name => {
        const own = sorted.filter(record => record.employee_name === name);
        const work = own.filter(closedWork);
        const absentDates = new Map();
        own.filter(record => record.type === 'Falta').forEach(record => absentDates.set(record.date,
            Math.max(absentDates.get(record.date) || 0, getAbsenceRecordedMinutes(record))));
        return { colaborador: name,
            presenciales: work.reduce((sum, record) => sum + number(numericHours(record)), 0),
            tardanzas: own.filter(record => record.type === 'Trabajo' && number(record.late_minutes) > 0).length,
            minutos: own.filter(record => record.type === 'Trabajo').reduce((sum, record) => sum + Math.max(0, number(record.late_minutes)), 0),
            faltas: absentDates.size,
            ausencias: [...absentDates.values()].reduce((sum, value) => sum + value, 0) / 60,
            justificadas: own.reduce((sum, record) => sum + getJustificationMinutes(record), 0) / 60,
            recuperadas: work.reduce((sum, record) => sum + Math.max(0, -number(record.owed_minutes)), 0) / 60,
            ajustes: own.filter(record => record.type === 'Ajuste').reduce((sum, record) => sum - number(record.owed_minutes), 0) / 60,
            saldo: monthIsValid ? calculateMonthlyAttendanceSummary(name, month, monthlyRecords, now).owedMinutes / 60 : null,
            extras: work.reduce((sum, record) => sum + Math.max(0, number(record.extra_minutes)), 0) / 60 };
    });
    const cards = [ ['A7:C7', 'A8:C9', 'Presenciales (h)', 'presenciales'],
        ['D7:F7', 'D8:F9', 'Tardanza acumulada (min)', 'minutos'],
        ['G7:H7', 'G8:H9', 'Faltas registradas (días)', 'faltas'], ['I7:K7', 'I8:K9', 'Extras (h)', 'extras'] ];
    for (const [labelRange, valueRange, label, key] of cards) {
        summary.mergeCells(labelRange);
        summary.mergeCells(valueRange);
        const labelCell = summary.getCell(labelRange.split(':')[0]);
        labelCell.value = label;
        labelCell.fill = fill(colors.light);
        labelCell.font = { name: 'Arial', size: 10, color: { argb: colors.accent } };
        const valueCell = summary.getCell(valueRange.split(':')[0]);
        const col = String.fromCharCode(65 + summaryColumns.findIndex(column => column.key === key));
        valueCell.value = summaryRows.length
            ? { formula: `SUM(${col}13:${col}${12 + summaryRows.length})`, result: total(summaryRows, key) } : 0;
        valueCell.numFmt = key === 'faltas' || key === 'minutos' ? countFormat : hoursFormat;
        valueCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: colors.accent } };
        valueCell.fill = fill(colors.light);
        valueCell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
    summaryRows.forEach((values, index) => {
        const row = summary.addRow(values);
        styleDataRow(row, index, [1]);
        row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        row.height = Math.max(24, Math.ceil(values.colaborador.length / 26) * 13 + 6);
    });
    let summaryEnd = 13;
    if (summaryRows.length) {
        summaryEnd = addTotal(summary, summaryRows, 13,
            summaryColumns.slice(1).map(column => column.key).filter(key => key !== 'saldo' || monthIsValid), summaryColumns);
        summary.autoFilter = { from: 'A12', to: `K${12 + summaryRows.length}` };
        for (const col of ['D', 'F', 'J']) summary.addConditionalFormatting({ ref: `${col}13:${col}${12 + summaryRows.length}`,
            rules: [{ type: 'cellIs', operator: 'greaterThan', formulae: [0], style: { font: { color: { argb: colors.red }, bold: true } } }] });
    } else {
        summary.mergeCells('A13:K13');
        summary.getCell('A13').value = 'Sin registros para los filtros elegidos.';
        summary.getCell('A13').font = { name: 'Arial', size: 10, color: { argb: colors.muted } };
    }
    summary.pageSetup.printArea = `A1:K${summaryEnd}`;

    const detailColumns = [
        { key: 'numero', label: 'N.º', width: 5, style: { numFmt: '0' } },
        { key: 'fecha', label: 'Fecha', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
        { key: 'colaborador', label: 'Colaborador', width: 21 },
        { key: 'entrada', label: 'Entrada', width: 10, style: { numFmt: 'hh:mm AM/PM' } },
        { key: 'salida', label: 'Salida', width: 10, style: { numFmt: 'hh:mm AM/PM' } },
        { key: 'horas', label: 'Horas abonadas (h)', width: 12, style: { numFmt: hoursFormat } },
        { key: 'tardanza', label: 'Tardanza (min)', width: 11, style: { numFmt: countFormat } },
        { key: 'extras', label: 'Extras (h)', width: 11, style: { numFmt: hoursFormat } },
        { key: 'tipo', label: 'Tipo de registro', width: 22 },
        { key: 'notas', label: 'Observaciones', width: 45 }
    ];
    const detail = configureSheet('Detalle', detailColumns, 8);
    detail.mergeCells('A5:J5');
    detail.getCell('A5').value = 'Horas abonadas incluyen permisos y feriados. Los turnos en curso tienen horas pendientes. Las tardanzas y faltas conservan su historial aunque se justifiquen o recuperen.';
    detail.getCell('A5').font = { name: 'Arial', size: 10, color: { argb: colors.muted } };
    detail.getCell('A5').alignment = { wrapText: true, vertical: 'middle' };
    detail.getRow(5).height = 31;
    const detailRows = sorted.map((record, index) => {
        const isWork = record.type === 'Trabajo';
        const validWork = closedWork(record);
        const dateParts = (record.date || '').split('-').map(Number);
        let notes = getAttendanceDisplayNotes(record);
        if (record.type === 'Falta') notes += `${notes ? ' ' : ''}Ausencia: ${(getAbsenceRecordedMinutes(record) / 60).toFixed(2)} h. ${record.is_fully_justified ? 'Justificada.' : record.is_partially_justified ? 'Justificada parcialmente.' : 'Sin justificar.'}`;
        if (isWork && number(record.owed_minutes) < 0) notes += ` Tiempo recuperado: ${(-number(record.owed_minutes) / 60).toFixed(2)} h.`;
        if (record.type === 'Ajuste') notes += ` Ajuste de deuda: ${(-number(record.owed_minutes) / 60).toFixed(2)} h.`;
        return { numero: index + 1,
            fecha: dateParts.length === 3 && dateParts.every(Number.isFinite) ? new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2])) : null,
            colaborador: record.employee_name,
            entrada: isWork && record.check_in ? timeStringToMinutes(record.check_in) / 1440 : null,
            salida: isWork && record.check_out ? timeStringToMinutes(record.check_out) / 1440 : null,
            horas: isWork && !validWork ? null : numericHours(record),
            tardanza: Math.max(0, number(record.late_minutes)),
            extras: validWork ? Math.max(0, number(record.extra_minutes)) / 60 : null,
            tipo: isWork ? (!record.check_out ? 'Trabajo en curso' : !validWork ? 'Revisar horario' : 'Trabajo')
                : record.type === 'Falta' ? 'Inasistencia (Falta)' : record.type,
            notas: notes.trim() };
    });
    detailRows.forEach((values, index) => {
        const row = detail.addRow(values);
        styleDataRow(row, index, [3, 9, 10]);
        row.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
        row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        row.getCell(4).alignment = row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
        row.getCell(9).alignment = { wrapText: true, vertical: 'middle', horizontal: 'left' };
        row.getCell(10).alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
        const noteLines = values.notas.split(/\r?\n/).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 55)), 0);
        const nameLines = Math.ceil(values.colaborador.length / 24);
        row.height = Math.max(30, Math.min(409, Math.max(noteLines, nameLines) * 13 + 8));
        if (values.tipo === 'Trabajo en curso') row.getCell(9).font = { name: 'Arial', size: 10, bold: true, color: { argb: colors.amber } };
    });
    let detailEnd = 9;
    if (detailRows.length) {
        detailEnd = addTotal(detail, detailRows, 9, ['horas', 'tardanza', 'extras'], detailColumns);
        detail.mergeCells(`A${detailEnd}:E${detailEnd}`);
        detail.autoFilter = { from: 'A8', to: `J${8 + detailRows.length}` };
        detail.addConditionalFormatting({ ref: `G9:G${8 + detailRows.length}`,
            rules: [{ type: 'cellIs', operator: 'greaterThan', formulae: [0], style: { font: { color: { argb: colors.red }, bold: true } } }] });
        detail.addConditionalFormatting({ ref: `H9:H${8 + detailRows.length}`,
            rules: [{ type: 'cellIs', operator: 'greaterThan', formulae: [0], style: { font: { color: { argb: colors.green }, bold: true } } }] });
    } else {
        detail.mergeCells('C9:J9');
        detail.getCell('C9').value = 'Sin registros para los filtros elegidos.';
        detail.getCell('C9').font = { name: 'Arial', size: 10, color: { argb: colors.muted } };
    }
    detail.pageSetup.printArea = `A1:J${detailEnd}`;
    return workbook;
}

function setupExcelExport() {
    onClick({
        btnExportExcel: async () => {
            const button = byId('btnExportExcel');
            if (button.disabled) return;
            button.disabled = true;
            try {
                await loadExcelJS();
                const worker = byId('filterEmployee').value;
                const workerPart = worker === 'todos' ? '' : '_' + worker.replace(/[^\p{L}\p{N}_-]/gu, '_');
                await downloadWorkbook(createAttendanceExcelWorkbook(getFilteredAttendanceRecords()),
                    `Asistencias_NuevoHorizonte_${byId('filterMonth').value || 'Reporte'}${workerPart}.xlsx`);
            } catch (error) {
                console.error('No se pudo crear el Excel:', error);
                alert('Error al generar el archivo Excel: ' + error.message);
            } finally {
                button.disabled = false;
            }
        }
    });
}
