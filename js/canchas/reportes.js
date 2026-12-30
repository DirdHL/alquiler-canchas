// =======================================================
// CANCHAS: ventana de estadísticas, clientes y tarifas
// =======================================================

const modalStatsAuth = document.getElementById('modalStatsAuth');
const statsPasswordInput = document.getElementById('statsPassword');
const statsAuthError = document.getElementById('statsAuthError');
const modalStats = document.getElementById('modalStats');
const ratesFormRow = document.getElementById('ratesFormRow');
const statsRatesFeedback = document.getElementById('statsRatesFeedback');

function setupStats() {
    document.getElementById('btnOpenStats').addEventListener('click', handleOpenStatsClick);
    document.getElementById('formStatsAuth').addEventListener('submit', handleStatsAuthSubmit);
    document.getElementById('btnCloseStatsAuth').addEventListener('click', () => {
        stopStatsCountdown();
        closeModal(modalStatsAuth);
    });
    document.getElementById('btnCloseStatsModal').addEventListener('click', () => closeModal(modalStats));
    document.getElementById('btnLockStats').addEventListener('click', handleLockStatsClick);
    document.getElementById('btnExportStatsExcel').addEventListener('click', exportAllDataToExcel);
    document.getElementById('formStatsRates').addEventListener('submit', handleStatsRatesSave);
    document.querySelectorAll('.stats-tabs .tab-btn').forEach(button => {
        button.addEventListener('click', () => showStatsTab(button.getAttribute('data-tab')));
    });
    document.getElementById('statsClientesSearch').addEventListener('input', event => {
        clientsFilter = event.target.value.trim().toLowerCase();
        renderClientsTable();
    });
}

// ------------------------------------------
// Acceso con contraseña
// ------------------------------------------
let statsCountdownInterval = null;

function stopStatsCountdown() {
    clearInterval(statsCountdownInterval);
    statsCountdownInterval = null;
}

function handleOpenStatsClick() {
    closeSidebar();
    if (localStorage.getItem('canchapro_stats_unlocked') === 'true') {
        openStatsDashboard();
        return;
    }
    stopStatsCountdown();
    statsPasswordInput.value = '';
    statsAuthError.style.display = 'none';
    openModal(modalStatsAuth);
    setTimeout(() => statsPasswordInput.focus(), 100);
}

function handleStatsAuthSubmit(e) {
    e.preventDefault();
    if (statsPasswordInput.value === ADMIN_PASSWORD) {
        stopStatsCountdown();
        localStorage.setItem('canchapro_stats_unlocked', 'true');
        closeModal(modalStatsAuth);
        openStatsDashboard();
        return;
    }
    statsPasswordInput.focus();
    if (statsCountdownInterval) return; // La cuenta regresiva ya empezó

    let seconds = 15;
    const showCountdown = () => {
        statsAuthError.textContent = `🚨 ¡ADVERTENCIA! Contraseña incorrecta. Su computadora explotará en ${seconds} segundos... Ingresa la contraseña correcta o sal de la ventana`;
    };
    showCountdown();
    statsAuthError.style.display = 'block';
    statsCountdownInterval = setInterval(() => {
        seconds--;
        if (seconds >= 0) {
            showCountdown();
            return;
        }
        stopStatsCountdown();
        statsAuthError.textContent = 'Naaa mentira xD';
    }, 1000);
}

function handleLockStatsClick() {
    localStorage.removeItem('canchapro_stats_unlocked');
    closeModal(modalStats);
}

function openStatsDashboard() {
    showStatsTab('tab-report');
    buildRatesForm();
    updateStatsDashboard();
    openModal(modalStats);
    loadExcelJS().catch(() => {}); // Se adelanta la descarga por si piden el Excel; si falla, se reintenta al pedirlo
}

function showStatsTab(tabId) {
    document.querySelectorAll('.stats-tabs .tab-btn').forEach(button => {
        button.classList.toggle('active', button.getAttribute('data-tab') === tabId);
    });
    document.querySelectorAll('#modalStats .tab-content').forEach(content => {
        content.classList.toggle('active', content.id === tabId);
        content.style.display = content.id === tabId ? 'block' : 'none';
    });
    if (tabId === 'tab-clientes') renderClientsTable();
}

