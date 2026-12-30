// =======================================================
// ASISTENCIA: registros que hace el administrador
// (salida olvidada de un turno extra, feriados, permisos, faltas, reducción de deuda y marcaciones regularizadas)
// =======================================================

// Conecta un formulario con lo que guarda. Mientras guarda, el botón queda desactivado para que no se repita.
function onSubmitOnce(formId, save) {
    const form = byId(formId);
    let isSaving = false;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (isSaving) return;
        isSaving = true;
        const button = form.querySelector('button[type="submit"]');
        const text = button?.textContent;
        if (button) Object.assign(button, { disabled: true, textContent: 'Guardando...' });
        try {
            await save();
        } finally {
            isSaving = false;
            if (button) Object.assign(button, { disabled: false, textContent: text });
        }
    });
}

// Guarda, cierra la ventana y actualiza la página. Si se guardó pero no se pudo actualizar, lo dice para que nadie lo repita.
async function saveRecordsAndRefresh(records, modal, savedName, errorPrefix) {
    try {
        await insertRecords(records);
    } catch (error) {
        alert(errorPrefix + error.message);
        return false;
    }
    closeModal(modal);
    if (!await loadAttendanceRecords()) {
        alert(`${savedName} quedó guardado. La lista se actualizará cuando vuelva la conexión.`);
        return false;
    }
    if (selectedWorker) handleWorkerChange();
    return true;
}

// ------------------------------------------
// Turno extra sin salida: no se cierra solo, porque nadie más sabe a qué hora terminó
// ------------------------------------------
let forgottenShiftId = null;

function getForgottenExtraShifts(workerName) {
    return attendanceRecords.filter(record => record.employee_name === workerName && record.type === 'Trabajo' &&
        record.date < getLocalDateString() && isWorking(record) &&
        isOutsideScheduledShift(record, getRecordDaySchedule(record))).sort(byCheckIn);
}

function renderForgottenExtraNotice() {
    const notice = byId('forgottenExtraNotice');
    const pending = selectedWorker ? getForgottenExtraShifts(selectedWorker.name) : [];
    notice.innerHTML = '';
    notice.hidden = !pending.length;
    const yesterday = addDays(getLocalDateString(), -1);
    pending.forEach(shift => {
        const confirmedMinutes = sumBy(attendanceRecords.filter(record => record.employee_name === shift.employee_name &&
            record.date === shift.date && record.type === 'Trabajo' && record.check_out),
        record => Math.round((Number(record.hours_credited) || 0) * 60));
        const item = document.createElement('div');
        item.className = 'forgotten-extra-item';
        item.innerHTML = `<strong>${shift.date === yesterday ? 'Ayer olvidaste registrar la salida de tu turno extra.'
            : `Olvidaste registrar la salida de tu turno extra del ${escapeHTML(formatDate(shift.date))}.`}</strong>
            <p>Entrada extra: ${escapeHTML(formatTimeTo12H(shift.check_in))}. Horas confirmadas de ese día: ${minutesToHoursMinutes(confirmedMinutes)}.
            Las horas de este turno extra están pendientes de confirmar.</p>
            <button type="button" class="btn btn-secondary" data-action="close-extra">Corregir salida con contraseña</button>`;
        const button = item.querySelector('[data-action="close-extra"]');
        button.disabled = !hasVerifiedAttendanceData();
        button.addEventListener('click', () => requireAdmin(() => openForgottenExtraModal(shift)));
        notice.appendChild(item);
    });
}

function openForgottenExtraModal(shift) {
    if (!hasVerifiedAttendanceData()) return;
    forgottenShiftId = shift.id;
    setTexts({
        forgottenExtraInfo: `${shift.employee_name}. ${formatDate(shift.date)}. Entrada: ${formatTimeTo12H(shift.check_in)}.`,
        forgottenExtraDuration: 'Indica la salida real para calcular las horas extra.'
    });
    byId('forgottenExtraOut').value = '';
    byId('forgottenExtraNotes').value = '';
    openModal('modalForgottenExtra');
}

