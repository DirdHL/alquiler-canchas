// =======================================================
// Utilidades que usan todas las páginas de reservas y la de asistencia.
// Se carga antes que el archivo de cada página.
// =======================================================

const ADMIN_PASSWORD = 'Reservasupabase';

const byId = id => document.getElementById(id);

// Conecta botones con lo que hacen: { idDelBoton: función }
function onClick(actions) {
    Object.entries(actions).forEach(([id, action]) => byId(id).addEventListener('click', action));
}

// Escribe textos en la página: { id: texto }
function setTexts(texts) {
    Object.entries(texts).forEach(([id, text]) => { byId(id).textContent = text; });
}

// ------------------------------------------
// Fechas, nombres y textos
// ------------------------------------------

// Fecha local como AAAA-MM-DD
function getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function addDays(dateStr, days) {
    const date = new Date(`${dateStr}T12:00:00`);
    date.setDate(date.getDate() + days);
    return getLocalDateString(date);
}

function getMonday(dateStr) {
    return addDays(dateStr, -((new Date(`${dateStr}T12:00:00`).getDay() + 6) % 7));
}

function getDaysInMonth(dateStr) {
    const [year, month] = dateStr.split('-').map(Number);
    return new Date(year, month, 0).getDate();
}

// Título de los movimientos de un día en el historial: "Hoy", "Ayer" o "Lunes, 8 de junio"
function getDayGroupLabel(dateStr) {
    const date = new Date(dateStr);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (getLocalDateString(date) === getLocalDateString(new Date())) return 'Hoy';
    if (getLocalDateString(date) === getLocalDateString(yesterday)) return 'Ayer';
    const label = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    return label.charAt(0).toUpperCase() + label.slice(1);
}

// "juan  PÉREZ" → "Juan Pérez"
function capitalizeName(name) {
    return String(name || '').trim().toLowerCase().split(/\s+/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

// En un campo donde solo van números (evento 'input')
function keepDigits(event) {
    event.target.value = event.target.value.replace(/\D/g, '');
}

// Los textos que escriben las personas se pasan por aquí antes de ponerlos en la página
function escapeHTML(text) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' };
    return String(text ?? '').replace(/[&<>'"]/g, character => entities[character]);
}

// ------------------------------------------
// Listas y montos
// ------------------------------------------
const toNumber = value => parseFloat(value) || 0;
const readNumber = id => toNumber(byId(id).value); // El número escrito en un campo
const sumBy = (rows, getAmount) => rows.reduce((sum, row) => sum + getAmount(row), 0);
const formatMoney = amount => `S/. ${amount.toFixed(2)}`;

// Agrupa las filas por lo que devuelve getKey. Devuelve un Map: nombre del grupo → filas
function groupBy(rows, getKey) {
    const groups = new Map();
    rows.forEach(row => {
        const key = getKey(row);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    });
    return groups;
}

// ------------------------------------------
// Ventanas (modales). Se indica la ventana o su id.
// ------------------------------------------
function getModal(modal) {
    return typeof modal === 'string' ? document.getElementById(modal) : modal;
}

function openModal(modal) {
    getModal(modal).classList.add('active');
    updateBodyScroll();
}

function closeModal(modal) {
    getModal(modal).classList.remove('active');
    updateBodyScroll();
}

function isModalOpen(modal) {
    return getModal(modal).classList.contains('active');
}

// Con una ventana o el menú abiertos, la página de atrás no se desplaza
function updateBodyScroll() {
    const isCovered = document.querySelectorAll('.modal-backdrop.active').length > 0 ||
        Boolean(document.getElementById('sidebar')?.classList.contains('open')); // La página de asistencia no tiene menú
    [document.body, document.documentElement].forEach(element => element.classList.toggle('no-scroll', isCovered));
}

// ------------------------------------------
// Menú lateral: en celular se abre encima de la página; en computadora se contrae a un lado
// ------------------------------------------
function setSidebarOpen(isOpen) {
    if (window.innerWidth <= 1024) {
        document.getElementById('sidebar').classList.toggle('open', isOpen);
        document.getElementById('sidebarBackdrop').classList.toggle('active', isOpen);
        updateBodyScroll();
    } else {
        document.querySelector('.app-container').classList.toggle('sidebar-collapsed', !isOpen);
        localStorage.setItem('canchapro_sidebar_collapsed', String(!isOpen));
    }
}

function toggleSidebar() {
    const isOpen = window.innerWidth <= 1024
        ? document.getElementById('sidebar').classList.contains('open')
        : !document.querySelector('.app-container').classList.contains('sidebar-collapsed');
    setSidebarOpen(!isOpen);
}

function closeSidebar() {
    setSidebarOpen(false);
}

function setupSidebar() {
    onClick({ btnToggleSidebar: toggleSidebar, btnCloseSidebar: closeSidebar, sidebarBackdrop: closeSidebar, btnOpenHistory: closeSidebar });
}

// En computadora se abre como quedó la última vez (contraído, si es la primera)
function initSidebarState() {
    if (window.innerWidth <= 1024) return;
    const isCollapsed = localStorage.getItem('canchapro_sidebar_collapsed') !== 'false';
    document.querySelector('.app-container').classList.toggle('sidebar-collapsed', isCollapsed);
}

// ------------------------------------------
// Operador: su nombre sale en las reservas y en el historial
// ------------------------------------------
function getOperatorName() {
    return localStorage.getItem('canchapro_user_name') || 'Invitado';
}

function setupOperator() {
    byId('displayUserName').textContent = getOperatorName();
    byId('btnEditUser').addEventListener('click', openOperatorModal);
    byId('formUserOnboarding').addEventListener('submit', handleSaveOperatorName);
}

function openOperatorModal() {
    byId('onboardingName').value = localStorage.getItem('canchapro_user_name') || '';
    openModal('modalUserOnboarding');
}

async function handleSaveOperatorName(e) {
    e.preventDefault();
    const newName = capitalizeName(byId('onboardingName').value);
    if (!newName) return;

    // El nombre se guarda antes de anotar el cambio, para que el historial ya salga con el nuevo
    const oldName = localStorage.getItem('canchapro_user_name');
    localStorage.setItem('canchapro_user_name', newName);
    byId('displayUserName').textContent = newName;
    closeModal('modalUserOnboarding');

    if (!oldName) await addHistoryEntry('crear', 'ingresó al sistema');
    else if (oldName !== newName) await addHistoryEntry('editar', `cambió su nombre (antes: ${oldName})`);
}
