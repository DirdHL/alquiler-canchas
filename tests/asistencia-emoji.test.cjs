const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/asistencia-harness.cjs');

function emojiHarness(emojis = ['🌸', '🦉', '⭐']) {
    const h = harness();
    h.storage.set('canchapro_admin_auth', 'true');
    const buttons = emojis.map(emoji => {
        const button = h.document.createElement('button');
        button.setAttribute('data-emoji', emoji);
        return button;
    });
    h.el('emojiPickerGrid').querySelectorAll = selector => selector === '.emoji-opt-btn' ? buttons : [];
    const byEmoji = emoji => buttons.find(button => button.getAttribute('data-emoji') === emoji);
    return { h, buttons, byEmoji };
}

test('un emoji usado por otro trabajador queda bloqueado al registrar uno nuevo', async () => {
    const { h, byEmoji } = emojiHarness();
    h.run('activeWorkers=[{name:"Ana",emoji:"🌸",is_active:true}]; setupAddWorkerWizard();');
    await h.el('btnOpenAddWorkerModal').click();
    assert.equal(byEmoji('🌸').disabled, true);
    assert.equal(byEmoji('🌸').title, 'Ya lo usa Ana');
    assert.equal(byEmoji('🦉').disabled, false);
    // The default 🌸 is taken, so the first free emoji is preselected.
    assert.equal(h.el('selectedWorkerEmoji').value, '🦉');
    assert.equal(byEmoji('🦉').classList.contains('selected'), true);
});

test('no se puede avanzar con un emoji que ya tiene otro trabajador', async () => {
    const { h } = emojiHarness();
    h.run('activeWorkers=[{name:"Ana",emoji:"⭐️",is_active:true}]; setupAddWorkerWizard();');
    await h.el('btnOpenAddWorkerModal').click();
    h.el('newWorkerName').value = 'Luz';
    h.el('selectedWorkerEmoji').value = '⭐';
    await h.el('btnWizardNext1').click();
    assert.ok(h.alerts.some(message => message.includes('ya lo usa Ana')));
    assert.equal(h.el('wizardPage2').classList.contains('active'), false);
});

test('guardar rechaza un emoji repetido aunque se salte el paso 1', async () => {
    const { h } = emojiHarness();
    h.run('activeWorkers=[{name:"Ana",emoji:"🦉",is_active:true}]; setupAddWorkerWizard(); openWorkerWizard();');
    h.el('newWorkerName').value = 'Luz';
    h.el('selectedWorkerEmoji').value = '🦉';
    await h.el('btnWizardSave').click();
    assert.ok(h.alerts.some(message => message.includes('ya lo usa Ana')));
    assert.equal(h.run('activeWorkers.some(w => w.name === "Luz")'), false);
});

test('al editar, el trabajador conserva su propio emoji', async () => {
    const { h, byEmoji } = emojiHarness();
    h.run('activeWorkers=[{name:"Ana",emoji:"🌸",is_active:true},{name:"Luz",emoji:"🦉",is_active:true}]; selectedWorker=activeWorkers[0]; setupAddWorkerWizard(); setupEditWorkerSchedule();');
    await h.el('btnEditWorkerSchedule').click();
    assert.equal(byEmoji('🌸').disabled, false);
    assert.equal(byEmoji('🦉').disabled, true);
    assert.equal(h.el('selectedWorkerEmoji').value, '🌸');
});

test('sin emojis libres no se permite registrar', async () => {
    const { h } = emojiHarness(['🌸']);
    h.run('activeWorkers=[{name:"Ana",emoji:"🌸",is_active:true}]; setupAddWorkerWizard();');
    await h.el('btnOpenAddWorkerModal').click();
    h.el('newWorkerName').value = 'Luz';
    await h.el('btnWizardNext1').click();
    assert.ok(h.alerts.some(message => message.includes('no quedan emojis libres')));
});
