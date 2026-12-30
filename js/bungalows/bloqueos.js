// =======================================================
// BUNGALOWS: bloqueo de un bungalow en un rango exacto de fecha y hora
// Se guarda como una fila más de las reservas, con estado "Bloqueado" y su hora de inicio y de fin.
// =======================================================
const blockInputs = [...document.querySelectorAll('input[name="blockBungalow"]')];

function setupBlocks() {
    onClick({
        btnOpenBlock: () => openBlockModal(),
        btnCloseBlock: () => closeModal('modalBlock'),
        btnDeleteBlock: handleDeleteBlock
    });
    byId('formBlock').addEventListener('submit', handleSaveBlock);
}

// Fecha y hora local como "2026-12-31T08:00"
function formatDateTime(date) {
    const [hour, minute] = [date.getHours(), date.getMinutes()].map(part => String(part).padStart(2, '0'));
    return `${getLocalDateString(date)}T${hour}:${minute}`;
}

function openBlockModal(block = null) {
    byId('formBlock').reset();
    showFormError('blockError');
    byId('blockModalTitle').textContent = block ? '🔒 Editar Bloqueo' : '🔒 Bloquear Bungalow';
    byId('blockId').value = block ? block.id : '';
    byId('btnDeleteBlock').classList.toggle('hidden', !block);

    const bungalow = block ? Number(block.bungalow_numero) : shownBungalow;
    blockInputs.forEach(input => {
        input.checked = Number(input.value) === bungalow;
        input.disabled = Boolean(block); // Cada bloqueo es de un solo bungalow
    });
    if (block) {
        const { start, end } = getRowInterval(block);
        const reason = getBlockReason(block);
        byId('blockStart').value = formatDateTime(start);
        byId('blockEnd').value = formatDateTime(end);
        byId('blockReason').value = reason === 'Mantenimiento' ? '' : reason;
    } else {
        byId('blockStart').value = `${activeDate}T08:00`;
        byId('blockEnd').value = `${activeDate}T20:00`;
    }
    openModal('modalBlock');
}

function handleSaveBlock(e) {
    e.preventDefault();
    return whileSaving(byId('btnSaveBlock'), async () => {
        showFormError('blockError');
        const problem = await saveBlockFromForm();
        if (problem) showFormError('blockError', problem);
    });
}

// Devuelve el mensaje de lo que falta o falló
async function saveBlockFromForm() {
    const id = byId('blockId').value;
    const selected = blockInputs.filter(input => input.checked).map(input => Number(input.value));
    const start = new Date(byId('blockStart').value);
    const end = new Date(byId('blockEnd').value);
    if (!selected.length) return '⚠️ Selecciona al menos un bungalow.';
    if (isNaN(start) || isNaN(end)) return '⚠️ La fecha y hora de inicio y de fin son obligatorias.';
    if (end <= start) return '⚠️ La fecha/hora de fin debe ser posterior a la de inicio.';

    for (const bungalow of selected) {
        const conflict = findCollision(bungalow, { start, end }, [id]);
        if (conflict) {
            const other = isBlocked(conflict) ? 'ya tiene otro bloqueo' : `tiene una reserva de <strong>${escapeHTML(conflict.nombre_cliente)}</strong>`;
            return `⚠️ El Bungalow ${bungalow} ${other} (${formatRowRange(conflict)}) que se cruza con este horario.`;
        }
    }

    const [startTime, endTime] = [start, end].map(date => `${formatDateTime(date)}:00`);
    const rows = selected.map(bungalow => ({
        bungalow_numero: bungalow,
        fecha_ingreso: getLocalDateString(start),
        fecha_salida: getLocalDateString(end),
        horario: 'Bloqueo Personalizado',
        estado_reserva: 'Bloqueado',
        bloqueo_inicio: startTime,
        bloqueo_fin: endTime,
        nombre_cliente: byId('blockReason').value.trim() || 'Mantenimiento',
        dni_cliente: '',
        telefono_cliente: '',
        notas: '',
        asesor_registro: getOperatorName(),
        tipo_pago: 'Efectivo',
        medio_contacto: '',
        adultos: 0, ninos_gratis: 0, ninos_pagantes: 0,
        precio_base: 0, adicional_personas: 0, horas_extras: 0, adicional_horas: 0,
        alquiler_cuatrimoto: 0, cuatrimoto_monto: 0,
        monto_total: 0, monto_adelanto: 0, monto_efectivo: 0, monto_yape: 0
    }));
    const previous = bookings.find(row => String(row.id) === id);
    try {
        await saveBookingRows(id ? { updates: [{ id, row: rows[0] }] } : { inserts: rows });
    } catch (error) {
        console.error('Error al guardar bloqueo:', error);
        return isNetworkError(error)
            ? '⚠️ <strong>No se pudo guardar: no hay internet o la señal es muy débil.</strong> Revisa tu conexión y vuelve a intentarlo.'
            : `Error al sincronizar con el servidor: ${escapeHTML(error.message)} (¿ejecutaste el SQL de las columnas bloqueo_inicio / bloqueo_fin?)`;
    }
    addHistoryEntry(id ? 'editar' : 'crear', `Bloqueo ${id ? 'editado' : 'creado'} en bungalows [${selected.join(', ')}]: ${startTime} → ${endTime}`);
    closeModal('modalBlock');
    refreshBookings([rows[0].fecha_ingreso, previous && previous.fecha_ingreso].filter(Boolean).sort()[0]);
}

function handleDeleteBlock() {
    const id = byId('blockId').value;
    if (!confirm('¿Eliminar este bloqueo?')) return;
    const block = bookings.find(row => String(row.id) === id);
    whileSaving(byId('btnDeleteBlock'), async () => {
        try {
            await saveBookingRows({ deletes: [id] });
        } catch (error) {
            alert(`No se pudo eliminar el bloqueo: ${error.message}`);
            return;
        }
        addHistoryEntry('eliminar', `Bloqueo ${id} eliminado.`);
        closeModal('modalBlock');
        refreshBookings(block && block.fecha_ingreso);
    });
}
