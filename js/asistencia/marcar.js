// =======================================================
// ASISTENCIA: elegir a la persona y marcar su entrada o salida
// =======================================================
let isPunchInProgress = false;

const isWorking = record => record.check_in && !record.check_out;

// Marcaciones de hoy de una persona
function getTodayRecords(workerName) {
    const today = getLocalDateString();
    return attendanceRecords.filter(record => record.employee_name === workerName && record.date === today);
}

const getOpenShift = workerName => getTodayRecords(workerName).find(isWorking);

// Horario que rige hoy. En feriado nadie tiene turno: quien viene entra como turno extra, sin tardanza.
function getTodaySchedule(workerName) {
    return isHolidayDate(getLocalDateString()) ? { active: false }
        : getRecordDaySchedule({ employee_name: workerName, date: getLocalDateString() });
}

// ------------------------------------------
// Listas y tablero del personal
// ------------------------------------------
function renderWorkerDropdowns() {
    const options = activeWorkers.map(({ name, emoji }) =>
        `<option value="${escapeHTML(name)}">${escapeHTML(`${emoji} ${name}`)}</option>`).join('');
    Object.entries({
        employeeSelect: '<option value="" disabled selected>-- Elige tu Nombre --</option>',
        filterEmployee: '<option value="todos">Todos los trabajadores</option>',
        adminEmployeeSelect: ''
    }).forEach(([id, firstOption]) => {
        // Se conserva lo que estaba elegido, porque la lista también se rehace cuando algo cambia en otro equipo
        const select = byId(id);
        const chosen = select.value;
        select.innerHTML = firstOption + options;
        if (activeWorkers.some(worker => worker.name === chosen)) select.value = chosen;
    });
}

// Tablero de hoy: quién está en turno, quién salió y quién falta
function renderTeamLiveStatus() {
    const grid = byId('teamRealtimeGrid');
    if (!activeWorkers.length) {
        grid.innerHTML = '<div style="font-size: 11.5px; color: var(--text-muted); padding: 4px;">No hay colaboradores registrados.</div>';
        byId('teamActiveCountBadge').textContent = '0 en turno';
        return;
    }
    grid.innerHTML = '';
    activeWorkers.forEach(worker => {
        const { className, state, detail } = getLiveStatus(worker.name);
        const chip = document.createElement('div');
        chip.className = `worker-status-chip ${className}`;
        chip.setAttribute('data-worker', worker.name);
        chip.title = `${worker.name}: ${detail} (Haz clic para seleccionarlo)`;
        chip.innerHTML = `
            <span class="status-dot-indicator"></span>
            <div class="worker-chip-info">
                <span class="worker-chip-name">${escapeHTML(worker.emoji || '👤')} ${escapeHTML(worker.name)}</span>
                <span class="worker-chip-state">${escapeHTML(state)}</span>
            </div>
        `;
        chip.addEventListener('click', () => {
            byId('employeeSelect').value = worker.name;
            handleWorkerChange();
        });
        grid.appendChild(chip);
    });
    highlightSelectedChip();
    byId('teamActiveCountBadge').textContent =
        `${activeWorkers.filter(worker => getOpenShift(worker.name)).length} de ${activeWorkers.length} en turno`;
}

function getLiveStatus(workerName) {
    const records = getTodayRecords(workerName);
    const formatTime = time => formatTimeTo12H(time.substring(0, 5));
    const activeShift = records.find(isWorking);
    if (activeShift) {
        const time = formatTime(activeShift.check_in);
        return { className: 'status-active', state: `En turno (${time})`, detail: `En jornada activa (Entró a las ${time})` };
    }
    const completedShift = records.find(record => record.type === 'Trabajo' && record.check_in && record.check_out);
    if (completedShift) {
        const time = formatTime(completedShift.check_out);
        return { className: 'status-checkout', state: `Salió ${time}`, detail: `Jornada cumplida hoy (Salida: ${time})` };
    }
    if (isHolidayDate(getLocalDateString())) {
        return { className: 'status-justified', state: 'Feriado', detail: 'Hoy es feriado (no se espera asistencia)' };
    }
    const permission = records.find(record => record.type === 'Permiso');
    if (permission) return { className: 'status-justified', state: 'Permiso', detail: 'Permiso registrado' };

    const schedule = workerSchedules[workerName]?.[DAYS_ES[new Date().getDay()]];
    if (!schedule?.active) return { className: 'status-free', state: 'Día libre', detail: 'Día libre según su horario' };
    return {
        className: 'status-missing',
        state: 'No ha entrado',
        detail: `Falta marcar (Horario oficial: ${formatTimeTo12H(schedule.in)} a ${formatTimeTo12H(schedule.out)})`
    };
}

