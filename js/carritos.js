// =======================================================
// CARRITOS E INFLABLES
// Lo que comparte con Locales está en alquileres-comun.js.
// =======================================================

const HISTORY = { tag: '[Carritos]', key: 'canchapro_historial_carritos', formatTime: formatHour };

const SNACKS = 'Carrito Snacks';
const INFLATABLES = 'Magia del rebote';

const RENTAL = {
    table: 'reservas_carritos',
    localKey: 'canchapro_reservas_carritos', // Donde se guardan las reservas si no hay conexión configurada
    newTitle: 'Nueva Reserva de Artículo',
    blockedTitle: 'Artículo Bloqueado',
    unitName: 'Alquileres',
    defaultHours: ['09:00', '10:00'],
    requiresDocument: true, // El DNI o RUC es obligatorio
    keepsAdvisor: true,     // Al editar, la reserva sigue a nombre de quien la hizo
    getItemName: booking => `${booking.categoria || 'Desconocida'} - ${booking.item || 'Popcorn'}`,
    getFavoriteName: booking => booking.item || 'Popcorn',
    calendarOptions: { displayEventTime: false, eventDisplay: 'block' },
    // Las reservas antiguas tienen el nombre de este inflable en mayúsculas
    prepareRows: rows => rows.map(row => (row.item || '').startsWith('INFLABLE FUNCITY')
        ? { ...row, item: row.item.replace('INFLABLE FUNCITY', 'Inflable Funcity') } : row),
    excel: {
        fileName: 'Reporte_Reservas_Carritos_e_inflables.xlsx',
        title: 'REPORTE GENERAL DE RESERVAS Y ESTADÍSTICAS - CARRITOS E INFLABLES',
        itemsTitle: 'INGRESOS POR ARTÍCULO',
        itemsHeaders: ['Categoría / Artículo', 'Reservas', 'Monto Alquileres'],
        columns: [
            { header: 'Categoría', key: 'categoria', width: 18 },
            { header: 'Artículo', key: 'item', width: 22 }
        ]
    }
};

const ARTICLES = {
    [SNACKS]: [
        'Pop corn', 'Algodón dulce', 'Manzana acaramelada', 'Manzana achocolatada', 'Churros', 'Donuts',
        'Mazamorra morada', 'Arroz con leche', 'Combinado', 'Helado', 'Panchos', 'Pan con hot dog',
        'Hamburguesa', 'Brochetas', 'Choripan', 'Mini salchipapa', 'Mini pan hot dog', 'Mini Burger',
        'Mini choripan', 'Wafles', 'Chicha morada', 'Inca Kola 300 ml', 'Coca Cola 300 ml', 'Fanta 300 ml', 'Agua cielo kids'
    ],
    [INFLATABLES]: [
        'Inflable Funcity', 'Cuatruple Resbalin', 'Escalando', 'Triple Resbalin', 'Pista de Obstaculos',
        'Inflables de destreza', 'Castillo de obstaculos', 'Tobogan Arcohiris', 'Castillo saltarin',
        'Tortuga saltarina', 'Bolikche Bunker', 'Rueda Rueda', 'Campo de Fútbol', 'Bumper Balls'
    ]
};

