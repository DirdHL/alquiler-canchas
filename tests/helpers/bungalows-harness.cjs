const { openPage } = require('./pagina.cjs');
const { fakeSupabase } = require('./supabase-falso.cjs');

// createClient: Supabase que entrega supabase.createClient() al iniciar la página (initDatabase)
function bungalowsHarness({ storage = new Map(), innerWidth = 1200, createClient } = {}) {
    const h = openPage('bungalows.html', { storage, width: innerWidth, createClient });
    const api = h.run(`({
        get bookings() { return bookings; },
        setBookings(rows) { bookings = rows; },
        // Trabaja con esta base de datos y descarga las reservas
        useCloud(client) { dbMode = 'supabase'; supabaseClient = client; return cloudBookings.connect('prueba').then(showBookings); },
        get isTotalManuallyEdited() { return isTotalManuallyEdited; },
        get dbMode() { return dbMode; },
        get calendar() { return calendar; },
        initDatabase, refreshBookings,
        setupEventListeners, openBookingModal, openBookingEditModal, handleSaveBooking, handleDeleteBooking,
        getBookingDateError, getDailyIncomeShare, updateDashboardStats,
        consolidateBookingRows, getExtraHoursAmount, parseServiceNotes, getServiceIcons, toggleSidebar,
        copyReservationDetails, getScheduleHours, calculateBasePrice, computeBookingPricing
    })`);
    h.run('initCalendar()');
    api.setupEventListeners();
    return {
        ...h, api, change: h.type,
        // Abre la conexión guardada y espera a que respondan (o fallen) las descargas
        async connect() { api.initDatabase(); await h.settle(); },
        async submit() { await api.handleSaveBooking({ preventDefault() {} }); await h.settle(); },
        checkedBungalows: () => h.document.querySelectorAll('input[name="bungalowSelect"]:checked').map(input => Number(input.value))
    };
}

module.exports = { bungalowsHarness, fakeSupabase };
