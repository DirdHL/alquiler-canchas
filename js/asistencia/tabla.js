// =======================================================
// ASISTENCIA: historial de marcaciones y sus filtros
// =======================================================

// Meses para elegir: los que tienen registros y todos desde que entró cada persona
function populateMonthFilter() {
    const select = byId('filterMonth');
    const chosen = select.value;
    const currentMonth = getLocalDateString().slice(0, 7);
    const months = new Set([currentMonth]);
    attendanceRecords.forEach(record => { if (record.date) months.add(record.date.slice(0, 7)); });
    activeWorkers.forEach(worker => {
        const joined = worker.created_at || workerSchedules[worker.name]?.created_at || '';
        if (!/^\d{4}-\d{2}-\d{2}/.test(joined)) return;
        const [year, month] = joined.split('-').map(Number);
        for (const cursor = new Date(year, month - 1, 1); cursor <= new Date(); cursor.setMonth(cursor.getMonth() + 1)) {
            months.add(getLocalDateString(cursor).slice(0, 7));
        }
    });
    select.innerHTML = [...months].sort().reverse().map(month =>
        `<option value="${month}">${getMonthLabel(new Date(`${month}-01T12:00:00`))}</option>`).join('');
    select.value = months.has(chosen) ? chosen : currentMonth;
}

function populateWeekFilter() {
    const select = byId('filterWeek');
    const chosen = select.value;
    const daysInMonth = getDaysInMonth(byId('filterMonth').value || getLocalDateString());
    const weeks = Array.from({ length: Math.ceil(daysInMonth / 7) }, (_, index) => index + 1);
    select.innerHTML = '<option value="todas">Todas las semanas</option>' + weeks.map(week =>
        `<option value="${week}">Semana ${week} (${week * 7 - 6}-${Math.min(week * 7, daysInMonth)})</option>`).join('');
    select.value = weeks.includes(Number(chosen)) ? chosen : 'todas';
}

function getFilteredAttendanceRecords() {
    const [employee, month, week, type] = ['filterEmployee', 'filterMonth', 'filterWeek', 'filterType'].map(id => byId(id).value);
    const hasType = record => {
        if (!type || type === 'todos') return true;
        if (type === 'Tardanza') return Number(record.late_minutes) > 0;
        if (type === 'Extra') return Number(record.extra_minutes) > 0;
        return record.type === type;
    };
    return getCombinedAttendanceRecords(month).filter(record =>
        (employee === 'todos' || record.employee_name === employee) &&
        (week === 'todas' || String(Math.ceil(Number(record.date.slice(8)) / 7)) === week) &&
        hasType(record));
}

const TYPE_CHIPS = {
    Trabajo: '<span class="chip chip-regular">☀️ Trabajo</span>',
    Feriado: '<span class="chip chip-permiso">🟣 Feriado</span>',
    Permiso: '<span class="chip chip-permiso">🟣 Permiso</span>',
    Falta: '<span class="chip chip-falta">🔴 Inasistencia (Falta)</span>',
    Ajuste: '<span class="chip" style="background: #fef3c7; color: #b45309; border: 1px solid #fde68a; padding: 2px 8px; border-radius: 12px; font-weight: 600;">🟠 Ajuste / Perdón</span>'
};
const EMPTY_CHIP = '<span class="chip-empty">-</span>';
// Sin entrada ni salida: en un feriado, mostrar 8:00 a 4:00 haría parecer que vinieron
const NO_PUNCH_CHIPS = { Feriado: EMPTY_CHIP, Falta: '<span class="chip-absence">-</span>', Ajuste: '<span class="chip-absence">-</span>' };

function renderAttendanceTable() {
    populateWeekFilter();
    const body = byId('attendanceTableBody');
    const records = getFilteredAttendanceRecords();
    if (!records.length) {
        body.innerHTML = `
            <tr>
                <td colspan="10" class="empty-state" style="padding: 30px; text-align: center; color: var(--text-muted);">
                    No hay marcaciones que coincidan con los filtros seleccionados.
                </td>
            </tr>
        `;
        return;
    }
    const today = getLocalDateString();
    const emojis = Object.fromEntries(activeWorkers.map(worker => [worker.name, worker.emoji]));
    body.innerHTML = '';
    records.forEach(record => {
        const row = document.createElement('tr');
        if (record.date === today) row.classList.add('row-today');
        row.innerHTML = getAttendanceRowHTML(record, emojis[record.employee_name] ?? '👤', record.date === today);
        connectAbsenceActions(row, record);
        row.querySelector('[data-action="delete"]')?.addEventListener('click', () => confirmDeleteAttendanceRecord(record));
        body.appendChild(row);
    });
    lucide.createIcons();
}

