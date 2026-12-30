// =======================================================
// BUNGALOWS: formulario de reserva (abrir, calcular y copiar para WhatsApp)
// =======================================================
const bungalowInputs = [...document.querySelectorAll('input[name="bungalowSelect"]')];

let editState = null;              // Reserva que se edita: { id, groupIds }. Si es nueva, null.
let isTotalManuallyEdited = false; // El total se negoció: ya no se calcula solo
let stayNights = 1;                // Noches elegidas: se conservan al mover la fecha de ingreso
let typedAdvance = null;           // Adelanto escrito (null: todavía nada). Si el total baja se muestra recortado, sin perderse.
let typedDeposit = 0;              // Parte de un pago dividido que va en depósito

function setupBookingForm() {
    onClick({
        btnNewReservation: () => openBookingModal(),
        btnCloseBooking: () => closeModal('modalBooking'),
        btnDeleteBooking: handleDeleteBooking,
        btnCopyReservation: copyReservationDetails,
        btnCasaCompleta: toggleWholeHouse
    });
    byId('formBooking').addEventListener('submit', handleSaveBooking);
    byId('bookingDni').addEventListener('input', keepDigits);

    byId('bookingCheckIn').addEventListener('change', () => handleScheduleChange(stayNights));
    byId('bookingCheckOut').addEventListener('change', () => handleScheduleChange());
    byId('bookingHorario').addEventListener('change', () => handleScheduleChange(stayNights));
    bungalowInputs.forEach(input => input.addEventListener('change', handleBungalowChange));
    byId('bookingEditGroupToggle').addEventListener('change', () => {
        const rows = getEditedRows();
        if (rows.length) loadRowsIntoForm(rows);
    });

    ['bookingAdicionales', 'bookingNinosAdicionales', 'bookingHorasAntes', 'bookingHorasExtras', 'bookingAdicionalHoras']
        .forEach(id => byId(id).addEventListener('input', updateBookingForm));
    byId('bookingTotal').addEventListener('input', () => {
        isTotalManuallyEdited = true;
        updatePaymentFields();
    });
    ['bookingAdelanto', 'bookingPendiente', 'splitEfectivo', 'splitYape']
        .forEach(id => byId(id).addEventListener('input', () => updatePaymentFields(id)));
    byId('bookingPaymentType').addEventListener('change', () => {
        [typedDeposit] = splitInHalf(readNumber('bookingTotal')); // El pago dividido empieza mitad y mitad
        updatePaymentFields();
    });

    // Tocar una promoción la marca (y quita la otra); tocarla otra vez la desmarca
    Object.entries(PROMOS).forEach(([promo, { button }]) =>
        byId(button).addEventListener('click', () => selectPromo(getSelectedPromo() === promo ? '' : promo)));
}

// ------------------------------------------
// Abrir y llenar el formulario
// ------------------------------------------
function openBookingModal({ checkIn = getLocalDateString(), checkOut = addDays(checkIn, 1), horario = 'Día y Noche', bungalow = shownBungalow } = {}) {
    resetBookingForm('Nueva Reserva de Bungalow');
    byId('bookingHorario').value = horario;
    byId('bookingCheckIn').value = checkIn;
    byId('bookingCheckOut').value = checkOut;
    bungalowInputs.forEach(input => { input.checked = Number(input.value) === bungalow; });
    fillAdvisorSelect(getOperatorName());
    updateGuestLimits();
    handleScheduleChange();
    openModal('modalBooking');
}

// Reserva o bloqueo guardado
function openSavedBooking(id) {
    const booking = bookings.find(row => String(row.id) === String(id));
    if (!booking) return;
    if (isBlocked(booking)) openBlockModal(booking);
    else openBookingEditModal(booking);
}

