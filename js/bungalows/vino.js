// =======================================================
// BUNGALOWS: inventario de vino
// Está en la tabla "inventario" de Supabase, para todas las asesoras. Si no existe, cada equipo lleva su propia cuenta.
// =======================================================
const WINE_KEY = 'vino_bungalows';
const LOCAL_WINE_KEY = 'canchapro_inventory_vino_bungalows';
const DEFAULT_WINE_STOCK = 12;

let wineStock = getLocalWineStock();
let isWineShared = false; // true cuando la cuenta es la de la nube
let wineChannel = null;
let wineClient = null;
let answerWineWarning = null;

function setupWine() {
    showWineStock(wineStock);
    onClick({
        btnAddVino: openWineModal,
        btnCloseAddVino: () => closeModal('modalAddVino'),
        btnConfirmAddVino: event => changeWineStock(event.currentTarget, 1),
        btnConfirmSubtractVino: event => changeWineStock(event.currentTarget, -1),
        btnCancelVinoWarning: () => answerWineWarning(false),
        btnProceedVinoWarning: () => answerWineWarning(true)
    });
}

function getLocalWineStock() {
    const stock = parseInt(localStorage.getItem(LOCAL_WINE_KEY), 10);
    return isNaN(stock) ? DEFAULT_WINE_STOCK : stock;
}

function showWineStock(stock) {
    wineStock = stock;
    setTexts({ vinoInventoryCount: stock, currentVinoCountDisplay: stock });
    return stock;
}

// Actualiza la cuenta de vinos y la devuelve
async function fetchWineInventory() {
    if (!isCloudMode()) return showWineStock(getLocalWineStock());
    const { stock, error } = await getCloudWineStock();
    if (isWineShared && isNetworkError(error)) return wineStock; // Sin señal vale la última cuenta conocida
    isWineShared = !error;
    if (error) {
        console.warn('Tabla "inventario" no disponible, se usa la cuenta de este equipo:', error.message);
        return showWineStock(getLocalWineStock());
    }
    listenWineInventory();
    return showWineStock(stock);
}

async function getCloudWineStock() {
    const readRow = () => supabaseClient.from('inventario').select('cantidad').eq('clave', WINE_KEY).maybeSingle();
    let { data, error } = await readRow();
    if (!data && !error) {
        // La primera vez se sube la cuenta que tenía este equipo
        ({ error } = await supabaseClient.from('inventario').upsert(
            { clave: WINE_KEY, cantidad: getLocalWineStock() },
            { onConflict: 'clave', ignoreDuplicates: true }
        ));
        if (!error) ({ data, error } = await readRow());
    }
    return { stock: data ? parseInt(data.cantidad, 10) || 0 : 0, error };
}

// En un canal aparte: si la tabla no tiene tiempo real, no afecta al de las reservas
function listenWineInventory() {
    if (wineClient === supabaseClient) return;
    if (wineChannel) wineClient.removeChannel(wineChannel);
    wineClient = supabaseClient;
    wineChannel = wineClient.channel('realtime_inventario_bungalows')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'inventario' }, () => fetchWineInventory())
        .subscribe();
}

// Suma o resta vinos. Devuelve los que quedan, o null si no se pudo guardar.
async function adjustWineStock(change) {
    if (isWineShared) {
        // La base de datos hace la cuenta: así no se pierde nada si dos asesoras guardan a la vez
        const { data, error } = await supabaseClient.rpc('ajustar_inventario', { p_clave: WINE_KEY, p_delta: change });
        if (!error) return showWineStock(parseInt(data, 10) || 0);
        console.error('No se pudo actualizar el inventario de vino en la nube:', error);
        alert(`⚠️ No se pudo actualizar el inventario de vino en la nube: ${error.message}` +
            '\nRevisa que exista la función "ajustar_inventario" (ver instrucciones_supabase.md).');
        return null;
    }
    const stock = Math.max(0, getLocalWineStock() + change);
    localStorage.setItem(LOCAL_WINE_KEY, stock);
    return showWineStock(stock);
}

function openWineModal() {
    byId('addVinoAmount').value = 1;
    openModal('modalAddVino');
    fetchWineInventory();
}

function changeWineStock(button, sign) {
    const amount = readInteger('addVinoAmount');
    whileSaving(button, async () => {
        const stock = amount > 0 ? await adjustWineStock(sign * amount) : null;
        if (stock !== null) addHistoryEntry('editar', `Inventario de vino ${sign > 0 ? 'aumentado' : 'reducido'} en ${amount} (quedan ${stock}).`);
        closeModal('modalAddVino');
    });
}

// Aviso cuando se piden más vinos de los que hay. Responde true si se decide continuar.
function confirmWineShortage(stock, requested) {
    byId('vinoWarningText').innerHTML = `El inventario actual de vinos es <strong>${stock}</strong>, pero estás solicitando <strong>${requested}</strong>. Falta(n) <strong>${requested - stock}</strong> vino(s).`;
    openModal('modalVinoWarning');
    return new Promise(resolve => {
        answerWineWarning = isAccepted => {
            closeModal('modalVinoWarning');
            resolve(isAccepted);
        };
    });
}