// Combos por cantidad de porciones: precio y lo que incluye cada uno
const COMBOS = {
    50: [
        [620, 'POP CORN ILIMITADO', 'Mini Hamburguesa (50)', 'Panchos (50)', '2 Carritos'],
        [660, 'POP CORN ILIMITADO', 'HELADOS (50)', 'MANZANA ACARAMELADA (50)', '2 CARRITOS'],
        [600, 'CHORIPAN (50)', 'CHURROS (50)', '2 CARRITOS'],
        [700, 'MINI HAMBURGUESA (50)', 'MINI SALCHIPAPA (50)', '1 CARRITOS'],
        [720, 'MINI HAMBURGUESA (50)', 'CHURROS (50)', 'ALGODÓN DULCE ILIMITADO', '2 CARRITOS'],
        [690, 'MINI HAMBURGUESA (50)', 'HELADOS (50)', 'PANCHOS (50)', '2 CARRITOS'],
        [840, 'MINI HAMBURGUESA (50)', 'CHURROS (50)', 'WAFFLES (50)', '2 CARRITOS'],
        [785, 'HELADOS (50)', 'CHURROS (50)', '3 CARRITOS'],
        [950, 'SALCHI PAPA (50)', 'CHURROS (50)', 'PANCHOS (50)', '2 CARRITOS']
    ],
    100: [
        [500, 'POP CORN (100)', 'ALGODON (100)', '2 CARRITOS'],
        [590, 'PANCHOS (100)', 'POP CORN ILIMITADO', '2 CARRITOS'],
        [1040, 'HAMBURGUESA (100)', 'CHURROS (100)', 'PANCHOS (100)', '2 CARRITOS'],
        [980, 'POP CORN ILIMITADO', 'MINI HAMBURGUESA (100)', 'PANCHOS (100)', '2 CARRITOS'],
        [970, 'POP CORN ILIMITADO', 'HELADOS (100)', 'PANCHOS (100)', '3 CARRITOS'],
        [920, 'POP CORN ILIMITADO', 'MANZANA ACARAMELADA (100)', 'PANCHOS (100)', '2 CARRITOS'],
        [930, 'POP CORN ILIMITADO', 'CHURROS (100)', 'PANCHOS (100)', '2 CARRITOS']
    ]
};
// Lista de todos los combos, numerados en orden: { item: 'Combo 1', name: 'COMBO 01', portions, price, contents }
const COMBO_LIST = Object.entries(COMBOS)
    .flatMap(([portions, combos]) => combos.map(([price, ...contents]) => ({ portions, price, contents })))
    .map((combo, index) => ({ ...combo, item: `Combo ${index + 1}`, name: `COMBO ${String(index + 1).padStart(2, '0')}` }));

const cloudBookings = createLiveTable({ table: RENTAL.table, ...RENTAL_CLOUD });

function setupPageListeners() {
    ['filterCarritos', 'filterInflables', 'filterAsesorCalendar'].forEach(id => byId(id).addEventListener('change', renderCalendarEvents));
    byId('btnCopySql').addEventListener('click', copySql);

    byId('bookingCategoria').addEventListener('change', event => showItemType(event.target.value, 'Articulos'));
    document.querySelectorAll('input[name="bookingTipoAlquiler"]').forEach(radio => radio.addEventListener('change', () =>
        showItemType(byId('bookingCategoria').value, radio.value, getCheckedArticles())));
    // Al cambiar la fecha, cambian los artículos que ya están reservados
    byId('bookingFecha').addEventListener('change', () => renderArticles(byId('bookingCategoria').value, getCheckedArticles()));
    byId('bookingItemsContainer').addEventListener('change', event => {
        if (event.target.name === 'bookingItem') {
            const quantity = event.target.closest('div').querySelector('.qty-container');
            if (quantity) quantity.style.display = event.target.checked ? 'block' : 'none';
        }
        updateTotalQuantity();
    });
    byId('bookingItemsContainer').addEventListener('input', updateTotalQuantity);
    byId('bookingCombosContainer').addEventListener('change', updateCombosDescription);

    byId('bookingIncluyeMovilidad').addEventListener('change', event => {
        if (!event.target.checked) setTransportPrice('');
        byId('containerPrecioMovilidad').style.display = event.target.checked ? 'block' : 'none';
    });
    byId('bookingPrecioMovilidad').addEventListener('input', event => setTransportPrice(event.target.value));
}

async function copySql() {
    const button = byId('btnCopySql');
    try {
        await navigator.clipboard.writeText(byId('sqlCode').innerText);
        button.classList.add('btn-success');
        setTimeout(() => button.classList.remove('btn-success'), 2000);
    } catch (err) {
        alert('No se pudo copiar el texto. Verifica los permisos de tu navegador.');
    }
}

// ------------------------------------------
// Artículos y combos del formulario
// ------------------------------------------

