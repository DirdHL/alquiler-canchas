// =======================================================
// ASISTENCIA: agregar, editar y dar de baja al personal
// El asistente tiene 3 pasos: nombre y emoji, horario de la semana, listo.
// =======================================================
const DEFAULT_SHIFT = { active: true, in: '08:00', out: '18:00', lunch: true };

let editingWorkerName = null; // null cuando se agrega a alguien nuevo

function setupAddWorkerWizard() {
    onClick({
        btnOpenAddWorkerModal: () => requireAdmin(() => openWorkerWizard()),
        btnCloseAddWorkerWizard: () => closeModal('modalAddWorkerWizard'),
        btnWizardNext1: goToSchedule,
        btnWizardBack2: () => {
            refreshEmojiPickerAvailability();
            showWizardStep(1);
        },
        btnWizardSave: handleSaveWorker,
        btnWizardFinish: () => {
            closeModal('modalAddWorkerWizard');
            handleWorkerChange();
        }
    });
    byId('newWorkerName').addEventListener('input', updateWorkerPreview);
    getEmojiButtons().forEach(button => button.addEventListener('click', () => {
        if (!button.disabled) selectWizardEmoji(button.getAttribute('data-emoji'));
    }));
    getScheduleCards().forEach(card => Object.values(getCardInputs(card)).forEach(input =>
        input.addEventListener('change', updateScheduleHours)));
}

function setupEditWorkerSchedule() {
    onClick({ btnEditWorkerSchedule: () => { if (selectedWorker) requireAdmin(() => openWorkerWizard(selectedWorker)); } });
}

// Sin persona, para agregar a alguien. Al editar se pasa directo al horario.
function openWorkerWizard(worker = null) {
    editingWorkerName = worker ? worker.name : null;
    byId('newWorkerName').readOnly = Boolean(worker);
    byId('newWorkerName').value = worker ? worker.name : '';
    selectWizardEmoji(worker ? worker.emoji : '🌸');
    refreshEmojiPickerAvailability();

    const schedule = worker && workerSchedules[worker.name];
    getScheduleCards().forEach(card => {
        const day = schedule?.[card.getAttribute('data-day')];
        const shift = day ? { ...day, in: day.in || '08:00', out: day.out || '16:30' } : DEFAULT_SHIFT;
        const inputs = getCardInputs(card);
        inputs.active.checked = Boolean(shift.active);
        inputs.in.value = shift.in;
        inputs.out.value = shift.out;
        inputs.lunch.checked = Boolean(shift.lunch);
    });
    updateScheduleHours();
    showWizardStep(worker ? 2 : 1);
    openModal('modalAddWorkerWizard');
}

function showWizardStep(step) {
    [1, 2, 3].forEach(number => {
        byId(`wizardPage${number}`).classList.toggle('active', number === step);
        byId(`stepIndicator${number}`).classList.toggle('active', number === step);
    });
}

// ------------------------------------------
// Paso 1: nombre y emoji. Cada persona activa tiene un emoji distinto.
// ------------------------------------------
const getEmojiButtons = () => [...byId('emojiPickerGrid').querySelectorAll('.emoji-opt-btn')];

// "⭐" y "⭐️" son el mismo emoji: el segundo lleva una marca invisible
const normalizeWorkerEmoji = emoji => String(emoji || '').replace(/\uFE0F/g, '').trim();

// Otra persona que ya usa este emoji, o null si está libre. Al editar, cada quien puede conservar el suyo.
function getWorkerEmojiOwner(emoji) {
    const target = normalizeWorkerEmoji(emoji);
    const isOwner = worker => normalizeWorkerEmoji(worker.emoji) === target;
    if (!target || activeWorkers.some(worker => worker.name === editingWorkerName && isOwner(worker))) return null;
    return activeWorkers.find(isOwner) || null;
}

function selectWizardEmoji(emoji) {
    byId('selectedWorkerEmoji').value = emoji;
    getEmojiButtons().forEach(button => button.classList.toggle('selected', button.getAttribute('data-emoji') === emoji));
    updateWorkerPreview();
}

