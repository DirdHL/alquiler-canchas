// Navegador de mentira para las pruebas: arma la página a partir de su HTML real, sin instalar nada.
// Tiene lo que usa el sistema: buscar elementos, cambiar su contenido, listas, casillas, formularios y eventos.

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const RAW_TAGS = new Set(['script', 'style']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

const decode = text => text.replace(/&(#x?[\da-f]+|\w+);/gi, (whole, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? whole;
    return String.fromCodePoint(name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
});
const encode = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const camelCase = name => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
const kebabCase = name => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

function parseStyle(text = '') {
    const style = { setProperty(name, value) { this[camelCase(name)] = value; }, removeProperty(name) { delete this[camelCase(name)]; } };
    ['setProperty', 'removeProperty'].forEach(name => Object.defineProperty(style, name, { enumerable: false }));
    text.split(';').forEach(part => {
        const colon = part.indexOf(':');
        if (colon > 0) style[camelCase(part.slice(0, colon).trim())] = part.slice(colon + 1).trim();
    });
    return style;
}

// ------------------------------------------
// Selectores: "tag#id.clase[atributo="valor"]:checked:not(...)", con espacios, ">" y comas
// ------------------------------------------
function matchesCompound(element, selector) {
    let rest = selector;
    const take = pattern => {
        const match = rest.match(pattern);
        if (match) rest = rest.slice(match[0].length);
        return match;
    };
    let match = take(/^(\*|[a-z][\w-]*)/i);
    if (match && match[1] !== '*' && element.tagName !== match[1].toUpperCase()) return false;
    while (rest) {
        if ((match = take(/^#([\w-]+)/))) {
            if (element.id !== match[1]) return false;
        } else if ((match = take(/^\.([\w-]+)/))) {
            if (!element.classList.contains(match[1])) return false;
        } else if ((match = take(/^\[([\w-]+)(?:([\^$*]?)=["']?([^"'\]]*)["']?)?\]/))) {
            const value = match[1] === 'value' ? element.value : element.getAttribute(match[1]);
            if (value === null || value === undefined) return false;
            if (match[3] !== undefined && !{
                '': () => value === match[3], '^': () => value.startsWith(match[3]),
                $: () => value.endsWith(match[3]), '*': () => value.includes(match[3])
            }[match[2]]()) return false;
        } else if ((match = take(/^:not\(([^)]*)\)/))) {
            if (matchesCompound(element, match[1])) return false;
        } else if (take(/^:checked/)) {
            if (!(element.tagName === 'OPTION' ? element.selected : element.checked)) return false;
        } else if (take(/^:disabled/)) {
            if (!element.disabled) return false;
        } else {
            throw new Error(`Selector no soportado por las pruebas: ${selector}`);
        }
    }
    return true;
}

function matchesSelector(element, selector) {
    return selector.split(',').some(option => {
        const steps = option.trim().replace(/\s*>\s*/g, ' > ').split(/\s+(?![^[(]*[\])])/);
        const check = (node, index) => {
            if (!node || !matchesCompound(node, steps[index])) return false;
            if (index === 0) return true;
            if (steps[index - 1] === '>') return check(node.parentElement, index - 2);
            for (let parent = node.parentElement; parent; parent = parent.parentElement) {
                if (check(parent, index - 1)) return true;
            }
            return false;
        };
        return check(element, steps.length - 1);
    });
}

// ------------------------------------------
// Elementos
// ------------------------------------------
class Text {
    constructor(text) { this.text = text; this.parentElement = null; }
    get textContent() { return this.text; }
}

class Element {
    constructor(tag, attributes = {}, document = null) {
        this.tagName = tag.toUpperCase();
        this.document = document;
        this.attrs = new Map(Object.entries(attributes));
        this.childNodes = [];
        this.parentElement = null;
        this.listeners = {};
        this.style = parseStyle(attributes.style);
        this.dataset = new Proxy({}, {
            get: (_, name) => typeof name === 'string' ? this.attrs.get(`data-${kebabCase(name)}`) : undefined,
            set: (_, name, value) => { this.attrs.set(`data-${kebabCase(name)}`, String(value)); return true; },
            has: (_, name) => this.attrs.has(`data-${kebabCase(name)}`),
            deleteProperty: (_, name) => this.attrs.delete(`data-${kebabCase(name)}`)
        });
        const classes = new Set((attributes.class || '').split(/\s+/).filter(Boolean));
        this.classes = classes;
        this.classList = {
            add: (...names) => names.forEach(name => classes.add(name)),
            remove: (...names) => names.forEach(name => classes.delete(name)),
            contains: name => classes.has(name),
            [Symbol.iterator]: () => classes[Symbol.iterator](),
            toggle: (name, force) => {
                const isOn = force === undefined ? !classes.has(name) : Boolean(force);
                if (isOn) classes.add(name); else classes.delete(name);
                return isOn;
            }
        };
        for (const name of ['checked', 'disabled', 'required', 'hidden']) this[name] = name in attributes;
        this.readOnly = 'readonly' in attributes;
    }

    // Atributos
    get id() { return this.attrs.get('id') || ''; }
    set id(value) { this.attrs.set('id', value); this.document?.forgetIds(); }
    get name() { return this.attrs.get('name') || ''; }
    get type() { return this.attrs.get('type') || ({ BUTTON: 'submit', INPUT: 'text' }[this.tagName] ?? ''); }
    set type(value) { this.attrs.set('type', value); }
    get title() { return this.attrs.get('title') || ''; }
    set title(value) { this.attrs.set('title', value); }
    get className() { return [...this.classes].join(' '); }
    set className(value) {
        this.classes.clear();
        String(value).split(/\s+/).filter(Boolean).forEach(name => this.classes.add(name));
    }
    get attributes() {
        const list = [...this.attrs].filter(([name]) => name !== 'class');
        if (this.classes.size) list.push(['class', this.className]);
        return list.map(([name, value]) => ({ name, value }));
    }
    getAttribute(name) {
        if (name === 'class') return this.className;
        return this.attrs.has(name) ? this.attrs.get(name) : null;
    }
    setAttribute(name, value) {
        if (name === 'class') this.className = value;
        else this.attrs.set(name, String(value));
    }
    hasAttribute(name) { return this.attrs.has(name); }
    removeAttribute(name) { this.attrs.delete(name); }

    // Valor de los campos
    get selected() { return this.closest('select')?.selectedOption === this; }
    set selected(value) { if (value) this.closest('select').chosen = this; }
    get value() {
        if (this.tagName === 'OPTION') return this.attrs.get('value') ?? this.textContent.trim();
        return this.typed ?? this.defaultValue;
    }
    set value(value) {
        if (this.tagName === 'OPTION') this.attrs.set('value', String(value));
        else this.typed = String(value);
    }
    get defaultValue() {
        if (this.tagName === 'TEXTAREA') return this.textContent;
        return this.attrs.get('value') ?? (['checkbox', 'radio'].includes(this.type) ? 'on' : '');
    }
    reset() {
        this.querySelectorAll('input, select, textarea').forEach(field => {
            field.typed = undefined;
            field.chosen = undefined;
            field.checked = field.hasAttribute('checked');
        });
    }

    // Contenido
    get children() { return this.childNodes.filter(node => node instanceof Element); }
    get firstChild() { return this.childNodes[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children.at(-1) || null; }
    get parentNode() { return this.parentElement; }
    get nextElementSibling() {
        const siblings = this.parentElement?.children || [];
        return siblings[siblings.indexOf(this) + 1] || null;
    }
    get isConnected() { return this.document ? this.document.documentElement.contains(this) : false; }
    get textContent() { return this.childNodes.map(node => node.textContent).join(''); }
    set textContent(value) { this.setChildren(value === '' || value == null ? [] : [new Text(String(value))]); }
    get innerText() { return this.textContent; }
    set innerText(value) { this.textContent = value; }
    get innerHTML() { return this.html ?? this.childNodes.map(serialize).join(''); }
    set innerHTML(value) {
        this.setChildren(parseHTML(String(value), this.document));
        this.html = String(value);
    }
    get outerHTML() { return serialize(this); }

    setChildren(nodes) {
        this.childNodes.forEach(node => { node.parentElement = null; });
        this.childNodes = [];
        nodes.forEach(node => this.insertAt(node, this.childNodes.length));
        this.changed();
    }
    changed() {
        this.html = undefined;
        this.document?.forgetIds();
    }
    insertAt(node, index) {
        node.remove?.();
        node.parentElement = this;
        if (node instanceof Element) node.document = this.document;
        this.childNodes.splice(index, 0, node);
        this.changed();
        return node;
    }
    appendChild(node) { return this.insertAt(node, this.childNodes.length); }
    append(...nodes) { nodes.forEach(node => this.appendChild(typeof node === 'string' ? new Text(node) : node)); }
    prepend(node) { this.insertAt(node, 0); }
    insertBefore(node, before) {
        const index = this.childNodes.indexOf(before);
        return this.insertAt(node, index < 0 ? this.childNodes.length : index);
    }
    insertAdjacentHTML(position, html) {
        const nodes = parseHTML(html, this.document);
        if (position === 'afterbegin') nodes.reverse().forEach(node => this.prepend(node));
        else if (position === 'beforeend') nodes.forEach(node => this.appendChild(node));
        else throw new Error(`insertAdjacentHTML: ${position}`);
    }
    remove() {
        if (!this.parentElement) return;
        const parent = this.parentElement;
        parent.childNodes = parent.childNodes.filter(node => node !== this);
        this.parentElement = null;
        parent.changed();
    }
    replaceWith(node) {
        this.parentElement.insertBefore(node, this);
        this.remove();
    }
    removeChild(node) { node.remove(); return node; }

    // Búsqueda
    contains(node) {
        for (let current = node; current; current = current.parentElement) if (current === this) return true;
        return false;
    }
    matches(selector) { return matchesSelector(this, selector); }
    closest(selector) {
        for (let current = this; current; current = current.parentElement) if (current.matches(selector)) return current;
        return null;
    }
    *descendants() {
        for (const child of this.children) {
            yield child;
            yield* child.descendants();
        }
    }
    querySelectorAll(selector) { return [...this.descendants()].filter(element => element.matches(selector)); }
    querySelector(selector) {
        for (const element of this.descendants()) if (element.matches(selector)) return element;
        return null;
    }

    // Eventos
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    removeEventListener(type, handler) { this.listeners[type] = (this.listeners[type] || []).filter(item => item !== handler); }
    dispatchEvent(event) {
        const sent = Object.assign(event, {
            target: this, defaultPrevented: false,
            preventDefault() { this.defaultPrevented = true; },
            stopPropagation() { this.stopped = true; }
        });
        for (let current = this; current && !sent.stopped; current = event.bubbles === false ? null : current.parentElement) {
            sent.currentTarget = current;
            [...(current.listeners[sent.type] || [])].forEach(handler => handler.call(current, sent));
            const inline = current.getAttribute(`on${sent.type}`);
            if (inline) this.document.runInline(inline);
        }
        if (!sent.stopped) (this.document?.listeners[sent.type] || []).forEach(handler => handler(sent));
        return !sent.defaultPrevented;
    }
    click() {
        if (this.disabled) return;
        const isToggle = ['checkbox', 'radio'].includes(this.type) && this.tagName === 'INPUT';
        if (isToggle) this.checked = this.type === 'radio' || !this.checked;
        const goesOn = this.dispatchEvent({ type: 'click' });
        if (isToggle) ['input', 'change'].forEach(type => this.dispatchEvent({ type }));
        else if (goesOn && this.type === 'submit') this.closest('form')?.dispatchEvent({ type: 'submit' });
    }
    focus() { if (this.document) this.document.activeElement = this; }
    blur() { if (this.document?.activeElement === this) this.document.activeElement = this.document.body; }
    select() {}
    scrollIntoView() {}
    getBoundingClientRect() { return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }; }
}

// Una lista desplegable solo acepta los valores de sus opciones
class Select extends Element {
    get options() { return this.querySelectorAll('option'); }
    get selectedOption() {
        const { options } = this;
        if (this.chosen === null) return null;
        return options.includes(this.chosen) ? this.chosen
            : options.filter(option => option.hasAttribute('selected')).pop() || options[0] || null;
    }
    get selectedIndex() { return this.options.indexOf(this.selectedOption); }
    set selectedIndex(index) { this.chosen = this.options[index] || null; }
    get value() { return this.selectedOption?.value ?? ''; }
    set value(value) { this.chosen = this.options.find(option => option.value === String(value)) || null; }
}

const createElement = (tag, attributes, document) =>
    new (tag.toLowerCase() === 'select' ? Select : Element)(tag, attributes, document);

function serialize(node) {
    if (node instanceof Text) return encode(node.text);
    const tag = node.tagName.toLowerCase();
    const text = node.attributes.map(({ name, value }) => ` ${name}="${encode(value).replace(/"/g, '&quot;')}"`).join('');
    return `<${tag}${text}>${VOID_TAGS.has(tag) ? '' : `${node.innerHTML}</${tag}>`}`;
}

function parseHTML(html, document = null) {
    const root = { childNodes: [] };
    const stack = [root];
    const add = node => {
        const parent = stack.at(-1);
        if (parent !== root) node.parentElement = parent;
        parent.childNodes.push(node);
    };
    const token = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</gi;
    for (let match; (match = token.exec(html));) {
        const [text, closing, name, attributeText] = match;
        if (!name) {
            if (!/^<!/.test(text)) add(new Text(decode(text)));
            continue;
        }
        const tag = name.toLowerCase();
        if (closing) {
            const index = stack.findLastIndex(item => item.tagName === tag.toUpperCase());
            if (index > 0) stack.length = index;
            continue;
        }
        const attributes = {};
        for (const item of attributeText.matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
            attributes[item[1].toLowerCase()] = decode(item[2] ?? item[3] ?? item[4] ?? '');
        }
        const element = createElement(tag, attributes, document);
        add(element);
        if (RAW_TAGS.has(tag)) {
            const end = html.toLowerCase().indexOf(`</${tag}`, token.lastIndex);
            token.lastIndex = html.indexOf('>', end) + 1;
        } else if (!VOID_TAGS.has(tag)) {
            stack.push(element);
        }
    }
    return root.childNodes;
}

// runInline ejecuta el código de los atributos onclick="..."
function createDocument(html, runInline = () => {}) {
    let ids = null;
    const document = {
        runInline,
        listeners: {},
        readyState: 'loading',
        hidden: false,
        createElement: tag => createElement(tag, {}, document),
        createElementNS: (_, tag) => createElement(tag, {}, document),
        createTextNode: text => new Text(text),
        addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); },
        removeEventListener() {},
        dispatchEvent(event) { (this.listeners[event.type] || []).forEach(handler => handler(event)); },
        querySelector: selector => document.documentElement.querySelector(selector),
        querySelectorAll: selector => document.documentElement.querySelectorAll(selector),
        forgetIds() { ids = null; },
        getElementById(id) {
            if (!ids) {
                ids = new Map();
                for (const element of document.documentElement.descendants()) {
                    if (element.id && !ids.has(element.id)) ids.set(element.id, element);
                }
            }
            return ids.get(id) || null;
        }
    };
    document.documentElement = parseHTML(html, document).find(node => node.tagName === 'HTML');
    [document.head, document.body] = document.documentElement.children;
    document.activeElement = document.body;
    return document;
}

module.exports = { createDocument, parseHTML, Element, Select };