// ------------------------------------------
// Tarifas: cada sede define las que se pueden cambiar en VENUE.rateSections
// ------------------------------------------
function buildRatesForm() {
    ratesFormRow.innerHTML = VENUE.rateSections.map(({ title, icon, color, note, fields }, index) => `
        ${title ? `<div style="grid-column: 1 / -1; ${index ? 'margin-top: 16px; ' : ''}margin-bottom: 8px;">
            <h4 style="margin: 0 0 4px 0; color: ${color}; display: flex; align-items: center; gap: 6px; font-size: 15px;">
                <i data-lucide="${icon}"></i> ${title}
            </h4>
            <p style="margin: 0; font-size: 12px; color: var(--text-muted);">${note}</p>
        </div>` : ''}
        ${Object.entries(fields).map(([name, label]) => `<div class="form-group">
            <label for="rate_${name}">${label} (S/.) *</label>
            <div class="input-wrapper">
                <i data-lucide="dollar-sign"></i>
                <input type="number" id="rate_${name}" required min="0" step="0.5" value="${getRate(name)}">
            </div>
        </div>`).join('')}`).join('');
    lucide.createIcons();
}

function handleStatsRatesSave(e) {
    e.preventDefault();
    const names = VENUE.rateSections.flatMap(({ fields }) => Object.keys(fields));
    const rates = names.map(name => ({ name, value: parseFloat(document.getElementById(`rate_${name}`).value) }));
    const isValid = rates.every(({ value }) => value >= 0);
    if (isValid) rates.forEach(({ name, value }) => localStorage.setItem(VENUE.rateKey(name), value));

    statsRatesFeedback.className = `settings-feedback ${isValid ? 'success' : 'error'}`;
    statsRatesFeedback.textContent = isValid
        ? '¡Tarifas guardadas y aplicadas con éxito! ✅'
        : 'Ingresa importes válidos, mayores o iguales a cero.';
    statsRatesFeedback.style.display = 'block';
    if (!isValid) return;

    updateStatsDashboard();
    updateCourtAvailabilityChecker();
    if (isModalOpen(modalBooking)) updateModalCalculatedTotal();
    setTimeout(() => { statsRatesFeedback.style.display = 'none'; }, 2000);
}

// ------------------------------------------
// Resumen de ingresos
// ------------------------------------------
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const STATS_NOTE_STYLE = 'font-size: 11px; color: var(--text-muted);';

// Reservas sin los bloqueos, con su día de trabajo y su ingreso ya calculados: así las cuentas se hacen una sola vez
let statsRecords = [];

function updateStatsDashboard() {
    statsRecords = allEvents.filter(booking => booking.sport !== 'Bloqueo').map(booking => ({
        booking,
        day: getBusinessDate(booking.date, booking.start_time),
        income: getEventIncome(booking)
    }));
    clientsData = null;

    const periods = getStatsPeriods();
    const periodRecords = periods.map(({ has }) => statsRecords.filter(({ day }) => has(day)));
    const summaries = periodRecords.map(summarizeRecords);
    periods.forEach(({ id, label, hadBefore }, index) => {
        const { count, income } = summaries[index].total;
        const previousIncome = statsRecords.filter(({ day }) => hadBefore(day)).reduce((sum, record) => sum + record.income.total, 0);
        document.getElementById(`statsIncome${id}`).textContent = `S/. ${income.toFixed(2)}`;
        document.getElementById(`statsCount${id}`).textContent = `${count} reservas (${label})`;
        document.getElementById(`statsCompare${id}`).innerHTML = renderCompareBadge(income, previousIncome);
    });
    renderMonthUsage(summaries[2].total);
    renderBreakdownTable(summaries);
    renderAdvisorsTable(summaries);
    renderChannelsTable(summaries);
    renderEquipmentTable(summaries);
    renderMonthRankings(periodRecords[2]);
    if (document.getElementById('tab-clientes').classList.contains('active')) renderClientsTable();
    lucide.createIcons();
}

