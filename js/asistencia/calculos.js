// =======================================================
// ASISTENCIA: cálculo de horas, tardanzas, extras, faltas y deuda del mes
// =======================================================

// Jornadas que recuperan tiempo del mismo día: no generan otra tardanza
const RECOVERY_NOTE = /Turno de recuperación dentro del horario|Turno extra\/recuperación en el mismo día/i;

function getWorkedMinutesInsideSchedule(record, checkoutTime, schedule) {
    if (!schedule?.active) return 0;
    const start = Math.max(timeStringToMinutes(record.check_in), timeStringToMinutes(schedule.in));
    const end = Math.min(timeStringToMinutes(checkoutTime), timeStringToMinutes(schedule.out));
    return Math.max(0, end - start - (getRecordLunchChoice(record) ? 60 : 0));
}

// Otras jornadas de la misma persona, ya cerradas, antes que esta y en el mismo día
function getEarlierDailyShifts(record, records) {
    if (!record.employee_name || !record.date) return [];
    return records.filter(previous => previous !== record &&
        (!record.id || previous.id !== record.id) && previous.type === 'Trabajo' &&
        previous.employee_name === record.employee_name && previous.date === record.date &&
        previous.check_in && previous.check_out &&
        timeStringToMinutes(previous.check_out) <= timeStringToMinutes(record.check_in));
}

// Tiempo ganado por no tomar el refrigerio que tenía en su horario (hasta 1 hora por día)
function getMissedLunchExtraMinutes(record, checkoutTime, schedule, records = attendanceRecords) {
    if (!schedule?.active || !schedule.lunch || getRecordLunchChoice(record)) return 0;
    const scheduledMinutes = Math.max(0, timeStringToMinutes(schedule.out) - timeStringToMinutes(schedule.in));
    const requiredMinutes = Math.max(0, scheduledMinutes - 60);
    const previousMinutes = getEarlierDailyShifts(record, records).reduce((total, previous) =>
        total + getWorkedMinutesInsideSchedule(previous, previous.check_out, schedule), 0);
    const currentMinutes = getWorkedMinutesInsideSchedule(record, checkoutTime, schedule);
    const bonus = minutes => Math.min(60, Math.max(0, minutes - requiredMinutes));
    return Math.max(0, bonus(previousMinutes + currentMinutes) - bonus(previousMinutes));
}

// Horas que debe en el mes al momento de marcar esta salida
function getMonthlyDebtAtCheckout(record, accounting, checkoutTime, records) {
    if (!record.employee_name || !record.date) {
        return Math.max(0, accounting.late_minutes + accounting.owed_minutes);
    }
    const month = record.date.slice(0, 7);
    const earlier = records.filter(previous => previous !== record &&
        (!record.id || previous.id !== record.id) && previous.date <= record.date &&
        (previous.date !== record.date || previous.type !== 'Trabajo' ||
            (previous.check_out && timeStringToMinutes(previous.check_out) <= timeStringToMinutes(record.check_in))));
    const candidate = { ...record, ...accounting, type: 'Trabajo', check_out: checkoutTime };
    const source = [...earlier, candidate];
    const absences = getDetectedAbsences(month, record.employee_name, source)
        .filter(absence => absence.date < record.date);
    return calculateMonthlyAttendanceSummary(record.employee_name, month, [...source, ...absences],
        new Date(record.date + 'T23:59:59')).owedMinutes;
}