function getAttendanceRowHTML(record, emoji, isToday) {
    const formatTime = time => escapeHTML(formatTimeTo12H(time.substring(0, 5)));
    const noPunch = NO_PUNCH_CHIPS[record.type];
    const date = escapeHTML(formatDate(record.date));
    const isAbsence = record.type === 'Falta';
    const absenceStatus = record.is_fully_justified ? 'Justificada · conservada en el historial'
        : record.is_partially_justified ? 'Justificada parcialmente' : 'Sin justificar';
    return `
        <td><strong>${escapeHTML(emoji)} ${escapeHTML(record.employee_name)}</strong></td>
        <td>${isToday ? `<span style="font-weight: 700; color: #be185d;">${date}</span> <span class="badge-today-tag">HOY</span>` : date}</td>
        <td>${noPunch || (record.check_in ? formatTime(record.check_in) : '-')}</td>
        <td>${noPunch || (record.check_out ? formatTime(record.check_out) : '<span style="color: #059669; font-weight: 700;">En turno</span>')}</td>
        <td>${isAbsence
            ? '<strong style="color: var(--text-muted); font-size: 13.5px;">0.0 h</strong>'
            : `<strong style="color: var(--primary); font-size: 14px;">${(Number(record.hours_credited) || 0).toFixed(1)} h</strong>`}</td>
        <td>${record.late_minutes > 0 ? `<span class="chip chip-tardanza">🔴 +${minutesToHoursMinutes(record.late_minutes)}</span>` : EMPTY_CHIP}</td>
        <td>${record.extra_minutes > 0 ? `<span class="chip chip-extra">🟢 +${minutesToHoursMinutes(record.extra_minutes)}</span>` : EMPTY_CHIP}</td>
        <td>${TYPE_CHIPS[record.type] || TYPE_CHIPS.Trabajo}</td>
        <td style="max-width: 260px; font-size: 12px; color: var(--text-secondary);">
            ${escapeHTML(getAttendanceDisplayNotes(record) || '-')}
            ${isAbsence ? `<br><span class="badge-owed-mini">Ausencia registrada: ${minutesToHoursMinutes(record.absence_minutes)}</span><br><span class="${record.is_fully_justified ? 'chip-permiso' : 'chip-absence'}">${absenceStatus}</span>` : ''}
        </td>
        <td style="text-align: center;">
            ${getRowActionsHTML(record)}
        </td>
    `;
}

function getRowActionsHTML(record) {
    if (!record.is_auto_absence) {
        return `
            <button type="button" class="btn-row-action" title="Eliminar marcación" data-action="delete">
                <i data-lucide="trash-2" style="width: 15px; height: 15px;"></i>
            </button>
        `;
    }
    return `
        <div style="display: flex; gap: 4px; justify-content: center;">
            <button type="button" class="btn-row-action btn-action-justify" title="${record.is_fully_justified ? 'Ausencia ya justificada' : 'Justificar con Permiso'}" data-action="justify" ${record.pending_absence_minutes <= 0 ? 'disabled' : ''}>
                <i data-lucide="gift" style="width: 15px; height: 15px;"></i>
            </button>
            <button type="button" class="btn-row-action btn-action-regularize" title="Regularizar Marcación (si asistió)" data-action="regularize">
                <i data-lucide="clock" style="width: 15px; height: 15px;"></i>
            </button>
        </div>
    `;
}

function confirmDeleteAttendanceRecord(record) {
    requireAdmin(() => openConfirmModal({
        title: '¿Eliminar Marcación?',
        text: 'Esta marcación será eliminada del historial y se recalcularán las horas del colaborador.',
        action: async () => {
            try {
                await deleteRecord(record);
                await loadAttendanceRecords();
            } catch (error) {
                alert('Error al eliminar registro: ' + error.message);
            }
        }
    }));
}