function openBookingEditModal(booking) {
    const group = getBookingGroup(booking);
    resetBookingForm('Editar Reserva');
    editState = { id: booking.id, groupIds: group.map(row => row.id) };
    byId('btnDeleteBooking').classList.remove('hidden');

    // Una reserva de varios bungalows se edita completa, salvo que se desmarque
    byId('groupEditToggleContainer').style.display = group.length > 1 ? 'block' : 'none';
    byId('groupEditCount').textContent = group.length;

    byId('bookingName').value = booking.nombre_cliente || '';
    setClientDocumentInputs(booking.dni_cliente);
    byId('bookingHorario').value = booking.horario;
    byId('bookingCheckIn').value = booking.fecha_ingreso;
    byId('bookingCheckOut').value = booking.fecha_salida;

    const { vino, torta, cuatrimoto, promo, comment } = parseServiceNotes(getRowNotes(booking));
    byId('bookingVinoCant').value = vino;
    byId('bookingTorta').checked = torta;
    byId('bookingCuatrimoto').checked = cuatrimoto;
    byId('bookingComment').value = comment;
    selectPromo(promo);

    const source = booking.medio_contacto || 'Facebook';
    byId('bookingSource').value = source === 'WhatsApp' ? 'Estado WSP' : source;
    fillAdvisorSelect(booking.asesor_registro);
    selectPaymentType(booking.tipo_pago || 'Depósito');

    loadRowsIntoForm(group);
    openModal('modalBooking');
}

function resetBookingForm(title) {
    editState = null;
    isTotalManuallyEdited = false;
    typedAdvance = null;
    byId('formBooking').reset();
    byId('modalTitle').textContent = title;
    byId('btnDeleteBooking').classList.add('hidden');
    byId('groupEditToggleContainer').style.display = 'none';
    setClientDocumentInputs('');
    selectPaymentType('Depósito');
    selectPromo('');
    showFormError('bookingError');
}

// Filas que se van a cambiar o eliminar: todo el grupo o solo el bungalow que se abrió. Se buscan por los ids que tenía
// el grupo al abrir el formulario, para no tocar filas que otra asesora agregó después.
function getEditedRows() {
    if (!editState) return [];
    const ids = (byId('bookingEditGroupToggle').checked ? editState.groupIds : [editState.id]).map(String);
    return bookings.filter(row => ids.includes(String(row.id))).sort(byBungalow);
}

// Llena los bungalows, la ocupación, las horas extra y los montos con las filas indicadas, que ya vienen ordenadas
function loadRowsIntoForm(rows) {
    const [main] = rows;
    const sumField = field => sumBy(rows, row => toNumber(row[field]));
    const numbers = rows.map(row => Number(row.bungalow_numero));
    bungalowInputs.forEach(input => { input.checked = numbers.includes(Number(input.value)); });

    // Hasta 4 personas por bungalow; el resto son adicionales, que se guardan en la fila principal
    const getAdults = row => parseInt(row.adultos ?? 4, 10) || 0;
    const adicionales = sumBy(rows, row => Math.max(0, getAdults(row) - 4));
    const ninosAdicionales = sumField('ninos_pagantes');
    byId('bookingPersonas').value = sumBy(rows, row => Math.min(4, getAdults(row)));
    byId('bookingAdicionales').value = adicionales;
    byId('bookingNinoPequeno').value = sumField('ninos_gratis');
    byId('bookingNinosAdicionales').value = ninosAdicionales;
    updateGuestLimits();

    const { before, after } = getRowExtraHours(main);
    const extraHours = before + after;
    let extraHoursPrice = toNumber(main.adicional_horas);
    if (isLegacyExtraHoursRow(main) && extraHours > 0) {
        extraHoursPrice = Math.round(sumField('adicional_horas') / (extraHours * rows.length) * 100) / 100;
    }
    byId('bookingHorasAntes').value = before;
    byId('bookingHorasExtras').value = after;
    byId('bookingAdicionalHoras').value = extraHoursPrice;

    // Cada fila tiene su parte del total, del adelanto y del pago dividido
    const total = sumField('monto_total');
    byId('bookingTotal').value = total.toFixed(2);
    typedAdvance = sumField('monto_adelanto');
    typedDeposit = rows.every(row => row.tipo_pago === 'Dividido') ? sumField('monto_efectivo') : splitInHalf(total)[0];

    // Un total guardado distinto del que sale con las tarifas fue negociado: se respeta, salvo que ya se hayan cambiado
    // las fechas o el turno en el formulario
    const { fecha_ingreso: checkIn, fecha_salida: checkOut, horario } = main;
    const isSameSchedule = byId('bookingCheckIn').value === checkIn &&
        byId('bookingCheckOut').value === checkOut && byId('bookingHorario').value === horario;
    const expected = computeBookingPricing({
        checkIn, checkOut, horario, numBungalows: rows.length, adicionales, ninosAdicionales, extraHours, extraHoursPrice
    });
    isTotalManuallyEdited = isSameSchedule && Math.abs(total - expected.total) > 0.01;
    updateStay();
    updateBookingForm();
}