// Muestra los artículos o los combos. type: 'Articulos' o 'Combos' (los combos son solo de snacks)
function showItemType(category, type, checked = []) {
    const isCombo = type === 'Combos';
    byId('containerTipoAlquiler').style.display = category === SNACKS ? 'block' : 'none';
    document.querySelector(`input[name="bookingTipoAlquiler"][value="${type}"]`).checked = true;
    byId('containerArticulos').style.display = isCombo ? 'none' : 'block';
    byId('containerCombos').style.display = isCombo ? 'block' : 'none';
    if (isCombo) renderCombos(checked);
    else renderArticles(category, checked);
}

// Un artículo de snacks se guarda con su cantidad: "Churros (50)"
function isItem(savedItem, name) {
    return savedItem === name || (savedItem || '').startsWith(`${name} (`);
}

function findItemBooking(category, name, date, ignoreId) {
    return bookings.find(booking => booking.fecha_reserva === date && String(booking.id) !== ignoreId &&
        booking.categoria === category && isItem(booking.item, name));
}

// checked: artículos marcados, como se guardan ("Churros (50)")
function renderArticles(category, checked = []) {
    const container = byId('bookingItemsContainer');
    if (!ARTICLES[category]) {
        container.innerHTML = '<span style="color: var(--text-muted); font-size: 13px;">Seleccione una categoría primero...</span>';
        return;
    }
    const isSnack = category === SNACKS;
    const date = byId('bookingFecha').value;
    const id = byId('bookingId').value;
    const own = bookings.find(booking => String(booking.id) === id && booking.fecha_reserva === date); // La reserva que se está editando
    const articles = ARTICLES[category].map(name => {
        const isBooked = !(own && isItem(own.item, name)) && Boolean(findItemBooking(category, name, date, id));
        const saved = checked.find(item => item.startsWith(name));
        const [, quantity = 50] = (saved || '').match(/\((\d+)\)$/) || [];
        const isChecked = Boolean(saved) && !isBooked;
        const cursor = isBooked ? 'not-allowed' : 'pointer';
        return `
            <div style="display: flex; align-items: center; gap: 6px; user-select: none; opacity: ${isBooked ? '0.6' : '1'};">
                <label style="display: flex; align-items: center; gap: 6px; cursor: ${cursor}; font-size: 13px; flex: 1;">
                    <input type="checkbox" name="bookingItem" value="${name}" class="item-checkbox" style="width: 16px; height: 16px; cursor: ${cursor};" ${isChecked ? 'checked' : ''} ${isBooked ? 'disabled' : ''}>
                    <span style="${isBooked ? 'color: #ef4444; text-decoration: line-through; opacity: 0.7;' : 'color: var(--text-secondary);'}">${name}${isBooked ? ' <span style="font-size: 11px; color: #ef4444; margin-left: 4px;">(Reservado)</span>' : ''}</span>
                </label>
                ${isSnack ? `
                <div class="qty-container" style="display: ${isChecked ? 'block' : 'none'};">
                    <input type="number" class="item-qty-input" value="${quantity}" min="1" max="999" style="width: 60px; padding: 4px; border: 1px solid var(--border-color); border-radius: 4px; background: rgba(0,0,0,0.2); color: white; font-size: 13px; text-align: center;" ${isBooked ? 'disabled' : ''}>
                </div>
                ` : ''}
            </div>
        `;
    });
    container.innerHTML = `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px;">${articles.join('')}</div>${isSnack ? `
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; align-items: center; gap: 8px;">
            <span style="color: var(--text-muted); font-size: 13px;">Total cantidad:</span>
            <span id="totalQtyCounter" style="font-weight: 700; color: var(--primary); font-size: 15px;">0</span>
        </div>
    ` : ''}`;
    updateTotalQuantity();
}

// Artículos marcados: { name, quantity }. quantity es '' en los inflables
function readArticles() {
    return [...document.querySelectorAll('input[name="bookingItem"]:checked')].map(checkbox => {
        const quantity = checkbox.closest('div').querySelector('.item-qty-input');
        return { name: checkbox.value, quantity: quantity ? quantity.value : '' };
    });
}

