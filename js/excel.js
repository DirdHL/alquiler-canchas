// =======================================================
// EXCEL: lo que comparten los reportes de todas las páginas
// La librería (ExcelJS) pesa mucho: solo se descarga cuando alguien pide un reporte.
// =======================================================
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const EXCEL_TEAL = 'FF0F766E';
const EXCEL_GREEN = 'FF10B981';
const EXCEL_DARK = 'FF1E293B';
const EXCEL_SLATE = 'FF334155';
const EXCEL_LINE = 'FFE2E8F0';
const EXCEL_WHITE = 'FFFFFFFF';
const EXCEL_ROW_COLORS = [EXCEL_WHITE, 'FFF8FAFC']; // Las filas alternan estos dos fondos
const EXCEL_MONEY = '"S/. "#,##0.00';
const EXCEL_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

let excelJsLoading = null;

function loadExcelJS() {
    if (typeof ExcelJS !== 'undefined') return Promise.resolve();
    if (!excelJsLoading) {
        excelJsLoading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = EXCELJS_URL;
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                excelJsLoading = null; // Permite volver a intentarlo
                reject(new Error('No se pudo descargar lo necesario para crear el Excel. Revisa tu internet e intenta otra vez.'));
            };
            document.head.appendChild(script);
        });
    }
    return excelJsLoading;
}

// Crea un libro, lo llena con fillWorkbook(workbook) y lo descarga. Mientras tanto, el botón queda desactivado.
async function downloadExcel(fileName, button, fillWorkbook) {
    button.disabled = true;
    try {
        await loadExcelJS();
        const workbook = new ExcelJS.Workbook();
        fillWorkbook(workbook);
        await downloadWorkbook(workbook, fileName);
    } catch (err) {
        console.error("Error al exportar:", err);
        alert("Ocurrió un error al generar el archivo Excel: " + err.message);
    } finally {
        button.disabled = false;
    }
}

async function downloadWorkbook(workbook, fileName) {
    const buffer = await workbook.xlsx.writeBuffer();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    link.download = fileName;
    link.click();
}

// "2026-12-31" → "Dic 2026"
function getExcelMonthLabel(date) {
    const [year, month] = date.split('-');
    return `${EXCEL_MONTHS[Number(month) - 1] || 'Otros'} ${year}`;
}

// Letra de una columna: 1 → A, 27 → AA
function getColLetter(column) {
    let letters = '';
    for (let rest = column; rest > 0; rest = Math.floor((rest - 1) / 26)) {
        letters = String.fromCharCode(65 + (rest - 1) % 26) + letters;
    }
    return letters;
}

function roundMoney(amount) {
    return Number(amount.toFixed(2));
}

// ------------------------------------------
// Estilos
// ------------------------------------------
function excelFill(color) {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
}

function excelBorder(color, bottomStyle = 'thin') {
    const line = style => ({ style, color: { argb: color } });
    return { top: line('thin'), left: line('thin'), bottom: line(bottomStyle), right: line('thin') };
}

// Todas las celdas con el mismo aspecto comparten un solo estilo: con miles de celdas, el archivo se arma mucho más rápido
const excelStyles = new Map();

function excelStyle({ color, fill, align = 'left', size = 10, bold = true, border = EXCEL_LINE, money = false }) {
    const key = [color, fill, align, size, bold, border, money].join('|');
    if (!excelStyles.has(key)) {
        excelStyles.set(key, {
            font: { name: 'Outfit', size, ...(bold && { bold }), ...(color && { color: { argb: color } }) },
            fill: excelFill(fill),
            alignment: { vertical: 'middle', horizontal: align },
            border: excelBorder(border),
            ...(money && { numFmt: EXCEL_MONEY })
        });
    }
    return excelStyles.get(key);
}

// ------------------------------------------
// Hojas
// ------------------------------------------

