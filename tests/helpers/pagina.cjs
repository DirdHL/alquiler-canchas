const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createDocument, Element, Select } = require('./mini-dom.cjs');
const { ROOT, getPageScripts } = require('./scripts.cjs');

// Abre una página del sistema sin navegador, sin internet y sin la base de datos: carga su HTML y todo su código en orden.
//   storage:      lo que tenía guardado el navegador
//   date:         [año, mes (0 a 11), día, hora, minuto], si la prueba necesita una fecha fija
//   createClient: lo que responde supabase.createClient (ver supabase-falso.cjs)
//   width:        ancho de la pantalla
// Los tiempos de espera no corren solos: se ejecutan con h.runTimers().
function openPage(page, { storage = new Map(), date = null, createClient = () => null, width = 1200, except = [] } = {}) {
    const window = {}; // Igual que en el navegador, lo que se guarda en "window" también se usa sin nombrarlo
    const run = code => vm.runInContext(code, window);
    const document = createDocument(fs.readFileSync(path.join(ROOT, page), 'utf8'), run);
    const dialogs = { alerts: [], confirms: [], confirmAnswer: true, password: 'Reservasupabase' };
    const clipboard = { text: null };
    const windowListeners = {};
    const timers = [];
    let lastId = 0;

    Object.assign(window, {
        window, document,
        innerWidth: width, innerHeight: 900,
        addEventListener(type, handler) { (windowListeners[type] ||= []).push(handler); },
        matchMedia: () => ({ matches: false, addListener() {} }),
        scrollTo() {},
        location: { reload() {} },
        console: { ...console, warn() {}, error() {} },
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: key => storage.delete(key)
        },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        navigator: { clipboard: { writeText: async text => { clipboard.text = String(text); } } },
        alert: message => { dialogs.alerts.push(String(message)); },
        confirm: message => { dialogs.confirms.push(String(message)); return dialogs.confirmAnswer; },
        prompt: () => dialogs.password,
        crypto: { randomUUID: () => `test-${++lastId}` },
        Event: class { constructor(type, options) { Object.assign(this, options, { type }); } },
        setTimeout: (action, delay) => timers.push({ action, delay }),
        clearTimeout: id => { if (timers[id - 1]) timers[id - 1].action = null; },
        setInterval: () => 0, clearInterval() {},
        requestAnimationFrame: action => timers.push({ action, delay: 0 }),
        MutationObserver: class { observe() {} },
        URL, HTMLElement: Element, HTMLSelectElement: Select,
        supabase: { createClient: (...args) => createClient(...args) },
        FullCalendar: {
            Calendar: class {
                constructor(element, options) { this.options = options; this.refetches = 0; this.events = []; }
                render() {}
                setOption(name, value) { this.options[name] = value; }
                batchRendering(action) { action(); }
                removeAllEventSources() { this.events = []; }
                addEventSource(events) { this.events = events; }
                updateSize() {}
                refetchEvents() { this.refetches++; }
                getDate() { return date ? new Date(...date) : new Date(2026, 9, 30, 12); }
            }
        }
    });
    vm.createContext(window);
    if (date) {
        run('RealDate = Date');
        window.fixedDate = date;
        run('Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : fixedDate)); } static now() { return new Date().getTime(); } }');
    }
    getPageScripts(page, except).forEach(file =>
        vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file }));

    const el = id => document.getElementById(id);
    return {
        run, document, window, storage, dialogs, clipboard, timers, el,
        // Lo que pasa cuando el navegador termina de leer la página
        start() {
            document.readyState = 'interactive';
            document.dispatchEvent({ type: 'DOMContentLoaded' });
        },
        // Escribe en un campo como lo hace una persona
        type(id, value) {
            const field = el(id);
            if (typeof value === 'boolean') field.checked = value; else field.value = value;
            ['input', 'change'].forEach(type => field.dispatchEvent({ type }));
        },
        fireWindow(type) { (windowListeners[type] || []).forEach(handler => handler({ type })); },
        // Ejecuta lo que estaba esperando y deja que terminen las respuestas
        async runTimers() {
            const waiting = timers.map(timer => timer.action);
            timers.forEach(timer => { timer.action = null; });
            waiting.forEach(action => action && action());
            await this.settle();
        },
        async settle() { for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setImmediate(resolve)); }
    };
}

module.exports = { openPage };