// Una reserva antigua puede tener un tipo de pago que ya no está en la lista (por ejemplo, "Efectivo"): se agrega solo
// para ella, para no cambiarlo al guardar
function selectPaymentType(type) {
    const select = byId('bookingPaymentType');
    [...select.options].filter(option => option.dataset.temporary).forEach(option => option.remove());
    if (![...select.options].some(option => option.value === type)) {
        const option = document.createElement('option');
        option.value = option.textContent = type;
        option.dataset.temporary = 'true';
        select.appendChild(option);
    }
    select.value = type;
}

function getSelectedPromo() {
    return Object.keys(PROMOS).find(promo => byId(PROMOS[promo].button).classList.contains('active')) || '';
}

function selectPromo(selected) {
    Object.entries(PROMOS).forEach(([promo, { button }]) => {
        byId(button).classList.toggle('active', promo === selected);
        byId(button).setAttribute('aria-pressed', String(promo === selected));
    });
    byId('promoHint').textContent = selected
        ? `Incluye: ${PROMOS[selected].detail.toLowerCase()}. Sale en el mensaje de WhatsApp.`
        : 'Si el cliente tiene promo, márcala y saldrá en el mensaje de WhatsApp.';
}

// ------------------------------------------
// Fechas, turno y bungalows
// ------------------------------------------

// En una computadora, mientras se escribe el año, la fecha pasa por valores como 0002-12-31
function hasFormDates() {
    return [byId('bookingCheckIn').value, byId('bookingCheckOut').value].every(date => date >= '2000');
}

// nights: al cambiar el ingreso o el turno, noches que debe durar la estadía para que no se pierda la salida elegida
function handleScheduleChange(nights) {
    const checkIn = byId('bookingCheckIn').value;
    if (checkIn < '2000') return;
    const horario = byId('bookingHorario').value;
    if (horario === 'Full Day') byId('bookingCheckOut').value = checkIn; // Sale el mismo día
    else if (nights) byId('bookingCheckOut').value = addDays(checkIn, horario === '9am a 12pm' ? 1 : nights);
    if (!hasFormDates()) return;
    isTotalManuallyEdited = false; // Cambió la reserva: el total vuelve a calcularse
    updateStay();
    updateBookingForm();
}

function updateStay() {
    stayNights = Math.max(1, daysBetween(byId('bookingCheckIn').value, byId('bookingCheckOut').value));
    byId('bookingCheckOut').disabled = byId('bookingHorario').value === 'Full Day';
}

const getSelectedBungalows = () => bungalowInputs.filter(input => input.checked).map(input => Number(input.value));

function handleBungalowChange() {
    showFormError('bookingError');
    isTotalManuallyEdited = false;
    updateGuestLimits();
    updateBookingForm();
}

// Personas y niños gratis que entran en los bungalows elegidos
function updateGuestLimits() {
    const count = getSelectedBungalows().length;
    const setLimit = (id, max) => {
        byId(id).max = max;
        if (readInteger(id) > max) byId(id).value = max;
    };
    const maxPeople = Math.max(1, count) * 4;
    setLimit('bookingPersonas', maxPeople);
    if (!readInteger('bookingPersonas')) byId('bookingPersonas').value = maxPeople;
    byId('bookingPersonasHelp').textContent = `Máximo ${maxPeople} personas (${Math.max(1, count)} bungalow(s) seleccionado(s)).`;
    setLimit('bookingNinoPequeno', Math.max(1, count));
    byId('bookingNinosHelp').textContent = `Máximo ${Math.max(1, count)} niño(s) (${count} bungalow(s) seleccionado(s)).`;
}