// Hoy, esta semana (de lunes a domingo) y este mes, cada uno con su período anterior para comparar
function getStatsPeriods() {
    const today = getCurrentBusinessDate();
    const yesterday = addDays(today, -1);
    const monday = addDays(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7));
    const sunday = addDays(monday, 6);
    const previousMonday = addDays(monday, -7);
    const month = today.substring(0, 7);
    const previousMonth = addDays(`${month}-01`, -1).substring(0, 7);
    const dayLabel = date => `${Number(date.substring(8))} ${MONTHS_SHORT[Number(date.substring(5, 7)) - 1]}`;
    return [
        {
            id: 'Today', label: dayLabel(today),
            has: day => day === today, hadBefore: day => day === yesterday
        },
        {
            id: 'Week', label: `${dayLabel(monday)} al ${dayLabel(sunday)}`,
            has: day => day >= monday && day <= sunday, hadBefore: day => day >= previousMonday && day < monday
        },
        {
            id: 'Month', label: `${dayLabel(`${month}-01`)} al ${dayLabel(today)}`,
            has: day => day.startsWith(month), hadBefore: day => day.startsWith(previousMonth)
        }
    ];
}

function createTotal() {
    return { count: 0, hours: 0, income: 0 };
}

function addToTotal(total, income, hours = 0) {
    total.count++;
    total.hours += hours;
    total.income += income;
}

function summarizeRecords(records) {
    const summary = {
        total: createTotal(),
        courts: VENUE.courtGroups.map(createTotal),
        extras: createTotal(),
        yape: createTotal(),
        efectivo: createTotal(),
        advisors: new Map(),
        channels: new Map(),
        pelotas: 0,
        chalecos: 0
    };
    records.forEach(({ booking, income }) => {
        addToTotal(summary.total, income.total, income.durationHours);
        addToTotal(summary.extras, income.pelotaIncome + income.chalecoIncome);
        const group = VENUE.courtGroups.findIndex(({ has }) => has(booking.court));
        if (group >= 0) addToTotal(summary.courts[group], income.courtIncome, income.durationHours);
        Object.entries(getPayments(booking, income.total)).forEach(([type, amount]) => addToTotal(summary[type], amount));

        const advisor = (booking.notes || '').trim() || 'Sin Asesor';
        if (!summary.advisors.has(advisor)) summary.advisors.set(advisor, createTotal());
        addToTotal(summary.advisors.get(advisor), income.total);

        const channel = getChannel(booking.medio);
        summary.channels.set(channel, (summary.channels.get(channel) || 0) + 1);
        if (isYes(booking.pelota)) summary.pelotas++;
        if (isYes(booking.chaleco)) summary.chalecos++;
    });
    return summary;
}

// Montos de una reserva según cómo se pagó: { yape }, { efectivo } o los dos si el pago fue dividido
function getPayments(booking, total) {
    const type = getCleanPaymentType(booking.tipo_pago);
    if (type === 'Yape') return { yape: total };
    if (!type.startsWith('Dividido')) return { efectivo: total };
    const split = parseSplitPayment(type) || { efectivo: total / 2, yape: total / 2 };
    return Object.fromEntries(Object.entries(split).filter(([, amount]) => amount > 0));
}

function renderCompareBadge(current, previous) {
    if (previous === 0) {
        return current > 0
            ? `<span style="color: #34d399; font-weight: 500;">↑ +100% vs per. ant.</span>`
            : `<span style="color: var(--text-muted);">0% vs per. ant.</span>`;
    }
    const change = (current - previous) / previous * 100;
    if (change > 0) return `<span style="color: #34d399; font-weight: 500;">↑ +${change.toFixed(0)}% vs per. ant.</span>`;
    if (change < 0) return `<span style="color: #f87171; font-weight: 500;">↓ ${Math.abs(change).toFixed(0)}% vs per. ant.</span>`;
    return `<span style="color: var(--text-muted);">= 0% vs per. ant.</span>`;
}

// Qué parte de las horas disponibles del mes está alquilada y cuánto dura una reserva en promedio
function renderMonthUsage({ count, hours }) {
    const daysInMonth = getDaysInMonth(getCurrentBusinessDate());
    const { courts, hoursPerDay } = VENUE.capacity;
    document.getElementById('statsOcupacionMonth').textContent = `${(hours / (courts * hoursPerDay * daysInMonth) * 100).toFixed(1)}%`;
    document.getElementById('statsDurationMonth').textContent = `Duración prom: ${(count ? hours / count : 0).toFixed(1)} h`;
}

