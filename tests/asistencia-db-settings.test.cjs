const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/asistencia-harness.cjs');

const jwt = payload => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(payload)]
    .map(part => Buffer.from(part).toString('base64url')).join('.') + '.firma';
const ANON_KEY = jwt({ role: 'anon', ref: 'abcdefgh' });
const SERVICE_KEY = jwt({ role: 'service_role', ref: 'abcdefgh' });

// Fake Supabase library: records the credentials used and answers with `result`.
function fakeSupabase(h, result = { error: null }) {
    h.run(`window.created=[]; window.reloaded=false; window.location={reload(){window.reloaded=true;}};
        window.supabase={createClient(url,key){window.created.push({url,key});
            const q={select:()=>q,limit:()=>Promise.resolve(${JSON.stringify(result)})};
            return {from:()=>q};}};`);
}

function fillForm(h, url, key) {
    h.el('dbSettingsUrl').value = url;
    h.el('dbSettingsKey').value = key;
}

test('el link se corrige con lo que suelen pegar los usuarios', () => {
    const h = harness();
    assert.equal(h.run('normalizeSupabaseUrl("https://abcdefgh.supabase.co/")'), 'https://abcdefgh.supabase.co');
    assert.equal(h.run('normalizeSupabaseUrl(" abcdefgh.supabase.co ")'), 'https://abcdefgh.supabase.co');
    assert.equal(h.run('normalizeSupabaseUrl("https://abcdefgh.supabase.co/rest/v1/")'), 'https://abcdefgh.supabase.co');
    assert.equal(h.run('normalizeSupabaseUrl("https://supabase.com/dashboard/project/abcdefgh/settings/api")'), 'https://abcdefgh.supabase.co');
    assert.equal(h.run('normalizeSupabaseUrl("https://google.com")'), '');
    assert.equal(h.run('normalizeSupabaseUrl("")'), '');
});

test('la contraseña rechaza claves secretas y formatos incorrectos', () => {
    const h = harness();
    assert.equal(h.run(`getSupabaseKeyError(${JSON.stringify(ANON_KEY)})`), '');
    assert.equal(h.run('getSupabaseKeyError("sb_publishable_abc123")'), '');
    assert.ok(h.run(`getSupabaseKeyError(${JSON.stringify(SERVICE_KEY)})`).includes('SECRETA'));
    assert.ok(h.run('getSupabaseKeyError("sb_secret_abc123")').includes('SECRETA'));
    assert.ok(h.run('getSupabaseKeyError("12345")').includes('no parece correcta'));
    assert.ok(h.run('getSupabaseKeyError("")').includes('Ingresa'));
});

test('credenciales correctas se guardan para todos los sistemas y recargan la página', async () => {
    const h = harness();
    fakeSupabase(h);
    fillForm(h, 'abcdefgh.supabase.co/', ' ' + ANON_KEY + '\n');
    await h.run('handleSaveDbSettings()');
    assert.deepEqual(h.run('window.created[0]'), { url: 'https://abcdefgh.supabase.co', key: ANON_KEY });
    assert.equal(h.storage.get('canchapro_supabase_url'), 'https://abcdefgh.supabase.co');
    assert.equal(h.storage.get('canchapro_supabase_key'), ANON_KEY);
    assert.ok(h.el('dbSettingsFeedback').textContent.includes('Conectado'));
    await new Promise(resolve => setTimeout(resolve, 950));
    assert.equal(h.run('window.reloaded'), true);
});

test('una contraseña rechazada por la nube no reemplaza la conexión guardada', async () => {
    const h = harness();
    h.storage.set('canchapro_supabase_url', 'https://anterior.supabase.co');
    h.storage.set('canchapro_supabase_key', 'clave-anterior');
    fakeSupabase(h, { error: { message: 'Invalid API key' } });
    fillForm(h, 'https://abcdefgh.supabase.co', ANON_KEY);
    await h.run('handleSaveDbSettings()');
    assert.equal(h.storage.get('canchapro_supabase_url'), 'https://anterior.supabase.co');
    assert.equal(h.storage.get('canchapro_supabase_key'), 'clave-anterior');
    assert.ok(h.el('dbSettingsFeedback').textContent.includes('contraseña no es correcta'));
    assert.equal(h.el('btnSaveDbSettings').disabled, false);
    assert.equal(h.run('window.reloaded'), false);
});

test('un link incorrecto se avisa sin intentar conectar', async () => {
    const h = harness();
    fakeSupabase(h);
    fillForm(h, 'https://google.com', ANON_KEY);
    await h.run('handleSaveDbSettings()');
    assert.equal(h.run('window.created.length'), 0);
    assert.ok(h.el('dbSettingsFeedback').textContent.includes('link no es correcto'));
    assert.equal(h.storage.has('canchapro_supabase_url'), false);
});

test('al abrir se muestran las credenciales ya guardadas en el dispositivo', () => {
    const h = harness();
    h.storage.set('canchapro_supabase_url', 'https://abcdefgh.supabase.co');
    h.storage.set('canchapro_supabase_key', ANON_KEY);
    h.run('setupDbSettingsModal();');
    h.el('btnOpenDbSettings').click();
    assert.equal(h.el('dbSettingsUrl').value, 'https://abcdefgh.supabase.co');
    assert.equal(h.el('dbSettingsKey').value, ANON_KEY);
    assert.equal(h.el('modalDbSettings').classList.contains('active'), true);
});

test('el botón del encabezado muestra el estado de la conexión', () => {
    const h = harness();
    h.run('dbMode="local"; updateConnectionStatus(false);');
    assert.equal(h.el('dbStatusLabel').textContent, 'Ingresar a la base de datos');
    assert.equal(h.el('btnOpenDbSettings').classList.contains('needs-connection'), true);
    h.run('dbMode="supabase"; updateConnectionStatus(false);');
    assert.equal(h.el('dbStatusLabel').textContent, 'Nube sin verificar');
    assert.equal(h.el('btnOpenDbSettings').classList.contains('needs-connection'), false);
    h.run('updateConnectionStatus(true);');
    assert.equal(h.el('dbStatusLabel').textContent, 'Nube conectada');
    assert.equal(h.el('dbStatusDot').className, 'status-dot connected');
});
