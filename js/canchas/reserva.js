// =======================================================
// CANCHAS: formulario de reserva (abrir, precio, guardar, eliminar y copiar para WhatsApp)
// =======================================================

const modalBooking = document.getElementById('modalBooking');
const formBooking = document.getElementById('formBooking');
const modalTitle = document.getElementById('modalTitle');
const bookingError = document.getElementById('bookingError');
const btnSaveBooking = document.getElementById('btnSaveBooking');
const btnDeleteBooking = document.getElementById('btnDeleteBooking');
const btnCopyReservation = document.getElementById('btnCopyReservation');

const bookingIdInput = document.getElementById('bookingId');
const bookingIsBlockInput = document.getElementById('bookingIsBlock');
const bookingIsAllDayInput = document.getElementById('bookingIsAllDay');
const bookingNameInput = document.getElementById('bookingName');
const bookingDniInput = document.getElementById('bookingDni');
const bookingCourtInput = document.getElementById('bookingCourt');
const bookingSportInput = document.getElementById('bookingSport');
const bookingDateInput = document.getElementById('bookingDate');
const bookingStartTimeInput = createTimeInput(BOOKING_TIME, 'start');
const bookingEndTimeInput = createTimeInput(BOOKING_TIME, 'end');
const bookingNotesInput = document.getElementById('bookingNotes'); // Asesor
const customAsesorGroup = document.getElementById('customAsesorGroup');
const bookingNotesCustomInput = document.getElementById('bookingNotesCustom');
const bookingSourceInput = document.getElementById('bookingSource'); // Medio (la opción de agregar otro es de medios-contacto.js)
const bookingPelotaInput = document.getElementById('bookingPelota');
const bookingChalecoInput = document.getElementById('bookingChaleco');

const bookingPaymentTypeInput = document.getElementById('bookingPaymentType');
const splitPaymentRow = document.getElementById('splitPaymentRow');
const splitEfectivoInput = document.getElementById('splitEfectivo');
const splitYapeInput = document.getElementById('splitYape');
const promoContainer = document.getElementById('promoContainer'); // La promoción de 1 hora gratis solo existe en Polideportivo
const bookingPromoInput = document.getElementById('bookingPromo');
const bookingTotalContainer = document.getElementById('bookingTotalContainer');
const bookingTotalNote = document.getElementById('bookingTotalNote');
const bookingPriceInput = document.getElementById('bookingPriceInput');
let isPriceUserModified = false;

