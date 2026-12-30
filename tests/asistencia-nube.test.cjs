const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helpers/pagina.cjs');
const { fakeSupabase } = require('./helpers/supabase-falso.cjs');

// Página completa de Asistencia conectada a una nube de mentira (descargas y cambios en tiempo real)
const SCHEDULE = Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map(day =>
    [day, { active: true, start: '08:00', end: '16:00', lunch_start: '', lunch_end: '' }]));

async function setup(date, records = []) {
    const names = ['Ana', 'Beto', 'Caro'];
    const db = fakeSupabase({
        asistencias_v2: records,
        personal_asistencia_v2: names.map((name, index) => ({ id: index + 1, name, emoji: '🙂', is_active: true, created_at: '2026-10-01' })),
        horarios_personal_v2: names.map((name, index) => ({ id: index + 1, employee_name: name, schedule_data: SCHEDULE, created_at: '2026-10-01' }))
    });
    const storage = new Map([['canchapro_supabase_url', 'https://prueba.supabase.co'], ['canchapro_supabase_key', 'clave']]);
    const h = openPage('asistencia.html', { date, storage, createClient: () => db });
    h.start();
    await h.settle();
    await h.runTimers();
    const reads = () => db.calls.filter(call => call.op === 'select');
    return { ...h, db, reads };
}

const shift = (id, employee_name, date, more = {}) => ({
    id, employee_name, date, type: 'Trabajo', check_in: '08:00:00', check_out: '16:00:00', hours_credited: 8,
    late_minutes: 0, extra_minutes: 0, owed_minutes: 0, lunch: false, notes: '[Sin refrigerio: jornada corrida].', created_at: `${date}T13:00:00Z`, ...more
});

test('al abrir, cada tabla se descarga una sola vez', async () => {
    const h = await setup([2026, 9, 28, 9, 0, 0], [shift('a', 'Ana', '2026-10-27')]);
    const first = h.reads().filter(call => !call.filters.some(([kind]) => kind === 'gte'));
    assert.deepEqual(first.map(call => call.table).sort(), ['asistencias_v2', 'horarios_personal_v2', 'personal_asistencia_v2']);
    assert.equal(h.run('attendanceRecords.length'), 1);
});

test('el aviso de la marcación que hizo este mismo equipo no descarga nada otra vez', async () => {
    const h = await setup([2026, 9, 28, 8, 0, 0]);
    h.type('employeeSelect', 'Ana');
    await h.run('handleAttendancePunch()');
    await h.settle();
    const [saved] = h.db.tables.asistencias_v2;
    assert.equal(saved.employee_name, 'Ana');
    assert.equal(saved.check_in, '08:00:00');
    assert.equal(h.run('attendanceRecords.length'), 1);

    const before = h.reads().length;
    h.db.emit('asistencias_v2', { new: { ...saved }, old: {} });
    await h.runTimers();
    assert.equal(h.reads().length, before);
});

test('un cambio de otro equipo actualiza la lista sin cambiar a la persona elegida en los formularios', async () => {
    const h = await setup([2026, 9, 28, 9, 0, 0]);
    h.type('adminEmployeeSelect', 'Caro');
    h.type('filterEmployee', 'Beto');
    h.db.tables.personal_asistencia_v2.push({ id: 9, name: 'Dina', emoji: '🙂', is_active: true, created_at: '2026-10-28' });
    h.db.tables.horarios_personal_v2.push({ id: 9, employee_name: 'Dina', schedule_data: SCHEDULE, created_at: '2026-10-28' });
    h.db.emit('personal_asistencia_v2', { new: { id: 9 }, old: {} });
    await h.settle();
    await h.runTimers();
    assert.equal(h.run('activeWorkers.length'), 4);
    assert.equal(h.el('adminEmployeeSelect').value, 'Caro');
    assert.equal(h.el('filterEmployee').value, 'Beto');
});

test('un registro de un mes anterior hecho aquí no desaparece al actualizar', async () => {
    const h = await setup([2026, 9, 28, 9, 0, 0], [shift('a', 'Ana', '2026-10-27')]);
    h.db.tables.asistencias_v2.push(shift('vieja', 'Beto', '2026-08-15'));
    h.run("rememberChange({ date: '2026-08-15' })"); // Como al guardarlo desde esta página
    await h.run('loadAttendanceRecords()');
    assert.equal(h.run('attendanceRecords.map(record => record.id).join()'), 'a,vieja');
    await h.run('loadAttendanceRecords()');
    assert.equal(h.run('attendanceRecords.length'), 2);
});