function getCheckedArticles() {
    return readArticles().map(({ name, quantity }) => quantity ? `${name} (${quantity})` : name);
}

function updateTotalQuantity() {
    const counter = byId('totalQtyCounter');
    if (counter) counter.textContent = readArticles().reduce((sum, { quantity }) => sum + (parseInt(quantity, 10) || 0), 0);
}

function renderCombos(checked = []) {
    const groups = Object.keys(COMBOS).map((portions, index) => {
        const combos = COMBO_LIST.filter(combo => combo.portions === portions).map(({ item, name, price }) => `
            <div style="padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.05);">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; margin: 0;">
                    <input type="checkbox" name="bookingCombo" value="${item}" ${checked.some(saved => isItem(saved, item)) ? 'checked' : ''} style="accent-color: #ec4899; width: 16px; height: 16px;">
                    <span style="font-size: 14px; color: var(--text-primary); font-weight: 500;">${name} - S/. ${price}</span>
                </label>
            </div>
        `);
        return `<h5 style="margin: ${index ? 16 : 8}px 0 8px 8px; color: var(--primary); font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.8;">Combos de ${portions} Unidades / Porciones</h5>${combos.join('')}`;
    });
    byId('bookingCombosContainer').innerHTML = groups.join('');
    updateCombosDescription();
}

function readCombos() {
    const checked = [...document.querySelectorAll('input[name="bookingCombo"]:checked')].map(checkbox => checkbox.value);
    return COMBO_LIST.filter(({ item }) => checked.includes(item));
}

function updateCombosDescription() {
    const combos = readCombos();
    byId('combosDescriptionContainer').style.display = combos.length ? 'block' : 'none';
    byId('combosDescriptionContent').innerHTML = combos.map(({ name, contents }) => `
        <div style="margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px dashed rgba(255,255,255,0.1);">
            <strong style="color: #ec4899; display: block; margin-bottom: 4px;">${name}</strong>
            <div style="padding-left: 8px;">${contents.map(content => `- ${content}`).join('<br>')}</div>
        </div>
    `).join('');

    // Propone el precio de los combos si todavía no se escribió ninguno
    if (combos.length && !parseFloat(byId('bookingTotal').value)) {
        byId('bookingTotal').value = combos.reduce((sum, { price }) => sum + price, 0).toFixed(2);
        updatePendingAmount();
    }
}

// ------------------------------------------
// Movilidad: su precio se suma al total
// ------------------------------------------
let transportPrice = 0;

function setTransportPrice(value) {
    const price = toNumber(value);
    if (price !== transportPrice) {
        const total = readNumber('bookingTotal');
        byId('bookingTotal').value = Math.max(0, total - transportPrice + price).toFixed(2);
        updatePendingAmount();
    }
    transportPrice = price;
    if (value === '') byId('bookingPrecioMovilidad').value = '';
}

// ------------------------------------------
// Reserva: llenar el formulario y guardar
// ------------------------------------------

// El tipo de evento, el lugar, la referencia y la movilidad se guardan juntos en la columna tipo_evento:
// "Cumpleaños | Lugar: Huaral | Referencia: Frente al parque | Movilidad: Sí (S/. 20.00)"
function joinEventDetails({ eventType, place, reference, hasTransport, price }) {
    let text = eventType;
    if (place) text += ` | Lugar: ${place}`;
    if (reference) text += ` | Referencia: ${reference}`;
    if (hasTransport) text += price > 0 ? ` | Movilidad: Sí (S/. ${price.toFixed(2)})` : ' | Movilidad: Gratis';
    return text;
}

function splitEventDetails(text) {
    const [, rest, transport, price = ''] = text.match(/^([\s\S]*?)(?: \| Movilidad: (Sí|Gratis)(?: \(S\/\. ([\d.]+)\))?)?$/);
    const [beforeReference, reference = ''] = rest.split(' | Referencia: ');
    const [eventType, place = ''] = beforeReference.split(' | Lugar: ');
    return { eventType, place, reference, hasTransport: Boolean(transport), price };
}