function setupBookingForm() {
    document.getElementById('btnNewReservation').addEventListener('click', () => openBookingModal());
    document.getElementById('btnCloseBooking').addEventListener('click', closeBookingModal);
    formBooking.addEventListener('submit', handleSaveBooking);
    btnDeleteBooking.addEventListener('click', handleDeleteBooking);
    btnCopyReservation.addEventListener('click', handleCopyReservation);

    bookingIsBlockInput.addEventListener('click', event => {
        const isBlock = bookingIsBlockInput.checked;
        if (requestAdminPassword(isBlock ? "bloquear la cancha" : "desbloquear la cancha")) toggleBlockFields(isBlock);
        else event.preventDefault();
    });
    bookingIsAllDayInput.addEventListener('change', () => toggleAllDayFields(bookingIsAllDayInput.checked));

    bookingDniInput.addEventListener('input', () => {
        bookingDniInput.value = bookingDniInput.value.replace(/[^0-9]/g, '');
    });
    bookingNotesInput.addEventListener('change', () => {
        const isOther = bookingNotesInput.value === 'Otro...';
        customAsesorGroup.classList.toggle('hidden', !isOther);
        bookingNotesCustomInput.required = isOther;
        if (isOther) {
            bookingNotesCustomInput.value = '';
            bookingNotesCustomInput.focus();
        }
    });

    // Al cambiar la hora de inicio, la de fin queda una hora después
    BOOKING_TIME.start.forEach(id => document.getElementById(id).addEventListener('change', () => {
        const startTime = bookingStartTimeInput.value;
        if (startTime) bookingEndTimeInput.value = oneHourLater(startTime);
        updateModalCalculatedTotal();
    }));
    BOOKING_TIME.end.forEach(id => document.getElementById(id).addEventListener('change', updateModalCalculatedTotal));
    setupAmCheckbox(BOOKING_TIME, updateModalCalculatedTotal);

    // Cada sede ajusta otros campos según la cancha, el deporte o la fecha, y luego se recalcula el precio
    Object.entries({ court: bookingCourtInput, sport: bookingSportInput, date: bookingDateInput }).forEach(([field, input]) => {
        input.addEventListener('change', () => {
            applyVenueRules(field);
            updateModalCalculatedTotal();
        });
    });
    setupToggleListeners('pelota');
    setupToggleListeners('chaleco');

    bookingPriceInput.addEventListener('input', () => {
        isPriceUserModified = true;
        updateModalCalculatedTotal();
    });
    [[document.getElementById('btnResetPrice'), 'click'], [bookingPromoInput, 'change']].forEach(([element, eventName]) => {
        if (element) element.addEventListener(eventName, () => {
            isPriceUserModified = false;
            updateModalCalculatedTotal();
        });
    });

    // Pago dividido: al escribir un monto, el otro se completa con lo que falta para el total
    bookingPaymentTypeInput.addEventListener('change', () => {
        const isSplit = bookingPaymentTypeInput.value === 'Dividido';
        splitPaymentRow.classList.toggle('hidden', !isSplit);
        if (!isSplit) return;
        splitEfectivoInput.value = updateModalCalculatedTotal().toFixed(2);
        splitYapeInput.value = '0.00';
    });
    splitEfectivoInput.addEventListener('input', updateModalCalculatedTotal);
    splitYapeInput.addEventListener('input', () => {
        const typed = splitYapeInput.value;
        const total = updateModalCalculatedTotal();
        splitEfectivoInput.value = Math.max(0, total - toNumber(typed)).toFixed(2);
        splitYapeInput.value = typed;
    });
}

function applyVenueRules(field) {
    if (VENUE.applyFormRules) VENUE.applyFormRules(field);
}

// En Las Brisas y en el Polideportivo cada cancha es de un solo deporte
function getCourtSport(court) {
    return String(court || '').includes('Vóley') ? 'Vóley' : 'Fútbol';
}

// ------------------------------------------
// Abrir y llenar el formulario
// ------------------------------------------

// booking: la reserva que se edita. defaults: datos ya elegidos para una reserva nueva (fecha, hora, cancha y deporte).
function openBookingModal(booking = null, defaults = null) {
    bookingModalIsAdmin = false;
    if (!booking && isModalOpen(modalBooking)) return; // Ya hay una reserva nueva en pantalla

    const isBlock = Boolean(booking) && booking.sport === 'Bloqueo';
    formBooking.reset();
    isPriceUserModified = false;
    if (VENUE.prepareForm) VENUE.prepareForm(booking);
    bookingError.style.display = 'none';
    setSaving(false);
    closeSidebar();

    modalTitle.textContent = booking ? 'Editar Reserva' : 'Nueva Reserva';
    bookingIdInput.value = booking ? booking.id : '';
    btnDeleteBooking.classList.toggle('hidden', !booking);
    bookingIsBlockInput.checked = isBlock;
    toggleBlockFields(isBlock);
    if (booking) fillFormWithBooking(booking, isBlock);
    else fillFormWithDefaults(defaults);

    applyVenueRules('court');
    updateModalCalculatedTotal();
    openModal(modalBooking);
    lucide.createIcons();
}

function closeBookingModal() {
    closeModal(modalBooking);
}

