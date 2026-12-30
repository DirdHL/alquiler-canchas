const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

// Código propio que carga una página, en el mismo orden que su HTML (sin las librerías externas).
// "except" sirve para dejar fuera los archivos que una prueba no necesita.
function getPageScripts(page, except = []) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    return [...html.matchAll(/<script\s+src="(js\/[^"?]+)/g)].map(match => match[1]).filter(file => !except.includes(file));
}

function readPageCode(page, except) {
    return getPageScripts(page, except).map(file => fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
}

module.exports = { ROOT, getPageScripts, readPageCode };