function setupForgottenExtraModal() {
    onClick({ btnCloseForgottenExtra: () => closeModal('modalForgottenExtra') });
    byId('forgottenExtraOut').addEventListener('input', () => {
        const time = byId('forgottenExtraOut').value;
        const shift = attendanceRecords.find(record => record.id === forgottenShiftId);
        if (!shift || !time || timeStringToMinutes(time) <= timeStringToMinutes(shift.check_in)) {
            byId('forgottenExtraDuration').textContent = 'Indica una salida posterior a la entrada, del mismo día.';
            return;
        }
        const accounting = calculateShiftAccounting(shift, time, getRecordDaySchedule(shift));
        byId('forgottenExtraDuration').textContent = `Tiempo trabajado en este turno: ${minutesToHoursMinutes(Math.round(accounting.hours_credited * 60))}. Horas extra a confirmar: ${minutesToHoursMinutes(accounting.extra_minutes)}.`;
    });
    onSubmitOnce('formForgottenExtra', async () => {
        try {
            const saved = await confirmForgottenExtra(forgottenShiftId, byId('forgottenExtraOut').value, byId('forgottenExtraNotes').value);
            if (!saved) return;
            closeModal('modalForgottenExtra');
            alert(`Salida corregida. Horas extra confirmadas: ${minutesToHoursMinutes(saved.extra_minutes)}.`);
        } catch (error) {
            alert('No se pudo confirmar la salida: ' + error.message);
        }
    });
}

async function confirmForgottenExtra(shiftId, outTime, reason = '') {
    let authorized = false;
    requireAdmin(() => { authorized = true; });
    if (!authorized) return null;
    if (!hasVerifiedAttendanceData()) throw new Error('Recupera la conexión antes de confirmar la salida.');
    if (!isCloudMode()) attendanceRecords = getLocalAttendance();
    else if (!await loadAllData()) throw new Error('No se pudo verificar la jornada en la nube.');

    const shift = attendanceRecords.find(record => record.id === shiftId);
    if (!shift || !getForgottenExtraShifts(shift.employee_name).includes(shift)) {
        renderForgottenExtraNotice();
        throw new Error('El turno ya fue cerrado o modificado. Revisa los registros actualizados.');
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(outTime) || timeStringToMinutes(outTime) <= timeStringToMinutes(shift.check_in)) {
        throw new Error('La salida debe ser posterior a la entrada y corresponder al mismo día del turno.');
    }
    const dayShifts = attendanceRecords.filter(record => record !== shift && record.type === 'Trabajo' &&
        record.employee_name === shift.employee_name && record.date === shift.date && record.check_in);
    if (dayShifts.some(record => overlapsShift(record, shift.check_in, outTime))) {
        throw new Error('La salida indicada se superpone con otra jornada. Revisa las horas registradas.');
    }

    const checkout = `${outTime}:00`;
    const accounting = calculateShiftAccounting(shift, checkout, getRecordDaySchedule(shift));
    const changes = {
        check_out: checkout,
        ...accounting,
        notes: `${shift.notes || ''} | Salida extra regularizada por administrador a las ${formatTimeTo12H(checkout)} del ${shift.date}. Tiempo extra confirmado: ${minutesToHoursMinutes(accounting.extra_minutes)}. Motivo: ${reason.trim() || 'Olvido de marcación de salida'}.`
    };
    if (!await updateRecord(shift, changes, ['check_out', 'check_in', 'notes'])) {
        await loadAttendanceRecords();
        throw new Error('Otro dispositivo modificó este turno. Se actualizaron los registros.');
    }
    renderForgottenExtraNotice();
    updateWorkerStats();
    renderAttendanceTable();
    return { ...shift, ...changes };
}

// Si una jornada se cruza con el horario de otra. Sin salida, se cuenta como que todavía sigue.
function overlapsShift(record, checkIn, checkOut) {
    return timeStringToMinutes(checkIn) < (record.check_out ? timeStringToMinutes(record.check_out) : Infinity) &&
        timeStringToMinutes(checkOut) > timeStringToMinutes(record.check_in);
}

