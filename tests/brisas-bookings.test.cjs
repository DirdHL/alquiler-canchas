const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helpers/pagina.cjs');
const { fakeSupabase } = require('./helpers/supabase-falso.cjs');

function harness() {
    const h = openPage('brisas.html');
    const api = h.run(`({
        fetchBookings, getLocalBookings, saveLocalBookings, filterEvents, checkOverlaps, toggleBlockFields,
        toggleAllDayFields, getBookingTimeError, updateAvailabilityGrid, updateCourtAvailabilityChecker,
        checkerStartTimeInput, checkerEndTimeInput, updateStatsDashboard, getCurrentBusinessDate, setupEventListeners,
        bookingStartTimeInput, bookingEndTimeInput, calculateBookingIncome, getRate, buildRatesForm, handleStatsRatesSave,
        useCloudClient, courts: BRISAS_COURTS, rates: VENUE.rates,
        setEvents: value => { allEvents = value; },
        setCalendar: value => { calendar = value; availabilityTimeFilter = 'all'; }
    })`);
    return { ...api, el: h.el, storage: h.storage };
}

const booking = (id, court, overrides = {}) => ({ id, court, sport: 'Fútbol', name: 'Cliente', date: '2026-10-30', start_time: '14:00', end_time: '15:00', ...overrides });

test('Brisas loads global blocks from local and cloud without mixing other venues', async () => {
    const h = harness();
    const rows = [booking('1', h.courts[0]), booking('2', 'Brisas Ambas', { sport: 'Bloqueo' }), booking('3', 'Grande'), booking('4', 'Cancha Grande')];
    h.saveLocalBookings(rows);
    assert.deepEqual(Array.from(await h.fetchBookings(), row => row.id), ['1', '2']);
    h.useCloudClient(fakeSupabase({ reservas: rows }));
    assert.deepEqual(Array.from(await h.fetchBookings(), row => row.id), ['1', '2']);
});

test('legacy and v2 local reservations survive edits and deleted records stay deleted', () => {
    const h = harness();
    h.storage.set('canchapro_reservas_brisas_v2', JSON.stringify([booking('old', h.courts[1]), booking('same', h.courts[0], { name: 'Anterior' })]));
    h.storage.set('canchapro_reservas_brisas', JSON.stringify([booking('same', h.courts[0], { name: 'Actual' })]));
    const rows = h.getLocalBookings();
    assert.deepEqual(Array.from(rows, row => row.id), ['old', 'same']);
    assert.equal(rows.find(row => row.id === 'same').name, 'Actual');
    h.saveLocalBookings(rows.filter(row => row.id !== 'old'));
    assert.deepEqual(Array.from(h.getLocalBookings(), row => row.id), ['same']);
});

test('global block option is unique, removed on normal reservation, and visible under either filter', () => {
    const h = harness();
    h.toggleBlockFields(true); h.toggleBlockFields(true);
    assert.equal(h.el('bookingCourt').children.filter(option => option.value === 'Brisas Ambas').length, 1);
    const block = booking('block', 'Brisas Ambas', { sport: 'Bloqueo' });
    h.el('filterCanchaFutbol').checked = false;
    assert.equal(h.filterEvents([block]).length, 1);
    h.el('filterCanchaVoley').checked = false;
    assert.equal(h.filterEvents([block]).length, 0);
    h.toggleBlockFields(false);
    assert.equal(h.el('bookingCourt').querySelector('option[value="Brisas Ambas"]'), null);
    assert.equal(h.el('bookingCourt').value, h.courts[0]);
});

test('global blocks prevent bookings on all five courts, permit adjacent hours, and fill the grid', () => {
    const h = harness();
    h.setEvents([booking('block', 'Brisas Ambas', { sport: 'Bloqueo' })]);
    for (const court of h.courts) {
        assert.match(h.checkOverlaps('', court, '2026-10-30', '14:30', '15:30'), /Conflicto/);
        assert.equal(h.checkOverlaps('', court, '2026-10-30', '15:00', '16:00'), null);
    }
    h.setCalendar({ getDate: () => new Date(2026, 9, 30) });
    h.el('tabAvailabilityContent').style.display = 'block';
    h.updateAvailabilityGrid();
    assert.equal((h.el('availabilityTableBody').innerHTML.match(/availability-blocked-badge/g) || []).length, 10);
});