function renderBreakdownTable(summaries) {
    const renderRow = (title, note, getTotal, getDetail, color = 'var(--text-primary)') => `
            <tr>
                <td>
                    <strong style="color: ${color};">${title}</strong><br>
                    <span style="${STATS_NOTE_STYLE}">${note}</span>
                </td>
                ${summaries.map(getTotal).map(total => `<td style="text-align: right;">
                    <strong>S/. ${total.income.toFixed(2)}</strong>${getDetail ? `<br>
                    <span style="${STATS_NOTE_STYLE}">${getDetail(total)}</span>` : ''}
                </td>`).join('')}
            </tr>`;
    const countAndHours = total => `${total.count} res. / ${total.hours.toFixed(1)}h`;
    const count = total => `${total.count} res.`;

    document.getElementById('statsBreakdownTableBody').innerHTML = `
            ${VENUE.courtGroups.map((group, index) =>
                renderRow(group.name, 'Alquileres / Horas', summary => summary.courts[index], countAndHours)).join('')}
            ${renderRow('Extras (Pelota + Chaleco)', 'Servicios adicionales', summary => summary.extras)}
            <tr style="background: rgba(16, 185, 129, 0.08); font-weight: 600; border-top: 1px solid var(--primary);">
                <td>
                    <strong style="color: var(--primary);">Total General</strong><br>
                    <span style="font-size: 11px; color: var(--primary); opacity: 0.8;">Ventas Totales</span>
                </td>
                ${summaries.map(({ total }) => `<td style="text-align: right; color: #34d399;">
                    <strong>S/. ${total.income.toFixed(2)}</strong><br>
                    <span style="font-size: 11px; color: var(--text-secondary);">${count(total)}</span>
                </td>`).join('')}
            </tr>
            <tr style="border-top: 2px solid var(--border-color); background: rgba(255, 255, 255, 0.01);">
                <td colspan="4" style="padding: 8px 16px; font-weight: 600; color: var(--text-secondary); font-size: 12px; text-transform: uppercase;">
                    Resumen por Tipo de Pago
                </td>
            </tr>
            ${renderRow('Yape', 'Pagos digitales', summary => summary.yape, count, '#60a5fa')}
            ${renderRow('Efectivo', 'Dinero físico', summary => summary.efectivo, count, '#fbbf24')}
        `;
}

function renderAdvisorsTable(summaries) {
    const names = [...new Set(summaries.flatMap(({ advisors }) => [...advisors.keys()]))];
    const advisors = names.map(name => ({ name, totals: summaries.map(summary => summary.advisors.get(name) || createTotal()) }));
    advisors.sort(({ totals: [, weekA, monthA] }, { totals: [, weekB, monthB] }) =>
        monthB.income - monthA.income || monthB.count - monthA.count || weekB.income - weekA.income);

    const topIncome = Math.max(...advisors.map(({ totals }) => totals[2].income), 1);
    document.getElementById('statsAsesoresTableBody').innerHTML = advisors.map(({ name, totals }) => `
                    <tr>
                        <td style="padding: 12px 16px;">
                            <span style="${name === 'Sin Asesor' ? 'color: var(--text-muted); font-style: italic;' : 'color: var(--text-primary); font-weight: 500;'}">${escapeHTML(name)}</span><br>
                            ${renderSmallBar(totals[2].income / topIncome * 100, 'var(--primary)')}
                        </td>
                        ${totals.map(({ count, income }) => `<td style="padding: 12px 16px; text-align: right;">
                            <strong>S/. ${income.toFixed(2)}</strong><br>
                            <span style="${STATS_NOTE_STYLE}">${count === 1 ? '1 cancha' : `${count} canchas`}</span>
                        </td>`).join('')}
                    </tr>
                `).join('') || `
                <tr>
                    <td colspan="4" style="text-align: center; padding: 24px; color: var(--text-muted);">
                        No hay reservas registradas con asesores en este período.
                    </td>
                </tr>
            `;
}