// ------------------------------------------
// Reducir la deuda del mes
// ------------------------------------------
function setupReduceDebt() {
    onClick({
        btnCloseReduceDebt: () => closeModal('modalReduceDebt'),
        btnReduceDebt: () => {
            if (!selectedWorker) return;
            requireAdmin(() => {
                setTexts({ reduceDebtWorkerName: selectedWorker.name, reduceDebtCurrentValue: byId('metricOwedHours').textContent });
                byId('reduceDebtHours').value = 0;
                byId('reduceDebtMinutes').value = 0;
                byId('reduceDebtNotes').value = '';
                openModal('modalReduceDebt');
            });
        }
    });
    onSubmitOnce('formReduceDebt', async () => {
        if (!selectedWorker) return;
        if (!hasVerifiedAttendanceData()) {
            alert('Espera a recuperar la conexión antes de modificar la deuda.');
            return;
        }
        const hours = parseInt(byId('reduceDebtHours').value, 10) || 0;
        const minutes = parseInt(byId('reduceDebtMinutes').value, 10) || 0;
        const total = hours * 60 + minutes;
        if (total <= 0 || hours < 0 || minutes < 0 || minutes > 59) {
            alert('Por favor ingresa un tiempo mayor a 0.');
            return;
        }
        if (!confirm(`¿Confirmas que deseas perdonar ${hours}h ${minutes}m a ${selectedWorker.name}?`)) return;

        const saved = await saveRecordsAndRefresh([{
            ...createRecord(selectedWorker.name, getLocalDateString(), 'Ajuste'),
            owed_minutes: -total,
            notes: byId('reduceDebtNotes').value.trim() || `Ajuste manual: reducción de deuda (${hours}h ${minutes}m).`
        }], 'modalReduceDebt', 'El ajuste', 'Error al reducir deuda: ');
        if (saved) alert('Deuda reducida con éxito.');
    });
}

// ------------------------------------------
// Feriados, permisos y faltas
// ------------------------------------------

// Feriado: ese día nadie debe venir. A cada trabajador al que le tocaba turno se le abonan las
// horas de su propio horario (no un número fijo para todos), y a quien ya lo tiene no se le repite.
function buildHolidayRecords(date, notes) {
    const registered = attendanceRecords.filter(record => record.type === 'Feriado' && record.date === date)
        .map(record => record.employee_name);
    return activeWorkers.flatMap(worker => {
        const joined = String(worker.created_at || workerSchedules[worker.name]?.created_at || '').slice(0, 10);
        const schedule = getRecordDaySchedule({ employee_name: worker.name, date });
        const minutes = getScheduledNetMinutes(schedule);
        // Ya lo tiene, todavía no trabajaba aquí o ese día descansaba
        if (registered.includes(worker.name) || joined > date || minutes <= 0) return [];
        return [attachRecordScheduleSnapshot({
            ...createRecord(worker.name, date, 'Feriado'),
            check_in: '08:00:00',
            check_out: '16:00:00',
            hours_credited: Number((minutes / 60).toFixed(2)),
            notes
        }, schedule)];
    });
}

function openAdminRegister({ type, date, minutes, notes, workerName }) {
    byId('adminRegisterType').value = type;
    byId('adminRegisterDate').value = date;
    byId('adminRegisterHours').value = String(Math.floor(minutes / 60));
    byId('adminRegisterMinutes').value = String(minutes % 60);
    byId('adminRegisterNotes').value = notes;
    if (workerName) byId('adminEmployeeSelect').value = workerName;
    syncAdminRegisterFields();
    openModal('modalAdminRegister');
}

// En feriado no se elige a nadie ni se escriben horas: salen del horario de cada uno
function syncAdminRegisterFields() {
    const isHoliday = byId('adminRegisterType').value === 'Feriado';
    byId('adminEmployeeSelectGroup').style.display = isHoliday ? 'none' : 'block';
    byId('adminRegisterHoursGroup').style.display = isHoliday ? 'none' : '';
    byId('adminFeriadoHelp').style.display = isHoliday ? 'block' : 'none';
    byId('adminRegisterHours').required = byId('adminRegisterMinutes').required = !isHoliday;
}

function setupAdminRegisterModal() {
    onClick({
        btnAdminActions: () => requireAdmin(() =>
            openAdminRegister({ type: 'Feriado', date: getLocalDateString(), minutes: 480, notes: '' })),
        btnCloseAdminRegister: () => closeModal('modalAdminRegister')
    });
    byId('adminRegisterType').addEventListener('change', syncAdminRegisterFields);
    onSubmitOnce('formAdminRegister', async () => {
        if (!hasVerifiedAttendanceData()) {
            alert('Espera a recuperar la conexión antes de guardar registros.');
            return;
        }
        const records = readAdminRegister();
        if (records) {
            await saveRecordsAndRefresh(records, 'modalAdminRegister', 'El registro', 'Error al registrar feriado/permiso: ');
        }
    });
}