test('all-day blocks and checker setters preserve morning and midnight without AM initially enabled', () => {
    const h = harness();
    h.toggleAllDayFields(true);
    assert.equal(h.bookingStartTimeInput.value, '06:00');
    assert.equal(h.bookingEndTimeInput.value, '23:00');
    assert.equal(h.el('checkEnableAm').checked, true);
    h.bookingEndTimeInput.value = '00:00';
    assert.equal(h.bookingEndTimeInput.value, '00:00');
    h.checkerStartTimeInput.value = '06:00'; h.checkerEndTimeInput.value = '00:00';
    assert.equal(h.checkerStartTimeInput.value, '06:00');
    assert.equal(h.checkerEndTimeInput.value, '00:00');
    assert.equal(h.el('checkEnableAmChecker').checked, true);
});

test('automatic end time for 11 PM is midnight with AM enabled', () => {
    const h = harness();
    h.setupEventListeners();
    h.bookingStartTimeInput.value = '23:00';
    h.el('startHourSelect').dispatchEvent({ type: 'change' });
    assert.equal(h.bookingEndTimeInput.value, '00:00');
});

test('invalid hour/minute text is rejected by booking and checker inputs', () => {
    const h = harness();
    h.bookingStartTimeInput.value = '14:00';
    h.el('startHourSelect').value = '13';
    assert.equal(h.bookingStartTimeInput.value, '');
    h.checkerStartTimeInput.value = '14:00';
    h.el('checkCourtStartMin').value = '60';
    assert.equal(h.checkerStartTimeInput.value, '');
});

test('availability checker does not offer closed hours and reports global blocks on every court', () => {
    const h = harness();
    h.el('checkCourtDate').value = '2026-10-30';
    h.checkerStartTimeInput.value = '01:00'; h.checkerEndTimeInput.value = '02:00';
    h.updateCourtAvailabilityChecker();
    assert.match(h.el('checkerCourtResultsGrid').innerHTML, /cerrado/);
    assert.doesNotMatch(h.el('checkerCourtResultsGrid').innerHTML, /quickBookCourtFromChecker/);
    h.setEvents([booking('block', 'Brisas Ambas', { sport: 'Bloqueo' })]);
    h.checkerStartTimeInput.value = '14:00'; h.checkerEndTimeInput.value = '15:00';
    h.updateCourtAvailabilityChecker();
    assert.equal((h.el('checkerCourtResultsGrid').innerHTML.match(/checker-status-badge busy/g) || []).length, 5);
    assert.equal(h.getBookingTimeError('2026-10-30', '23:00', '01:00'), null);
});

test('statistics account for current football and volleyball courts', () => {
    const h = harness();
    const date = h.getCurrentBusinessDate();
    h.setEvents([booking('football', h.courts[0], { date }), booking('volleyball', h.courts[3], { date, sport: 'Vóley' })]);
    h.updateStatsDashboard();
    const html = h.el('statsBreakdownTableBody').innerHTML;
    assert.match(html, /Canchas Fútbol/); assert.match(html, /Canchas Vóley/);
    assert.equal((html.match(/1 res\. \/ 1\.0h/g) || []).length, 6);
});

test('weekend football prices respect 3 PM and 6 PM boundaries on every football court', () => {
    const h = harness();
    for (const date of ['2026-10-30', '2026-10-31', '2026-11-01']) {
        for (const court of h.courts.slice(0, 3)) {
            const big = court.includes('Cancha 3');
            for (const [startTime, endTime, expected] of [
                ['14:00', '15:00', 25],
                ['15:00', '18:00', big ? 150 : 120],
                ['18:00', '19:00', big ? 60 : 50],
                ['14:30', '15:30', big ? 37.5 : 32.5],
                ['17:30', '18:30', big ? 55 : 45]
            ]) 
            {
                const income = h.calculateBookingIncome({ date, court, sport: 'Fútbol', startTime, endTime, pelota: false, chaleco: false });
                assert.equal(income.total, expected, `${date} ${court} ${startTime}–${endTime}`);
                assert.equal(income.equipmentIncluded, endTime > '15:00');
            }
        }
    }
});