function highlightSelectedChip() {
    document.querySelectorAll('.worker-status-chip').forEach(chip => {
        const isSelected = chip.getAttribute('data-worker') === selectedWorker?.name;
        chip.style.outline = isSelected ? '2px solid var(--primary)' : 'none';
        chip.style.outlineOffset = isSelected ? '1px' : '';
    });
}

// ------------------------------------------
// Persona elegida: su horario de hoy y lo que puede marcar
// ------------------------------------------
function handleWorkerChange() {
    selectedWorker = activeWorkers.find(worker => worker.name === byId('employeeSelect').value) || null;
    highlightSelectedChip();
    if (!selectedWorker) {
        renderForgottenExtraNotice();
        ['workerScheduleBanner', 'earlyCheckinCard', 'lunchToggleGroup'].forEach(id => { byId(id).style.display = 'none'; });
        byId('btnToggleAttendance').disabled = true;
        byId('btnPunchText').textContent = 'Marcar Asistencia';
        byId('employeeStatusBox').innerHTML = '<span class="status-title" style="color: var(--text-muted);">Selecciona un colaborador arriba para comenzar</span>';
        updateWorkerStats();
        return;
    }

    const today = new Date().getDay();
    const schedule = workerSchedules[selectedWorker.name]?.[DAYS_ES[today]];
    byId('workerScheduleBanner').style.display = 'flex';
    byId('badgeScheduleDay').textContent = `Hoy: ${DAYS_CAP[today]}`;
    if (isHolidayDate(getLocalDateString())) {
        setTexts({
            workerScheduleHours: 'Hoy es feriado (no se espera asistencia)',
            workerScheduleLunchInfo: 'Si trabaja hoy, su turno cuenta como horas extras'
        });
        byId('lunchCheckbox').checked = true;
    } else if (schedule?.active) {
        setTexts({
            workerScheduleHours: `Horario: ${formatTimeTo12H(schedule.in)} a ${formatTimeTo12H(schedule.out)}`,
            workerScheduleLunchInfo: schedule.lunch ? '🍴 Almuerzo configurado: 1 hora' : '⚡ Jornada sin almuerzo'
        });
        byId('lunchCheckbox').checked = Boolean(schedule.lunch);
    } else {
        setTexts({
            workerScheduleHours: 'Día libre (Sin horario oficial)',
            workerScheduleLunchInfo: 'Los turnos de hoy cuentan como horas extras'
        });
        byId('lunchCheckbox').checked = true;
    }
    updatePunchButtonState();
    updateWorkerStats();
}

function updatePunchButtonState() {
    renderForgottenExtraNotice();
    if (!selectedWorker) return;
    const activeShift = getOpenShift(selectedWorker.name);
    const isVerified = hasVerifiedAttendanceData();
    byId('btnToggleAttendance').disabled = !isVerified;
    byId('btnToggleAttendance').className = `btn btn-primary btn-punch-action${activeShift ? ' in-shift' : ''}`;
    byId('lunchToggleGroup').style.display = isVerified && !activeShift ? 'block' : 'none';
    byId('earlyCheckinCard').style.display = 'none';

    if (!isVerified) {
        byId('btnPunchText').textContent = 'Esperando conexión';
        byId('employeeStatusBox').textContent = 'Se conservan los últimos datos. Apenas vuelva la conexión podrás marcar.';
        return;
    }
    if (!activeShift) {
        byId('btnPunchText').textContent = 'Marcar Entrada';
        evaluateCheckInTiming();
        return;
    }
    byId('btnPunchText').textContent = isOutsideScheduledShift(activeShift, getRecordDaySchedule(activeShift)) ? 'Marcar Salida Extra' : 'Marcar Salida';
    byId('employeeStatusBox').innerHTML = `
        <div class="status-active-shift">
            <div class="active-shift-title"><i data-lucide="play-circle"></i> En jornada activa (Entrada: ${formatTimeTo12H(activeShift.check_in)})</div>
            <div class="active-shift-timer" id="shiftTimerDisplay"></div>
            <div style="font-size: 12px; margin-top: 5px; color: var(--text-secondary); display: flex; align-items: center; justify-content: center; gap: 5px;">
                ${getRecordLunchChoice(activeShift) ? '🍴 Refrigerio programado: 1 hora' : '⚡ Jornada corrida (sin refrigerio)'}
            </div>
        </div>
    `;
    lucide.createIcons();
    updateShiftDurationTimer(activeShift.check_in);
}