function renderSmallBar(percent, color) {
    return `<div style="width: 80px; background: rgba(255,255,255,0.05); height: 4px; border-radius: 2px; margin-top: 4px; overflow: hidden;">
                                <div style="width: ${percent.toFixed(0)}%; background: ${color}; height: 100%; border-radius: 2px;"></div>
                            </div>`;
}

// ------------------------------------------
// Uso y canales
// ------------------------------------------
const CHANNEL_COLORS = {
    'Msg masivo': '#25d366',
    'Facebook': '#1877f2',
    'Instagram': '#e1306c',
    'TikTok': '#00f2fe',
    'Cliente frecuente': '#f59e0b',
    'Recomendación': '#a78bfa',
    'Otros': 'var(--text-primary)'
};

function getChannel(medio) {
    const text = (medio || '').trim().toLowerCase();
    if (['whatsapp', 'masivo', 'wsp'].some(word => text.includes(word))) return 'Msg masivo';
    if (text.includes('facebook')) return 'Facebook';
    if (text.includes('instagram')) return 'Instagram';
    if (text.includes('tiktok')) return 'TikTok';
    if (text.includes('cliente frecuente')) return 'Cliente frecuente';
    if (text.includes('recomendación') || text.includes('recomendacion')) return 'Recomendación';
    return 'Otros';
}

function renderChannelsTable(summaries) {
    const getPercent = (count, { total }) => total.count ? count / total.count * 100 : 0;
    document.getElementById('statsMediosTableBody').innerHTML = Object.entries(CHANNEL_COLORS).map(([channel, color]) => {
        const counts = summaries.map(({ channels }) => channels.get(channel) || 0);
        return `
                    <tr style="border-bottom: 1px solid var(--border-color);">
                        <td style="padding: 10px 4px;">
                            <strong style="color: ${color};">${channel}</strong><br>
                            ${renderSmallBar(getPercent(counts[2], summaries[2]), color)}
                        </td>
                        ${counts.map((count, index) => `<td style="padding: 10px 4px; text-align: right;">
                            <strong>${count}</strong> <span style="${STATS_NOTE_STYLE}">(${getPercent(count, summaries[index]).toFixed(0)}%)</span>
                        </td>`).join('')}
                    </tr>
                `;
    }).join('');
}

function renderEquipmentTable(summaries) {
    const renderRow = (title, color, field) => `
                <tr style="border-bottom: 1px solid var(--border-color);">
                    <td style="padding: 10px 4px;"><strong style="color: ${color};">${title}</strong></td>
                    ${summaries.map(summary => `<td style="padding: 10px 4px; text-align: right;"><strong>${summary[field]}</strong></td>`).join('')}
                </tr>`;
    document.getElementById('statsEquipamientoTableBody').innerHTML =
        renderRow('⚽ Pelotas', '#60a5fa', 'pelotas') + renderRow('🎽 Chalecos', '#fca5a5', 'chalecos');
}