function fillFormWithBooking(booking, isBlock) {
    bookingNameInput.value = isBlock ? getBlockReason(booking.name) : booking.name;
    bookingDniInput.value = isBlock ? '' : (booking.dni || '');
    bookingCourtInput.value = booking.court;
    bookingSportInput.value = isBlock ? 'Fútbol' : booking.sport;
    bookingDateInput.value = booking.date;
    fillFormTimes(booking.start_time, booking.end_time);
    const isAllDay = isBlock && bookingStartTimeInput.value === '06:00' && bookingEndTimeInput.value === '23:00';
    bookingIsAllDayInput.checked = isAllDay;
    toggleAllDayFields(isAllDay);

    populateAsesoresDropdown(booking.notes || '');
    setToggleValue('pelota', isYes(booking.pelota));
    setToggleValue('chaleco', isYes(booking.chaleco));
    if (bookingPromoInput) bookingPromoInput.checked = !isBlock && isPromoReservation(booking);

    // Una reserva antigua puede tener un medio que ya no está en la lista
    const medio = (!isBlock && booking.medio) || 'Cliente frecuente';
    if (!bookingSourceInput.querySelector(`option[value="${medio}"]`)) addOption(bookingSourceInput, medio);
    bookingSourceInput.value = medio;

    const paymentType = isBlock ? 'Efectivo' : getCleanPaymentType(booking.tipo_pago);
    const isSplit = paymentType.startsWith('Dividido');
    bookingPaymentTypeInput.value = isSplit ? 'Dividido' : paymentType;
    splitPaymentRow.classList.toggle('hidden', !isSplit);
    if (isSplit) {
        const half = updateModalCalculatedTotal() / 2;
        const split = parseSplitPayment(paymentType) || { efectivo: half, yape: half };
        splitEfectivoInput.value = split.efectivo.toFixed(2);
        splitYapeInput.value = split.yape.toFixed(2);
    }
}

function fillFormWithDefaults(defaults) {
    const { date, start_time, end_time, court, sport } =
        defaults || { date: getLocalDateString(new Date()), start_time: '14:00', end_time: '15:00' };
    bookingDateInput.value = date;
    // Se propone una hora como mínimo
    const isTooShort = start_time && (!end_time || (!VENUE.allowShortBookings && getDurationInMinutes(start_time, end_time) < 60));
    fillFormTimes(start_time, isTooShort ? oneHourLater(start_time) : end_time);

    setToggleValue('pelota', false);
    setToggleValue('chaleco', false);
    if (court) bookingCourtInput.value = court;
    if (sport && !VENUE.sportFromCourt) {
        bookingSportInput.value = sport;
        if (sport === 'Vóley') setToggleValue('pelota', true);
    }
    bookingSourceInput.value = 'Cliente frecuente';
    bookingPaymentTypeInput.value = 'Yape';
    splitPaymentRow.classList.add('hidden');
    if (bookingPromoInput) bookingPromoInput.checked = false;
    populateAsesoresDropdown();
}

function fillFormTimes(startTime, endTime) {
    const start = (startTime || '').substring(0, 5);
    const end = (endTime || '').substring(0, 5);
    setAmOptions(BOOKING_TIME, [start, end].some(time => time && parseInt(time, 10) < 12));
    bookingStartTimeInput.value = start;
    bookingEndTimeInput.value = end;
}

function addOption(select, value, label = value) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
    return option;
}

// Lista de asesores: quien usa este equipo y los que ya aparecen en las reservas
function populateAsesoresDropdown(selectedName = '') {
    const currentUser = capitalizeName(localStorage.getItem('canchapro_user_name'));
    const selected = capitalizeName(selectedName) || currentUser;
    const usedNames = [...new Set(allEvents.map(booking => booking.notes))].map(capitalizeName);
    const advisors = new Set([currentUser, ...usedNames, selected].filter(name => name && name !== 'Otro...'));

    bookingNotesInput.innerHTML = '';
    advisors.forEach(name => addOption(bookingNotesInput, name));
    addOption(bookingNotesInput, 'Otro...', 'Otro... (Escribir nombre)');
    if (selected) bookingNotesInput.value = selected;
    customAsesorGroup.classList.add('hidden');
    bookingNotesCustomInput.required = false;
}