// Registros que corresponden a lo escrito, o null si falta algo (ya avisado)
function readAdminRegister() {
    const type = byId('adminRegisterType').value;
    const date = byId('adminRegisterDate').value;
    const [hours, minutes] = [readNumber('adminRegisterHours'), readNumber('adminRegisterMinutes')];
    const notes = byId('adminRegisterNotes').value.trim() || `${type} justificado`;
    if (!date) {
        alert('Por favor selecciona una fecha.');
        return null;
    }
    if (type === 'Feriado') {
        const records = buildHolidayRecords(date, notes);
        if (records.length) return records;
        alert(isHolidayDate(date) ? 'Ese día ya está registrado como feriado.'
            : 'Según los horarios, a nadie le toca trabajar ese día, así que no hay faltas que evitar.');
        return null;
    }
    if (!['Permiso', 'Falta'].includes(type) || hours < 0 || hours > 24 || minutes < 0 || minutes > 59) {
        alert('Revisa el tipo de registro y las horas y minutos ingresados.');
        return null;
    }
    const workerName = byId('adminEmployeeSelect').value;
    if (!workerName) {
        alert('No hay colaboradores seleccionados.');
        return null;
    }
    return [attachRecordScheduleSnapshot({
        ...createRecord(workerName, date, type),
        ...(type === 'Falta'
            ? { owed_minutes: Math.round(hours * 60 + minutes) } // Una falta no abona horas: las debe
            : { check_in: '08:00:00', check_out: '16:00:00', hours_credited: Number((hours + minutes / 60).toFixed(2)) }),
        notes
    }, getRecordDaySchedule({ employee_name: workerName, date }))];
}

// Botón "Justificar" de una falta: abre el permiso con las horas que faltan justificar
function quickJustifyAbsence(workerName, date, pendingMinutes) {
    const minutes = Math.max(0, Math.round(Number(pendingMinutes) || 0));
    if (!minutes) return;
    requireAdmin(() => openAdminRegister({
        type: 'Permiso', date, minutes, notes: 'Permiso justificado por inasistencia', workerName
    }));
}

// ------------------------------------------
// Regularizar una marcación: la persona sí vino, pero no marcó
// ------------------------------------------
function quickRegularizePunch(absence) {
    requireAdmin(() => {
        byId('manualPunchWorker').value = absence.employee_name;
        byId('manualPunchDate').value = absence.date;
        byId('manualPunchIn').value = absence.scheduled_in || '08:00';
        byId('manualPunchOut').value = absence.scheduled_out || '16:30';
        byId('manualPunchLunch').checked = absence.scheduled_lunch !== false;
        byId('manualPunchNotes').value = 'Marcación regularizada por olvido en sistema';
        openModal('modalManualPunch');
    });
}

function setupManualPunchModal() {
    onClick({ btnCloseManualPunch: () => closeModal('modalManualPunch') });
    onSubmitOnce('formManualPunch', handleSaveManualPunch);
}