function fillPageFields(booking) {
    const details = splitEventDetails((booking && booking.tipo_evento) || '');
    byId('bookingTipoEvento').value = details.eventType;
    byId('bookingLugar').value = details.place;
    byId('bookingReferencia').value = details.reference;
    byId('bookingIncluyeMovilidad').checked = details.hasTransport;
    byId('containerPrecioMovilidad').style.display = details.hasTransport ? 'block' : 'none';
    byId('bookingPrecioMovilidad').value = details.price;
    transportPrice = toNumber(details.price);

    const isCombo = Boolean(booking) && booking.categoria === 'Combo';
    const category = isCombo ? SNACKS : getCategory(booking);
    byId('bookingCategoria').value = category;
    showItemType(category, isCombo ? 'Combos' : 'Articulos', booking ? [booking.item] : []);
}

// Las reservas antiguas de inflables tienen la categoría "Juego Inflable"
function getCategory(booking) {
    const category = booking ? booking.categoria : '';
    return category === 'Juego Inflable' ? INFLATABLES : category;
}

function getFormBookings(common, id) {
    const isCombo = document.querySelector('input[name="bookingTipoAlquiler"]:checked').value === 'Combos';
    const category = isCombo ? 'Combo' : byId('bookingCategoria').value;
    const names = isCombo ? readCombos().map(({ item }) => item) : readArticles().map(({ name }) => name);
    const items = isCombo ? names : getCheckedArticles();
    if (!items.length) return { error: `Seleccione al menos un ${isCombo ? 'combo' : 'artículo'}.` };
    if (id && items.length > 1) {
        return { error: `Una reserva ya guardada tiene un solo ${isCombo ? 'combo' : 'artículo'}. Para agregar otro, crea una reserva nueva.` };
    }

    for (const name of names) {
        const other = findItemBooking(category, name, common.fecha_reserva, id);
        if (other) {
            return { error: `El artículo "${name}" ya está reservado para el ${common.fecha_reserva} por ${other.asesor_registro || 'otro asesor'}.` };
        }
    }
    const tipo_evento = joinEventDetails({
        eventType: byId('bookingTipoEvento').value,
        place: byId('bookingLugar').value,
        reference: byId('bookingReferencia').value.trim(),
        hasTransport: byId('bookingIncluyeMovilidad').checked,
        price: readNumber('bookingPrecioMovilidad')
    });
    return { rows: items.map(item => ({ ...common, categoria: category, item, tipo_evento })) };
}

function getHistoryDetails(rows) {
    return `reserva(s) para ${rows[0].nombre_cliente} (${rows.length} artículo/s) el ${rows[0].fecha_reserva}`;
}

function getWhatsAppText() {
    const isSnack = (byId('bookingCategoria').value || SNACKS) === SNACKS;
    const isCombo = document.querySelector('input[name="bookingTipoAlquiler"]:checked').value === 'Combos';
    const getText = id => byId(id).value.trim();
    const optional = (label, text) => text ? [`*${label}:* ${text}`] : []; // Los datos vacíos no se escriben
    const clientDoc = getClientDocumentInputs();
    const advisor = getText('bookingNotes');
    const transport = readNumber('bookingPrecioMovilidad');
    const pending = readNumber('bookingTotal') - readNumber('bookingAdelanto');
    const items = isCombo
        ? readCombos().map(({ name, contents }) => [`*${name}:*`, ...contents.map(content => `• ${content}`)].join('\n')).join('\n\n')
        : readArticles().map(({ name, quantity }) => `• ${quantity ? `${quantity} ` : ''}${name}`).join('\n');

    return [
        isSnack ? '📝 *RESERVA DE CARRITOS SNACKS* 🩷' : '📝 *RESERVA DE INFLABLES* 💛',
        '',
        `*Cliente:* ${getText('bookingName')}`,
        ...optional(clientDoc.tipo, clientDoc.numero),
        ...optional('Tipo de evento', getText('bookingTipoEvento')),
        `*Fecha de evento:* ${formatShortDate(byId('bookingFecha').value)}`,
        `*Hora:* ${formatTime12h(byId('bookingHoraInicio').value)} a ${formatTime12h(byId('bookingHoraFin').value)}`,
        ...optional('Lugar', getText('bookingLugar')),
        ...optional('Referencia', getText('bookingReferencia')),
        ...optional('Medio', getText('bookingSource')),
        ...optional('Asesor(a)', advisor === 'No asignado' ? '' : advisor),
        '',
        ...(isCombo ? [] : [isSnack ? '*Snacks:*' : '*Modelo de Inflable(s):*']),
        items || '* Ninguno seleccionado',
        '',
        ...(byId('bookingIncluyeMovilidad').checked
            ? [`✅ *Incluye movilidad (${transport > 0 ? `S/. ${transport.toFixed(2)}` : 'Gratis'})*`, ''] : []),
        `*Saldo pendiente a cancelar S/${pending.toFixed(2)}, antes de la instalación*`,
        ...optional('Observaciones', getText('bookingComment')),
        '',
        '*¡Gracias por la confianza!* 😊🙌🏼'
    ].join('\n');
}

