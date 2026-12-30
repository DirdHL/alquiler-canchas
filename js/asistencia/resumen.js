// =======================================================
// ASISTENCIA: resumen de la persona elegida (meta de la semana, indicadores del mes y faltas)
// =======================================================

function updateWeeklyGoalProgress(now = new Date()) {
    if (!selectedWorker) {
        showWeeklyGoal(0, 48, 'Selecciona un colaborador para ver su avance de esta semana.');
        return;
    }
    const goal = calculateWeeklyGoal(selectedWorker, workerSchedules[selectedWorker.name] || {}, attendanceRecords, now);
    let help = goal.liveMinutes > 0
        ? `Incluye ${minutesToHoursMinutes(goal.liveMinutes)} en curso${goal.lunchPending ? '; el refrigerio se descontará al cerrar' : ''}.`
        : 'Horas confirmadas de esta semana, de lunes a domingo.';
    if (goal.pendingScheduledClosures > 0) {
        help += ' La jornada está pendiente de cierre automático; no se suman horas fuera del horario sin una nueva entrada.';
    }
    if (goal.invalidClosures > 0) help += ` Hay ${goal.invalidClosures} cierre(s) automático(s) pendiente(s) de corregir.`;
    showWeeklyGoal((goal.confirmedMinutes + goal.liveMinutes) / 60, goal.targetHours, help);
    byId('lblSelectedWorkerMeta').textContent = `Meta semanal fijada: ${goal.targetHours.toFixed(1)} horas`;

    // Las extras del mes incluyen las de la jornada en curso
    const today = getLocalDateString();
    const confirmedExtras = sumBy(attendanceRecords.filter(record =>
        record.employee_name === selectedWorker.name && record.date?.startsWith(today.slice(0, 7)) && record.date <= today && !isWorking(record)
    ), record => Number(record.extra_minutes) || 0);
    byId('metricExtraHours').textContent = minutesToColonFormat(confirmedExtras + goal.liveExtraMinutes);
}

function showWeeklyGoal(hours, targetHours, help) {
    const percent = targetHours > 0 ? Math.min(100, hours / targetHours * 100) : 0;
    setTexts({
        progressPercentageText: `${Math.round(percent)}%`,
        weeklyGoalHoursText: `${hours.toFixed(1)} / ${targetHours.toFixed(1)} h`,
        weeklyGoalHelpText: help
    });
    byId('goalProgressBar').style.width = `${percent.toFixed(2)}%`;
    byId('goalProgressBar').setAttribute('aria-valuenow', String(Math.round(percent)));
}

function updateWorkerStats() {
    const now = new Date();
    byId('monthlySummaryPeriod').textContent = getMonthLabel(now);
    if (!selectedWorker) {
        byId('progressEmployeeTitle').innerHTML = '<span>⭐ Resumen del Trabajador</span>';
        setTexts({
            lblSelectedWorkerMeta: 'Selecciona a alguien para ver sus horas',
            metricWorkedHours: '0:00',
            metricLateHours: '0:00',
            metricAbsenceHours: '0:00',
            metricOwedHours: '0:00',
            metricExtraHours: '0:00',
            metricJustifiedHours: '0:00 h'
        });
        byId('workerAbsencesCard').style.display = 'none';
        updateWeeklyGoalProgress(now);
        return;
    }

    const month = getLocalDateString(now).slice(0, 7);
    const summary = calculateMonthlyAttendanceSummary(selectedWorker.name, month, getCombinedAttendanceRecords(month), now);
    byId('progressEmployeeTitle').innerHTML = `<span>${escapeHTML(selectedWorker.emoji)} Resumen: ${escapeHTML(selectedWorker.name)}</span>`;
    setTexts({
        metricWorkedHours: minutesToColonFormat(summary.workedMinutes),
        metricLateHours: minutesToColonFormat(summary.lateMinutes),
        metricAbsenceHours: summary.absenceCount ? `${summary.absenceCount} (${minutesToColonFormat(summary.absenceMinutes)})` : '0:00',
        metricOwedHours: minutesToColonFormat(summary.owedMinutes),
        metricJustifiedHours: `${minutesToColonFormat(summary.justifiedMinutes)} h`,
        badgeAbsencesCount: `${summary.absenceCount} ${summary.absenceCount === 1 ? 'falta' : 'faltas'}`
    });
    updateWeeklyGoalProgress(now);
    renderAbsences(summary.absences);
}

