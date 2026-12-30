const { openPage } = require('./pagina.cjs');

// Página de una sede sin arrancar: cada prueba llama a las funciones que necesita
function canchasHarness(page, storage = new Map()) {
    const h = openPage(page, { storage });
    return { ...h, context: h.window, elements: { get: h.el, has: id => Boolean(h.el(id)) } };
}

module.exports = { canchasHarness };
