const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./helpers/pagina.cjs');
const { fakeSupabase } = require('./helpers/supabase-falso.cjs');

// Descarga compartida por todas las páginas (js/nube.js), probada con una tabla cualquiera desde la página de Locales
const NOW = [2026, 11, 30, 16, 0];
const OLD = '2026-11-01', TODAY = '2026-12-30', SOON = '2027-01-05';
const row = (id, fecha, more = {}) => ({ id, fecha, hora: '10:00', ...more });

function setup(rows, { db = fakeSupabase({ prueba: rows }), options = '' } = {}) {
    const h = openPage('locales.html', { date: NOW });
    h.window.db = db;
    h.window.seen = { status: [], changes: 0, otherTable: 0 };
    h.run(`supabaseClient = db; dbMode = 'supabase';
        var live = createLiveTable({ table: 'prueba', orderBy: ['fecha', 'hora'],
            onChange: () => { seen.changes++; }, onStatus: loaded => { seen.status.push(loaded); },
            listeners: { otra: () => { seen.otherTable++; } }, ${options} });`);
    const reads = () => db.calls.filter(call => call.op === 'select' && call.table === 'prueba');
    return { h, db, live: h.window.live, seen: h.window.seen, reads, ids: () => h.window.live.rows.map(item => item.id).join() };
}

test('descarga completa una tabla de más de 1000 filas, en páginas y en orden', async () => {
    const rows = Array.from({ length: 2345 }, (_, index) => row(`f${String(index).padStart(4, '0')}`, index % 2 ? OLD : SOON));
    const { live, reads } = setup(rows);
    await live.connect('canal');
    assert.equal(live.rows.length, 2345);
    assert.equal(new Set(live.rows.map(item => item.id)).size, 2345);
    assert.equal(live.rows[0].fecha, OLD);
    assert.equal(live.rows[2344].fecha, SOON);
    assert.equal(reads().length, 3);
});

test('si alguien guarda una fila mientras se descargan las páginas, se vuelve a leer y no falta ni se repite ninguna', async () => {
    const rows = Array.from({ length: 1500 }, (_, index) => row(`f${String(index).padStart(4, '0')}`, SOON));
    let reads = 0;
    const db = fakeSupabase({ prueba: rows }, {
        fail: () => { if (++reads === 2) db.tables.prueba.unshift(row('nueva', OLD)); return null; }
    });
    const { live } = setup([], { db });
    await live.connect('canal');
    assert.equal(live.rows.length, 1501);
    assert.equal(new Set(live.rows.map(item => item.id)).size, 1501);
});

test('al actualizar solo se piden los últimos 7 días y lo futuro, y lo antiguo se conserva', async () => {
    const { live, db, reads, seen, ids } = setup([row('a', OLD), row('b', TODAY)]);
    await live.connect('canal');
    db.tables.prueba.push(row('c', SOON));
    await live.refresh();
    assert.equal(ids(), 'a,b,c');
    assert.equal(seen.changes, 1);
    assert.deepEqual([...reads().at(-1).filters[0]], ['gte', 'fecha', '2026-12-23']);

    await live.refresh(); // Nada cambió: la pantalla no se vuelve a dibujar
    assert.equal(seen.changes, 1);

    db.tables.prueba = db.tables.prueba.filter(item => item.id !== 'a');
    await live.refresh(OLD); // Se eliminó una reserva antigua: se pide desde su fecha
    assert.equal(ids(), 'b,c');
});

test('un cambio de otro equipo solo descarga si es de esta página y todavía no está en memoria', async () => {
    const { h, live, db, reads, seen, ids } = setup([row('a', TODAY), row('x', TODAY, { sede: 'otra' })], {
        options: `isOwnRow: item => item.sede !== 'otra', filter: query => query.is('sede', null)`
    });
    await live.connect('canal');
    assert.equal(ids(), 'a');
    const readsBefore = reads().length;
    const emit = async change => { db.emit('prueba', change); await h.runTimers(); };

    await emit({ new: row('x', TODAY, { sede: 'otra' }), old: {} }); // De otra sede
    await emit({ new: {}, old: { id: 'x' } });                       // Eliminada en otra sede
    await emit({ new: row('a', TODAY), old: { id: 'a' } });          // Lo mismo que ya se ve
    assert.equal(reads().length, readsBefore);

    db.tables.prueba.push(row('b', SOON), row('c', SOON));
    db.emit('prueba', { new: row('b', SOON), old: {} });
    db.emit('prueba', { new: row('c', SOON), old: {} });
    await h.runTimers();
    assert.equal(ids(), 'a,b,c');
    assert.equal(reads().length, readsBefore + 1); // Los dos cambios se juntan en una sola descarga
    assert.equal(seen.changes, 1);

    db.tables.prueba = db.tables.prueba.filter(item => item.id !== 'a');
    await emit({ new: {}, old: { id: 'a' } }); // Eliminada aquí: solo llega su id
    assert.equal(ids(), 'b,c');

    db.emit('otra', { new: { id: 1 }, old: {} });
    assert.equal(seen.otherTable, 1);
});

test('si falla la señal se conserva lo que había, se avisa y se vuelve a intentar solo', async () => {
    let offline = false;
    const db = fakeSupabase({ prueba: [row('a', TODAY)] }, { fail: () => offline ? { message: 'sin internet' } : null });
    const { h, live, seen, ids } = setup([], { db });
    await live.connect('canal');
    offline = true;
    db.tables.prueba.push(row('b', TODAY));
    await live.refresh();
    assert.equal(live.failed, true);
    assert.equal(ids(), 'a');
    assert.deepEqual([...seen.status], [true, false]);

    offline = false;
    await h.runTimers();
    assert.equal(live.failed, false);
    assert.equal(ids(), 'a,b');
});

test('si no hay señal al abrir la página, se conecta sola cuando la señal vuelve', async () => {
    let offline = true;
    const db = fakeSupabase({ prueba: [row('a', TODAY)] }, { fail: () => offline ? { message: 'sin internet' } : null });
    const { h, live, seen } = setup([], { db });
    await live.connect('canal');
    assert.equal(live.rows, null);
    assert.equal(db.channels.length, 0);
    offline = false;
    await h.runTimers();
    assert.equal(live.rows.length, 1);
    assert.equal(seen.changes, 1);
    assert.equal(db.channels.length, 1); // Ya escucha los cambios de otros equipos
});

test('si la página no pudo usar lo descargado, también se vuelve a intentar', async () => {
    const { h, live, reads } = setup([row('a', TODAY)], { options: 'onStatus: () => ready' });
    h.window.ready = false;
    await live.connect('canal');
    h.window.ready = true;
    const before = reads().length;
    await h.runTimers();
    assert.equal(reads().length, before + 1);
    await h.runTimers();
    assert.equal(reads().length, before + 1);
});

test('al volver a la página se actualiza solo si los datos ya tienen más de 15 segundos', async () => {
    const { h, live, reads } = setup([row('a', TODAY)]);
    await live.connect('canal');
    const before = reads().length;
    h.document.dispatchEvent({ type: 'visibilitychange' });
    await h.settle();
    assert.equal(reads().length, before);
    h.run('fixedDate = [2026, 11, 30, 16, 1]');
    h.document.dispatchEvent({ type: 'visibilitychange' });
    await h.settle();
    assert.equal(reads().length, before + 1);
});
