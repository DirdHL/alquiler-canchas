const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openPage } = require('./helpers/pagina.cjs');
const { fakeSupabase } = require('./helpers/supabase-falso.cjs');
const { ROOT } = require('./helpers/scripts.cjs');

// Carritos e Inflables, y Locales (js/alquileres-comun.js)
const NOW = [2026, 11, 30, 16, 0];
const cart = (id, item, more = {}) => ({
    id, item, categoria: 'Carrito Snacks', nombre_cliente: 'Rosa Prueba', telefono_cliente: '12345678', fecha_reserva: '2027-01-10',
    hora_inicio: '18:00', hora_fin: '20:00', monto_total: 300, monto_adelanto: 100, medio_contacto: 'Msg masivo', estado_reserva: 'Confirmado',
    notas: '', tipo_evento: 'Cumpleaños | Lugar: Huaral | Movilidad: Sí (S/. 20.00)', asesor_registro: 'Lucia', created_at: 'x', ...more
});

async function setup(page, tables, { fail } = {}) {
    const db = fakeSupabase(tables, { fail });
    const storage = new Map([['canchapro_supabase_url', 'https://prueba.supabase.co'], ['canchapro_supabase_key', 'clave'], ['canchapro_user_name', 'Carla']]);
    const h = openPage(page, { storage, date: NOW, createClient: () => db });
    h.start();
    await h.settle();
    const open = id => h.run(`openBookingModal(bookings.find(booking => booking.id === ${JSON.stringify(id)}))`);
    const submit = async () => { await h.run('handleSaveBooking({ preventDefault() {} })'); await h.settle(); };
    const events = () => h.run('calendar.events');
    return { ...h, db, open, submit, events };
}

test('Carritos: al abrir se ven las reservas y su total pendiente', async () => {
    const h = await setup('carritos.html', { reservas_carritos: [cart('a', 'Churros (30)')] });
    assert.equal(h.events().length, 1);
    assert.equal(h.events()[0].start, '2027-01-10T18:00');
    h.open('a');
    assert.equal(h.el('bookingPendiente').value, '200.00');
    assert.equal(h.el('bookingLugar').value, 'Huaral');
    assert.equal(h.el('bookingPrecioMovilidad').value, '20.00');
});

test('Carritos: al editar, el artículo propio sigue marcado y el de otra reserva del mismo día sale reservado', async () => {
    const h = await setup('carritos.html', { reservas_carritos: [
        cart('a', 'Churros (30)'), cart('b', 'Donuts (50)'), cart('c', 'Helado (50)', { fecha_reserva: '2026-12-30' })
    ] });
    h.open('a');
    const box = name => h.document.querySelectorAll('input[name="bookingItem"]').find(input => input.value === name);
    assert.equal(box('Churros').checked, true);
    assert.equal(box('Churros').disabled, false);
    assert.equal(box('Donuts').disabled, true);
    assert.equal(box('Helado').disabled, false); // Está reservado hoy, no el día de esta reserva

    h.type('bookingTotal', '350');
    await h.submit();
    const saved = h.db.tables.reservas_carritos.find(row => row.id === 'a');
    assert.equal(saved.monto_total, 350);
    assert.equal(saved.item, 'Churros (30)');
    assert.equal(saved.asesor_registro, 'Lucia'); // Sigue a nombre de quien la hizo
    assert.equal(saved.tipo_evento, 'Cumpleaños | Lugar: Huaral | Movilidad: Sí (S/. 20.00)');
    assert.equal(h.db.tables.reservas_carritos.length, 3);
});

test('Carritos: si no se pudo guardar, la ventana queda abierta con el motivo y nada va al historial', async () => {
    const h = await setup('carritos.html', { reservas_carritos: [cart('a', 'Churros (30)')], historial: [] },
        { fail: query => query.op === 'update' || query.op === 'delete' ? { message: 'sin internet' } : null });
    h.open('a');
    await h.submit();
    assert.match(h.el('bookingError').textContent, /Error al guardar: sin internet/);
    assert.equal(h.db.tables.historial.length, 0);
    assert.equal(h.el('btnSaveBooking').disabled, false);

    await h.run('handleDeleteBooking()');
    assert.match(h.el('bookingError').textContent, /Error al eliminar: sin internet/);
    assert.equal(h.db.tables.reservas_carritos.length, 1);
    assert.equal(h.db.tables.historial.length, 0);
});

test('Carritos: el mensaje de WhatsApp solo escribe los datos que se llenaron', async () => {
    const h = await setup('carritos.html', { reservas_carritos: [cart('a', 'Churros (30)', { tipo_evento: 'Cumpleaños' })] });
    h.open('a');
    const text = h.run('getWhatsAppText()');
    assert.match(text, /\*DNI:\* 12345678/);
    assert.match(text, /• 30 Churros/);
    assert.match(text, /Saldo pendiente a cancelar S\/200\.00/);
    assert.ok(!/Lugar|Referencia|Observaciones|movilidad/.test(text));
    assert.ok(!/\n\n\n/.test(text)); // Sin renglones vacíos de más
});

test('Locales: una reserva que pasa la medianoche termina al día siguiente', async () => {
    const h = await setup('locales.html', { reservas_locales: [cart('a', undefined, { sede: 'Los Pinos', espacio: 'Grande', hora_fin: '02:00' })] });
    assert.equal(h.events()[0].end, '2027-01-11T02:00');
    h.open('a');
    assert.equal(h.el('bookingFechaFin').value, '2027-01-11');
});

test('Carritos y Locales: la vista "Mes" no se queda pegada en el celular', () => {
    // En el celular las reservas se ven como puntos en fila. Sin estas dos reglas, el calendario las medía sin parar.
    ['css/carritos.css', 'css/locales.css'].forEach(file => {
        const css = fs.readFileSync(path.join(ROOT, file), 'utf8');
        const getRule = selector => (css.split(`${selector} {`)[1] || '').split('}')[0];
        assert.match(getRule('.fc .fc-daygrid-day-events'), /align-items: flex-start !important/, file);
        assert.match(getRule('.fc .fc-dayGridMonth-view .fc-daygrid-event-harness'), /position: static !important/, file);
    });
});