// Horas más pedidas, clientes que más alquilan y días con más reservas en el mes
function renderMonthRankings(records) {
    const hours = new Map();
    const clients = new Map();
    const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'].map(name => ({ name, count: 0, income: 0 }));
    records.forEach(({ booking, day, income }) => {
        const hour = formatTimeHHMM(booking.start_time);
        if (hour) hours.set(hour, (hours.get(hour) || 0) + 1);

        const name = (booking.name || '').trim();
        if (name) {
            const key = name.toLowerCase();
            if (!clients.has(key)) clients.set(key, { name, dni: (booking.dni || '').trim(), count: 0 });
            clients.get(key).count++;
        }
        addToTotal(weekdays[new Date(`${day}T12:00:00`).getDay()], income.total);
    });
    const countLabel = count => count === 1 ? '1 reserva' : `${count} reservas`;
    const emptyItem = `<li style="color: var(--text-muted);">No hay reservas en este mes.</li>`;

    document.getElementById('statsHorasPicoList').innerHTML = [...hours].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([hour, count], index) => `
                        <li>
                            <span style="font-weight: 600; color: var(--primary);">${index + 1}. Hora: ${hour}</span>
                            <span style="color: var(--text-secondary);"> - ${countLabel(count)}</span>
                        </li>
                    `).join('') || emptyItem;

    document.getElementById('statsClientesVipList').innerHTML = [...clients.values()].sort((a, b) => b.count - a.count).slice(0, 5).map(({ name, dni, count }, index) => `
                        <li>
                            <span style="font-weight: 600; color: var(--primary);">${index + 1}. ${escapeHTML(name)}</span>
                            <span style="${STATS_NOTE_STYLE}">${dni && ` (DNI: ${escapeHTML(dni)})`}</span>
                            <span style="color: var(--text-secondary);"> - ${countLabel(count)}</span>
                        </li>
                    `).join('') || emptyItem;

    const busyDays = weekdays.filter(({ count }) => count).sort((a, b) => b.count - a.count || b.income - a.income);
    document.getElementById('statsDiasDemandaContainer').innerHTML = busyDays.map(({ name, count, income }, index) => `
                    <div style="margin-bottom: 6px;">
                        <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 2px;">
                            <span style="font-weight: 600; color: var(--text-primary);">${index + 1}. ${name}</span>
                            <span style="color: var(--text-secondary); font-size: 11px;">${countLabel(count)} - S/. ${income.toFixed(0)}</span>
                        </div>
                        <div style="width: 100%; background: rgba(255,255,255,0.05); height: 6px; border-radius: 3px; overflow: hidden;">
                            <div style="width: ${(count / busyDays[0].count * 100).toFixed(0)}%; background: linear-gradient(90deg, var(--primary), #3b82f6); height: 100%; border-radius: 3px;"></div>
                        </div>
                    </div>
                `).join('') || '<div style="color: var(--text-muted); font-size: 13px;">No hay reservas este mes.</div>';
}

// ------------------------------------------
// Clientes: la lista se arma al abrir su pestaña y el historial de cada uno, al tocarlo
// ------------------------------------------
let clientsData = null;
let clientsFilter = '';
let shownClients = [];

// Junta las reservas de cada cliente por su DNI o, si no tiene, por su nombre
function getClients() {
    const clients = new Map();
    statsRecords.forEach(record => {
        const name = (record.booking.name || '').trim();
        const dni = (record.booking.dni || '').trim();
        if (!name) return;
        const hasDni = dni.length >= 6 && !/^0+$/.test(dni);
        const key = hasDni ? `dni:${dni}` : `name:${name.toLowerCase()}`;
        if (!clients.has(key)) clients.set(key, { name, dni: hasDni ? dni : '', names: new Set(), spend: 0, records: [] });
        const client = clients.get(key);
        client.names.add(name);
        if (name.length > client.name.length) client.name = name; // El nombre más completo
        client.spend += record.income.total;
        client.records.push(record);
    });
    return [...clients.values()].sort((a, b) => b.records.length - a.records.length || b.spend - a.spend);
}

function renderClientsTable() {
    if (!clientsData) clientsData = getClients();
    shownClients = clientsData.filter(({ name, dni }) => name.toLowerCase().includes(clientsFilter) || dni.includes(clientsFilter));
    document.getElementById('statsClientesTableBody').innerHTML = shownClients.map((client, index) => `
            <tr style="border-bottom: 1px solid var(--border-color); cursor: pointer;" onclick="toggleClientDetails(this, ${index})">
                <td style="padding: 12px 16px;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <i data-lucide="user" style="width: 16px; height: 16px; color: var(--primary);"></i>
                        <div>
                            <strong style="color: var(--text-primary);">${escapeHTML(client.name)}</strong>
                            ${client.names.size > 1 ? `<br><span style="${STATS_NOTE_STYLE} font-style: italic;">(Nombres usados: ${[...client.names].map(escapeHTML).join(', ')})</span>` : ''}
                        </div>
                    </div>
                </td>
                <td style="padding: 12px 16px; color: var(--text-secondary);">${escapeHTML(client.dni) || '<span style="color: var(--text-muted); font-style: italic;">Sin DNI</span>'}</td>
                <td style="padding: 12px 16px; text-align: right; font-weight: 600; color: var(--primary);">${client.records.length}</td>
                <td style="padding: 12px 16px; text-align: right; font-weight: 600; color: #34d399;">S/. ${client.spend.toFixed(2)}</td>
                <td style="padding: 12px 16px; text-align: center;">
                    <button class="btn btn-secondary btn-sm" style="padding: 4px 8px; font-size: 11px; gap: 4px; display: inline-flex; align-items: center;">
                        <i data-lucide="history" style="width: 12px; height: 12px;"></i> Historial
                    </button>
                </td>
            </tr>
        `).join('') || `
            <tr>
                <td colspan="5" style="text-align: center; padding: 24px; color: var(--text-muted);">
                    No se encontraron clientes que coincidan con la búsqueda.
                </td>
            </tr>
        `;
    lucide.createIcons();
}