// Horas, tardanza, extras y deuda de una jornada al marcar la salida (owed_minutes negativo = tiempo recuperado)
function calculateShiftAccounting(record, checkoutTime, schedule, { deferLunchDeduction = false, records = attendanceRecords } = {}) {
    const checkIn = timeStringToMinutes(record.check_in);
    const checkOut = timeStringToMinutes(checkoutTime);
    const netMinutes = Math.max(0, checkOut - checkIn - (!deferLunchDeduction && getRecordLunchChoice(record) ? 60 : 0));
    let extraMinutes = netMinutes;
    let owedMinutes = 0;
    let lateMinutes = 0;
    if (schedule?.active) {
        const scheduledIn = timeStringToMinutes(schedule.in);
        const scheduledOut = timeStringToMinutes(schedule.out);
        const beforeSchedule = Math.max(0, Math.min(checkOut, scheduledIn) - checkIn);
        const afterSchedule = Math.max(0, checkOut - Math.max(checkIn, scheduledOut));
        const lunchExtra = getMissedLunchExtraMinutes(record, checkoutTime, schedule, records);
        extraMinutes = Math.min(netMinutes, beforeSchedule + afterSchedule + lunchExtra);
        if (checkIn < scheduledOut && checkOut > scheduledIn) {
            lateMinutes = Number(record.late_minutes) || 0;
            const isRecovery = RECOVERY_NOTE.test(record.notes || '');
            if (!isRecovery && scheduledOut - checkOut > 5) owedMinutes = scheduledOut - checkOut;
            const dailyCredits = records.filter(previous => previous.employee_name === record.employee_name &&
                previous.date === record.date).reduce((total, previous) => total + getJustificationMinutes(previous), 0);
            if (isRecovery) {
                const previousDebt = getEarlierDailyShifts(record, records).reduce((total, previous) =>
                    total + Math.max(0, Number(previous.late_minutes) || 0) + (Number(previous.owed_minutes) || 0), 0);
                const regularWorked = Math.max(0, getWorkedMinutesInsideSchedule(record, checkoutTime, schedule) - lunchExtra);
                owedMinutes = -Math.min(regularWorked, Math.max(0, previousDebt - dailyCredits));
            } else if (schedule.lunch && !getRecordLunchChoice(record)) {
                owedMinutes -= Math.min(60, Math.max(0, lateMinutes + Math.max(0, owedMinutes) - dailyCredits));
            }
            if (schedule.lunch && !getRecordLunchChoice(record)) {
                const debtAccounting = {
                    late_minutes: lateMinutes, owed_minutes: owedMinutes, extra_minutes: 0, hours_credited: 0
                };
                const pendingDebt = getMonthlyDebtAtCheckout(record, debtAccounting, checkoutTime, records);
                const recovered = Math.min(lunchExtra, pendingDebt);
                if (recovered > 0 && owedMinutes > 0) {
                    // Un permiso puede cubrir la salida anticipada; el crédito sobrante debe reducir el saldo mensual.
                    const debtWithoutEarlyLeave = getMonthlyDebtAtCheckout(record,
                        { ...debtAccounting, owed_minutes: 0 }, checkoutTime, records);
                    const pendingEarlyLeave = Math.max(0, pendingDebt - debtWithoutEarlyLeave);
                    owedMinutes = recovered > pendingEarlyLeave ? -(recovered - pendingEarlyLeave) : owedMinutes - recovered;
                } else {
                    owedMinutes -= recovered;
                }
                extraMinutes -= recovered;
            }
        }
    }
    return {
        hours_credited: Number((netMinutes / 60).toFixed(2)),
        late_minutes: lateMinutes,
        extra_minutes: extraMinutes,
        owed_minutes: owedMinutes
    };
}

// Un feriado vale para todo el personal: basta un registro "Feriado" en la fecha para que
// ese día nadie tenga falta, incluso quien ingresó después de que se registró el feriado.
function getHolidayDates(...recordLists) {
    const dates = new Set();
    for (const records of recordLists) {
        for (const record of records || []) {
            if (record.type === 'Feriado' && record.date) dates.add(record.date);
        }
    }
    return dates;
}

function isHolidayDate(dateStr, records = attendanceRecords) {
    return records.some(record => record.type === 'Feriado' && record.date === dateStr);
}

// Faltas que nadie registró: días pasados del mes en que a alguien le tocaba trabajar y no hay marcación
function getDetectedAbsences(month = null, workerName = null, sourceRecords = attendanceRecords) {
    // Sin conexión se calculan hasta la última lectura, para no inventar faltas de días que no se pudieron leer
    if (!hasVerifiedAttendanceData() && !cloudState.recordsLoaded) return [];
    const now = hasVerifiedAttendanceData() || !cloudState.verifiedAt ? new Date() : new Date(cloudState.verifiedAt);
    const today = getLocalDateString(now);
    const targetMonth = month && month.includes('-') ? month : today.slice(0, 7);
    if (targetMonth > today.slice(0, 7)) return [];

    const holidays = getHolidayDates(sourceRecords, attendanceRecords);
    const monthRecords = sourceRecords.filter(record => record.date?.startsWith(targetMonth) &&
        record.type !== 'Ajuste' && record.type !== 'Permiso' && !isCorrectedAbsence(record));
    const daysInMonth = getDaysInMonth(targetMonth);
    const absences = [];

    activeWorkers.filter(worker => !workerName || worker.name === workerName).forEach(worker => {
        const joined = (worker.created_at || workerSchedules[worker.name]?.created_at || '').slice(0, 10);
        const ownRecords = monthRecords.filter(record => record.employee_name === worker.name);
        for (let day = 1; day <= daysInMonth; day++) {
            const date = `${targetMonth}-${String(day).padStart(2, '0')}`;
            if (date >= today) break;
            if (date < joined || holidays.has(date)) continue;
            const schedule = getScheduleForDate(worker.name, date)?.[DAYS_ES[new Date(`${date}T12:00:00`).getDay()]];
            if (!schedule?.active) continue;
            const attended = ownRecords.some(record => record.date === date &&
                (record.type !== 'Trabajo' || !record.check_in || hasScheduledWork(record, schedule)));
            if (attended) continue;

            const minutes = getScheduledNetMinutes(schedule);
            absences.push({
                id: `auto-falta-${worker.name}-${date}`,
                employee_name: worker.name,
                date,
                check_in: null,
                check_out: null,
                type: 'Falta',
                hours_credited: 0,
                late_minutes: 0,
                extra_minutes: 0,
                owed_minutes: minutes,
                scheduled_in: schedule.in || '08:00',
                scheduled_out: schedule.out || '16:30',
                scheduled_lunch: schedule.lunch !== false,
                notes: `Ausencia registrada: no registró asistencia en su horario oficial (${formatTimeTo12H(schedule.in)} a ${formatTimeTo12H(schedule.out)} • ${minutesToHoursMinutes(minutes)} no laboradas).`,
                is_auto_absence: true
            });
        }
    });
    return absences;
}