// Al bloquear una cancha sobran los datos del cliente y del pago, y se pueden elegir todas las canchas a la vez
function toggleBlockFields(isBlock) {
    const setVisible = (element, isVisible, display = '') => {
        if (element) element.style.display = isVisible ? display : 'none';
    };
    ['groupDni', 'rowEquipamiento', 'rowMedioPago'].forEach(id => setVisible(document.getElementById(id), !isBlock));
    if (!VENUE.sportHidden) setVisible(document.getElementById('groupSport'), !isBlock);
    setVisible(promoContainer, !isBlock, 'flex');
    setVisible(document.getElementById('groupAllDay'), isBlock, 'flex');

    const nameLabel = document.querySelector('label[for="bookingName"]');
    if (nameLabel) nameLabel.textContent = isBlock ? 'Motivo del Bloqueo *' : 'Nombre del Cliente *';
    bookingNameInput.placeholder = isBlock ? 'Ej. Mantenimiento, Evento privado...' : 'Nombre del cliente';
    // Un campo obligatorio que está oculto impediría guardar
    [bookingSportInput, bookingSourceInput, bookingPaymentTypeInput].forEach(input => { input.required = !isBlock; });

    const { value: allCourts, label } = VENUE.allCourts;
    const allCourtsOption = bookingCourtInput.querySelector(`option[value="${allCourts}"]`);
    if (isBlock) {
        if (!allCourtsOption) {
            const option = document.createElement('option');
            option.value = allCourts;
            option.textContent = label;
            bookingCourtInput.insertBefore(option, bookingCourtInput.firstChild);
        }
        bookingCourtInput.value = allCourts;
    } else {
        if (allCourtsOption) allCourtsOption.remove();
        if (!bookingCourtInput.value || bookingCourtInput.value === allCourts) bookingCourtInput.value = VENUE.defaultCourt;
        bookingIsAllDayInput.checked = false;
        toggleAllDayFields(false);
    }
    applyVenueRules('court');
    updateModalCalculatedTotal();
}

function toggleAllDayFields(isAllDay) {
    if (isAllDay) {
        bookingStartTimeInput.value = "06:00";
        bookingEndTimeInput.value = "23:00";
    }
    bookingStartTimeInput.disabled = isAllDay;
    bookingEndTimeInput.disabled = isAllDay;
}

// Botones "Sí / No" de la pelota y los chalecos. type: 'pelota' o 'chaleco'.
function setToggleValue(type, value) {
    const input = type === 'pelota' ? bookingPelotaInput : bookingChalecoInput;
    input.value = String(value);
    document.querySelectorAll(`#${type}Toggle .btn-toggle`).forEach(button => {
        const isSelected = button.getAttribute('data-value') === String(value);
        button.classList.toggle('active-si', isSelected && value);
        button.classList.toggle('active-no', isSelected && !value);
    });
}

function setupToggleListeners(type) {
    document.querySelectorAll(`#${type}Toggle .btn-toggle`).forEach(button => button.addEventListener('click', () => {
        setToggleValue(type, button.getAttribute('data-value') === 'true');
        updateModalCalculatedTotal();
    }));
}

// ------------------------------------------
// Tarifas y precio
// ------------------------------------------

// Las tarifas se cambian en la ventana de estadísticas y se guardan en este equipo.
// Los valores iniciales de cada sede están en VENUE.rates.
function getRate(name) {
    const stored = localStorage.getItem(VENUE.rateKey(name));
    const rate = stored === null || stored.trim() === '' ? NaN : Number(stored);
    return Number.isFinite(rate) && rate >= 0 ? rate : VENUE.rates[name];
}