// Marca los bungalows que están ocupados en las fechas del formulario
function updateBungalowAvailability(interval) {
    const editedIds = getEditedRows().map(row => row.id);
    bungalowInputs.forEach(input => {
        const isBusy = Boolean(findCollision(Number(input.value), interval, editedIds));
        const card = input.closest('.bungalow-card');
        const status = card.querySelector('.bungalow-status');
        // Uno que ya estaba marcado no se desmarca solo (se perdería del grupo): al guardar se dice con quién se cruza
        input.disabled = isBusy && !input.checked;
        card.classList.toggle('disabled', input.disabled);
        status.textContent = isBusy ? 'Ocupado' : 'Disponible';
        status.className = `bungalow-status ${isBusy ? 'occupied' : 'available'}`;
    });

    const isWhole = bungalowInputs.every(input => input.checked);
    const isUnavailable = !isWhole && bungalowInputs.some(input => input.disabled);
    const button = byId('btnCasaCompleta');
    button.classList.toggle('active', isWhole);
    button.classList.toggle('unavailable', isUnavailable);
    button.setAttribute('aria-pressed', String(isWhole));
    if (isWhole) button.title = 'Quitar casa completa';
    else button.title = isUnavailable ? 'Algún bungalow está ocupado en estas fechas' : 'Reservar los 6 bungalows';
}

// Botón "Casa completa": marca los 6 bungalows o, si ya lo están, los desmarca
function toggleWholeHouse() {
    const isWhole = bungalowInputs.every(input => input.checked);
    const busy = isWhole ? [] : bungalowInputs.filter(input => input.disabled).map(input => input.value);
    if (busy.length) {
        const [place, verb] = busy.length > 1 ? ['los bungalows', 'están ocupados'] : ['el bungalow', 'está ocupado'];
        showFormError('bookingError', `La casa completa no está disponible en estas fechas: ${place} ${busy.join(', ')} ${verb}.`);
        return;
    }
    bungalowInputs.forEach(input => { input.checked = !isWhole; });
    handleBungalowChange();
}

// ------------------------------------------
// Precio y pagos
// ------------------------------------------

// before y after: horas extra antes del ingreso y después de la salida
function getFormExtraHours() {
    const [before, after] = ['bookingHorasAntes', 'bookingHorasExtras'].map(id => Math.max(0, readInteger(id)));
    return { before, after };
}

// Pone al día el formulario después de un cambio: horario real, precio, pagos y bungalows libres
function updateBookingForm() {
    if (!hasFormDates()) return;
    const checkIn = byId('bookingCheckIn').value;
    const checkOut = byId('bookingCheckOut').value;
    const horario = byId('bookingHorario').value;
    byId('bookingCheckOut').min = horario === 'Full Day' ? checkIn : addDays(checkIn, 1);

    const extraHours = getFormExtraHours();
    const { start, end } = getScheduleHours(horario, extraHours);
    byId('extraHoursHint').textContent = `Ingresa ${start} y sale ${end}.`;
    const totalExtraHours = extraHours.before + extraHours.after;
    byId('bookingAdicionalHoras').disabled = !totalExtraHours;
    if (!totalExtraHours) byId('bookingAdicionalHoras').value = 0;

    const pricing = computeBookingPricing({
        checkIn, checkOut, horario,
        numBungalows: getSelectedBungalows().length,
        adicionales: readInteger('bookingAdicionales'),
        ninosAdicionales: readInteger('bookingNinosAdicionales'),
        extraHours: totalExtraHours,
        extraHoursPrice: readNumber('bookingAdicionalHoras')
    });
    setTexts({
        breakdownBaseLabel: pricing.wholeHouse ? 'Precio Casa Completa:' : 'Precio Base:',
        breakdownBase: formatMoney(pricing.basePrice),
        breakdownGuests: formatMoney(pricing.guestsFee),
        breakdownExtras: formatMoney(pricing.extrasTotal)
    });
    if (!isTotalManuallyEdited) byId('bookingTotal').value = pricing.total.toFixed(2);

    updatePaymentFields();
    updateBungalowAvailability(getBookingInterval(checkIn, checkOut, horario, extraHours));
}

