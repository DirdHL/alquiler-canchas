// =======================================================
// ASISTENCIA: horarios del personal
// Al editar un horario se guardan los anteriores ("history") y cada jornada conserva el suyo en sus notas,
// para que un cambio de horario no altere las horas de días pasados.
// =======================================================

// Horario que tenía una persona en una fecha
function getScheduleForDate(workerName, dateStr) {
    const current = workerSchedules[workerName];
    if (!current || !dateStr || !current.effective_from) return current;
    const versions = [...(current.history || []), current]
        .filter(version => version.effective_from && version.effective_from <= dateStr)
        .sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    return versions[versions.length - 1] || current.history?.[0] || current;
}

function copyScheduleVersion(schedule, effectiveFrom) {
    const version = { effective_from: effectiveFrom, weeklyTarget: schedule.weeklyTarget };
    for (const day of DAYS_ES) {
        if (schedule[day]) version[day] = { ...schedule[day] };
    }
    return version;
}

// El horario nuevo rige desde effectiveDate; el que tenía pasa a sus versiones anteriores
function mergeScheduleHistory(previous, next, effectiveDate) {
    if (!previous) return { ...next, effective_from: effectiveDate, history: [] };
    const history = new Map((previous.history || []).filter(version => version.effective_from < effectiveDate)
        .map(version => [version.effective_from, copyScheduleVersion(version, version.effective_from)]));
    const previousFrom = previous.effective_from || previous.created_at || '0001-01-01';
    if (previousFrom < effectiveDate) history.set(previousFrom, copyScheduleVersion(previous, previousFrom));
    return { ...next, effective_from: effectiveDate, history: [...history.values()]
        .sort((a, b) => a.effective_from.localeCompare(b.effective_from)) };
}

// Horario del día anotado en la jornada cuando se marcó
function getRecordScheduleSnapshot(record) {
    const match = (record.notes || '').match(/\[Horario de jornada: (\{[^\r\n]*?\})\]/);
    if (!match) return null;
    try {
        const schedule = JSON.parse(match[1]);
        if (typeof schedule.active !== 'boolean') return null;
        if (schedule.active && (!/^\d{2}:\d{2}$/.test(schedule.in) || !/^\d{2}:\d{2}$/.test(schedule.out))) return null;
        return schedule;
    } catch (error) {
        return null;
    }
}

// Horario del día que le corresponde a un registro: el que tiene anotado o, si no, el de esa persona en esa fecha
function getRecordDaySchedule(record) {
    const snapshot = getRecordScheduleSnapshot(record);
    if (snapshot) return snapshot;
    const date = new Date(record.date + 'T12:00:00');
    return getScheduleForDate(record.employee_name, record.date)?.[DAYS_ES[date.getDay()]];
}

function attachRecordScheduleSnapshot(record, schedule = getRecordDaySchedule(record)) {
    if (getRecordScheduleSnapshot(record)) return record;
    const snapshot = schedule ? {
        active: !!schedule.active, in: schedule.in, out: schedule.out,
        lunch: !!schedule.lunch, netMinutes: schedule.netMinutes
    } : { active: false };
    return { ...record, notes: `${record.notes ? record.notes + ' | ' : ''}[Horario de jornada: ${JSON.stringify(snapshot)}]` };
}

// Notas para mostrar, sin el horario anotado
function getAttendanceDisplayNotes(record) {
    return (record.notes || '').replace(/(?:\s*\|\s*)?\[Horario de jornada: \{[^\r\n]*?\}\]/g, '').trim();
}

// Si la jornada coincide, aunque sea en parte, con el horario
function hasScheduledWork(record, schedule) {
    return schedule?.active && record.check_in &&
        timeStringToMinutes(record.check_in) < timeStringToMinutes(schedule.out) &&
        (!record.check_out || timeStringToMinutes(record.check_out) > timeStringToMinutes(schedule.in));
}

// Turno extra: día libre o entrada después de la hora de salida
function isOutsideScheduledShift(record, schedule) {
    return !schedule?.active || timeStringToMinutes(record.check_in) >= timeStringToMinutes(schedule.out);
}

// Jornada sin salida que ya pasó su hora programada
function isScheduledShiftDue(record, now = new Date()) {
    if (record.type !== 'Trabajo' || !record.check_in || record.check_out || record.date > getLocalDateString()) return false;
    const schedule = getRecordDaySchedule(record);
    if (!schedule?.active || !schedule.out || isOutsideScheduledShift(record, schedule)) return false;
    return record.date < getLocalDateString() ||
        getMinutesOfDay(now) >= timeStringToMinutes(schedule.out);
}

// Si en esa jornada se tomó refrigerio: manda lo anotado al marcar
function getRecordLunchChoice(record) {
    const snapshot = (record.notes || '').match(/\[(Con|Sin) refrigerio\b/i) ||
        (record.notes || '').match(/\((Con refrigerio -1h|Sin refrigerio)\)/i);
    if (snapshot) return !/^sin/i.test(snapshot[1]);
    return typeof record.lunch === 'boolean'
        ? record.lunch
        : !/sin refrigerio/i.test(record.notes || '');
}

// Minutos que se trabajan en un día del horario, sin el refrigerio
function getScheduledNetMinutes(daySchedule) {
    if (!daySchedule?.active) return 0;
    const stored = Number(daySchedule.netMinutes);
    if (daySchedule.netMinutes != null && Number.isFinite(stored) && stored > 0) return Math.round(stored);
    return Math.max(0, timeStringToMinutes(daySchedule.out || '16:30') -
        timeStringToMinutes(daySchedule.in || '08:00') - (daySchedule.lunch ? 60 : 0));
}