// Horas de una reserva; 0 si todavía falta elegir la hora de inicio o de fin
function getBookingHours(startTime, endTime) {
    return startTime && endTime ? getDurationInMinutes(startTime, endTime) / 60 : 0;
}

const NO_INCOME = { durationHours: 0, courtIncome: 0, pelotaIncome: 0, chalecoIncome: 0, total: 0, equipmentIncluded: false };

// Suma al precio de la cancha la pelota y los chalecos, si se cobran aparte
function createIncome(durationHours, courtIncome, { pelota, chaleco, equipmentIncluded = false, ...details }) {
    const pelotaIncome = isYes(pelota) && !equipmentIncluded ? getRate('pelota') : 0;
    const chalecoIncome = isYes(chaleco) && !equipmentIncluded ? getRate('chaleco') : 0;
    return { ...details, durationHours, courtIncome, pelotaIncome, chalecoIncome, total: courtIncome + pelotaIncome + chalecoIncome, equipmentIncluded };
}

// Fútbol en Los Pinos y Las Brisas. De viernes a domingo hay una tarifa de 3:00 a 6:00 p. m. y otra desde las 6:00 p. m.
// hasta el cierre; las dos incluyen pelota y chalecos. rateName: con qué tarifa se cobra la cancha.
function calculateFootballIncome({ date, startTime, endTime, pelota, chaleco }, rateName) {
    const hours = getBookingHours(startTime, endTime);
    if (!hours) return NO_INCOME;
    const isWeekend = Boolean(date) && [5, 6, 0].includes(new Date(`${getBusinessDate(date, startTime)}T12:00:00`).getDay());
    if (!isWeekend) return createIncome(hours, hours * getRate(rateName), { pelota, chaleco });

    const start = parseTimeToMinutes(startTime);
    const end = start + hours * 60;
    // Horas de la reserva dentro de una franja del día (o de la misma franja del día siguiente)
    const hoursBetween = (from, to) => [0, 1440].reduce((sum, day) =>
        sum + Math.max(0, Math.min(end, day + to) - Math.max(start, day + from)), 0) / 60;
    const afternoon = hoursBetween(15 * 60, 18 * 60);
    const night = hoursBetween(18 * 60, 24 * 60) + hoursBetween(0, 6 * 60);
    const courtIncome = (hours - afternoon - night) * getRate(rateName) +
        afternoon * getRate(`viedom_36_${rateName}`) + night * getRate(`viedom_612_${rateName}`);
    return createIncome(hours, courtIncome, { pelota, chaleco, equipmentIncluded: afternoon + night > 0 });
}

// Lista de precios que se le puede mostrar al cliente (el Polideportivo no tiene)
function setupTarifario() {
    const modalTarifario = document.getElementById('modalTarifario');
    if (!modalTarifario) return;
    document.getElementById('btnOpenTarifario').addEventListener('click', () => {
        closeSidebar();
        document.querySelectorAll('[data-rate]').forEach(element => {
            element.textContent = getRate(element.getAttribute('data-rate')).toFixed(2);
        });
        openModal(modalTarifario);
    });
    document.getElementById('btnCloseTarifario').addEventListener('click', () => closeModal(modalTarifario));
}

