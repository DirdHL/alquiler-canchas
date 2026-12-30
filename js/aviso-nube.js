// ----------------------------------------------------
// Aviso grande cuando este equipo guarda SIN conexión a la nube o cuando no se pudo actualizar el calendario.
// Cada módulo trabaja en modo local (dbMode = 'local': guarda solo en este navegador) cuando no tiene
// el link y la clave de Supabase, o cuando no pudo cargar la conexión al abrir la página (p. ej. con
// señal débil). Antes eso solo se veía en el menú lateral, que en el celular está escondido detrás de
// "Menú". Este aviso solo lee el estado del módulo: no cambia cómo ni dónde se guarda nada.
// ----------------------------------------------------
(function () {
    const CHECK_EVERY_MS = 2000;
    // Con link y clave guardados, el módulo pasa a la nube apenas abre la página. Si sigue en modo local
    // pasado este tiempo, algo falló al cargar (internet, librería de Supabase) y hay que recargar.
    const LOAD_FAILURE_AFTER_MS = 8000;

    const MESSAGES = {
        'no-credentials': {
            title: 'Sin conexión a la nube',
            detail: 'Lo que guardes se queda solo en este celular y las demás no lo verán.',
            button: 'Conectar'
        },
        'load-failed': {
            title: 'No se pudo conectar a la nube',
            detail: 'Recarga la página antes de guardar. Si guardas así, se queda solo en este celular.',
            button: 'Recargar página'
        },
        'nothing-loaded': {
            title: 'Sin señal',
            detail: 'No se pudieron traer las reservas: el calendario se ve vacío, pero puede haber horarios ocupados. Se vuelve a intentar solo.',
            button: 'Reintentar'
        },
        'outdated': {
            title: 'Sin señal',
            detail: 'Lo que ves puede no estar al día: no se pudieron traer las últimas reservas. Se vuelve a intentar solo.',
            button: 'Reintentar'
        }
    };

    const STYLES = `
.aviso-nube { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px; padding: 14px 16px;
    border: 2px solid #fca5a5; border-radius: 12px; background: #b91c1c; color: #fff;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.35); line-height: 1.35; }
.aviso-nube[hidden] { display: none; }
.aviso-nube-suelto { margin: 16px; }
.aviso-nube-icono { font-size: 26px; line-height: 1; }
.aviso-nube-texto { flex: 1 1 220px; display: flex; flex-direction: column; gap: 2px; font-size: 14px; }
.aviso-nube-texto strong { font-size: 17px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; }
.aviso-nube-boton { flex: 0 0 auto; padding: 10px 18px; border: 0; border-radius: 8px; background: #fff;
    color: #b91c1c; font: inherit; font-weight: 700; cursor: pointer; }
@media (max-width: 600px) { .aviso-nube-boton { width: 100%; } }
`;

    let banner = null;
    let shownState = null;
    let localSince = null;

    function currentDbMode() {
        try {
            // dbMode lo declara cada módulo (canchas/base.js, bungalows.js, asistencia.js...) con let a nivel global
            return typeof dbMode === 'string' ? dbMode : null;
        } catch (e) {
            return null;
        }
    }

    // Aviso que corresponde si la última descarga de reservas falló (cloudBookings lo crean las páginas de reservas)
    function getDownloadState() {
        try {
            if (typeof cloudBookings === 'undefined' || !cloudBookings.failed) return null;
            return cloudBookings.rows ? 'outdated' : 'nothing-loaded';
        } catch (e) {
            return null;
        }
    }

    function hasSavedCredentials() {
        try {
            // El Polideportivo guarda su link y su clave aparte (VENUE.cloudSuffix)
            const suffix = typeof VENUE === 'undefined' ? '' : VENUE.cloudSuffix;
            return Boolean(localStorage.getItem(`canchapro_supabase_url${suffix}`) && localStorage.getItem(`canchapro_supabase_key${suffix}`));
        } catch (e) {
            return false;
        }
    }

    // Bungalows ya tiene su propio aviso de conexión (#connectionAlert): si está a la vista, no se repite.
    // Si el módulo no llegó a arrancar (p. ej. no cargó una librería), ese aviso queda oculto y sale este.
    function pageShowsOwnAlert() {
        const own = document.getElementById('connectionAlert');
        return Boolean(own && own.style.display && own.style.display !== 'none');
    }

    function handleButton() {
        if (shownState === 'load-failed') {
            window.location.reload();
            return;
        }
        if (shownState === 'outdated' || shownState === 'nothing-loaded') {
            refreshBookings();
            return;
        }
        // Abre la misma ventana de "link y contraseña" que el botón del menú lateral
        const settingsButton = document.getElementById('btnOpenSettings') || document.getElementById('btnOpenDbSettings');
        if (settingsButton) settingsButton.click();
    }

    function createBanner() {
        const style = document.createElement('style');
        style.textContent = STYLES;
        document.head.appendChild(style);

        const box = document.createElement('div');
        box.className = 'aviso-nube';
        box.setAttribute('role', 'alert');
        const icon = document.createElement('span');
        icon.className = 'aviso-nube-icono';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = '⚠️';
        const text = document.createElement('span');
        text.className = 'aviso-nube-texto';
        const title = document.createElement('strong');
        const detail = document.createElement('span');
        text.append(title, detail);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'aviso-nube-boton';
        button.addEventListener('click', handleButton);
        box.append(icon, text, button);

        // Arriba del título de la página, dentro del contenido: no tapa el menú ni las ventanas
        const header = document.querySelector('.app-header');
        if (header && header.parentNode) {
            header.parentNode.insertBefore(box, header);
            if (!header.parentNode.classList.contains('main-content')) box.classList.add('aviso-nube-suelto');
        } else {
            box.classList.add('aviso-nube-suelto');
            document.body.insertBefore(box, document.body.firstChild);
        }
        return { box, title, detail, button };
    }

    function show(state) {
        if (state === shownState) return;
        shownState = state;
        if (!state) {
            if (banner) banner.box.hidden = true;
            return;
        }
        if (!banner) banner = createBanner();
        const message = MESSAGES[state];
        banner.title.textContent = message.title;
        banner.detail.textContent = message.detail;
        banner.button.textContent = message.button;
        banner.box.hidden = false;
    }

    function check() {
        if (pageShowsOwnAlert() || currentDbMode() !== 'local') {
            localSince = null;
            show(pageShowsOwnAlert() ? null : getDownloadState());
            return;
        }
        if (localSince === null) localSince = Date.now();
        if (!hasSavedCredentials()) show('no-credentials');
        else show(Date.now() - localSince >= LOAD_FAILURE_AFTER_MS ? 'load-failed' : null);
    }

    function start() {
        check();
        setInterval(check, CHECK_EVERY_MS);
        window.addEventListener('storage', check);
        window.addEventListener('pageshow', check);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
