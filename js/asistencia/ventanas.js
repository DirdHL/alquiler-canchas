// =======================================================
// ASISTENCIA: ventanas
// =======================================================

// ------------------------------------------
// Ventana para confirmar una acción
// ------------------------------------------
let confirmedAction = null;

function openConfirmModal({ title, text, action }) {
    setTexts({ confirmModalTitle: title, confirmModalText: text });
    confirmedAction = action;
    openModal('modalConfirmAction');
}

function setupConfirmModal() {
    onClick({
        btnCancelConfirm: () => {
            confirmedAction = null;
            closeModal('modalConfirmAction');
        },
        btnExecuteConfirm: async () => {
            const action = confirmedAction;
            confirmedAction = null; // Un segundo toque no la repite
            if (action) await action();
            closeModal('modalConfirmAction');
        }
    });
}

// ------------------------------------------
// Uso con teclado: Escape cierra la ventana, Tab no sale de ella y al cerrarla se vuelve a donde se estaba
// ------------------------------------------
function setupAccessibleModals() {
    const modals = Array.from(document.querySelectorAll('.modal-backdrop'));
    const openModals = [];
    const returnFocus = new WeakMap();
    const topModal = () => openModals[openModals.length - 1];

    const focusableElements = modal => Array.from(modal.querySelectorAll(
        'a[href], button, input, select, textarea, [tabindex]'
    )).filter(element =>
        !element.disabled && element.type !== 'hidden' && element.tabIndex >= 0 &&
        !element.closest('[inert]') && element.getClientRects().length > 0
    );

    function focusModal(modal) {
        const elements = focusableElements(modal);
        const target = elements.find(element => element.matches('input, select, textarea')) ||
            elements[0] || modal.querySelector('.modal-card');
        if (target) target.focus();
    }

    function syncModal(modal) {
        const isOpen = modal.classList.contains('active');
        const openIndex = openModals.indexOf(modal);
        if (isOpen) {
            modal.inert = false;
            modal.setAttribute('aria-hidden', 'false');
            if (openIndex === -1) {
                returnFocus.set(modal, document.activeElement);
                openModals.push(modal);
                focusModal(modal);
            }
            return;
        }

        if (openIndex !== -1) openModals.splice(openIndex, 1);
        if (modal.contains(document.activeElement)) {
            const opener = returnFocus.get(modal);
            if (topModal()) focusModal(topModal());
            else if (opener && opener.isConnected) opener.focus();
            if (modal.contains(document.activeElement)) document.activeElement.blur();
        }
        modal.inert = true;
        modal.setAttribute('aria-hidden', 'true');
    }

    modals.forEach(modal => {
        syncModal(modal);
        new MutationObserver(() => syncModal(modal)).observe(modal, {
            attributes: true, attributeFilter: ['class']
        });
    });

    document.addEventListener('keydown', event => {
        const modal = topModal();
        if (!modal) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            const closeButton = modal.querySelector('.btn-close, #btnCancelConfirm');
            if (closeButton) closeButton.click();
            else closeModal(modal.id);
            return;
        }
        if (event.key !== 'Tab') return;
        const elements = focusableElements(modal);
        if (!elements.length) {
            event.preventDefault();
            focusModal(modal);
            return;
        }
        const active = document.activeElement;
        if (event.shiftKey && (active === elements[0] || !elements.includes(active))) {
            event.preventDefault();
            elements[elements.length - 1].focus();
        } else if (!event.shiftKey && (active === elements[elements.length - 1] || !elements.includes(active))) {
            event.preventDefault();
            elements[0].focus();
        }
    });

    document.addEventListener('focusin', event => {
        const modal = topModal();
        if (modal && !modal.contains(event.target)) focusModal(modal);
    });
}