// Muestra el total que corresponde a los datos del formulario y lo devuelve
function updateModalCalculatedTotal() {
    const isBlock = bookingIsBlockInput.checked;
    bookingTotalContainer.style.display = isBlock ? 'none' : 'flex';
    if (promoContainer) promoContainer.style.display = isBlock ? 'none' : 'flex';
    if (isBlock) return 0;

    const income = calculateBookingIncome({
        date: bookingDateInput.value,
        startTime: bookingStartTimeInput.value,
        endTime: bookingEndTimeInput.value,
        court: bookingCourtInput.value,
        sport: bookingSportInput.value,
        pelota: bookingPelotaInput.value,
        chaleco: bookingChalecoInput.value,
        isPromo: Boolean(bookingPromoInput && bookingPromoInput.checked)
    });
    const isManual = isPriceUserModified && bookingPriceInput.value !== '';
    const total = isManual ? toNumber(bookingPriceInput.value) : income.total;
    if (!isManual) bookingPriceInput.value = total.toFixed(2);

    let note = 'Calculado automáticamente';
    if (isManual) note = 'Modificado manualmente';
    else if (income.isPromo) note = `Promo aplicada (1h gratis): -S/. ${income.promoDiscount.toFixed(2)}`;
    else if (income.equipmentIncluded) note = 'Calculado (incluye pelota y chalecos)';
    bookingTotalNote.textContent = note;
    bookingTotalNote.style.color = !isManual && income.isPromo ? '#fbbf24' : 'var(--text-muted)';

    // Si cambia el total de un pago dividido, la diferencia va a Yape
    if (bookingPaymentTypeInput.value === 'Dividido') {
        splitYapeInput.value = Math.max(0, total - toNumber(splitEfectivoInput.value)).toFixed(2);
    }
    return total;
}

// Ingreso de una reserva guardada
function getEventIncome(booking) {
    return calculateBookingIncome({
        date: booking.date,
        startTime: booking.start_time,
        endTime: booking.end_time,
        court: booking.court,
        sport: booking.sport,
        pelota: booking.pelota,
        chaleco: booking.chaleco,
        isPromo: isPromoReservation(booking)
    });
}

function isYes(value) {
    return value === true || value === 'true';
}

// La promoción de 1 hora gratis se guarda como una marca en el tipo de pago: "Yape [PROMO 1H]"
function isPromoReservation(booking) {
    return (booking.tipo_pago || '').includes('[PROMO 1H]');
}

function getCleanPaymentType(tipoPago) {
    return (tipoPago || 'Efectivo').replace(/\s*\[PROMO 1H\]/i, '').trim();
}

function parseSplitPayment(paymentType) {
    if (!(paymentType || '').startsWith('Dividido')) return null;
    const cash = paymentType.match(/Efectivo\s*S\/\.\s*([\d.]+)/i);
    const yape = paymentType.match(/Yape\s*S\/\.\s*([\d.]+)/i);
    if (!cash && !yape) return null;
    return { efectivo: cash ? parseFloat(cash[1]) : 0, yape: yape ? parseFloat(yape[1]) : 0 };
}

// ------------------------------------------
// Guardar y eliminar
// ------------------------------------------
function showBookingError(message) {
    bookingError.textContent = message;
    bookingError.style.display = 'block';
}

function setSaving(isSaving) {
    btnSaveBooking.disabled = isSaving;
    btnSaveBooking.textContent = isSaving ? 'Guardando...' : 'Guardar Reserva';
}

function createId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
        const random = Math.random() * 16 | 0;
        return (char === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
    });
}

function getFormAdvisor() {
    const input = bookingNotesInput.value === 'Otro...' ? bookingNotesCustomInput : bookingNotesInput;
    return input.value.trim();
}

const BLOCK_PREFIX = '🔒 Bloqueo:';

function getBlockReason(name) {
    return name && name.startsWith(BLOCK_PREFIX) ? name.slice(BLOCK_PREFIX.length).trimStart() : name;
}