async function handleSaveManualPunch() {
    if (!hasVerifiedAttendanceData()) {
        alert('Espera a recuperar la conexión antes de regularizar una marcación.');
        return;
    }
    let authorized = false;
    requireAdmin(() => { authorized = true; });
    if (!authorized) return;

    const [workerName, date, checkIn, checkOut] = ['manualPunchWorker', 'manualPunchDate', 'manualPunchIn', 'manualPunchOut']
        .map(id => byId(id).value);
    if (!workerName || !date || !checkIn || !checkOut) {
        alert('Por favor completa todos los campos requeridos.');
        return;
    }
    if (timeStringToMinutes(checkOut) <= timeStringToMinutes(checkIn)) {
        alert('La hora de salida debe ser posterior a la entrada.');
        byId('manualPunchOut').focus();
        return;
    }

    let step = 'work'; // Hasta dónde se llegó, para que el mensaje diga qué quedó guardado
    try {
        if (!await loadAttendanceRecords()) {
            throw new Error('No se pudieron verificar las marcaciones existentes. Reintenta cuando vuelva la conexión.');
        }
        const punch = { workerName, date, checkIn, checkOut, tookLunch: byId('manualPunchLunch').checked };
        const existing = findManualPunch(punch);
        const absences = attendanceRecords.filter(record => record.employee_name === workerName && record.date === date &&
            record.type === 'Falta' && !isCorrectedAbsence(record));
        if (existing && !absences.length) {
            alert('La jornada ya está registrada. No se creó otra marcación.');
            return;
        }
        const shift = existing || buildManualPunch(punch, byId('manualPunchNotes').value.trim() || 'Marcación regularizada por olvido');
        if (!existing) await insertRecords([shift]);
        step = 'absences';
        if (hasScheduledWork(shift, getRecordDaySchedule(shift))) {
            for (const absence of absences) {
                if (!await updateRecord(absence, { notes: getCorrectedAbsenceNotes(absence, shift) }, ['type', 'notes'])) {
                    throw new Error('La falta cambió desde otro dispositivo. Vuelve a cargar los datos y reintenta.');
                }
            }
        }
        step = 'refresh';
        closeModal('modalManualPunch');
        if (!await loadAttendanceRecords()) throw new Error('No se pudo actualizar la lista.');
        if (selectedWorker?.name === workerName) updateWorkerStats();
        alert('¡Marcación regularizada guardada con éxito! La jornada ha sido contabilizada.');
    } catch (error) {
        alert({
            work: 'Error al guardar marcación: ' + error.message,
            absences: 'La asistencia quedó guardada, pero la corrección de la falta sigue pendiente. Vuelve a guardar el mismo horario para completarla sin duplicar horas. ' + error.message,
            refresh: 'La asistencia quedó guardada. La lista se actualizará cuando vuelva la conexión.'
        }[step]);
    }
}

function getClosedShifts(workerName, date) {
    return attendanceRecords.filter(record => record.employee_name === workerName && record.date === date &&
        record.type === 'Trabajo' && record.check_in);
}

// La misma jornada, si ya estaba registrada. Avisa con un error si se cruza con otra.
function findManualPunch({ workerName, date, checkIn, checkOut, tookLunch }) {
    const shifts = getClosedShifts(workerName, date);
    const existing = shifts.find(record => record.check_out &&
        timeStringToMinutes(record.check_in) === timeStringToMinutes(checkIn) &&
        timeStringToMinutes(record.check_out) === timeStringToMinutes(checkOut));
    if (shifts.some(record => record !== existing && overlapsShift(record, checkIn, checkOut))) {
        throw new Error('Ese horario se superpone con una marcación existente. Revisa la jornada antes de guardarla.');
    }
    if (existing && getRecordLunchChoice(existing) !== tookLunch) {
        throw new Error('Esa jornada ya está registrada con otra elección de almuerzo. Revisa el registro existente.');
    }
    return existing;
}

function buildManualPunch({ workerName, date, checkIn, checkOut, tookLunch }, notes) {
    const schedule = getRecordDaySchedule({ employee_name: workerName, date });
    const isRecovery = getClosedShifts(workerName, date).some(record => record.check_out &&
        timeStringToMinutes(record.check_out) <= timeStringToMinutes(checkIn) && hasScheduledWork(record, schedule));
    const minutesLate = schedule?.active && timeStringToMinutes(checkIn) < timeStringToMinutes(schedule.out)
        ? Math.max(0, timeStringToMinutes(checkIn) - timeStringToMinutes(schedule.in)) : 0;
    const shift = {
        ...createRecord(workerName, date, 'Trabajo'),
        check_in: `${checkIn}:00`,
        check_out: `${checkOut}:00`,
        lunch: tookLunch,
        late_minutes: isRecovery ? 0 : minutesLate,
        notes: notes + (isRecovery ? ' [Turno de recuperación dentro del horario].' : '')
    };
    // Sin la falta de ese día, que se corrige al guardar
    const records = attendanceRecords.filter(record =>
        !(record.employee_name === workerName && record.date === date && record.type === 'Falta'));
    return attachRecordScheduleSnapshot({
        ...shift,
        ...calculateShiftAccounting(shift, checkOut, schedule, { records }),
        notes: `${shift.notes} (${tookLunch ? 'Con refrigerio -1h' : 'Sin refrigerio'}).`
    }, schedule);
}
