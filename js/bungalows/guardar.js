// =======================================================
// BUNGALOWS: guardar y eliminar reservas
// =======================================================

function handleSaveBooking(e) {
    e.preventDefault();
    return whileSaving(byId('btnSaveBooking'), async () => {
        showFormError('bookingError');
        const problem = await saveBookingFromForm();
        if (problem) showFormError('bookingError', problem);
    }, 'Guardando...');
}

// Devuelve el mensaje de lo que falta o falló. Si la reserva se guardó (o se canceló el aviso de vinos), nada.
async function saveBookingFromForm() {
    const editedRows = getEditedRows();
    if (editState && !editedRows.length) {
        return '⚠️ Esta reserva ya no existe (otro asesor pudo haberla eliminado). Cierra el formulario y revisa el calendario.';
    }
    const problem = getFormError() || await getAvailabilityError(editedRows);
    if (problem) return problem;

    // Del inventario solo se descuenta la diferencia con los vinos que ya tenía la reserva
    const previousWine = editedRows.length ? parseServiceNotes(getRowNotes(editedRows[0])).vino : 0;
    const wineChange = readInteger('bookingVinoCant') - previousWine;
    if (wineChange > 0) {
        const stock = await fetchWineInventory();
        if (wineChange > stock && !await confirmWineShortage(stock, wineChange)) return;
    }

    const rows = getFormRows(editedRows[0]);
    const [{ nombre_cliente: name, fecha_ingreso: checkIn, fecha_salida: checkOut }] = rows;
    const since = [checkIn, ...editedRows.map(row => row.fecha_ingreso)].sort()[0];
    try {
        await saveBookingRows(getSavePlan(editedRows, rows));
    } catch (error) {
        console.error('Error al guardar:', error);
        if (isNetworkError(error)) showCloudStatus(false, error);
        if (error.partial) refreshBookings(since);
        return (isNetworkError(error)
            ? '⚠️ <strong>No se pudo guardar: no hay internet o la señal es muy débil.</strong> Revisa tu conexión y vuelve a tocar «Guardar Reserva».'
            : `Error al sincronizar con el servidor: ${escapeHTML(error.message)}`) +
            (error.partial ? '<br>⚠️ Una parte de los cambios sí se guardó: revisa esta reserva en el calendario antes de volver a intentarlo.' : '');
    }

    const details = `${name} (${checkIn} al ${checkOut}) en bungalows [${getSelectedBungalows().join(', ')}]`;
    if (editState) addHistoryEntry('editar', `Reserva editada: ${details}`);
    else addHistoryEntry('crear', `Nuevas reservas creadas para: ${details}`);
    if (wineChange) await adjustWineStock(-wineChange);
    closeModal('modalBooking');
    refreshBookings(since);
}

function getSavePlan(editedRows, rows) {
    if (!editedRows.length) return { inserts: rows };
    // Un bungalow que se agrega a la reserva lleva la misma fecha de registro que los demás
    const { created_at } = editedRows[0];
    const plan = planGroupUpdate(editedRows, rows);
    return { ...plan, inserts: plan.inserts.map(row => created_at ? { ...row, created_at } : row) };
}

// ------------------------------------------
// Revisiones antes de guardar
// ------------------------------------------
function getFormError() {
    if (!getSelectedBungalows().length) return '⚠️ Por favor, seleccione al menos un Bungalow.';
    const horario = byId('bookingHorario').value;
    const dateError = getBookingDateError(byId('bookingCheckIn').value, byId('bookingCheckOut').value, horario);
    if (dateError) return dateError;
    if (!byId('bookingName').value.trim()) return '⚠️ El Nombre es obligatorio.';
    const documentError = getClientDocumentError(getClientDocumentInputs(), { required: true });
    if (documentError) return `⚠️ ${documentError}`;

    const maxEarlyHours = getShift(horario).start;
    if (getFormExtraHours().before > maxEarlyHours) {
        return `⚠️ En este turno el ingreso se puede adelantar como máximo ${maxEarlyHours} horas. Si el cliente llega un día antes, cambia la fecha de ingreso.`;
    }
    if (byId('bookingPaymentType').value !== 'Dividido') return '';
    const total = readNumber('bookingTotal');
    const paid = readNumber('splitEfectivo') + readNumber('splitYape');
    return Math.abs(paid - total) > 0.05
        ? `⚠️ En el pago dividido, Depósito + Yape (${formatMoney(paid)}) debe ser igual al total (${formatMoney(total)}).`
        : '';
}

