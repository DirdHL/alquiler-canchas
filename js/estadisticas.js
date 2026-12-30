// =======================================================
// ESTADÍSTICAS: la ventana de Carritos, Locales y Bungalows (las canchas tienen la suya en canchas/reportes.js)
// =======================================================

// loadStats: llena la ventana y la abre. Se pide la contraseña de administrador una sola vez en cada equipo.
function setupStatsWindow(loadStats) {
    const openStats = () => {
        loadStats();
        loadExcelJS().catch(() => {}); // Se adelanta la descarga por si piden el Excel; si falla, se reintenta al pedirlo
    };
    onClick({
        btnOpenStats: () => {
            if (localStorage.getItem('canchapro_stats_unlocked') === 'true') {
                openStats();
                return;
            }
            byId('statsPassword').value = '';
            byId('statsAuthError').style.display = 'none';
            openModal('modalStatsAuth');
        },
        btnCloseStatsAuth: () => closeModal('modalStatsAuth'),
        btnCloseStatsModal: () => closeModal('modalStats'),
        btnExportStatsExcel: exportAllDataToExcel
    });
    byId('formStatsAuth').addEventListener('submit', event => {
        event.preventDefault();
        if (byId('statsPassword').value !== ADMIN_PASSWORD) {
            byId('statsAuthError').textContent = '❌ Contraseña incorrecta. Solicítela al administrador.';
            byId('statsAuthError').style.display = 'block';
            return;
        }
        localStorage.setItem('canchapro_stats_unlocked', 'true');
        closeModal('modalStatsAuth');
        openStats();
    });
    getStatsTabs().forEach(tab => tab.addEventListener('click', () => showStatsTab(tab)));
}

const getStatsTabs = () => document.querySelectorAll('#modalStats .tab-btn');

function showStatsTab(selected) {
    getStatsTabs().forEach(tab => tab.classList.toggle('active', tab === selected));
    document.querySelectorAll('#modalStats .tab-content').forEach(content => {
        const isShown = content.id === selected.getAttribute('data-tab');
        content.classList.toggle('active', isShown);
        content.style.display = isShown ? 'block' : 'none';
    });
}

// Barras de ocupación. bars: [{ name, days, text }], donde days son los días ocupados de los totalDays del período
function renderOccupancyBars(bars, totalDays, color = 'var(--primary)') {
    byId('ocupacionContainer').innerHTML = bars.map(({ name, days, text }) => {
        const percent = Math.min(100, Math.round(days / totalDays * 100));
        return `
            <div>
                <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px;">
                    <span style="font-weight: 500;">${escapeHTML(name)}</span>
                    <span style="color: var(--text-secondary);">${text} (${percent}%)</span>
                </div>
                <div style="background: rgba(255, 255, 255, 0.05); height: 8px; border-radius: 4px; overflow: hidden;">
                    <div style="background: ${color}; width: ${percent}%; height: 100%; border-radius: 4px; transition: width 0.3s ease;"></div>
                </div>
            </div>
        `;
    }).join('');
}

// Filas de una tabla. cells: [contenido, estilo extra] de cada celda
function renderStatsRows(tableId, rows, emptyMessage = '') {
    const table = byId(tableId);
    table.querySelector('tbody').innerHTML = rows.map(cells => `
        <tr style="border-bottom: 1px solid var(--border-color);">
            ${cells.map(([content, style = '']) => `<td style="padding: 12px 16px; ${style}">${escapeHTML(content)}</td>`).join('')}
        </tr>
    `).join('') || `<tr><td colspan="${table.querySelectorAll('th').length}" style="padding: 16px; text-align: center; color: var(--text-muted);">${emptyMessage}</td></tr>`;
}