// Reparte el total entre adelanto y saldo y, si el pago es dividido, entre depósito y Yape.
// typedId: el campo que se está escribiendo, que no se toca.
function updatePaymentFields(typedId) {
    const total = readNumber('bookingTotal');
    const show = (id, amount) => { if (id !== typedId) byId(id).value = Math.max(0, amount).toFixed(2); };

    if (typedId === 'bookingAdelanto') typedAdvance = readNumber(typedId);
    if (typedId === 'bookingPendiente') typedAdvance = Math.max(0, total - readNumber(typedId));
    show('bookingAdelanto', Math.min(typedAdvance || 0, total));
    show('bookingPendiente', typedAdvance === null ? 0 : total - typedAdvance);

    const isSplit = byId('bookingPaymentType').value === 'Dividido';
    byId('splitPaymentRow').classList.toggle('hidden', !isSplit);
    if (!isSplit) return;
    if (typedId === 'splitEfectivo') typedDeposit = readNumber(typedId);
    if (typedId === 'splitYape') typedDeposit = Math.max(0, total - readNumber(typedId));
    const deposit = typedDeposit <= total || typedId === 'splitEfectivo' ? typedDeposit : splitInHalf(total)[0];
    show('splitEfectivo', deposit);
    show('splitYape', total - deposit);
}

// ------------------------------------------
// Copiar para WhatsApp
// ------------------------------------------

// "Jueves 31/12/26"
function formatLongDate(date) {
    const weekday = new Date(`${date}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long' });
    const [year, month, day] = date.split('-');
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day}/${month}/${year.slice(2)}`;
}

async function copyReservationDetails() {
    if (!hasFormDates()) {
        showFormError('bookingError', getBookingDateError());
        return;
    }
    const horario = byId('bookingHorario').value;
    const hours = getScheduleHours(horario, getFormExtraHours());
    const clientDoc = getClientDocumentInputs();
    const people = (readInteger('bookingPersonas') || 4) + readInteger('bookingAdicionales');
    const children = readInteger('bookingNinoPequeno') + readInteger('bookingNinosAdicionales');
    const advisor = byId('bookingNotes').value;
    const names = getSelectedBungalows().map(number => `N° ${number}`);
    const lastName = names.pop() || '';
    const promo = PROMOS[getSelectedPromo()];
    const pending = readNumber('bookingPendiente');

    const text = [
        '🏡 *RESERVA DE BUNGALOW* 🏡',
        '',
        `*Cliente:* ${byId('bookingName').value.trim()}`,
        ...(clientDoc.numero ? [`*${clientDoc.tipo}:* ${clientDoc.numero}`] : []),
        `*Fecha Ingreso:* ${formatLongDate(byId('bookingCheckIn').value)} - ${hours.start.toLowerCase()}`,
        `*Fecha Salida:* ${formatLongDate(byId('bookingCheckOut').value)} - ${hours.end.toLowerCase()}`,
        `*Cantidad:* ${people} persona${people > 1 ? 's' : ''}${children > 0 ? ` + ${children} niño(s)` : ''}`,
        ...(advisor ? [`*Asesor(a):* ${advisor}`] : []),
        `*Medio:* ${byId('bookingSource').value}`,
        names.length ? `*Bungalows:* ${names.join(', ')} y ${lastName}` : `*Bungalow:* ${lastName}`,
        ...(promo ? ['', `*${promo.title}*: ${promo.detail}`] : []),
        '',
        ...(pending <= 0
            ? [`*Total:* ${formatMoney(readNumber('bookingTotal'))} (Cancelado)`]
            : [`*Monto Adelantado:* ${formatMoney(readNumber('bookingAdelanto'))}`,
                `*Saldo pendiente por cancelar ${formatMoney(pending)}, para permitir ingreso*`]),
        '',
        '*¡Te esperamos!* ✨'
    ].join('\n');

    try {
        await navigator.clipboard.writeText(text);
        alert("¡Detalles de reserva copiados al portapapeles! Listo para pegar en WhatsApp.");
    } catch (error) {
        console.error('No se pudo copiar el texto:', error);
        alert(`Error al copiar texto: ${error}`);
    }
}