function toggleClientDetails(row, index) {
    const next = row.nextElementSibling;
    if (next && next.classList.contains('client-detail-row')) {
        next.remove();
        return;
    }
    row.insertAdjacentHTML('afterend', renderClientDetails(shownClients[index]));
    lucide.createIcons();
}

function renderClientDetails({ records }) {
    const courts = new Map();
    records.forEach(({ booking }) => courts.set(booking.court, (courts.get(booking.court) || 0) + 1));
    const lastRecords = [...records]
        .sort((a, b) => b.booking.date.localeCompare(a.booking.date) || b.booking.start_time.localeCompare(a.booking.start_time))
        .slice(0, 10);
    return `
            <tr class="client-detail-row" style="background: rgba(255, 255, 255, 0.01);">
                <td colspan="5" style="padding: 16px; border-bottom: 1px solid var(--border-color);">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; font-size: 13px;">
                        <div>
                            <h5 style="margin: 0 0 8px 0; color: var(--primary); font-size: 14px; display: flex; align-items: center; gap: 6px;">
                                <i data-lucide="layout-grid" style="width: 14px; height: 14px;"></i> Preferencia de Canchas
                            </h5>
                            <ul style="padding-left: 20px; margin: 0; line-height: 1.6; color: var(--text-secondary);">
                                ${[...courts].map(([court, count]) => `<li><strong>${court}:</strong> ${count} ${count === 1 ? 'alquiler' : 'alquileres'}</li>`).join('')}
                            </ul>
                        </div>
                        <div style="grid-column: span 2;">
                            <h5 style="margin: 0 0 8px 0; color: var(--primary); font-size: 14px; display: flex; align-items: center; gap: 6px;">
                                <i data-lucide="history" style="width: 14px; height: 14px;"></i> Historial de Alquileres (Últimas 10)
                            </h5>
                            <div style="max-height: 180px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.05); border-radius: var(--radius-sm);">
                                <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
                                    <thead>
                                        <tr style="border-bottom: 1px solid var(--border-color); background: rgba(255,255,255,0.02); color: var(--text-secondary);">
                                            <th style="padding: 6px 8px; text-align: left;">Fecha</th>
                                            <th style="padding: 6px 8px; text-align: left;">Horario</th>
                                            <th style="padding: 6px 8px; text-align: left;">Cancha</th>
                                            <th style="padding: 6px 8px; text-align: right;">Monto</th>
                                            <th style="padding: 6px 8px; text-align: center;">Pago</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${lastRecords.map(({ booking, income }) => `
                <tr style="border-bottom: 1px dashed rgba(255,255,255,0.05);">
                    <td style="padding: 6px 8px; text-align: left;">${formatDateDDMMYYYY(booking.date)}</td>
                    <td style="padding: 6px 8px; text-align: left;">${formatTimeHHMM(booking.start_time)} - ${formatTimeHHMM(booking.end_time)}</td>
                    <td style="padding: 6px 8px; text-align: left; color: var(--text-primary); font-weight: 500;">${booking.court}</td>
                    <td style="padding: 6px 8px; text-align: right; color: #34d399; font-weight: 600;">S/. ${income.total.toFixed(2)}</td>
                    <td style="padding: 6px 8px; text-align: center; color: var(--text-muted); font-size: 10px;">${escapeHTML(getCleanPaymentType(booking.tipo_pago))}</td>
                </tr>
            `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </td>
            </tr>
        `;
}
