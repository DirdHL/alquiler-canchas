const CLIENT_DOC_RUC_LENGTH = 11;

function parseClientDocument(value) {
    const raw = String(value === null || value === undefined ? '' : value).trim();
    const ruc = raw.match(/^RUC\s*:?\s*(.*)$/i);
    return ruc ? { tipo: 'RUC', numero: ruc[1].trim() } : { tipo: 'DNI', numero: raw };
}

function formatClientDocument(tipo, numero) {
    const clean = String(numero || '').trim();
    if (!clean) return '';
    return tipo === 'RUC' ? `RUC ${clean}` : clean;
}

function updateClientDocInput() {
    const typeSelect = document.getElementById('bookingDocType');
    const input = document.getElementById('bookingDni');
    if (!typeSelect || !input) return;
    if (input.dataset.dniMaxLength === undefined) input.dataset.dniMaxLength = input.maxLength > 0 ? input.maxLength : 12;
    const isRuc = typeSelect.value === 'RUC';
    input.maxLength = isRuc ? CLIENT_DOC_RUC_LENGTH : Number(input.dataset.dniMaxLength);
    input.placeholder = isRuc ? 'Ej. 20123456789' : 'Ej. 12345678';
}

function setClientDocumentInputs(value) {
    const doc = parseClientDocument(value);
    const typeSelect = document.getElementById('bookingDocType');
    if (typeSelect) typeSelect.value = doc.tipo;
    updateClientDocInput();
    document.getElementById('bookingDni').value = doc.numero;
}

function getClientDocumentInputs() {
    const typeSelect = document.getElementById('bookingDocType');
    const tipo = typeSelect && typeSelect.value === 'RUC' ? 'RUC' : 'DNI';
    const input = document.getElementById('bookingDni');
    const numero = input ? String(input.value || '').trim() : '';
    return { tipo, numero, valor: formatClientDocument(tipo, numero) };
}

function getClientDocumentError(doc, { required = false } = {}) {
    if (!doc.numero) return required ? `El ${doc.tipo} es obligatorio (pon el DNI o el RUC del cliente).` : '';
    if (doc.tipo === 'RUC' && !new RegExp(`^\\d{${CLIENT_DOC_RUC_LENGTH}}$`).test(doc.numero)) {
        return `El RUC debe tener ${CLIENT_DOC_RUC_LENGTH} dígitos.`;
    }
    return '';
}

function setupClientDocumentInputs() {
    const typeSelect = document.getElementById('bookingDocType');
    if (typeSelect) typeSelect.addEventListener('change', updateClientDocInput);
    updateClientDocInput();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupClientDocumentInputs);
} else {
    setupClientDocumentInputs();
}
