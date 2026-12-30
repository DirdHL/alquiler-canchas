// =======================================================
// BUNGALOWS: lista de asesores (tabla "personal_asesores")
// =======================================================
const LOCAL_ADVISORS_KEY = 'canchapro_custom_asesores';
let advisors = [];

function setupAdvisors() {
    const select = byId('bookingNotes');
    select.addEventListener('change', () => {
        if (select.value === '_add_new_') addAdvisor();
        else if (select.value === '_delete_') removeAdvisor();
    });
    byId('filterAsesor').addEventListener('change', () => calendar.refetchEvents());
}

async function fetchAdvisors() {
    advisors = await getCloudAdvisors() || getLocalAdvisors();
    fillAdvisorSelect(byId('bookingNotes').value);
    fillAdvisorFilter();
}

// Si la tabla está vacía o no se puede leer, se usa la lista de este equipo
async function getCloudAdvisors() {
    if (!isCloudMode()) return null;
    const { data, error } = await supabaseClient.from('personal_asesores').select('name').eq('is_active', true).order('name', { ascending: true });
    if (error) console.warn('No se pudo leer la lista de asesores, se usa la de este equipo:', error.message);
    return data && data.length ? data.map(({ name }) => name) : null;
}

function getLocalAdvisors() {
    try {
        return JSON.parse(localStorage.getItem(LOCAL_ADVISORS_KEY)) || ['Dird'];
    } catch (e) {
        return ['Dird'];
    }
}

const getOptionHTML = (value, label = value, attributes = '') =>
    `<option value="${escapeHTML(value)}" ${attributes}>${escapeHTML(label)}</option>`;

// Lista del formulario de reserva. Si el asesor elegido ya no está en la lista, se agrega al final.
function fillAdvisorSelect(selectedName) {
    const name = ['_add_new_', '_delete_'].includes(selectedName) ? '' : capitalizeName(selectedName);
    byId('bookingNotes').innerHTML = [
        getOptionHTML('', 'Seleccionar asesor...', 'disabled'),
        ...advisors.map(advisor => getOptionHTML(advisor)),
        getOptionHTML('_add_new_', '➕ Agregar nuevo asesor...', 'style="font-weight: 600; color: var(--primary);"'),
        getOptionHTML('_delete_', '➖ Eliminar asesor...', 'style="font-weight: 600; color: var(--danger);"'),
        name && !advisors.includes(name) ? getOptionHTML(name) : ''
    ].join('');
    byId('bookingNotes').value = name;
}

// Filtro del calendario: los de la lista y los que ya aparecen en las reservas
function fillAdvisorFilter() {
    const filter = byId('filterAsesor');
    const selected = filter.value;
    const names = new Set([...advisors, ...bookings.map(row => (row.asesor_registro || '').trim())]);
    ['', 'Sin Asesor'].forEach(name => names.delete(name));
    filter.innerHTML = [
        getOptionHTML('TODOS', 'Todos los asesores'),
        ...[...names].sort().map(name => getOptionHTML(name)),
        getOptionHTML('SIN_ASESOR', 'Sin Asesor')
    ].join('');
    filter.value = names.has(selected) || selected === 'SIN_ASESOR' ? selected : 'TODOS';
}

// ------------------------------------------
// Agregar y quitar asesores (con la contraseña de administrador)
// ------------------------------------------
function askAdminPassword(action) {
    const password = prompt(`Ingrese la contraseña de administrador para ${action}:`);
    if (password === ADMIN_PASSWORD) return true;
    if (password !== null) alert('Contraseña incorrecta o cancelado.');
    return false;
}

async function addAdvisor() {
    byId('bookingNotes').value = '';
    if (!askAdminPassword('registrar un nuevo asesor')) return;
    const name = capitalizeName(prompt('Ingrese el nombre completo del nuevo asesor:'));
    if (!name) return;
    if (!advisors.includes(name) && !await saveAdvisor(name, true)) return;
    byId('bookingNotes').value = name;
    addHistoryEntry('crear', `registró al nuevo asesor: ${name}`);
    alert(`El asesor "${name}" fue registrado correctamente.`);
}

async function removeAdvisor() {
    byId('bookingNotes').value = '';
    if (!askAdminPassword('eliminar un asesor')) return;
    if (!advisors.length) {
        alert('No hay asesores guardados para eliminar.');
        return;
    }
    const name = (prompt(`Asesores eliminables:\n[ ${advisors.join(', ')} ]\n\nEscriba el nombre exacto del asesor que desea eliminar:`) || '').trim();
    if (!name) return;
    if (!advisors.includes(name)) {
        alert(`El nombre "${name}" no coincide con ningún asesor de la lista.`);
        return;
    }
    if (!await saveAdvisor(name, false)) return;
    addHistoryEntry('eliminar', `eliminó al asesor: ${name}`);
    alert(`El asesor "${name}" fue eliminado correctamente.`);
}

// Activa o desactiva un asesor y actualiza las listas. Responde false si no se pudo guardar.
async function saveAdvisor(name, isActive) {
    let error = null;
    if (isCloudMode()) {
        const table = () => supabaseClient.from('personal_asesores');
        if (isActive) ({ error } = await table().insert([{ name, is_active: true }]));
        // Un asesor que ya existía se vuelve a activar
        if (!isActive || error) ({ error } = await table().update({ is_active: isActive }).eq('name', name));
        if (isNetworkError(error)) {
            alert('No se pudo guardar el cambio: no hay internet o la señal es muy débil.');
            return false;
        }
    }
    // Sin la nube, o si la base de datos no tiene la tabla, la lista es la de este equipo
    if (!isCloudMode() || error) {
        const others = getLocalAdvisors().filter(other => other !== name);
        localStorage.setItem(LOCAL_ADVISORS_KEY, JSON.stringify(isActive ? [...others, name] : others));
    }
    await fetchAdvisors();
    if (advisors.includes(name) === isActive) return true;
    alert(`No se pudo guardar el cambio: ${error ? error.message : 'intenta otra vez.'}`);
    return false;
}