async function getAvailabilityError(editedRows) {
    // Con señal débil las reservas pueden no haberse descargado: sin ellas no se sabe si el bungalow está libre
    if (isCloudMode() && !await cloudBookings.ready()) {
        return '⚠️ <strong>No hay conexión con la nube.</strong> La reserva <strong>NO</strong> se guardó porque no se pudo revisar si el bungalow está libre. Revisa tu señal o internet y vuelve a tocar «Guardar Reserva».';
    }
    const interval = getBookingInterval(byId('bookingCheckIn').value, byId('bookingCheckOut').value, byId('bookingHorario').value, getFormExtraHours());
    const editedIds = editedRows.map(row => row.id);
    const conflict = getSelectedBungalows().map(bungalow => findCollision(bungalow, interval, editedIds)).find(Boolean);
    if (!conflict) return '';
    const { bungalow_numero: bungalow, nombre_cliente: name, fecha_ingreso: checkIn, fecha_salida: checkOut, horario } = conflict;
    if (isBlocked(conflict)) {
        return `🔒 <strong>Horario bloqueado:</strong> El Bungalow ${bungalow} no está disponible en este horario por mantenimiento/bloqueo (${formatRowRange(conflict)}).`;
    }
    return `⚠️ <strong>Conflicto de Reserva:</strong> El Bungalow ${bungalow} ya está ocupado por <strong>${escapeHTML(name)}</strong> (${escapeHTML(horario)}) del ${formatShortDate(checkIn)} al ${formatShortDate(checkOut)}`;
}

// ------------------------------------------
// Filas que se guardan: una por bungalow
// ------------------------------------------

// Reparte un monto entre las filas sin perder centavos: la primera se lleva lo que sobra
function divideAmount(amount, count) {
    const part = Math.floor(Math.max(0, amount) * 100 / count) / 100;
    return Array.from({ length: count }, (_, index) => index ? part : roundMoney(Math.max(0, amount) - part * (count - 1)));
}