function updateWorkerPreview() {
    byId('workerPreviewText').textContent = `${byId('selectedWorkerEmoji').value || '❔'} ${byId('newWorkerName').value.trim() || 'Nombre'}`;
}

// Deja en gris los emojis que ya usan otros y, si el elegido está ocupado, pasa a uno libre
function refreshEmojiPickerAvailability() {
    const buttons = getEmojiButtons();
    buttons.forEach(button => {
        const owner = getWorkerEmojiOwner(button.getAttribute('data-emoji'));
        button.disabled = Boolean(owner);
        button.classList.toggle('taken', Boolean(owner));
        button.title = owner ? `Ya lo usa ${owner.name}` : '';
    });
    const chosen = byId('selectedWorkerEmoji').value;
    if (!normalizeWorkerEmoji(chosen) || getWorkerEmojiOwner(chosen)) {
        selectWizardEmoji(buttons.find(button => !button.disabled)?.getAttribute('data-emoji') || '');
    }
}

function getWizardEmojiError(emoji) {
    if (!emoji) return 'Ya no quedan emojis libres. Desactiva a un trabajador para liberar el suyo.';
    const owner = getWorkerEmojiOwner(emoji);
    return owner ? `El emoji ${emoji} ya lo usa ${owner.name}. Elige otro.` : '';
}

function goToSchedule() {
    const name = byId('newWorkerName').value.trim();
    const isTaken = activeWorkers.some(worker => worker.name.toLowerCase() === name.toLowerCase() && worker.name !== editingWorkerName);
    if (!name || isTaken) {
        alert(name ? 'Ya existe un trabajador con ese nombre. Por favor, elige otro o agrega un apellido.'
            : 'Por favor, ingresa el nombre del nuevo colaborador.');
        byId('newWorkerName').focus();
        return;
    }
    const emojiError = getWizardEmojiError(byId('selectedWorkerEmoji').value);
    if (emojiError) {
        refreshEmojiPickerAvailability();
        alert(emojiError);
        return;
    }
    showWizardStep(2);
    updateScheduleHours();
}

// ------------------------------------------
// Paso 2: horario de la semana
// ------------------------------------------
const getScheduleCards = () => [...byId('scheduleDaysContainer').querySelectorAll('.schedule-day-card')];

function getCardInputs(card) {
    return {
        active: card.querySelector('.day-active-cb'),
        in: card.querySelector('.time-in'),
        out: card.querySelector('.time-out'),
        lunch: card.querySelector('.lunch-cb')
    };
}

// Horario escrito en la tarjeta de un día
function readScheduleCard(card) {
    const inputs = getCardInputs(card);
    const shift = {
        active: inputs.active.checked,
        in: inputs.in.value || DEFAULT_SHIFT.in,
        out: inputs.out.value || DEFAULT_SHIFT.out,
        lunch: inputs.lunch.checked
    };
    return { ...shift, netMinutes: getScheduledNetMinutes(shift) };
}

// Horas de cada día y de la semana
function updateScheduleHours() {
    byId('wizardTotalWeeklyHours').textContent = minutesToHoursMinutes(sumBy(getScheduleCards(), card => {
        const { active, netMinutes } = readScheduleCard(card);
        const label = card.querySelector('.day-calc-hours');
        label.textContent = active ? minutesToHoursMinutes(netMinutes) : 'Libre';
        label.style.color = active ? 'var(--primary)' : 'var(--text-muted)';
        label.style.background = active ? '#fff0f5' : '#f3f4f6';
        return netMinutes;
    }));
}