// ------------------------------------------
// Calendario
// ------------------------------------------
const CATEGORY_STYLES = {
    [SNACKS]: { filterId: 'filterCarritos', color: '#db2777', className: 'event-popcorn' },
    [INFLATABLES]: { filterId: 'filterInflables', color: '#0284c7', className: 'event-castillo' }
};
const OTHER_STYLE = { color: '#ec4899', className: '' };

function getCalendarEvent(booking) {
    const { filterId, color, className } = CATEGORY_STYLES[getCategory(booking)] || OTHER_STYLE;
    const advisor = byId('filterAsesorCalendar').value;
    if (filterId && !byId(filterId).checked) return null;
    if (advisor !== 'TODOS' && booking.asesor_registro !== advisor) return null;
    const title = `[${booking.asesor_registro || 'Sin asesor'}] ${booking.item || ''}`;
    return { title, blockTitle: title, color, className };
}

function getTooltip(booking) {
    const { categoria: category = 'Carritos', item = '' } = booking;
    return {
        icon: '🍭',
        title: `${category} - ${item}`,
        className: `tooltip-categoria-${category.toLowerCase().replace(/\s+/g, '-')}`,
        place: ['Artículo', `${category} - ${item}`],
        details: [['Evento', booking.tipo_evento]]
    };
}

// Lista de asesoras que tienen reservas, para filtrar el calendario
function updatePageFilters() {
    const select = byId('filterAsesorCalendar');
    const current = select.value;
    const advisors = [...new Set(bookings.map(booking => booking.asesor_registro).filter(Boolean))].sort();
    select.innerHTML = '<option value="TODOS">Todas las asesoras</option>' +
        advisors.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join('');
    select.value = advisors.includes(current) ? current : 'TODOS';
}

// ------------------------------------------
// Estadísticas
// ------------------------------------------
function getRentedHours(booking) {
    const toHours = time => {
        const [hours, minutes] = time.split(':').map(Number);
        return hours + minutes / 60;
    };
    const duration = toHours(booking.hora_fin) - toHours(booking.hora_inicio);
    return duration > 0 ? duration : duration + 24;
}

function renderPageStats(records) {
    // Todos los artículos, aunque no se hayan alquilado este mes
    const items = new Map(Object.entries(ARTICLES).flatMap(([category, names]) => names.map(name => [`${category} - ${name}`, []])));
    groupBy(records, booking => `${booking.categoria} - ${booking.item}`).forEach((rows, name) => items.set(name, rows));
    renderStatsRows('tableStatsReport', [...items].map(([name, rows]) => [
        [name, 'font-weight: 500;'],
        [rows.length],
        [`${sumBy(rows, getRentedHours).toFixed(1)} h`],
        [formatMoney(sumBy(rows, getTotal)), 'font-weight: 600; color: #34d399;']
    ]));
    renderOccupancy(new Map([...items].map(([name, rows]) => [name, rows.length])));
}
