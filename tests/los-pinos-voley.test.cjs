const test = require('node:test');
const assert = require('node:assert/strict');
const {canchasHarness} = require('./helpers/canchas-harness.cjs');

// Los Pinos: la Cancha Pequeña armada para vóley admite 2 partidos a la vez.
const DATE = '2026-10-31';
const booking = (id, court, sport, start, end, extra = {}) => ({
    id, court, sport, name: `Cliente ${id}`, date: DATE, start_time: start, end_time: end,
    notes: 'Prueba', medio: 'Cliente frecuente', pelota: false, chaleco: false, tipo_pago: 'Efectivo', ...extra
});

function pinos(events = [], storage = new Map()) {
    const h = canchasHarness('app.js', 'index.html', storage);
    h.context.seed = events;
    h.run('allEvents = seed');
    return h;
}

const overlap = (h, court, sport, start, end, id = '', date = DATE) =>
    h.run(`checkOverlaps(${JSON.stringify(id)}, ${JSON.stringify(court)}, '${date}', '${start}', '${end}', ${JSON.stringify(sport)})`);

test('un segundo vóley en la Cancha Pequeña a la misma hora se permite', () => {
    const h = pinos([booking('a', 'Pequeña', 'Vóley', '16:00', '17:00')]);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '16:00', '17:00'), null);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '16:30', '17:30'), null);
});

test('un tercer vóley a la vez se rechaza nombrando a los dos que ya están', () => {
    const h = pinos([
        booking('a', 'Pequeña', 'Vóley', '16:00', '17:00'),
        booking('b', 'Pequeña', 'Vóley', '16:00', '17:00')
    ]);
    const msg = overlap(h, 'Pequeña', 'Vóley', '16:30', '17:30');
    assert.match(msg, /ya tiene 2 reservas de vóley/);
    assert.match(msg, /Cliente a/);
    assert.match(msg, /Cliente b/);
});

test('el límite cuenta los que coinciden en el mismo momento, no el total del rango', () => {
    // a y b no coinciden entre sí: en ningún momento hay 2, así que entra otro de 16 a 18.
    let h = pinos([
        booking('a', 'Pequeña', 'Vóley', '16:00', '17:00'),
        booking('b', 'Pequeña', 'Vóley', '17:00', '18:00')
    ]);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '16:00', '18:00'), null);

    // a ocupa 16-18 y b solo 17-18: de 16 a 17 queda espacio, de 17 a 18 no.
    h = pinos([
        booking('a', 'Pequeña', 'Vóley', '16:00', '18:00'),
        booking('b', 'Pequeña', 'Vóley', '17:00', '18:00')
    ]);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '16:00', '17:00'), null);
    assert.match(overlap(h, 'Pequeña', 'Vóley', '16:30', '17:30'), /ya tiene 2 reservas de vóley/);
});

test('fútbol sigue ocupando la Cancha Pequeña completa', () => {
    let h = pinos([booking('f', 'Pequeña', 'Fútbol', '16:00', '17:00')]);
    const voleyOverFutbol = overlap(h, 'Pequeña', 'Vóley', '16:00', '17:00');
    assert.match(voleyOverFutbol, /Conflicto de horario/);
    assert.doesNotMatch(voleyOverFutbol, /cambia el deporte/);

    h = pinos([booking('v', 'Pequeña', 'Vóley', '16:00', '17:00')]);
    const futbolOverVoley = overlap(h, 'Pequeña', 'Fútbol', '16:00', '17:00');
    assert.match(futbolOverVoley, /Conflicto de horario/);
    // Pista para la vendedora: el deporte por defecto es Fútbol.
    assert.match(futbolOverVoley, /cambia el deporte a Vóley/);
});

test('la pista de cambiar a vóley no aparece si el vóley ya está lleno', () => {
    const h = pinos([
        booking('a', 'Pequeña', 'Vóley', '16:00', '17:00'),
        booking('b', 'Pequeña', 'Vóley', '16:00', '17:00')
    ]);
    const msg = overlap(h, 'Pequeña', 'Fútbol', '16:00', '17:00');
    assert.match(msg, /Conflicto de horario/);
    assert.doesNotMatch(msg, /cambia el deporte/);
});

test('bloqueos y la Cancha Grande no cambian', () => {
    let h = pinos([booking('x', 'Ambas', 'Bloqueo', '16:00', '17:00')]);
    assert.match(overlap(h, 'Pequeña', 'Vóley', '16:00', '17:00'), /Conflicto/);

    h = pinos([booking('x', 'Pequeña', 'Bloqueo', '16:00', '17:00')]);
    assert.match(overlap(h, 'Pequeña', 'Vóley', '16:00', '17:00'), /Conflicto/);

    // Un bloqueo nuevo choca aunque en la cancha solo haya vóley.
    h = pinos([booking('v', 'Pequeña', 'Vóley', '16:00', '17:00')]);
    assert.match(overlap(h, 'Pequeña', 'Bloqueo', '16:00', '17:00'), /Conflicto/);
    assert.match(overlap(h, 'Ambas', 'Bloqueo', '16:00', '17:00'), /Conflicto/);

    // La Cancha Grande sigue siendo de una sola reserva, aunque sea vóley.
    h = pinos([booking('g', 'Grande', 'Vóley', '16:00', '17:00')]);
    assert.match(overlap(h, 'Grande', 'Vóley', '16:00', '17:00'), /Conflicto/);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '16:00', '17:00'), null);
});