async function handleSaveWorker() {
    const button = byId('btnWizardSave');
    if (button.disabled) return;
    if (!hasVerifiedAttendanceData()) {
        alert('Espera a que se restablezca la conexión antes de modificar trabajadores u horarios.');
        return;
    }
    const isEditing = editingWorkerName !== null;
    const name = isEditing ? editingWorkerName : byId('newWorkerName').value.trim();
    const existing = activeWorkers.find(worker => worker.name.toLowerCase() === name.toLowerCase());
    if (!name || (!isEditing && existing)) {
        alert('Ingresa un nombre nuevo para registrar un colaborador.');
        return;
    }
    const emoji = byId('selectedWorkerEmoji').value;
    const emojiError = getWizardEmojiError(emoji);
    if (emojiError) {
        alert(emojiError);
        return;
    }

    const schedule = {};
    for (const card of getScheduleCards()) {
        const shift = readScheduleCard(card);
        if (shift.active && timeStringToMinutes(shift.out) <= timeStringToMinutes(shift.in)) {
            alert('La hora de salida debe ser posterior a la entrada en cada día activo.');
            getCardInputs(card).out.focus();
            return;
        }
        schedule[card.getAttribute('data-day')] = shift;
    }
    schedule.weeklyTarget = Number((sumBy(Object.values(schedule), shift => shift.netMinutes) / 60).toFixed(1));

    button.disabled = true;
    button.textContent = 'Guardando...';
    try {
        await saveWorker({ ...existing, name, emoji, is_active: true }, schedule, isEditing);
        byId('wizardSuccessMsg').textContent = `El colaborador ${emoji} ${name} ha sido configurado con una meta de ${schedule.weeklyTarget} horas semanales.`;
        showWizardStep(3);
    } catch (error) {
        console.error('No se pudo guardar al trabajador:', error);
        alert('Ocurrió un error al guardar el trabajador: ' + error.message);
    } finally {
        button.disabled = false;
        button.textContent = 'Guardar Trabajador ✅';
    }
}

async function saveWorker(worker, schedule, isEditing) {
    const { name, emoji } = worker;
    const today = getLocalDateString();
    worker.created_at = worker.created_at || workerSchedules[name]?.created_at || today;
    if (isEditing) await preserveExistingShiftSchedules(name);
    const newSchedule = mergeScheduleHistory(workerSchedules[name], { ...schedule, created_at: worker.created_at }, today);

    if (isCloudMode()) {
        const { error: workerError } = await supabaseClient.from('personal_asistencia_v2').upsert([{ name, emoji, is_active: true }]);
        if (workerError) throw workerError;
        const { error: scheduleError } = await supabaseClient.from('horarios_personal_v2')
            .upsert([{ employee_name: name, schedule_data: newSchedule, updated_at: new Date().toISOString() }]);
        if (scheduleError) throw scheduleError;
    }
    activeWorkers = isEditing ? activeWorkers.map(current => current.name === name ? worker : current) : [...activeWorkers, worker];
    workerSchedules[name] = newSchedule;
    saveLocalWorkersAndSchedules();
    renderWorkerDropdowns();
    renderTeamLiveStatus();
    byId('employeeSelect').value = name;
}

// ------------------------------------------
// Baja: deja de aparecer en la lista, pero sus registros se conservan
// ------------------------------------------
function setupDeleteWorker() {
    onClick({
        btnDeleteWorker: () => {
            if (!selectedWorker) return;
            const { name } = selectedWorker;
            requireAdmin(() => openConfirmModal({
                title: `¿Dar de baja a ${name}?`,
                text: 'El colaborador no aparecerá más en la lista de marcaciones activas. Sus registros históricos se mantendrán.',
                action: () => deactivateWorker(name)
            }));
        }
    });
}

async function deactivateWorker(name) {
    try {
        if (isCloudMode()) {
            const { error } = await supabaseClient.from('personal_asistencia_v2').update({ is_active: false }).eq('name', name);
            if (error) throw error;
        }
        activeWorkers = activeWorkers.filter(worker => worker.name !== name);
        saveLocalWorkersAndSchedules();
        showWorkers();
        alert('Colaborador dado de baja.');
    } catch (error) {
        alert('Error al dar de baja: ' + error.message);
    }
}