function updateShiftDurationTimer(checkIn) {
    const elapsed = getMinutesOfDay(new Date()) - timeStringToMinutes(checkIn);
    const timer = byId('shiftTimerDisplay');
    if (timer) timer.textContent = `Tiempo transcurrido: ${minutesToHoursMinutes(elapsed)}`;
}

// Ya cumplió una jornada dentro del horario de hoy: lo que siga es recuperación, no otra tardanza
function hasCompletedScheduledShift(workerName, schedule) {
    return getTodayRecords(workerName).some(record =>
        record.type === 'Trabajo' && record.check_in && record.check_out && hasScheduledWork(record, schedule));
}

// Aviso antes de marcar la entrada: llega temprano, tarde, a la hora o en turno extra
function evaluateCheckInTiming() {
    if (!selectedWorker) return;
    const now = new Date();
    const schedule = getTodaySchedule(selectedWorker.name);
    const showStatus = (color, text, weight = 700) => {
        byId('employeeStatusBox').innerHTML = `<span class="status-title" style="color: ${color}; font-weight: ${weight};">${text}</span>`;
    };

    if (!schedule?.active || getMinutesOfDay(now) >= timeStringToMinutes(schedule.out)) {
        byId('lunchToggleGroup').style.display = 'none';
        byId('lunchCheckbox').checked = false;
        byId('btnPunchText').textContent = 'Marcar Entrada Extra';
        showStatus('#047857', isHolidayDate(getLocalDateString())
            ? 'Hoy es feriado: si trabaja, todo el turno cuenta como horas extras (sin tardanza), desde esta entrada hasta marcar salida.'
            : 'Turno extra fuera de horario. Cuenta desde esta nueva entrada hasta marcar salida.');
        return;
    }
    if (hasCompletedScheduledShift(selectedWorker.name, schedule)) {
        byId('lunchCheckbox').checked = false;
        showStatus('#6366f1', 'Recuperación dentro del horario (sin nueva tardanza).');
        return;
    }

    const officialIn = formatTimeTo12H(schedule.in);
    const minutesEarly = timeStringToMinutes(schedule.in) - getMinutesOfDay(now);
    if (minutesEarly > 0) {
        byId('earlyCheckinCard').style.display = 'block';
        byId('earlyCheckinCheckbox').checked = true;
        setTexts({
            earlyCheckinTitle: `⏰ ¿Iniciar labores a las ${officialIn}?`,
            earlyCheckinDesc: `Llegaste ${minutesEarly} min antes. Dejando marcada la casilla, tu ingreso formal iniciará a las ${officialIn}. Si la desmarcas, se registrará a las ${formatTimeTo12H(minutesToTimeString(getMinutesOfDay(now)))} abonando ${minutesEarly} min como horas extras (en verde).`
        });
        showStatus('#047857', `🟢 Llegada anticipada: ${minutesEarly} minutos antes de tu hora oficial`);
    } else if (minutesEarly < 0) {
        showStatus('var(--color-tardanza)', `🔴 Tardanza detectada: ${minutesToHoursMinutes(-minutesEarly)} después de tu hora oficial (${officialIn})`);
    } else {
        showStatus('#059669', `⭐ ¡Llegada exacta a tiempo! (${officialIn})`);
    }
}

// ------------------------------------------
// Marcar entrada o salida
// ------------------------------------------
async function handleAttendancePunch() {
    if (!selectedWorker || isPunchInProgress) return;
    if (!hasVerifiedAttendanceData()) {
        byId('btnToggleAttendance').disabled = true;
        alert('No se han podido verificar los datos de la nube. Espera a que vuelva la conexión antes de registrar una marcación.');
        return;
    }
    if (!activeWorkers.some(worker => worker.name === selectedWorker.name && worker.is_active !== false)) {
        byId('employeeSelect').value = '';
        handleWorkerChange();
        alert('El trabajador ya no está activo. Actualiza la lista antes de marcar.');
        return;
    }

    isPunchInProgress = true;
    byId('btnToggleAttendance').disabled = true;
    try {
        await punch(selectedWorker.name);
    } catch (error) {
        console.error('No se pudo guardar la marcación:', error);
        alert('Ocurrió un error al registrar la marcación: ' + error.message);
    } finally {
        isPunchInProgress = false;
        byId('btnToggleAttendance').disabled = !selectedWorker || !hasVerifiedAttendanceData();
    }
}