// Faltas del mes, de la más reciente a la más antigua
function renderAbsences(absences) {
    byId('workerAbsencesCard').style.display = 'block';
    const list = byId('absencesListContainer');
    if (!absences.length) {
        list.innerHTML = `
            <div class="absence-item-empty">
                <span>✨</span>
                <strong>Sin faltas registradas este mes</strong>
                <small>Las tardanzas se muestran por separado en el resumen mensual.</small>
            </div>
        `;
        return;
    }
    list.innerHTML = '';
    const yesterday = addDays(getLocalDateString(), -1);
    absences.sort((a, b) => b.date.localeCompare(a.date)).forEach(absence => {
        const day = `${DAYS_CAP[new Date(`${absence.date}T12:00:00`).getDay()]} ${absence.date.slice(8)}`;
        const dayLabel = absence.date === yesterday ? `⭐ Ayer (${day})` : day;
        const item = document.createElement('div');
        item.className = 'absence-item-card';
        item.innerHTML = `
            <div class="absence-item-header">
                <div class="absence-item-date">
                    <span style="font-size: 16px;">📅</span>
                    <strong>${dayLabel} - ${formatDate(absence.date)}</strong>
                </div>
                <span class="badge-absence-hours">🚨 ${minutesToHoursMinutes(absence.absence_minutes)} de ausencia registrada</span>
            </div>
            <div class="absence-item-details">
                <div>⏰ <strong>Horario programado:</strong> ${escapeHTML(formatTimeTo12H(absence.scheduled_in || '08:00'))} a ${escapeHTML(formatTimeTo12H(absence.scheduled_out || '16:30'))} (${absence.scheduled_lunch ? 'Con refrigerio' : 'Sin refrigerio'})</div>
                <div style="margin-top: 3px; font-weight: 600; color: ${absence.is_fully_justified ? '#7e22ce' : '#b91c1c'};">
                    ${absence.is_fully_justified ? 'Justificada · se conserva en el historial.' : absence.is_partially_justified ? 'Justificada parcialmente · pendiente: ' + minutesToHoursMinutes(absence.pending_absence_minutes) + '.' : 'Sin justificar · se conserva en el historial del mes.'}
                </div>
            </div>
            <div class="absence-item-actions">
                <button type="button" class="btn btn-secondary btn-action-justify" data-action="justify" ${absence.pending_absence_minutes <= 0 ? 'disabled' : ''}>
                    <i data-lucide="gift" style="width: 13px; height: 13px; vertical-align: middle;"></i> ${absence.is_fully_justified ? 'Justificada' : absence.is_partially_justified ? 'Justificar pendiente' : 'Justificar Permiso'}
                </button>
                <button type="button" class="btn btn-secondary btn-action-regularize" data-action="regularize">
                    <i data-lucide="clock" style="width: 13px; height: 13px; vertical-align: middle;"></i> Regularizar Marcación
                </button>
            </div>
        `;
        connectAbsenceActions(item, absence);
        list.appendChild(item);
    });
    lucide.createIcons();
}

// Botones de una falta: justificarla con un permiso, o regularizar la marcación si la persona sí vino
function connectAbsenceActions(element, absence) {
    element.querySelector('[data-action="justify"]')?.addEventListener('click', () =>
        quickJustifyAbsence(absence.employee_name, absence.date, absence.pending_absence_minutes));
    element.querySelector('[data-action="regularize"]')?.addEventListener('click', () => quickRegularizePunch(absence));
}