async function handleSaveBooking(e) {
    e.preventDefault();
    bookingError.style.display = 'none';
    setSaving(true);
    const rejectSave = message => {
        if (message) showBookingError(message);
        setSaving(false);
    };

    const editedId = bookingIdInput.value;
    const isBlock = bookingIsBlockInput.checked;
    if (isBlock && !requestAdminPassword("guardar este bloqueo")) {
        rejectSave();
        return;
    }

    const name = bookingNameInput.value.trim();
    const booking = {
        id: editedId || createId(),
        name: isBlock && !name.startsWith(BLOCK_PREFIX) ? `${BLOCK_PREFIX} ${name}` : name,
        dni: isBlock ? '-' : bookingDniInput.value.trim(),
        court: bookingCourtInput.value,
        sport: isBlock ? 'Bloqueo' : bookingSportInput.value,
        date: bookingDateInput.value,
        start_time: bookingStartTimeInput.value,
        end_time: bookingEndTimeInput.value,
        notes: capitalizeName(getFormAdvisor()),
        pelota: !isBlock && isYes(bookingPelotaInput.value),
        chaleco: !isBlock && isYes(bookingChalecoInput.value),
        medio: isBlock ? '-' : bookingSourceInput.value.trim(),
        tipo_pago: isBlock ? 'Efectivo' : bookingPaymentTypeInput.value
    };

    if (booking.tipo_pago === 'Dividido') {
        const cash = toNumber(splitEfectivoInput.value);
        const yape = toNumber(splitYapeInput.value);
        const total = updateModalCalculatedTotal();
        if (Math.abs(cash + yape - total) > 0.05) {
            rejectSave(`El monto ingresado (Efectivo S/. ${cash.toFixed(2)} + Yape S/. ${yape.toFixed(2)} = S/. ${(cash + yape).toFixed(2)}) no coincide con el total calculado (S/. ${total.toFixed(2)}).`);
            return;
        }
        booking.tipo_pago = `Dividido: Efectivo S/. ${cash.toFixed(2)} / Yape S/. ${yape.toFixed(2)}`;
    }
    const isPromo = Boolean(!isBlock && bookingPromoInput && bookingPromoInput.checked);
    if (isPromo) booking.tipo_pago += ' [PROMO 1H]';

    if (!name || !booking.date || !booking.start_time || !booking.end_time || !booking.medio) {
        rejectSave(isBlock
            ? "Por favor completa el motivo del bloqueo, fecha y horarios."
            : "Por favor completa todos los campos requeridos.");
        return;
    }
    const conflict = checkOverlaps(editedId, booking.court, booking.date, booking.start_time, booking.end_time, booking.sport);
    if (conflict) {
        rejectSave(conflict);
        return;
    }

    try {
        const previous = allEvents.find(event => event.id === editedId);
        await saveBookingRow(booking, !editedId);
        refreshBookings(previous && previous.date < booking.date ? previous.date : booking.date);

        const when = `el ${formatDateDDMMYYYY(booking.date)} de ${formatTimeHHMM(booking.start_time)} a ${formatTimeHHMM(booking.end_time)}`;
        const extras = `${booking.pelota ? ' + Pelota' : ''}${booking.chaleco ? ' + Chaleco' : ''}${isPromo ? ' + Promo 1h Gratis' : ''}`;
        await addHistoryEntry(editedId ? 'editar' : 'crear', isBlock
            ? `${editedId ? 'modificó el' : 'creó un'} bloqueo (${booking.name}) para la cancha ${booking.court} ${when}`
            : `${editedId ? 'modificó la' : 'creó una'} reserva para ${booking.name} (${booking.court} - ${booking.sport}${extras}) ${when}`);
        closeBookingModal();
    } catch (err) {
        console.error("Error al guardar reserva:", err);
        rejectSave("Error de base de datos: " + err.message);
    }
}

async function handleDeleteBooking() {
    const id = bookingIdInput.value;
    if (!id) return;
    if (bookingIsBlockInput.checked && !requestAdminPassword("eliminar este bloqueo")) return;
    if (!confirm("¿Estás seguro de que deseas eliminar esta reserva?")) return;

    const date = bookingDateInput.value;
    try {
        const previous = allEvents.find(event => event.id === id);
        await deleteBookingRow(id);
        refreshBookings(previous ? previous.date : date);
        const sport = bookingIsBlockInput.checked ? 'Bloqueo' : bookingSportInput.value;
        await addHistoryEntry('eliminar', `eliminó la reserva de ${bookingNameInput.value.trim()} (${bookingCourtInput.value} - ${sport}) del ${formatDateDDMMYYYY(date)} de ${formatTimeHHMM(bookingStartTimeInput.value)} a ${formatTimeHHMM(bookingEndTimeInput.value)}`);
        closeBookingModal();
    } catch (err) {
        console.error("Error al eliminar reserva:", err);
        showBookingError("Error de base de datos al eliminar: " + err.message);
    }
}