// editedRow: la primera de las filas que se editan, si la reserva ya existía
function getFormRows(editedRow) {
    const selected = getSelectedBungalows();
    const count = selected.length;
    const checkIn = byId('bookingCheckIn').value;
    const checkOut = byId('bookingCheckOut').value;
    const horario = byId('bookingHorario').value;
    const paymentType = byId('bookingPaymentType').value;
    const { before, after } = getFormExtraHours();
    const extraHours = before + after;
    const extraHoursPrice = readNumber('bookingAdicionalHoras');
    const people = readInteger('bookingPersonas') || 4;
    const adicionales = readInteger('bookingAdicionales');
    const ninosAdicionales = readInteger('bookingNinosAdicionales');
    const pricing = computeBookingPricing({ checkIn, checkOut, horario, numBungalows: count, adicionales, ninosAdicionales, extraHours, extraHoursPrice });
    const total = readNumber('bookingTotal');
    const divide = id => divideAmount(total > 0 ? readNumber(id) : 0, count);
    const [totals, advances, deposits, yapes] = ['bookingTotal', 'bookingAdelanto', 'splitEfectivo', 'splitYape'].map(divide);

    const common = {
        fecha_ingreso: checkIn,
        fecha_salida: checkOut,
        horario,
        estado_reserva: 'Confirmado',
        notas: buildServiceNotes({
            vino: readInteger('bookingVinoCant'),
            torta: byId('bookingTorta').checked,
            cuatrimoto: byId('bookingCuatrimoto').checked,
            promo: getSelectedPromo(),
            horasAntes: before,
            comment: byId('bookingComment').value
        }),
        asesor_registro: byId('bookingNotes').value,
        tipo_pago: paymentType,
        medio_contacto: byId('bookingSource').value,
        nombre_cliente: byId('bookingName').value.trim(),
        dni_cliente: getClientDocumentInputs().valor,
        telefono_cliente: (editedRow && editedRow.telefono_cliente) || '',
        precio_base: roundMoney(pricing.basePrice / count), // La casa completa se reparte entre sus bungalows
        horas_extras: extraHours,
        alquiler_cuatrimoto: 0,
        cuatrimoto_monto: 0
    };

    return selected.map((bungalow, index) => {
        const isMain = index === 0; // Los adicionales van solo en la primera fila
        const guestsFee = isMain ? pricing.guestsFee : 0;
        // Las reservas anteriores a cambios-229 conservan su forma de guardar las horas extra (ver registros.js)
        const extraHoursAmount = isMain ? pricing.extrasTotal : 0;
        const rowTotal = total > 0 ? totals[index] : common.precio_base + guestsFee + extraHours * extraHoursPrice;
        return {
            ...common,
            bungalow_numero: bungalow,
            adultos: Math.min(4, Math.max(0, people - index * 4)) + (isMain ? adicionales : 0), // Hasta 4 por bungalow
            ninos_gratis: index < readInteger('bookingNinoPequeno') ? 1 : 0,
            ninos_pagantes: isMain ? ninosAdicionales : 0,
            adicional_personas: guestsFee,
            adicional_horas: editedRow && isLegacyExtraHoursRow(editedRow) ? extraHoursAmount : extraHoursPrice,
            monto_total: rowTotal,
            monto_adelanto: advances[index],
            // "monto_efectivo" es lo que va en depósito: conserva su nombre antiguo
            monto_efectivo: { 'Dividido': deposits[index], 'Depósito': rowTotal, 'Efectivo': rowTotal }[paymentType] || 0,
            monto_yape: { 'Dividido': yapes[index], 'Yape': rowTotal }[paymentType] || 0
        };
    });
}

// ------------------------------------------
// Eliminar
// ------------------------------------------

// Elimina todo el grupo o, si se desmarcó "Editar Grupo Completo", solo el bungalow que se abrió
async function handleDeleteBooking() {
    if (!editState || isSaving) return;
    const rows = getEditedRows();
    if (!rows.length) {
        alert('Esta reserva ya no existe (otro asesor pudo haberla eliminado).');
        closeModal('modalBooking');
        refreshBookings();
        return;
    }
    const [first] = rows;
    const { nombre_cliente: name, fecha_ingreso: checkIn, fecha_salida: checkOut } = first;
    const bungalows = rows.map(row => row.bungalow_numero).join(', ');
    if (!confirm(rows.length > 1
        ? `¿Eliminar la reserva de ${name} en los ${rows.length} bungalows del grupo (${bungalows})?`
        : `¿Estás seguro de que deseas eliminar la reserva de ${name} en el Bungalow ${bungalows}?`)) return;

    // El vino vuelve al inventario solo si se elimina la reserva completa
    const isWholeBooking = getBookingGroup(first).every(row => rows.includes(row));
    const wine = isWholeBooking ? parseServiceNotes(getRowNotes(first)).vino : 0;
    const returnsWine = wine > 0 && confirm(`La reserva tenía ${wine} vino(s). ¿Devolverlos al inventario?\n(Cancelar si ya se entregaron)`);

    await whileSaving(byId('btnDeleteBooking'), async () => {
        try {
            await saveBookingRows({ deletes: rows.map(row => row.id) });
        } catch (error) {
            console.error('Error al eliminar:', error);
            alert(`No se pudo eliminar de la base de datos: ${error.message}`);
            return;
        }
        addHistoryEntry('eliminar', `Reserva eliminada: ${name} (${checkIn} al ${checkOut}) en bungalows [${bungalows}]`);
        if (returnsWine) await adjustWineStock(wine);
        closeModal('modalBooking');
        refreshBookings(checkIn);
    });
}
