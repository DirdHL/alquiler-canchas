const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'js/aviso-nube.js'), 'utf8');

class FakeElement {
    constructor(tag) {
        this.tagName = tag.toUpperCase();
        this.children = []; this.parentNode = null; this.listeners = {}; this.attributes = {};
        this.className = ''; this.textContent = ''; this.hidden = false;
        this.classList = {
            add: name => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
            contains: name => this.className.split(' ').includes(name),
        };
    }
    get firstChild() { return this.children[0] || null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
    click() { (this.listeners.click || []).forEach(fn => fn()); }
    append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
    appendChild(node) { node.parentNode = this; this.children.push(node); return node; }
    insertBefore(node, ref) {
        node.parentNode = this;
        const index = this.children.indexOf(ref);
        this.children.splice(index < 0 ? this.children.length : index, 0, node);
        return node;
    }
}

// Page with the header inside main.main-content (canchas, bungalows...) or loose (asistencia)
function setup({ mode, credentials = false, container = 'main-content', settingsId = 'btnOpenSettings', ownAlertDisplay = null }) {
    let now = 0, reloads = 0, settingsOpened = 0;
    const intervals = [], ready = [];
    const body = new FakeElement('body');
    const parent = new FakeElement('main');
    parent.className = container;
    const header = new FakeElement('header');
    header.className = 'app-header';
    parent.appendChild(header);
    body.appendChild(parent);
    const settingsButton = new FakeElement('button');
    settingsButton.addEventListener('click', () => { settingsOpened++; });
    const ownAlert = ownAlertDisplay === null ? null : { style: { display: ownAlertDisplay } }; // bungalows
    const storage = credentials
        ? { canchapro_supabase_url: 'https://demo.supabase.co', canchapro_supabase_key: 'clave' }
        : {};

    const context = vm.createContext({
        document: {
            readyState: 'loading', head: new FakeElement('head'), body,
            createElement: tag => new FakeElement(tag),
            querySelector: selector => (selector === '.app-header' ? header : null),
            getElementById: id => (id === settingsId ? settingsButton : id === 'connectionAlert' ? ownAlert : null),
            addEventListener: (name, fn) => { if (name === 'DOMContentLoaded') ready.push(fn); },
        },
        window: { addEventListener: () => {}, location: { reload: () => { reloads++; } } },
        localStorage: { getItem: key => (key in storage ? storage[key] : null) },
        setInterval: fn => { intervals.push(fn); return intervals.length; },
        Date: { now: () => now },
    });
    vm.runInContext(`let dbMode = ${JSON.stringify(mode)};`, context); // as each module declares it
    vm.runInContext(source, context);
    ready.forEach(fn => fn());

    const banner = () => parent.children.find(node => node.classList.contains('aviso-nube')) || null;
    return {
        banner,
        visible: () => Boolean(banner() && !banner().hidden),
        title: () => banner().children[1].children[0].textContent,
        button: () => banner().children[2],
        tick: ms => { now += ms; intervals.forEach(fn => fn()); },
        setMode: value => vm.runInContext(`dbMode = ${JSON.stringify(value)};`, context),
        parent, header, ownAlert,
        get reloads() { return reloads; },
        get settingsOpened() { return settingsOpened; },
    };
}

test('without the cloud link and key, a big warning appears above the page title right away', () => {
    const page = setup({ mode: 'local' });
    assert.equal(page.visible(), true);
    assert.equal(page.title(), 'Sin conexión a la nube');
    assert.equal(page.parent.children.indexOf(page.banner()), page.parent.children.indexOf(page.header) - 1);
    assert.equal(page.banner().classList.contains('aviso-nube-suelto'), false);

    page.button().click(); // "Conectar" opens the same link/key window as the side menu
    assert.equal(page.settingsOpened, 1);
    assert.equal(page.reloads, 0);
});

test('connected to the cloud, no warning ever appears', () => {
    const page = setup({ mode: 'supabase', credentials: true });
    page.tick(60000);
    assert.equal(page.banner(), null);
});

test('with link and key saved but stuck in local mode, it asks to reload only after a few seconds', () => {
    const page = setup({ mode: 'local', credentials: true });
    assert.equal(page.visible(), false); // the module may still be connecting
    page.tick(6000);
    assert.equal(page.visible(), false);
    page.tick(2000);
    assert.equal(page.visible(), true);
    assert.equal(page.title(), 'No se pudo conectar a la nube');

    page.button().click();
    assert.equal(page.reloads, 1);
    assert.equal(page.settingsOpened, 0);
});

test('the warning goes away once the page connects to the cloud', () => {
    const page = setup({ mode: 'local' });
    assert.equal(page.visible(), true);
    page.setMode('supabase');
    page.tick(2000);
    assert.equal(page.visible(), false);
});

test('bungalows: while its own connection notice is showing, the warning is not repeated', () => {
    const page = setup({ mode: 'local', ownAlertDisplay: 'flex' });
    assert.equal(page.visible(), false);

    page.ownAlert.style.display = 'none'; // e.g. the module never started because the icons did not load
    page.tick(2000);
    assert.equal(page.visible(), true);
});

test('attendance page: works with its own settings button and a header outside main-content', () => {
    const page = setup({ mode: 'local', container: '', settingsId: 'btnOpenDbSettings' });
    assert.equal(page.visible(), true);
    assert.equal(page.banner().classList.contains('aviso-nube-suelto'), true);
    page.button().click();
    assert.equal(page.settingsOpened, 1);
});

// Con la página completa y la descarga real de reservas (js/nube.js)
const { openPage } = require('./helpers/pagina.cjs');
const { fakeSupabase } = require('./helpers/supabase-falso.cjs');

test('when the bookings could not be downloaded it says so, and "Reintentar" brings them', async () => {
    let offline = true;
    const db = fakeSupabase({ reservas_locales: [] }, { fail: () => (offline ? { message: 'sin internet' } : null) });
    const storage = new Map([['canchapro_supabase_url', 'https://demo.supabase.co'], ['canchapro_supabase_key', 'clave']]);
    const h = openPage('locales.html', { storage, createClient: () => db });
    let check = null;
    h.window.setInterval = action => { check = action; return 1; };
    h.start();
    await h.settle();
    check();
    const banner = h.document.querySelector('.aviso-nube');
    assert.equal(banner.hidden, false);
    assert.match(banner.textContent, /calendario se ve vacío/);

    offline = false;
    banner.querySelector('button').dispatchEvent({ type: 'click' });
    await h.settle();
    check();
    assert.equal(banner.hidden, true);

    offline = true;
    await h.run('refreshBookings()');
    await h.settle();
    check();
    assert.equal(banner.hidden, false);
    assert.match(banner.textContent, /puede no estar al día/);
});

test('Polideportivo looks at its own link and key', () => {
    const warning = suffix => {
        const storage = new Map([[`canchapro_supabase_url${suffix}`, 'https://demo.supabase.co'], [`canchapro_supabase_key${suffix}`, 'clave']]);
        const h = openPage('polideportivo.html', { storage, createClient: () => { throw new Error('no cargó'); } });
        h.start();
        const banner = h.document.querySelector('.aviso-nube');
        return banner && !banner.hidden ? banner.textContent : '';
    };
    assert.match(warning(''), /Sin conexión a la nube/); // Los de las otras canchas no le sirven
    assert.equal(warning('_poli'), '');                  // Todavía puede estar conectándose
});
