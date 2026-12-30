const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/asistencia-harness.cjs');

// Ana trabaja L-V 8h, Beto L-S 10h (07:00-18:00 con almuerzo) y Caro descansa los viernes.
// El 25/12/2026 es viernes.
function setupTeam(date = [2026, 11, 16, 10, 0, 0]) {
    const h = harness(date);
    h.run(`activeWorkers=[{name:"Ana",emoji:"A",created_at:"2026-10-01",is_active:true},
        {name:"Beto",emoji:"B",created_at:"2026-10-01",is_active:true},
        {name:"Caro",emoji:"C",created_at:"2026-10-01",is_active:true}];
      workerSchedules.Beto=JSON.parse(JSON.stringify(workerSchedules.Ana));
      ['lunes','martes','miercoles','jueves','viernes','sabado'].forEach(day=>workerSchedules.Beto[day]={active:true,in:'07:00',out:'18:00',lunch:true,netMinutes:600});
      workerSchedules.Caro=JSON.parse(JSON.stringify(workerSchedules.Ana)); workerSchedules.Caro.viernes={active:false};
      attendanceRecords=[]; saveLocalAttendance([]); dbMode="local"; setupAdminRegisterModal();`);
    h.storage.set('canchapro_admin_auth', 'true');
    return h;
}

async function markHoliday(h, date) {
    await h.el('btnAdminActions').click();
    h.el('adminRegisterDate').value = date;
    await h.el('formAdminRegister').fire('submit');
}

function moveTo(h, date) {
    h.run(`Date=class extends Date {constructor(...args){super(...(args.length?args:${JSON.stringify(date)}));}}`);
}

const holidayRecords = h => JSON.parse(h.run('JSON.stringify(attendanceRecords.filter(r=>r.type==="Feriado").map(r=>[r.employee_name,r.hours_credited]).sort())'));

test('el feriado no pide horas: a cada uno se le abonan las de su turno y quien descansaba no recibe nada', async () => {
    const h = setupTeam();
    await h.el('btnAdminActions').click();
    assert.equal(h.el('adminRegisterHoursGroup').style.display, 'none');
    assert.equal(h.el('adminFeriadoHelp').style.display, 'block');
    assert.equal(h.el('adminRegisterHours').required, false);
    h.el('adminRegisterType').value = 'Permiso';
    await h.el('adminRegisterType').fire('change');
    assert.equal(h.el('adminRegisterHoursGroup').style.display, '');
    assert.equal(h.el('adminRegisterHours').required, true);

    await markHoliday(h, '2026-12-25');
    assert.deepEqual(holidayRecords(h), [['Ana', 8], ['Beto', 10]]);
});

test('un feriado marcado por adelantado no deja faltas, ni a quien ingresó después de marcarlo', async () => {
    const h = setupTeam();
    await markHoliday(h, '2026-12-25');
    h.run(`activeWorkers.push({name:"Dani",emoji:"D",created_at:"2026-12-20",is_active:true});
        workerSchedules.Dani=JSON.parse(JSON.stringify(workerSchedules.Ana)); workerSchedules.Dani.created_at="2026-12-20";`);
    moveTo(h, [2026, 11, 26, 10, 0, 0]);
    const absences = JSON.parse(h.run('JSON.stringify(getDetectedAbsences("2026-12").map(a=>a.date+" "+a.employee_name))'));
    assert.ok(absences.some(item => item.startsWith('2026-12-24')), 'los días normales sin marcar siguen siendo falta');
    assert.ok(!absences.some(item => item.startsWith('2026-12-25')), 'el feriado no es falta para nadie');

    h.run('selectedWorker=activeWorkers.find(w=>w.name==="Dani"); updateWorkerStats();');
    const redBox = h.el('absencesListContainer').children.map(item => item.innerHTML).join('');
    assert.ok(redBox.includes('24/12/2026'));
    assert.ok(!redBox.includes('25/12/2026'));
});

test('marcar dos veces el mismo feriado no duplica horas y solo completa a los nuevos', async () => {
    const h = setupTeam();
    await markHoliday(h, '2026-12-25');
    await markHoliday(h, '2026-12-25');
    assert.deepEqual(holidayRecords(h), [['Ana', 8], ['Beto', 10]]);
    assert.ok(h.alerts.includes('Ese día ya está registrado como feriado.'));

    h.run(`activeWorkers.push({name:"Dani",emoji:"D",created_at:"2026-12-20",is_active:true});
        workerSchedules.Dani=JSON.parse(JSON.stringify(workerSchedules.Ana)); workerSchedules.Dani.created_at="2026-12-20";`);
    await markHoliday(h, '2026-12-25');
    assert.deepEqual(holidayRecords(h), [['Ana', 8], ['Beto', 10], ['Dani', 8]]);
});

test('no se registra un feriado en un día en que nadie trabaja', async () => {
    const h = setupTeam();
    await markHoliday(h, '2026-12-27'); // domingo
    assert.deepEqual(holidayRecords(h), []);
    assert.ok(h.alerts.some(message => message.includes('a nadie le toca trabajar')));
});

test('en feriado el tablero muestra Feriado y quien viene a trabajar no tiene tardanza: sus horas son extras', async () => {
    const h = setupTeam();
    await markHoliday(h, '2026-12-25');
    moveTo(h, [2026, 11, 25, 9, 30, 0]);
    h.run('renderTeamLiveStatus()');
    const states = h.el('teamRealtimeGrid').children.map(chip => chip.innerHTML.match(/worker-chip-state">([^<]*)/)[1]);
    assert.deepEqual(states, ['Feriado', 'Feriado', 'Feriado']);

    h.run('byId("employeeSelect").value="Ana"; handleWorkerChange();');
    assert.equal(h.el('workerScheduleHours').textContent, 'Hoy es feriado (no se espera asistencia)');
    assert.equal(h.el('btnPunchText').textContent, 'Marcar Entrada Extra');
    await h.run('handleAttendancePunch()');
    moveTo(h, [2026, 11, 25, 13, 30, 0]);
    await h.run('handleAttendancePunch()');
    const shift = JSON.parse(h.run('JSON.stringify(attendanceRecords.find(r=>r.type==="Trabajo"))'));
    assert.equal(shift.check_in, '09:30:00');
    assert.equal(shift.check_out, '13:30:00');
    assert.equal(shift.late_minutes, 0);
    assert.equal(shift.extra_minutes, 240);
    assert.ok(shift.notes.includes('[Turno extra en feriado]'));
});

test('en el historial el feriado no aparenta una entrada y salida', async () => {
    const h = setupTeam();
    await markHoliday(h, '2026-12-25');
    h.el('filterMonth').value = '2026-12';
    h.run('renderAttendanceTable()');
    const rows = h.el('attendanceTableBody').children.filter(row => row.innerHTML.includes('Feriado'));
    assert.equal(rows.length, 2);
    for (const row of rows) {
        assert.ok(!row.innerHTML.includes('8:00 AM'));
        assert.ok(!row.innerHTML.includes('4:00 PM'));
    }
    assert.ok(rows.some(row => row.innerHTML.includes('10.0 h')));
});