// ------------------------------------------
// Copiar para WhatsApp
// ------------------------------------------
function handleCopyReservation() {
    const isBlock = bookingIsBlockInput.checked;
    const name = bookingNameInput.value.trim();
    const court = bookingCourtInput.value;
    const date = bookingDateInput.value;
    const startTime = bookingStartTimeInput.value;
    const endTime = bookingEndTimeInput.value;
    const advisor = getFormAdvisor();
    const medio = bookingSourceInput.value.trim();

    if (!name || !court || !date || !startTime || !endTime || (!isBlock && (!advisor || !medio))) {
        showBookingError(isBlock
            ? "Por favor completa el motivo del bloqueo, fecha y horarios antes de copiar."
            : "Por favor completa todos los campos obligatorios (*) antes de copiar la reserva.");
        return;
    }
    bookingError.style.display = 'none';

    const { title, courtLabel, courtName, showSport } = VENUE.whatsapp;
    const courtLine = `${courtLabel}: ${court === VENUE.allCourts.value ? VENUE.allCourts.label : courtName(court)}`;
    const dateLine = `Fecha: ${formatDateDDMMYYYY(date)}`;
    const timeText = `${formatTimeHHMM(startTime)} - ${formatTimeHHMM(endTime)}`;
    if (isBlock) {
        copyText([
            `*BLOQUEO DE CANCHA ${title}*`,
            '',
            courtLine,
            dateLine,
            `Hora: ${timeText}`,
            `Motivo: ${name}`,
            `Registrado por: ${advisor}`
        ].join('\n'), btnCopyReservation);
        return;
    }

    const sport = bookingSportInput.value;
    const startHour = parseInt(startTime, 10);
    const timeEmoji = startHour < 12 ? '☀️' : startHour < 18 ? '🌤️' : '🌙';
    copyText([
        `*RESERVA DE CANCHA ${title}*`,
        '',
        `Nombre del cliente: ${name}`,
        `DNI: ${bookingDniInput.value.trim() || '-'}`,
        courtLine,
        ...(showSport ? [`Deporte: ${sport}`] : []),
        dateLine,
        `Hora: ${timeText} ${timeEmoji}`,
        `Pelota: ${isYes(bookingPelotaInput.value) ? `Si ${sport === 'Vóley' ? '🏐' : '⚽'}` : 'No'}`,
        `Chalecos: ${isYes(bookingChalecoInput.value) ? 'Si 🎽' : 'No'}`,
        `Tipo de pago: ${bookingPaymentTypeInput.value}`,
        `Medio: ${medio}`,
        `Asesor(a): ${advisor}`,
        '',
        '*No se acepta reprogramación de fecha ni de hora*',
        '*No se acepta devolución de dinero*'
    ].join('\n'), btnCopyReservation);
}

// Copia un texto y lo confirma por un momento en el botón
function copyText(text, button, doneLabel = '¡Copiado!') {
    navigator.clipboard.writeText(text).then(() => {
        if (button.dataset.copied) return; // Todavía muestra la confirmación anterior
        button.dataset.copied = 'true';
        const originalHtml = button.innerHTML;
        button.innerHTML = `<i data-lucide="check"></i> ${doneLabel}`;
        button.style.backgroundColor = '#16a34a';
        lucide.createIcons();
        setTimeout(() => {
            delete button.dataset.copied;
            button.innerHTML = originalHtml;
            button.style.backgroundColor = '';
        }, 2000);
    }).catch(err => console.error('No se pudo copiar el texto: ', err));
}