test('al editar uno de los dos vóley no choca consigo mismo', () => {
    const h = pinos([
        booking('a', 'Pequeña', 'Vóley', '16:00', '17:00'),
        booking('b', 'Pequeña', 'Vóley', '16:00', '17:00')
    ]);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '16:00', '17:30', 'b'), null);
    // Pero pasarlo a fútbol sí choca con el otro vóley.
    assert.match(overlap(h, 'Pequeña', 'Fútbol', '16:00', '17:00', 'b'), /Conflicto/);
});

test('el cruce de medianoche se respeta con dos vóley', () => {
    const h = pinos([
        booking('n1', 'Pequeña', 'Vóley', '23:00', '00:30', {date: '2026-10-30'}),
        booking('n2', 'Pequeña', 'Vóley', '23:30', '01:00', {date: '2026-10-30'})
    ]);
    assert.match(overlap(h, 'Pequeña', 'Vóley', '00:00', '01:00', '', '2026-10-31'), /ya tiene 2 reservas de vóley/);
    assert.equal(overlap(h, 'Pequeña', 'Vóley', '00:30', '01:00', '', '2026-10-31'), null);
});

test('el buscador de disponibilidad muestra el espacio libre de vóley', () => {
    const h = pinos([booking('a', 'Pequeña', 'Vóley', '16:00', '17:00')]);
    h.elements.get('checkCourtDate').value = DATE;
    h.run('setCheckerCourtStartTime("16:00"); setCheckerCourtEndTime("17:00")');

    h.elements.get('checkCourtSport').value = 'Vóley';
    h.run('updateCourtAvailabilityChecker()');
    let html = h.elements.get('checkerCourtResultsGrid').innerHTML;
    assert.match(html, /quickBookCourtFromChecker\('Pequeña', '2026-10-31', '16:00', '17:00', 'Vóley'\)/);
    assert.match(html, /Libre para vóley/);
    assert.match(html, /Queda 1 de 2 espacios de vóley/);
    assert.match(html, /Cliente a/);

    h.elements.get('checkCourtSport').value = 'Fútbol';
    h.run('updateCourtAvailabilityChecker()');
    html = h.elements.get('checkerCourtResultsGrid').innerHTML;
    assert.doesNotMatch(html, /quickBookCourtFromChecker\('Pequeña'/);
    assert.match(html, /Para vóley aún queda espacio/);

    h.context.seed.push(booking('b', 'Pequeña', 'Vóley', '16:00', '17:00'));
    h.elements.get('checkCourtSport').value = 'Vóley';
    h.run('updateCourtAvailabilityChecker()');
    html = h.elements.get('checkerCourtResultsGrid').innerHTML;
    assert.doesNotMatch(html, /quickBookCourtFromChecker\('Pequeña'/);
    assert.match(html, /Vóley completo \(2 de 2\)/);
});

test('la grilla del día ofrece el segundo vóley y lo quita cuando se llena', () => {
    const h = pinos([booking('a', 'Pequeña', 'Vóley', '16:00', '17:00', {date: '2026-10-30'})]);
    h.run('calendar = new FullCalendar.Calendar(null, {})');
    h.elements.get('tabAvailabilityContent').style.display = 'block';
    h.run('updateAvailabilityGrid()');
    let html = h.elements.get('availabilityTableBody').innerHTML;
    assert.match(html, /openBookingFromGrid\('2026-10-30', '16:00', '16:30', 'Pequeña', 'Vóley'\)/);
    assert.match(html, /🏐 Cliente a/);

    h.context.seed.push(booking('b', 'Pequeña', 'Vóley', '16:00', '17:00', {date: '2026-10-30'}));
    h.run('updateAvailabilityGrid()');
    html = h.elements.get('availabilityTableBody').innerHTML;
    assert.doesNotMatch(html, /openBookingFromGrid\('2026-10-30', '16:00', '16:30', 'Pequeña'/);
    assert.match(html, /🏐 Cliente b/);
    // Fuera de ese horario la cancha pequeña sigue libre para cualquier deporte.
    assert.match(html, /openBookingFromGrid\('2026-10-30', '17:00', '17:30', 'Pequeña'\)/);
});

test('guardar: el formulario registra el segundo vóley y frena el tercero', async () => {
    const first = booking('a', 'Pequeña', 'Vóley', '19:00', '20:00', {date: '2026-10-30'});
    const storage = new Map([['canchapro_reservas', JSON.stringify([first])]]);
    const h = pinos([first], storage);
    h.run('fetchAndRenderHistory = () => {}; updateStats = () => {};');
    const fill = name => {
        const fields = {
            bookingId: '', bookingName: name, bookingCourt: 'Pequeña', bookingSport: 'Vóley',
            bookingDate: '2026-10-30', bookingNotes: 'Prueba', bookingSource: 'Cliente frecuente',
            bookingPaymentType: 'Efectivo', bookingPelota: 'true', bookingChaleco: 'false',
            startHourSelect: '7', startMinSelect: '00', startAmpmSelect: 'pm',
            endHourSelect: '8', endMinSelect: '00', endAmpmSelect: 'pm'
        };
        for (const [id, value] of Object.entries(fields)) h.elements.get(id).value = value;
    };

    fill('Segundo grupo');
    await h.run('handleSaveBooking({preventDefault() {}})');
    let saved = JSON.parse(storage.get('canchapro_reservas'));
    assert.equal(saved.length, 2, h.elements.get('bookingError').textContent);
    assert.equal(saved[1].court, 'Pequeña');
    assert.equal(saved[1].sport, 'Vóley');

    h.context.seed.splice(0, h.context.seed.length, ...saved);
    fill('Tercer grupo');
    await h.run('handleSaveBooking({preventDefault() {}})');
    saved = JSON.parse(storage.get('canchapro_reservas'));
    assert.equal(saved.length, 2);
    assert.match(h.elements.get('bookingError').textContent, /ya tiene 2 reservas de vóley/);
});