test('equipment is extra before the promo, included during the promo, and weekday/volleyball defaults stay intact', () => {
    const h = harness();
    const params = { date: '2026-10-30', court: h.courts[2], sport: 'Fútbol', startTime: '14:00', endTime: '15:00', pelota: true, chaleco: true };
    assert.equal(h.calculateBookingIncome(params).total, 35);
    assert.equal(h.calculateBookingIncome({ ...params, startTime: '15:00', endTime: '16:00' }).total, 50);
    assert.equal(h.calculateBookingIncome({ ...params, date: '2026-10-29', startTime: '15:00', endTime: '18:00' }).total, 85);
    assert.equal(h.calculateBookingIncome({ ...params, court: h.courts[3], sport: 'Vóley' }).total, 25);
    h.setupEventListeners();
    h.el('bookingDate').value = params.date;
    h.bookingStartTimeInput.value = '14:00'; h.bookingEndTimeInput.value = '15:00';
    h.el('bookingCourt').value = h.courts[2]; h.el('bookingCourt').dispatchEvent({ type: 'change' });
    assert.equal(h.el('bookingPelota').value, 'false');
    assert.equal(h.el('bookingChaleco').value, 'false');
});

test('weekend night price continues after midnight into the next calendar date', () => {
    const h = harness();
    const params = { date: '2026-11-01', court: h.courts[2], sport: 'Fútbol', startTime: '23:30', endTime: '00:30' };
    assert.equal(h.calculateBookingIncome(params).total, 60);
    assert.equal(h.calculateBookingIncome({ ...params, date: '2026-11-02', startTime: '00:00', endTime: '01:00' }).total, 60);
    assert.equal(h.calculateBookingIncome({ ...params, date: '2026-10-30', startTime: '00:00', endTime: '01:00' }).total, 25);
});

test('Brisas rate editor reads and saves only its own venue settings, and calculator applies them', () => {
    const h = harness();
    h.storage.set('canchapro_rate_grande', '999');
    h.storage.set('canchapro_rate_viedom_36_grande', '999');
    h.buildRatesForm();
    assert.doesNotMatch(h.el('ratesFormRow').innerHTML, /999|Cancha Grande|Cancha Pequeña/);
    assert.match(h.el('ratesFormRow').innerHTML, /Cancha 3 \(16 jug\)/);
    assert.match(h.el('ratesFormRow').innerHTML, /Canchas 1 y 2/);
    for (const [name, value] of Object.entries(h.rates)) h.el(`rate_${name}`).value = String(value);
    const edited = { cancha3: 30, canchas12: 20, voley: 15, pelota: 3, chaleco: 4,
        viedom_36_cancha3: 55, viedom_36_canchas12: 45, viedom_612_cancha3: 65, viedom_612_canchas12: 55 };
    for (const [name, value] of Object.entries(edited)) h.el(`rate_${name}`).value = String(value);
    h.handleStatsRatesSave({ preventDefault() {} });
    assert.equal(h.storage.get('canchapro_rate_grande'), '999');
    assert.equal(h.storage.get('canchapro_rate_viedom_36_grande'), '999');
    assert.equal(h.storage.get('canchapro_brisas_rate_cancha3'), '30');
    const params = { date: '2026-10-29', court: h.courts[2], sport: 'Fútbol', startTime: '14:00', endTime: '15:00', pelota: true, chaleco: true };
    assert.equal(h.calculateBookingIncome(params).total, 37);
    assert.equal(h.calculateBookingIncome({ ...params, court: h.courts[0] }).total, 27);
    assert.equal(h.calculateBookingIncome({ ...params, court: h.courts[3], sport: 'Vóley' }).total, 15);
    assert.equal(h.calculateBookingIncome({ ...params, date: '2026-10-30', startTime: '15:00', endTime: '18:00' }).total, 165);
    assert.equal(h.calculateBookingIncome({ ...params, date: '2026-10-30', startTime: '18:00', endTime: '19:00' }).total, 65);
});

test('Brisas rates accept zero, reject invalid edits, and ignore malformed persisted values', () => {
    const h = harness();
    h.storage.set('canchapro_brisas_rate_cancha3', '0');
    assert.equal(h.getRate('cancha3'), 0);
    h.storage.set('canchapro_brisas_rate_cancha3', 'invalid');
    assert.equal(h.getRate('cancha3'), 25);
    h.buildRatesForm();
    for (const [name, value] of Object.entries(h.rates)) h.el(`rate_${name}`).value = String(value);
    h.el('rate_chaleco').value = '-1';
    h.handleStatsRatesSave({ preventDefault() {} });
    assert.equal(h.storage.get('canchapro_brisas_rate_cancha3'), 'invalid');
    assert.equal(h.storage.has('canchapro_brisas_rate_pelota'), false);
    assert.match(h.el('statsRatesFeedback').textContent, /válidos/);
});
