// =======================================================
// ASISTENCIA: cierre automático de jornadas y corrección de registros antiguos
// =======================================================

// Si se pide otra vez mientras está en curso, se espera a la misma en lugar de repetirla
function runOnce(task) {
    let running = null;
    return (...args) => {
        if (!running) running = task(...args).finally(() => { running = null; });
        return running;
    };
}

const byCheckIn = (a, b) => a.date.localeCompare(b.date) || a.check_in.localeCompare(b.check_in);

// Aplica una corrección. Si falla o alguien cambió antes el registro, queda para la próxima vez.
async function tryUpdateRecord(record, changes, unchangedFields) {
    try {
        return await updateRecord(record, changes, unchangedFields);
    } catch (error) {
        console.warn('No se pudo corregir un registro de asistencia:', error);
        return false;
    }
}

// Jornadas sin salida que ya pasaron su hora: se cierran a la hora programada. Responde los ids que cerró.
const closeDueShifts = runOnce(async () => {
    const closedIds = [];
    for (const shift of attendanceRecords.filter(record => isScheduledShiftDue(record)).sort(byCheckIn)) {
        const schedule = getRecordDaySchedule(shift);
        const checkout = `${schedule.out.substring(0, 5)}:00`;
        const wasClosed = await tryUpdateRecord(shift, {
            check_out: checkout,
            ...calculateShiftAccounting(shift, checkout, schedule),
            notes: `${shift.notes ? shift.notes + ' | ' : ''}Salida automática a la hora programada (${formatTimeTo12H(checkout)}). ${getRecordLunchChoice(shift) ? 'Refrigerio descontado (-1h).' : 'Jornada corrida.'}`
        }, ['check_out']);
        if (wasClosed) closedIds.push(shift.id);
    }
    if (closedIds.length) {
        renderTeamLiveStatus();
        updatePunchButtonState();
        renderAttendanceTable();
        updateWorkerStats();
    }
    return closedIds;
});

// Mientras alguien marca, solo la propia marcación puede cerrar jornadas (duringPunch)
async function autoCheckoutActiveShifts(duringPunch = false) {
    if (!hasVerifiedAttendanceData() || (isPunchInProgress && !duringPunch)) return [];
    return closeDueShifts();
}

// Faltas de días en que la persona sí vino y se regularizó su marcación
const repairRegularizedAbsences = runOnce(async () => {
    for (const absence of attendanceRecords.filter(record => record.id && record.type === 'Falta' && !isCorrectedAbsence(record))) {
        const work = attendanceRecords.find(record => record.id && record.type === 'Trabajo' &&
            record.employee_name === absence.employee_name && record.date === absence.date &&
            record.check_in && record.check_out && /Marcación regularizada por olvido/i.test(record.notes || '') &&
            hasScheduledWork(record, getRecordDaySchedule(record)));
        if (work) await tryUpdateRecord(absence, { notes: getCorrectedAbsenceNotes(absence, work) }, ['notes']);
    }
});

function getCorrectedAbsenceNotes(absence, work) {
    return `${absence.notes ? absence.notes + ' | ' : ''}[Falta corregida por asistencia: ${work.id}]`;
}

// Salidas automáticas con una hora equivocada: se recalculan con la hora programada
function getAutomaticCheckoutCorrection(record) {
    if (!record.id || !isInvalidAutomaticCheckout(record) || record.date >= getLocalDateString()) return null;
    const schedule = getRecordDaySchedule(record);
    if (!schedule?.active || !schedule.out) return null;
    const checkOut = `${schedule.out.substring(0, 5)}:00`;
    if (timeStringToMinutes(checkOut) <= timeStringToMinutes(record.check_in)) return null;

    const accounting = calculateShiftAccounting(record, checkOut, schedule);
    return {
        check_out: checkOut,
        hours_credited: accounting.hours_credited,
        late_minutes: Number(record.late_minutes) || 0,
        extra_minutes: Math.max(Number(record.extra_minutes) || 0, accounting.extra_minutes),
        owed_minutes: accounting.owed_minutes,
        notes: `${record.notes || ''} | Corrección de cierre automático inválido: salida anterior ${record.check_out}; recalculada a ${checkOut} según horario programado. ${getRecordLunchChoice(record) ? 'Refrigerio descontado (-1h).' : 'Sin descuento de refrigerio.'}`
    };
}

const repairInvalidAutomaticCheckouts = runOnce(async () => {
    for (const record of attendanceRecords) {
        const correction = getAutomaticCheckoutCorrection(record);
        if (correction) await tryUpdateRecord(record, correction, ['check_out']);
    }
});

// Jornadas sin refrigerio o de recuperación que se cerraron sin descontar la deuda del mes
const repairMissingLunchExtras = runOnce(async () => {
    const candidates = attendanceRecords.filter(record => {
        if (!record.id || record.type !== 'Trabajo' || record.date > getLocalDateString() || !record.check_in || !record.check_out ||
            timeStringToMinutes(record.check_out) <= timeStringToMinutes(record.check_in)) return false;
        const schedule = getRecordDaySchedule(record);
        const skippedLunch = schedule?.lunch && !getRecordLunchChoice(record);
        return schedule?.active && (skippedLunch || RECOVERY_NOTE.test(record.notes || '')) && hasScheduledWork(record, schedule);
    }).sort(byCheckIn);
    for (const record of candidates) {
        const accounting = calculateShiftAccounting(record, record.check_out, getRecordDaySchedule(record));
        const changes = {
            hours_credited: Math.max(Number(record.hours_credited) || 0, accounting.hours_credited),
            extra_minutes: accounting.extra_minutes,
            owed_minutes: accounting.owed_minutes
        };
        if (Object.keys(changes).every(field => Number(record[field] || 0) === changes[field])) continue;
        changes.notes = `${record.notes || ''} | Corrección de jornada y recuperación: ${changes.hours_credited} h trabajadas; el tiempo recuperado reduce la deuda y se conserva la tardanza registrada.`;
        await tryUpdateRecord(record, changes, ['check_out', 'hours_credited', 'extra_minutes', 'owed_minutes', 'notes']);
    }
});

// Antes de editar un horario, anota en las jornadas de esa persona el horario que tenían
async function preserveExistingShiftSchedules(workerName) {
    for (const record of attendanceRecords.filter(record => record.employee_name === workerName &&
        (record.type === 'Trabajo' || record.type === 'Falta') && !getRecordScheduleSnapshot(record))) {
        if (!await updateRecord(record, { notes: attachRecordScheduleSnapshot(record).notes }, ['notes'])) {
            throw new Error('Una jornada cambió en otro equipo. Recarga la página antes de editar el horario.');
        }
    }
}