async function punch(workerName) {
    const shownShift = getOpenShift(workerName); // Lo que la persona ve al tocar el botón
    const wasDue = Boolean(shownShift && isScheduledShiftDue(shownShift));

    // Otro equipo pudo marcar o cambiar el horario hace un momento: se confirma antes de guardar
    if (isCloudMode()) {
        const [lunchChoice, earlyChoice] = [byId('lunchCheckbox').checked, byId('earlyCheckinCheckbox').checked];
        if (!await loadAllData()) {
            alert('No se pudo confirmar el estado actual de la jornada. Revisa tu conexión y vuelve a intentarlo.');
            return;
        }
        if (selectedWorker?.name === workerName) {
            byId('lunchCheckbox').checked = lunchChoice;
            byId('earlyCheckinCheckbox').checked = earlyChoice;
        }
    }
    const closedIds = await autoCheckoutActiveShifts(true);
    if (selectedWorker?.name !== workerName) return;
    if (shownShift && (closedIds.includes(shownShift.id) || !attendanceRecords.some(record => record.id === shownShift.id && !record.check_out))) {
        handleWorkerChange(); // Ya se cerró sola o desde otro equipo: no se abre otra sin que la persona lo pida
        return;
    }
    if (wasDue || (shownShift && isScheduledShiftDue(shownShift))) {
        alert('No se pudo cerrar la jornada programada. Reintenta antes de iniciar horas extras.');
        return;
    }

    const activeShift = getOpenShift(workerName);
    if (activeShift) {
        if (!await checkOut(activeShift)) {
            await loadAttendanceRecords();
            handleWorkerChange();
            alert('Esta salida ya fue registrada o modificada desde otro dispositivo. Se actualizó la pantalla.');
            return;
        }
    } else {
        await checkIn(workerName);
    }

    // Se muestra de inmediato y después se confirma con la nube
    handleWorkerChange();
    byId('btnToggleAttendance').disabled = true;
    await loadAttendanceRecords();
    handleWorkerChange();
}

// Responde false si otro equipo ya había cerrado la jornada
function checkOut(shift) {
    const time = `${minutesToTimeString(getMinutesOfDay(new Date()))}:00`;
    const schedule = getRecordDaySchedule(shift);
    const accounting = calculateShiftAccounting(shift, time, schedule);
    const lunchNote = getRecordLunchChoice(shift) ? 'Refrigerio descontado (-1h).' : 'Jornada corrida (sin descuento de refrigerio).';
    const extraNote = accounting.extra_minutes > 0 ? ` Tiempo extra trabajado: ${minutesToHoursMinutes(accounting.extra_minutes)}.` : '';
    const { notes } = attachRecordScheduleSnapshot({
        ...shift,
        notes: `${shift.notes ? shift.notes + ' | ' : ''}Salida a las ${formatTimeTo12H(time)}. ${lunchNote}${extraNote}`
    }, schedule);
    return updateRecord(shift, { check_out: time, ...accounting, notes }, ['check_out']);
}

function checkIn(workerName) {
    const now = getMinutesOfDay(new Date());
    const schedule = getTodaySchedule(workerName);
    const isExtra = !schedule?.active || now >= timeStringToMinutes(schedule.out);
    const tookLunch = !isExtra && byId('lunchCheckbox').checked;
    let checkInTime = `${minutesToTimeString(now)}:00`;
    let lateMinutes = 0;
    let notes = `Entrada registrada a las ${formatTimeTo12H(checkInTime)}.${tookLunch ? ' [Con refrigerio: -1h].' : ' [Sin refrigerio: jornada corrida].'}`;

    if (isExtra) {
        notes += isHolidayDate(getLocalDateString()) ? ' [Turno extra en feriado].' : ' [Turno extra fuera de horario].';
    } else if (hasCompletedScheduledShift(workerName, schedule)) {
        notes += ' [Turno de recuperación dentro del horario].';
    } else {
        const minutesEarly = timeStringToMinutes(schedule.in) - now;
        const officialIn = formatTimeTo12H(schedule.in);
        if (minutesEarly > 0 && byId('earlyCheckinCheckbox').checked) {
            checkInTime = `${schedule.in}:00`;
            notes += ` Inicia a la hora oficial (${officialIn}).`;
        } else if (minutesEarly > 0) {
            notes += ' Ingreso anticipado voluntario; los minutos extras se calculan según el tiempo trabajado antes del horario.';
        } else if (minutesEarly < 0) {
            lateMinutes = -minutesEarly;
            notes += ` Tardanza de ${minutesToHoursMinutes(lateMinutes)} respecto a la hora oficial (${officialIn}).`;
        }
    }

    return insertRecords([attachRecordScheduleSnapshot({
        ...createRecord(workerName, getLocalDateString(), 'Trabajo'),
        check_in: checkInTime,
        late_minutes: lateMinutes,
        lunch: tookLunch,
        notes
    }, schedule)]);
}