// Hoja de resumen. Se escribe de arriba hacia abajo: cada función agrega una fila y pasa a la siguiente.
function addSummarySheet(workbook, columnWidths) {
    const sheet = workbook.addWorksheet('📊 RESUMEN', { properties: { tabColor: { argb: EXCEL_TEAL } } });
    sheet.views = [{ showGridLines: false }];
    columnWidths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
    let row = 1;

    // cells: [valor, estilo] de cada celda
    function writeRow(height, cells) {
        cells.forEach(([value, style], index) => {
            const cell = sheet.getCell(row, index + 1);
            cell.value = value;
            cell.style = style;
        });
        sheet.getRow(row).height = height;
        row++;
    }

    function writeTitle(title, columns, { fill = EXCEL_SLATE, size = 11, height = 24 } = {}) {
        writeRow(height, [[title, excelStyle({ color: EXCEL_WHITE, fill, size, align: 'center' })]]);
        sheet.mergeCells(row - 1, 1, row - 1, columns);
    }

    return {
        writeRow,
        writeTitle,
        getRow: () => row, // La fila que se va a escribir (para las fórmulas)
        skipRows(count) { row += count; },
        // Título y encabezados de una tabla. columns: cuántas columnas ocupa el título
        writeTable(title, headers, { columns = headers.length, fill } = {}) {
            writeTitle(title, columns, { fill });
            writeRow(22, headers.map(header => [header, excelStyle({ color: EXCEL_WHITE, fill: EXCEL_DARK, align: 'center' })]));
        },
        // Un nombre, una cantidad y uno o más montos. La cantidad y los montos pueden ser fórmulas.
        writeValues(label, count, amounts, { fill = EXCEL_WHITE, height = 20, isTotal = false } = {}) {
            const color = isTotal ? EXCEL_WHITE : EXCEL_TEAL;
            writeRow(height, [
                [label, excelStyle({ color: isTotal ? EXCEL_WHITE : EXCEL_DARK, fill, border: isTotal ? EXCEL_TEAL : EXCEL_LINE })],
                [count, excelStyle({ color, fill })],
                ...amounts.map(amount => [amount.formula ? amount : roundMoney(amount), excelStyle({ color, fill, align: 'right', money: true })])
            ]);
        }
    };
}

// Hoja con una lista. Cada columna: { header, key, width, align, money }
function addListSheet(workbook, name, columns, rows, { headerColor = EXCEL_TEAL, ...options } = {}) {
    const sheet = workbook.addWorksheet(name, options);
    sheet.views = [{ showGridLines: true }];
    sheet.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
    sheet.autoFilter = `A1:${getColLetter(columns.length)}1`;

    const headerStyle = {
        fill: excelFill(headerColor),
        font: { name: 'Outfit', color: { argb: EXCEL_WHITE }, bold: true, size: 11 },
        alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
        border: excelBorder(EXCEL_DARK, 'medium')
    };
    const headerRow = sheet.getRow(1);
    headerRow.height = 26;
    headerRow.eachCell(cell => { cell.style = headerStyle; });

    const rowStyles = ['FFF8FAFC', EXCEL_WHITE].map(fill =>
        columns.map(({ align, money }) => excelStyle({ fill, align, money, bold: false })));
    rows.forEach((values, index) => {
        const row = sheet.addRow(values);
        row.height = 20;
        row.eachCell((cell, column) => { cell.style = rowStyles[index % 2][column - 1]; });
    });
    return sheet;
}

// Clientes sin repetir: por DNI o, si no lo tiene, por nombre. getClient(row): { name, dni, advisor, medio }
function groupClients(rows, getClient) {
    const clients = new Map();
    rows.forEach(row => {
        const { name, dni, advisor, medio } = getClient(row);
        const clientName = capitalizeName(name) || 'Desconocido';
        const clientDni = (dni || '').trim();
        const key = clientDni || clientName.toLowerCase();
        if (!clients.has(key)) clients.set(key, { name: clientName, dni: clientDni, advisors: new Set(), medios: new Set(), rows: [] });
        const client = clients.get(key);
        if (clientName !== 'Desconocido') client.name = clientName; // Se queda con el último nombre escrito
        const advisorName = capitalizeName(advisor);
        if (advisorName && advisorName !== 'Sin Asesor') client.advisors.add(advisorName);
        if ((medio || '').trim()) client.medios.add(medio.trim());
        client.rows.push(row);
    });
    return [...clients.values()].map(({ name, dni, advisors, medios, rows: ownRows }) => ({
        nombre: name,
        dni,
        asesores: [...advisors].join(', ') || 'Sin asesor',
        medios: [...medios].join(', ') || 'Ninguno',
        rows: ownRows
    }));
}