// Falta que se anuló porque la persona sí vino y se regularizó su marcación
function isCorrectedAbsence(record) {
    return record.type === 'Falta' && /\[Falta corregida por asistencia: [^\]\r\n]+\]/.test(record.notes || '');
}

// Minutos de una falta: los anotados o, si no tiene, los de su horario de ese día
function getAbsenceRecordedMinutes(record) {
    const value = record.absence_minutes ?? record.owed_minutes;
    const recorded = Number(value);
    if (value != null && value !== '' && Number.isFinite(recorded) && recorded >= 0) return Math.round(recorded);
    return getScheduledNetMinutes(getRecordDaySchedule(record));
}

// Minutos que abona un permiso o feriado
function getJustificationMinutes(record) {
    return record.type === 'Permiso' || record.type === 'Feriado'
        ? Math.max(0, Math.round((Number(record.hours_credited) || 0) * 60)) : 0;
}

// Agrega a cada falta cuánto está justificado con los permisos y feriados de su misma fecha
function attachAbsenceJustifications(records) {
    records = records.filter(record => !isCorrectedAbsence(record));
    const credits = new Map();
    const keyFor = record => JSON.stringify([record.employee_name, record.date]);
    records.forEach(record => {
        const key = keyFor(record);
        credits.set(key, (credits.get(key) || 0) + getJustificationMinutes(record));
    });
    return records.map(record => {
        if (record.type !== 'Falta') return record;
        const originalMinutes = getAbsenceRecordedMinutes(record);
        const justifiedMinutes = Math.min(originalMinutes, credits.get(keyFor(record)) || 0);
        const schedule = getRecordDaySchedule(record);
        return {
            ...record,
            absence_minutes: originalMinutes,
            justified_absence_minutes: justifiedMinutes,
            pending_absence_minutes: Math.max(0, originalMinutes - justifiedMinutes),
            is_fully_justified: originalMinutes > 0 && justifiedMinutes >= originalMinutes,
            is_partially_justified: justifiedMinutes > 0 && justifiedMinutes < originalMinutes,
            scheduled_in: record.scheduled_in || schedule?.in,
            scheduled_out: record.scheduled_out || schedule?.out,
            scheduled_lunch: record.scheduled_lunch ?? schedule?.lunch
        };
    });
}

// Resumen del mes de una persona. Cada permiso cubre la deuda de su día; los ajustes y el tiempo recuperado, la de todo el mes.
function calculateMonthlyAttendanceSummary(workerName, month, records, now = new Date()) {
    const today = getLocalDateString(now);
    const summary = {
        workedMinutes: 0, lateMinutes: 0, absenceMinutes: 0, absenceCount: 0,
        owedMinutes: 0, extraMinutes: 0, justifiedMinutes: 0, absences: []
    };
    const days = new Map();
    let adjustments = 0;
    const ownRecords = records.filter(record =>
        record.employee_name === workerName && record.date?.startsWith(month) && record.date <= today);
    for (const record of attachAbsenceJustifications(ownRecords)) {
        if (!days.has(record.date)) days.set(record.date, { late: 0, earlyLeave: 0, absence: null, credits: 0 });
        const day = days.get(record.date);
        if (record.type === 'Ajuste') {
            adjustments += Number(record.owed_minutes) || 0;
        } else if (record.type === 'Permiso' || record.type === 'Feriado') {
            const credit = getJustificationMinutes(record);
            day.credits += credit;
            summary.justifiedMinutes += credit;
        } else if (record.type === 'Falta') {
            if (!day.absence || record.absence_minutes > day.absence.absence_minutes) day.absence = record;
        } else {
            const late = Math.max(0, Number(record.late_minutes) || 0);
            day.late += late;
            summary.lateMinutes += late;
            const earlyLeave = Number(record.owed_minutes) || 0;
            day.earlyLeave += Math.max(0, earlyLeave);
            adjustments += Math.min(0, earlyLeave);
            summary.workedMinutes += Math.max(0, Math.round((Number(record.hours_credited) || 0) * 60));
            summary.extraMinutes += Math.max(0, Number(record.extra_minutes) || 0);
        }
    }
    for (const day of days.values()) {
        const absentMinutes = day.absence?.absence_minutes || 0;
        if (day.absence) {
            summary.absenceCount++;
            summary.absenceMinutes += absentMinutes;
            summary.absences.push(day.absence);
        }
        summary.owedMinutes += Math.max(0, day.late + day.earlyLeave + absentMinutes - day.credits);
    }
    summary.owedMinutes = Math.max(0, summary.owedMinutes + adjustments);
    return summary;
}

