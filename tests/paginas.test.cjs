const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { openPage } = require('./helpers/pagina.cjs');
const { ROOT, getPageScripts, readPageCode } = require('./helpers/scripts.cjs');

// Revisión general de todas las páginas: que no falte ningún archivo, función ni ícono
const PAGES = fs.readdirSync(ROOT).filter(file => file.endsWith('.html'));
const COURTS = ['index.html', 'brisas.html', 'polideportivo.html'];
const RESERVATIONS = [...COURTS, 'bungalows.html', 'carritos.html', 'locales.html'];
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

function listFiles(folder) {
    return fs.readdirSync(path.join(ROOT, folder), { withFileTypes: true }).flatMap(entry =>
        entry.isDirectory() ? listFiles(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]);
}

test('están las 8 páginas del sistema', () => {
    assert.deepEqual([...PAGES].sort(), ['academia.html', 'asistencia.html', 'bungalows.html', 'brisas.html', 'carritos.html',
        'index.html', 'locales.html', 'polideportivo.html'].sort());
});

for (const page of PAGES) {
    test(`${page}: existen todos los archivos y páginas que usa`, () => {
        const links = [...read(page).matchAll(/(?:src|href)="([^"#?]+)/g)].map(match => match[1]).filter(link => !/^(https?:|data:|mailto:|tel:)/.test(link));
        assert.ok(links.length > 2);
        links.forEach(link => assert.ok(fs.existsSync(path.join(ROOT, link)), `${page} usa ${link}, que no existe`));
    });

    test(`${page}: ningún archivo vuelve a declarar un nombre de otro`, () => {
        // En el navegador, dos archivos con el mismo "const" detienen la página
        assert.doesNotThrow(() => new vm.Script(readPageCode(page)));
    });

    test(`${page}: los botones escritos en el HTML llaman a funciones que existen`, () => {
        const h = openPage(page);
        const calls = [...read(page).matchAll(/\son[a-z]+="\s*([A-Za-z_$][\w$]*)\(/g)].map(match => match[1]);
        new Set(calls).forEach(name => assert.equal(h.run(`typeof ${name}`), 'function', `${page} llama a ${name}()`));
    });

    test(`${page}: los íconos que usa están en js/iconos.js`, () => {
        const scripts = getPageScripts(page);
        if (!scripts.includes('js/iconos.js')) return;
        const h = openPage(page);
        const names = [read(page), readPageCode(page, ['js/iconos.js'])].join('\n').matchAll(/data-lucide="([a-z0-9-]+)"/g);
        for (const [, name] of names) assert.ok(h.run(`Boolean(ICONS[${JSON.stringify(name)}])`), `Falta el ícono ${name}`);
    });

    test(`${page}: abre sin errores, sin internet ni datos guardados`, async () => {
        const h = openPage(page);
        h.start();
        await h.runTimers();
        assert.deepEqual(h.dialogs.alerts, []);
    });
}

test('no sobra ningún archivo: todos los de js y css los usa alguna página', () => {
    const used = new Set(PAGES.flatMap(page => [...read(page).matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)/g)].map(match => match[1])));
    [...listFiles('js'), ...listFiles('css')].forEach(file => assert.ok(used.has(file), `${file} no se usa`));
});

test('la librería de Excel no se descarga al abrir ninguna página', () => {
    PAGES.forEach(page => assert.ok(!/<script[^>]*exceljs/i.test(read(page)), page));
});

test('el reporte de Excel descarga su librería una sola vez, y si falla se puede volver a intentar', async () => {
    const h = openPage('locales.html');
    const loaders = () => h.document.querySelectorAll('script').filter(script => /exceljs/.test(script.src || ''));
    h.run('var first = loadExcelJS(); var second = loadExcelJS();');
    assert.equal(h.window.first, h.window.second);
    assert.equal(loaders().length, 1);
    loaders()[0].onerror();
    await assert.rejects(h.window.first, /No se pudo descargar/);
    h.run('var third = loadExcelJS();');
    assert.equal(loaders().length, 1);
    loaders()[0].onload();
    await h.window.third;
    h.run('var ExcelJS = {}');
    await h.run('loadExcelJS()');
    assert.equal(loaders().length, 1);
});

test('abrir una ventana en el celular no manda la página al inicio', () => {
    // Con "height: 100%" la página se acortaba y perdía su lugar
    [...read('css/style.css').matchAll(/([^{}]*\.no-scroll[^{}]*)\{([^}]*)\}/g)].forEach(([, , body]) => assert.ok(!/(^|[\s;])height\s*:/.test(body)));
});

test('cada página de reservas usa su propia tabla, sede e historial', () => {
    const config = page => openPage(page).run(`JSON.stringify({ tag: HISTORY.tag, key: HISTORY.key,
        table: typeof RENTAL !== 'undefined' ? RENTAL.table : '', suffix: typeof VENUE !== 'undefined' ? VENUE.cloudSuffix : '' })`);
    const configs = Object.fromEntries(RESERVATIONS.map(page => [page, JSON.parse(config(page))]));
    assert.equal(new Set(RESERVATIONS.map(page => configs[page].tag)).size >= 4, true);
    assert.equal(configs['carritos.html'].table, 'reservas_carritos');
    assert.equal(configs['locales.html'].table, 'reservas_locales');
    assert.equal(configs['polideportivo.html'].suffix, '_poli');
    assert.equal(configs['index.html'].suffix, '');
    assert.equal(configs['brisas.html'].suffix, '');
});