// Registros del mes junto con las faltas detectadas, del más reciente al más antiguo
function getCombinedAttendanceRecords(month) {
    const monthRecords = attendanceRecords.filter(record => !month || record.date?.startsWith(month));
    return attachAbsenceJustifications([...monthRecords, ...getDetectedAbsences(month)])
        .sort((a, b) => b.date.localeCompare(a.date) || (b.check_in || '').localeCompare(a.check_in || ''));
}

// Avance de la meta de esta semana (de lunes a domingo), incluida la jornada en curso
function calculateWeeklyGoal(worker, schedule, records, now = new Date()) {
    const today = getLocalDateString(now);
    const monday = getMonday(today);

    let targetHours = schedule.weeklyTarget == null ? 48 : Number(schedule.weeklyTarget);
    if (!Number.isFinite(targetHours) || targetHours < 0) targetHours = 48;
    // Si entró esta semana o su horario cambió, la meta se suma día por día
    const joined = String(worker.created_at || schedule.created_at || '').slice(0, 10);
    if ((joined >= monday && joined <= today) || schedule.history?.length) {
        const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index)).filter(date => date >= joined);
        targetHours = sumBy(days, date => getScheduledNetMinutes(
            (getScheduleForDate(worker.name, date) || schedule)[DAYS_ES[new Date(`${date}T12:00:00`).getDay()]])) / 60;
    }

    let confirmedMinutes = 0;
    let liveMinutes = 0;
    let liveExtraMinutes = 0;
    let pendingScheduledClosures = 0;
    let lunchPending = false;
    let invalidClosures = 0;
    for (const record of records) {
        if (record.employee_name !== worker.name || !record.date || record.date > today || record.date < monday) continue;
        if (isInvalidAutomaticCheckout(record)) invalidClosures++;
        if (record.type === 'Falta' || record.type === 'Ajuste') continue;

        if (record.type === 'Trabajo' && record.date === today && record.check_in && !record.check_out) {
            const daySchedule = getRecordDaySchedule(record) || schedule[DAYS_ES[now.getDay()]];
            const isScheduled = daySchedule?.active && !isOutsideScheduledShift(record, daySchedule);
            const nowMinutes = getMinutesOfDay(now);
            const endMinutes = isScheduled ? Math.min(nowMinutes, timeStringToMinutes(daySchedule.out)) : nowMinutes;
            const reachedEnd = isScheduled && nowMinutes >= timeStringToMinutes(daySchedule.out);
            const deductLunch = reachedEnd && getRecordLunchChoice(record);
            const elapsed = Math.max(0, endMinutes - timeStringToMinutes(record.check_in) - (deductLunch ? 60 : 0));
            liveMinutes += elapsed;
            liveExtraMinutes += calculateShiftAccounting(record, minutesToTimeString(endMinutes), daySchedule, { deferLunchDeduction: !reachedEnd, records }).extra_minutes;
            if (reachedEnd) pendingScheduledClosures++;
            if (elapsed > 0 && !reachedEnd && getRecordLunchChoice(record)) lunchPending = true;
        } else {
            const creditedHours = Number(record.hours_credited);
            if (Number.isFinite(creditedHours) && creditedHours > 0) confirmedMinutes += creditedHours * 60;
        }
    }
    return { targetHours, confirmedMinutes, liveMinutes, liveExtraMinutes, pendingScheduledClosures, lunchPending, invalidClosures };
}

// Salidas que una versión antigua del sistema puso con una hora equivocada (antes de la entrada)
function isInvalidAutomaticCheckout(record) {
    return record.type === 'Trabajo' && record.check_in && record.check_out &&
        /Salida autom[aá]tica del sistema a las/i.test(record.notes || '') &&
        Number(record.hours_credited || 0) === 0 &&
        timeStringToMinutes(record.check_out) < timeStringToMinutes(record.check_in);
}
