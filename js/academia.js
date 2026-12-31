/*
 * Academia (natación, vóley y fútbol): pasar lista, lista del mes, registro de alumnos y colecta
 * (inscripción con su cobro: una sola hoja que reparte los datos en alumno, apoderado y horario).
 * Se entra con correo y contraseña (Supabase Auth). Las tablas y los permisos están en
 * academia_supabase.sql; las reglas (faltas, edades, DNI, celulares) en academia-logica.js.
 * No depende de las demás páginas del sistema.
 */
(function () {
    'use strict';

    const L = window.AcademiaLogica;
    const app = document.getElementById('app');
    const avisoEl = document.getElementById('aviso');
    const sinRedEl = document.getElementById('sin-red');

    const CLAVE_URL = 'academia_supabase_url';
    const CLAVE_KEY = 'academia_supabase_key';
    const CLAVE_SESION = 'academia-sesion';
    const PREFIJO_LISTA = 'academia_lista_';
    const BORRADOR_COLECTA = 'academia_borrador_colecta';
    const DIAS_BORRADOR = 14;
    const TIEMPO_MAXIMO = 25000;
    const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';

    const ROLES = { admin: 'Administrador', recepcion: 'Recepción', profesor: 'Profesor' };
    const MOTIVOS = { comunes: ['Feriado', 'Lluvia', 'El profesor no vino'], natacion: 'Piscina cerrada', voley: 'Cancha no disponible', futbol: 'Cancha no disponible' };
    // Inicio del nombre de cada hoja del Excel (las hojas aceptan pocas letras).
    const PREFIJO_HOJA = { natacion: 'Nat ', voley: 'Vóley ', futbol: 'Fútbol ' };
    // Clase del selector según cuántos botones tiene (2 es el normal).
    const COLUMNAS = { 3: ' tres', 4: ' cuatro' };
    const CELDAS = {
        vino: ['✓', 'vino'],
        falto: ['F', 'faltó'],
        suspendida: ['—', 'no hubo clase'],
        pendiente: ['·', 'no se pasó lista'],
        sin_marca: ['', 'sin marcar']
    };

    const SEL_GRUPO = 'id,deporte,nombre,dias,hora_inicio,hora_fin,profesor,cupo,activo';
    // El alumno no tiene celular propio (casi todos son menores): el contacto va en sus apoderados.
    const SEL_ALUMNO = 'id,tipo_documento,documento,nombres,apellidos,fecha_nacimiento,edad_anotada,edad_anotada_el,salud,notas,activo,creado_en,actualizado_en,actualizado_por,'
        + 'apoderados:academia_apoderados(id,nombre,parentesco,documento,celular,orden),'
        + 'inscripciones:academia_inscripciones(*)'; // con todas sus columnas: así abre aunque falte correr el SQL que agrega meses
    const SEL_CLASE = 'id,grupo_id,fecha,estado,motivo,actualizado_en,actualizado_por,asistencias:academia_asistencias(alumno_id,estado)';

    // Todas las columnas, sin nombrarlas: así la colecta abre aunque falte correr el SQL que agrega importe_yape.
    const SEL_COLECTA = '*';

    // Íconos de Lucide 1.93.0 (licencia ISC), copiados aquí para no descargar la librería entera.
    const ICONOS = {
        'banknote': '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
        'trash-2': '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
        'clipboard-check': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
        'table': '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
        'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
        'calendar-clock': '<path d="M16 2v3"/><path d="M17 15.5v1.7l1 .625"/><path d="M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935"/><path d="M3 9h9.873"/><path d="M8 2v3"/><circle cx="17" cy="17" r="5"/>',
        'chevron-left': '<path d="m15 18-6-6 6-6"/>',
        'chevron-right': '<path d="m9 18 6-6-6-6"/>',
        'chevron-down': '<path d="m6 9 6 6 6-6"/>',
        'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
        'search': '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
        'phone': '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>',
        'message-circle': '<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>',
        'download': '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
        'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
        'log-out': '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
        'pencil': '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
        'check': '<path d="M20 6 9 17l-5-5"/>',
        'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
        'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
        'clock': '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
        'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
        'circle-user': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662"/>',
        'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
        'user-x': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="17" x2="22" y1="8" y2="13"/><line x1="22" x2="17" y1="8" y2="13"/>',
        'user-check': '<path d="m16 11 2 2 4-4"/><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>',
        'cloud-off': '<path d="M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057"/><path d="M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78"/><path d="m2 2 20 20"/>'
    };

    const est = {
        sb: null,
        fase: 'inicio',
        email: '',
        usuario: null,
        usuarios: [],
        loginEmail: '',
        loginError: '',
        conectarError: '',
        volverDeConectar: false,
        errorCarga: '',
        grupos: [],
        alumnos: [],
        temporadas: [], // cuándo abre y cierra cada año
        cal: null, // las reglas que salen de esas fechas (L.calendario)
        meses: {},
        cargadoEn: 0,
        actualizando: false,
        deporte: { asistencia: 'todos', alumnos: 'todos', horarios: 'todos' },
        busqueda: '',
        soloConFaltas: false,
        soloSinDni: false,
        verBajas: false,
        colecta: null,
        busquedaColecta: '',
        formaColecta: 'todas',
        verSinRegistrar: '', // el mes que se abrió en el aviso de la colecta
        reciente: null,
        repetir: null,
        eliminar: null,
        hashAnterior: '',
        ultimoGrupoMes: '',
        gruposAbiertos: '', // la ruta en la que se abrió la lista para cambiar de grupo
        mesFicha: null,
        pasar: null,
        form: null
    };

    // ---------- Ayudas ----------

    function esc(valor) {
        return String(valor ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function icono(nombre, clase) {
        return '<svg class="icono' + (clase ? ' ' + clase : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICONOS[nombre] + '</svg>';
    }

    function hoy() { return L.fechaISO(new Date()); }
    function mesDe(fecha) { return String(fecha).slice(0, 7); }
    function minutosAhora() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
    function primeraMayuscula(texto) { return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : ''; }
    function rol() { return est.usuario ? est.usuario.rol : ''; }
    function puedeHorarios() { return rol() === 'admin'; }
    function puedeAlumnos() { return rol() === 'admin' || rol() === 'recepcion'; }
    function puedeEliminar() { return rol() === 'admin'; }
    function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
    function conteo(vinieron, faltaron) { return plural(vinieron, 'vino', 'vinieron') + ' · ' + plural(faltaron, 'faltó', 'faltaron'); }

    function inicialesNombre(nombre) {
        return String(nombre || '?').trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0)).join('').toUpperCase();
    }

    function nombreUsuario(email) {
        const usuario = est.usuarios.find(u => u.email === email);
        if (usuario) return usuario.nombre;
        return String(email || 'alguien').split('@')[0];
    }

    function horaDeMomento(momento) {
        const d = new Date(momento);
        return L.horaCorta(d.getHours() + ':' + d.getMinutes());
    }

    function cuandoFue(momento) {
        if (!momento) return '';
        const fecha = L.fechaISO(new Date(momento));
        const hora = horaDeMomento(momento);
        if (fecha === hoy()) return 'hoy a las ' + hora;
        if (fecha === L.sumarDias(hoy(), -1)) return 'ayer a las ' + hora;
        return 'el ' + L.fechaCorta(fecha) + ' a las ' + hora;
    }

    function hostDe(url) {
        try { return new URL(url).host; } catch (error) { return url || ''; }
    }

    function porHora(a, b) {
        return L.minutos(a.hora_inicio) - L.minutos(b.hora_inicio) || String(a.nombre).localeCompare(String(b.nombre), 'es');
    }

    function grupoPorId(id) { return est.grupos.find(g => g.id === id) || null; }
    function alumnoPorId(id) { return est.alumnos.find(a => a.id === id) || null; }
    function cobroPorId(id) { return ((est.colecta && est.colecta.filas) || []).find(c => c.id === id) || null; }
    function filaDeCobro(c) { return L.filaColecta(c, alumnoPorId(c.alumno_id), grupoPorId(c.grupo_id)); }
    function soloMes(mes) { return L.mesesSinAnio([mes]); }
    function mesActual() { return est.cal.actual(hoy()); }
    function inscripcionEn(alumno, grupoId) { return (alumno.inscripciones || []).find(i => i.activo && i.grupo_id === grupoId) || null; }

    // 'inscrito', 'despues', 'sin_renovar' o 'fuera' (ver academia-logica.js). '' si no está en ese horario.
    function estadoEn(alumno, grupoId, mes) {
        const inscripcion = inscripcionEn(alumno, grupoId);
        return inscripcion ? est.cal.estado(inscripcion, mes) : '';
    }

    // Los horarios de este verano. Los de un verano anterior ya no cuentan: se inscribe otra vez.
    function inscripcionesActivas(alumno) {
        const mes = mesActual();
        return (alumno.inscripciones || []).filter(i => i.activo && est.cal.estado(i, mes) !== 'fuera');
    }

    function gruposDelAlumno(alumno) {
        return L.ordenarGrupos(inscripcionesActivas(alumno).map(i => grupoPorId(i.grupo_id)).filter(Boolean));
    }

    function alumnosCon(grupoId, mes, estados) {
        return L.ordenarAlumnos(est.alumnos.filter(a => a.activo && estados.includes(estadoEn(a, grupoId, mes))));
    }

    // Los del horario, también los que empiezan más adelante.
    function alumnosDelGrupo(grupoId) { return alumnosCon(grupoId, mesActual(), ['inscrito', 'despues']); }

    // A quiénes se les pasa lista ese mes.
    function alumnosDeLista(grupoId, mes) { return alumnosCon(grupoId, mes, ['inscrito']); }

    // Los que solo tienen meses anteriores: por ejemplo, solo pagó enero y ya es febrero. No salen en la lista,
    // para no contarles faltas, pero se avisa aparte.
    function sinRegistrar(grupoId, mes) {
        return alumnosCon(grupoId, mes, ['sin_renovar']).filter(a => !sigueEnOtro(a, grupoPorId(grupoId), mes));
    }

    // Tiene ese mes en otro horario del mismo deporte: solo se cambió.
    function sigueEnOtro(alumno, grupo, mes) {
        return (alumno.inscripciones || []).some(i => i.activo && i.grupo_id !== grupo.id && (i.meses || []).includes(mes)
            && (grupoPorId(i.grupo_id) || {}).deporte === grupo.deporte);
    }

    // Lo que hay que saber de un alumno en ese horario: que empieza después, o que le falta registrar el mes.
    function notaInscripcion(alumno, grupoId) {
        const mes = [mesDe(hoy()), mesActual()].sort()[0]; // antes de abrir, el mes de hoy; después de cerrar, el último de clases
        const estado = estadoEn(alumno, grupoId, mes);
        if (estado === 'despues') return 'Empieza en ' + L.nombreMes(est.cal.primerMes(inscripcionEn(alumno, grupoId), mes));
        return estado === 'sin_renovar' && !sigueEnOtro(alumno, grupoPorId(grupoId), mes) ? 'Sin registrar para ' + soloMes(mes) : '';
    }

    // Cuántos ocupan sitio en el horario, sin contar a ese alumno. Con los meses elegidos cuenta el más lleno:
    // quien solo pagó enero deja su sitio libre en febrero.
    function ocupados(grupoId, exceptoId, meses) {
        const contar = alumnos => alumnos.filter(a => a.id !== exceptoId).length;
        return meses.length ? Math.max(...meses.map(m => contar(alumnosDeLista(grupoId, m)))) : contar(alumnosDelGrupo(grupoId));
    }

    // Qué meses de este verano pagó cada alumno en cada horario: 'alumno|horario' → meses.
    function mesesPagados() {
        const anio = est.cal.vigente(hoy()).anio;
        const pagados = new Map();
        ((est.colecta && est.colecta.filas) || []).forEach(c => {
            const clave = c.alumno_id + '|' + c.grupo_id;
            const meses = c.meses.filter(m => L.veranoDe(m) === anio);
            if (meses.length) pagados.set(clave, (pagados.get(clave) || []).concat(meses));
        });
        return pagados;
    }

    // Los horarios en que al alumno le falta el mes que sigue: { grupo, pagado, tiene, falta }.
    // Mandan sus pagos; si no tiene ninguno, los meses en que se inscribió.
    function faltaRegistrar(alumno, pagados) {
        if (!alumno.activo) return [];
        return inscripcionesActivas(alumno).map(i => {
            const grupo = grupoPorId(i.grupo_id);
            const pago = pagados.get(alumno.id + '|' + i.grupo_id);
            const mes = grupo && grupo.activo ? est.cal.porRenovar(pago || i.meses, hoy()) : null;
            return mes && !sigueEnOtro(alumno, grupo, mes.falta) ? { grupo, pagado: Boolean(pago), tiene: mes.tiene, falta: mes.falta } : null;
        }).filter(Boolean);
    }

    function textoSolo(x) { return (x.pagado ? 'Solo pagó ' : 'Solo está inscrito en ') + L.mesesSinAnio(x.tiene); }

    function clasesDelGrupo(datosMes, grupoId) { return datosMes.clases.filter(c => c.grupo_id === grupoId); }

    function asistenciasDe(clases) {
        return clases.flatMap(c => (c.asistencias || []).map(a => ({ clase_id: c.id, alumno_id: a.alumno_id, estado: a.estado })));
    }

    // Los del grupo ahora, más los que tienen marcas ese mes aunque ya se hayan ido.
    function alumnosParaMes(grupo, mes, clases) {
        const ids = new Set(alumnosDeLista(grupo.id, mes).map(a => a.id));
        clases.forEach(c => (c.asistencias || []).forEach(a => ids.add(a.alumno_id)));
        return L.ordenarAlumnos(est.alumnos.filter(a => ids.has(a.id)));
    }

    // Desde qué día se cuentan las clases de ese mes: desde que abre la academia. Si todavía no pusieron las fechas,
    // desde la primera lista de cualquier grupo ('' si no hay ninguna), para no reclamar días en que quizá no había clases.
    function empiezanClases(mes, datosMes) {
        if (est.cal.de(mes).puesta) return est.cal.de(mes).abre;
        return datosMes.clases.filter(c => c.estado === 'dictada').map(c => c.fecha).sort()[0] || '';
    }

    function listaDelGrupo(grupo, mes, datosMes, alumnos) {
        const clases = clasesDelGrupo(datosMes, grupo.id);
        return L.armarListaMes({
            grupo, mes, hoy: hoy(), clases, empezo: empiezanClases(mes, datosMes), cierra: est.cal.de(mes).cierra,
            alumnos: alumnos || alumnosParaMes(grupo, mes, clases),
            asistencias: asistenciasDe(clases)
        });
    }

    function claseGuardada(grupoId, fecha) {
        const datos = est.meses[mesDe(fecha)];
        if (!datos || datos.estado !== 'listo') return null;
        return datos.clases.find(c => c.grupo_id === grupoId && c.fecha === fecha) || null;
    }

    // Faltas de cada alumno en el mes, sumando todos sus grupos.
    function faltasDelMes(mes) {
        const resumen = new Map();
        const datos = est.meses[mes];
        if (!datos || datos.estado !== 'listo') return resumen;
        est.grupos.forEach(grupo => {
            if (!datos.clases.some(c => c.grupo_id === grupo.id)) return;
            listaDelGrupo(grupo, mes, datos).filas.forEach(fila => {
                const previo = resumen.get(fila.alumno.id) || { faltas: 0, racha: 0 };
                resumen.set(fila.alumno.id, { faltas: previo.faltas + fila.faltas, racha: Math.max(previo.racha, fila.racha) });
            });
        });
        return resumen;
    }

    // Si dos alumnos de la misma lista se llaman igual (nombre y apellido), se muestra el nombre completo.
    function nombresVisibles(alumnos) {
        const cuenta = new Map();
        alumnos.forEach(a => cuenta.set(L.nombreCorto(a), (cuenta.get(L.nombreCorto(a)) || 0) + 1));
        return new Map(alumnos.map(a => [a.id, cuenta.get(L.nombreCorto(a)) > 1 ? L.nombreCompleto(a) : L.nombreCorto(a)]));
    }

    let temporizadorAviso = null;
    function avisar(texto, tipo) {
        avisoEl.textContent = texto;
        avisoEl.className = 'aviso visible' + (tipo === 'error' ? ' aviso-error' : '');
        clearTimeout(temporizadorAviso);
        temporizadorAviso = setTimeout(() => { avisoEl.className = 'aviso'; }, tipo === 'error' ? 6000 : 3000);
    }

    // ---------- Errores en palabras simples ----------

    function mensajeError(error) {
        const texto = String((error && (error.message || error.error_description)) || error || '');
        const codigo = error && error.code;
        if (error && (error.name === 'AbortError' || error.name === 'TimeoutError') || /abort|timed? ?out/i.test(texto)) {
            return 'La señal está muy lenta y no respondió a tiempo. Intenta otra vez.';
        }
        if (/failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(texto)) {
            return 'No hay conexión con la nube. Revisa la señal (datos o WiFi) e intenta otra vez.';
        }
        if (codigo === '23505' && /se llama así/.test(texto)) return texto;
        if (codigo === '23505' && /colecta_pkey/.test(texto)) return 'Este cobro ya se estaba guardando. Toca «Guardar» otra vez para confirmarlo.';
        if (codigo === '23503') return 'Un alumno o un horario de esta pantalla fue eliminado desde otro celular. Se están actualizando los datos: revisa e intenta otra vez.';
        if (codigo === '23505') return 'Ese documento ya está registrado en otro alumno (puede estar dado de baja).';
        if (codigo === '42501') return 'Tu usuario no tiene permiso para hacer esto.';
        if (codigo === 'PGRST301' || codigo === 'PGRST303' || /jwt/i.test(texto)) return 'Tu sesión venció. Sal y vuelve a entrar.';
        if (codigo === 'PGRST116') return 'No se encontró o no tienes permiso para cambiarlo.';
        if (codigo === '23514' && /deporte_valido/.test(texto)) {
            return 'La nube todavía no acepta este deporte. Pide al administrador que vuelva a correr academia_supabase.sql en Supabase.';
        }
        if (codigo === '23514' && /colecta_forma_valida/.test(texto)) {
            return 'La nube todavía no acepta pagos con Yape y efectivo juntos, y este cobro no se guardó. Pide al administrador que vuelva a correr academia_supabase.sql en Supabase.';
        }
        if (['23514', '22P02', '22007', '22008', '23502'].includes(codigo)) return 'Algún dato no es válido. Revisa lo que escribiste.';
        if (codigo === '22023' || codigo === 'P0002') return texto;
        if (['PGRST202', 'PGRST205', '42883', '42P01'].includes(codigo) || /could not find|schema cache|does not exist/i.test(texto)) {
            return 'Falta actualizar la academia en Supabase: el administrador tiene que correr otra vez el archivo academia_supabase.sql.';
        }
        return 'Algo salió mal: ' + texto;
    }

    function mensajeErrorEntrar(error) {
        const texto = String(error && error.message || '');
        if ((error && error.code === 'invalid_credentials') || /invalid login credentials/i.test(texto)) return 'Correo o contraseña incorrectos.';
        if (/email not confirmed/i.test(texto)) return 'Ese correo no está confirmado. En Supabase, al crear el usuario, marca «Auto Confirm User».';
        if ((error && error.status === 429) || /too many|rate limit/i.test(texto)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
        return mensajeError(error);
    }

    // ---------- Conexión con Supabase ----------

    function leerConexion() {
        const url = localStorage.getItem(CLAVE_URL) || localStorage.getItem('canchapro_supabase_url') || '';
        const key = localStorage.getItem(CLAVE_KEY) || localStorage.getItem('canchapro_supabase_key') || '';
        return { url: url.trim(), key: key.trim() };
    }

    function crearCliente() {
        const { url, key } = leerConexion();
        if (!url || !key) return null;
        try {
            // Sesión guardada aparte: no se mezcla con las otras páginas del sistema.
            return window.supabase.createClient(url, key, {
                auth: { storageKey: CLAVE_SESION, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
            });
        } catch (error) {
            return null;
        }
    }

    function conTiempo(consulta) {
        if (consulta && typeof consulta.abortSignal === 'function' && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
            return consulta.abortSignal(AbortSignal.timeout(TIEMPO_MAXIMO));
        }
        return consulta;
    }

    // Supabase entrega de a 1000 filas: pide de a pedazos hasta traer todo.
    async function traerTodo(armar) {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await conTiempo(armar().range(desde, desde + 999));
            if (error) throw error;
            filas.push(...(data || []));
            if (!data || data.length < 1000) return filas;
        }
    }

    // Las fechas de cada año. Si falta correr el SQL que crea la tabla, la academia abre igual, sin fechas puestas.
    async function traerTemporadas() {
        const { data, error } = await conTiempo(est.sb.from('academia_temporadas').select('*').order('anio'));
        if (error && !['PGRST205', '42P01'].includes(error.code)) throw error;
        return data || [];
    }

    function ponerTemporadas(temporadas) {
        est.temporadas = temporadas;
        est.cal = L.calendario(temporadas);
    }

    // Una lista guardada fuera de las fechas de la academia (por ejemplo, una marcada por error en diciembre) no cuenta.
    function mesListo(clases) {
        return { estado: 'listo', clases: clases.filter(c => est.cal.hayClases(c.fecha)), cargadoEn: Date.now() };
    }

    function traerClasesDelMes(mes) {
        return traerTodo(() => est.sb.from('academia_clases').select(SEL_CLASE)
            .gte('fecha', mes + '-01').lte('fecha', L.ultimoDiaDelMes(mes)).order('id'));
    }

    function traerColecta() {
        return traerTodo(() => est.sb.from('academia_colecta').select(SEL_COLECTA).order('id'));
    }

    // La colecta se trae la primera vez que alguien la necesita (los profesores no la usan).
    function datosColecta() {
        if (est.colecta) return est.colecta;
        const entrada = { estado: 'cargando', filas: [] };
        est.colecta = entrada;
        traerColecta().then(filas => {
            if (est.colecta !== entrada) return;
            est.colecta = { estado: 'listo', filas };
            pintar();
        }, error => {
            if (est.colecta !== entrada) return;
            est.colecta = { estado: 'error', filas: [], error: mensajeError(error) };
            pintar();
        });
        return entrada;
    }

    function refrescarColecta() {
        const previa = est.colecta;
        if (!previa || previa.estado === 'cargando') return;
        if (previa.estado === 'error') {
            est.colecta = null;
            return;
        }
        traerColecta().then(filas => {
            if (est.colecta !== previa) return;
            est.colecta = { estado: 'listo', filas };
            pintar();
        }, () => { /* se quedan los datos anteriores */ });
    }

    function ponerEnColecta(fila) {
        const lista = est.colecta && est.colecta.estado === 'listo' ? est.colecta.filas : null;
        est.colecta = lista ? { estado: 'listo', filas: lista.filter(c => c.id !== fila.id).concat(fila) } : null;
    }

    // ---------- Inicio, sesión y carga ----------

    async function iniciar() {
        limpiarBorradoresViejos();
        actualizarSinRed();
        if (!L) {
            app.innerHTML = '<main class="pantalla-centro"><p class="error-texto">Falta el archivo academia-logica.js. Recarga la página.</p></main>';
            return;
        }
        ponerTemporadas([]);
        if (!window.supabase || typeof window.supabase.createClient !== 'function') {
            est.fase = 'sin_libreria';
            pintar();
            return;
        }
        est.sb = crearCliente();
        if (!est.sb) {
            est.fase = 'conectar';
            pintar();
            return;
        }
        est.sb.auth.onAuthStateChange(evento => {
            if (evento === 'SIGNED_OUT') setTimeout(alSalir, 0);
        });
        await revisarSesionGuardada();
    }

    async function revisarSesionGuardada() {
        let respuesta;
        try {
            respuesta = await est.sb.auth.getSession();
        } catch (error) {
            respuesta = { data: { session: null }, error };
        }
        const sesion = respuesta.data && respuesta.data.session;
        if (sesion) {
            await alEntrar(sesion);
        } else if (respuesta.error && /fetch|network|load failed/i.test(String(respuesta.error.message))) {
            mostrarErrorCarga(respuesta.error);
        } else {
            est.fase = 'entrar';
            pintar();
        }
    }

    async function alEntrar(sesion) {
        est.email = String((sesion.user && sesion.user.email) || '').toLowerCase();
        est.fase = 'verificando';
        pintar();
        const { data, error } = await conTiempo(est.sb.from('academia_usuarios').select('email,nombre,rol,activo').eq('email', est.email).maybeSingle());
        if (error) {
            mostrarErrorCarga(error);
            return;
        }
        if (!data || !data.activo) {
            est.fase = 'sin_permiso';
            pintar();
            return;
        }
        est.usuario = data;
        await cargarTodo({});
    }

    function alSalir() {
        est.usuario = null;
        est.email = '';
        est.grupos = [];
        est.alumnos = [];
        ponerTemporadas([]);
        est.meses = {};
        est.colecta = null;
        est.reciente = null;
        est.repetir = null;
        est.eliminar = null;
        est.pasar = null;
        est.form = null;
        est.fase = 'entrar';
        pintar();
    }

    function mostrarErrorCarga(error) {
        est.fase = 'error_carga';
        est.errorCarga = mensajeError(error);
        pintar();
    }

    async function cargarTodo({ silencioso, manual }) {
        if (est.actualizando) return;
        est.actualizando = true;
        if (silencioso) pintar();
        else {
            est.fase = 'cargando';
            pintar();
        }
        const mes = mesDe(hoy());
        try {
            const [grupos, alumnos, usuarios, clases, temporadas] = await Promise.all([
                traerTodo(() => est.sb.from('academia_grupos').select(SEL_GRUPO).order('id')),
                traerTodo(() => est.sb.from('academia_alumnos').select(SEL_ALUMNO).order('id')),
                traerTodo(() => est.sb.from('academia_usuarios').select('email,nombre,rol').order('email')),
                traerClasesDelMes(mes),
                traerTemporadas()
            ]);
            ponerTemporadas(temporadas);
            est.grupos = grupos;
            est.alumnos = alumnos;
            est.usuarios = usuarios;
            est.meses = { [mes]: mesListo(clases) };
            est.cargadoEn = Date.now();
            est.fase = 'listo';
            refrescarColecta();
            if (manual) avisar('Datos actualizados');
        } catch (error) {
            if (!silencioso) {
                est.fase = 'error_carga';
                est.errorCarga = mensajeError(error);
            } else if (manual) {
                avisar('No se pudo actualizar. ' + mensajeError(error), 'error');
            }
        } finally {
            est.actualizando = false;
        }
        pintar();
    }

    async function reintentar() {
        if (!est.sb) {
            iniciar();
            return;
        }
        if (!est.usuario) {
            await revisarSesionGuardada();
            return;
        }
        await cargarTodo({});
    }

    // Trae un mes de asistencia la primera vez que se necesita.
    function datosDelMes(mes) {
        if (est.meses[mes]) return est.meses[mes];
        const entrada = { estado: 'cargando', clases: [] };
        est.meses[mes] = entrada;
        traerClasesDelMes(mes).then(clases => {
            if (est.meses[mes] !== entrada) return;
            est.meses[mes] = mesListo(clases);
            pintar();
        }, error => {
            if (est.meses[mes] !== entrada) return;
            est.meses[mes] = { estado: 'error', clases: [], error: mensajeError(error) };
            pintar();
        });
        return entrada;
    }

    function bloqueMesNoListo(entrada, mes) {
        if (entrada.estado === 'error') {
            return '<div class="tarjeta tarjeta-error" role="alert"><p>No se pudo cargar ' + esc(L.nombreMes(mes)) + '. ' + esc(entrada.error) + '</p>'
                + '<button type="button" class="boton boton-secundario" data-accion="reintentar-mes" data-mes="' + mes + '">' + icono('refresh-cw') + 'Intentar otra vez</button></div>';
        }
        return '<p class="cargando">Cargando ' + esc(L.nombreMes(mes)) + '…</p>';
    }

    // ---------- Borradores en este celular ----------

    function claveLista(grupoId, fecha) { return PREFIJO_LISTA + grupoId + '_' + fecha; }

    function leerBorradorLista(grupoId, fecha) {
        try {
            const datos = JSON.parse(localStorage.getItem(claveLista(grupoId, fecha)) || 'null');
            return datos && datos.marcas && Object.keys(datos.marcas).length ? datos : null;
        } catch (error) {
            return null;
        }
    }

    function guardarBorradorLista(p) {
        try { localStorage.setItem(claveLista(p.grupoId, p.fecha), JSON.stringify({ marcas: p.marcas, en: Date.now() })); } catch (error) { /* lleno o bloqueado */ }
    }

    function borrarBorradorLista(grupoId, fecha) {
        try { localStorage.removeItem(claveLista(grupoId, fecha)); } catch (error) { /* nada */ }
    }

    // Si las marcas quedaron igual a lo guardado en la nube, ya no hace falta el borrador.
    function actualizarBorradorLista(p) {
        const clase = claseGuardada(p.grupoId, p.fecha);
        const guardadas = {};
        if (clase && clase.estado === 'dictada') (clase.asistencias || []).forEach(a => { guardadas[a.alumno_id] = a.estado; });
        const mes = mesDe(p.fecha);
        const ids = alumnosDeLista(p.grupoId, mes).concat(sinRegistrar(p.grupoId, mes)).map(a => a.id);
        const iguales = clase && clase.estado === 'dictada' && ids.every(id => (guardadas[id] || '') === (p.marcas[id] || ''));
        if (iguales || !Object.keys(p.marcas).length) {
            borrarBorradorLista(p.grupoId, p.fecha);
            if (iguales) p.origen = 'guardada';
        } else {
            guardarBorradorLista(p);
        }
    }

    function limpiarBorradoresViejos() {
        try {
            localStorage.removeItem('academia_borrador_alumno'); // del formulario anterior, que ya no existe
            const limite = Date.now() - DIAS_BORRADOR * 86400000;
            const claves = [];
            for (let i = 0; i < localStorage.length; i++) claves.push(localStorage.key(i));
            claves.forEach(clave => {
                if (!clave || !(clave.startsWith(PREFIJO_LISTA) || clave === BORRADOR_COLECTA)) return;
                let datos = null;
                try { datos = JSON.parse(localStorage.getItem(clave)); } catch (error) { datos = null; }
                if (!datos || !datos.en || datos.en < limite) localStorage.removeItem(clave);
            });
        } catch (error) { /* nada */ }
    }

    let temporizadorColecta = null;
    function guardarBorradorColecta() {
        const f = est.form;
        if (!f || f.tipo !== 'colecta' || f.id) return;
        clearTimeout(temporizadorColecta);
        temporizadorColecta = setTimeout(() => {
            const escrito = colectaEscrita(f);
            try {
                if (!escrito) localStorage.removeItem(BORRADOR_COLECTA);
                else localStorage.setItem(BORRADOR_COLECTA, JSON.stringify({ clave: f.clave, cobroId: f.cobroId, alumnoId: f.alumnoId, crear: f.crear, deporte: f.deporte, datos: f.datos, nuevo: f.nuevo, meses: f.meses, apoderados: f.apoderados, conPago: f.conPago, reciboSugerido: f.reciboSugerido, en: Date.now() }));
            } catch (error) { /* nada */ }
        }, 400);
    }

    function colectaEscrita(f) {
        if (f.datos.recibo.trim() && f.datos.recibo.trim() !== f.reciboSugerido) return true;
        return ['nombres', 'apellidos', 'documento', 'importe', 'numero_yape', 'edad', 'salud', 'notas'].some(c => String(f.datos[c] || '').trim());
    }

    function leerBorradorColecta() {
        try {
            const datos = JSON.parse(localStorage.getItem(BORRADOR_COLECTA) || 'null');
            return datos && datos.datos && datos.nuevo && datos.cobroId && Array.isArray(datos.apoderados) && datos.apoderados.length ? datos : null;
        } catch (error) {
            return null;
        }
    }

    function borrarBorradorColecta() {
        clearTimeout(temporizadorColecta);
        try { localStorage.removeItem(BORRADOR_COLECTA); } catch (error) { /* nada */ }
    }

    // ---------- Dibujar ----------

    function rutaActual() {
        const limpio = location.hash.replace(/^#\/?/, '');
        const partes = limpio.split('/').map(p => {
            try { return decodeURIComponent(p); } catch (error) { return p; }
        });
        return { vista: partes[0] || 'asistencia', partes: partes.slice(1) };
    }

    function recordarFoco() {
        const el = document.activeElement;
        if (!el || el === document.body || !app.contains(el)) return null;
        const clave = el.getAttribute('data-foco') || (el.id ? '#' + el.id : null);
        if (!clave) return null;
        let inicio = null;
        let fin = null;
        try { inicio = el.selectionStart; fin = el.selectionEnd; } catch (error) { /* sin cursor */ }
        return { clave, inicio, fin };
    }

    function restaurarFoco(foco) {
        if (!foco) return;
        const el = foco.clave.charAt(0) === '#'
            ? document.getElementById(foco.clave.slice(1))
            : app.querySelector('[data-foco="' + (window.CSS && CSS.escape ? CSS.escape(foco.clave) : foco.clave) + '"]');
        if (!el) return;
        el.focus({ preventScroll: true });
        if (typeof foco.inicio === 'number' && el.setSelectionRange) {
            try { el.setSelectionRange(foco.inicio, foco.fin); } catch (error) { /* tipo sin cursor */ }
        }
    }

    function pintar() {
        const foco = recordarFoco();
        let html;
        switch (est.fase) {
            case 'sin_libreria': html = pantallaSinLibreria(); break;
            case 'conectar': html = pantallaConectar(); break;
            case 'entrar': html = pantallaEntrar(); break;
            case 'verificando': html = pantallaCargando('Revisando tu usuario…'); break;
            case 'cargando': html = pantallaCargando('Cargando alumnos y horarios…'); break;
            case 'sin_permiso': html = pantallaSinPermiso(); break;
            case 'error_carga': html = pantallaErrorCarga(); break;
            case 'listo': html = pantallaApp(); break;
            default: html = pantallaCargando('Cargando la academia…');
        }
        app.innerHTML = html;
        restaurarFoco(foco);
    }

    function pantallaApp() {
        const { vista, partes } = rutaActual();
        let v;
        switch (vista) {
            case 'pasar': v = vistaPasar(partes[0], partes[1]); break;
            case 'mes': v = vistaMes(partes[0], partes[1]); break;
            case 'alumnos': v = vistaAlumnos(); break;
            case 'alumno': v = vistaFicha(partes[0]); break;
            case 'nuevo': v = vistaInscribir(partes[0] ? 'horario' : '', partes[0]); break;
            case 'editar': v = vistaFormAlumno(partes[0]); break;
            case 'horarios': v = vistaHorarios(); break;
            case 'horario': v = vistaGrupo(partes[0]); break;
            case 'nuevo-horario': v = vistaFormGrupo(null); break;
            case 'editar-horario': v = vistaFormGrupo(partes[0]); break;
            case 'colecta': v = vistaColecta(partes[0]); break;
            case 'inscribir': v = vistaInscribir(...partes); break;
            case 'temporada': v = vistaTemporada(); break;
            case 'recibo': v = vistaRecibo(partes[0]); break;
            case 'cuenta': v = vistaCuenta(); break;
            default: v = vistaAsistencia(partes[0]);
        }
        return v.html + (v.sinNav ? '' : navInferior(v.tab));
    }

    function navInferior(activa) {
        const pestanas = [
            ['asistencia', '#asistencia', 'clipboard-check', 'Asistencia'],
            ['mes', '#mes', 'table', 'Lista del mes'],
            ['alumnos', '#alumnos', 'users', 'Alumnos'],
            ['horarios', '#horarios', 'calendar-clock', 'Horarios']
        ];
        if (puedeAlumnos()) pestanas.splice(3, 0, ['colecta', '#colecta', 'banknote', 'Colecta']);
        return '<nav class="nav-inferior' + (pestanas.length === 5 ? ' cinco' : '') + '" aria-label="Secciones">' + pestanas.map(([id, href, ic, texto]) =>
            '<a href="' + href + '"' + (id === activa ? ' aria-current="page"' : '') + '>' + icono(ic) + '<span>' + texto + '</span></a>').join('') + '</nav>';
    }

    function cabecera(titulo, opciones) {
        const o = opciones || {};
        const sobretitulo = o.sobretitulo === undefined ? 'Academia' : o.sobretitulo;
        const cuenta = o.sinCuenta ? '' : '<a class="boton-cuenta" href="#cuenta" aria-label="Mi cuenta: ' + esc(est.usuario.nombre) + '">' + esc(inicialesNombre(est.usuario.nombre)) + '</a>';
        return '<header class="cabecera">'
            + (o.volver ? '<a class="volver" href="' + esc(o.volver.href) + '">' + icono('chevron-left') + esc(o.volver.texto) + '</a>' : '')
            + '<div class="cabecera-fila"><div class="cabecera-titulos">'
            + (sobretitulo ? '<span class="sobretitulo">' + esc(sobretitulo) + '</span>' : '')
            + '<h1>' + esc(titulo) + '</h1></div>'
            + '<div class="cabecera-acciones">' + (o.acciones || '') + cuenta + '</div></div>'
            + (o.extra || '') + '</header>';
    }

    function botonActualizar() {
        return '<button type="button" class="boton-icono" data-accion="actualizar" data-foco="actualizar" aria-label="Actualizar datos">'
            + icono('refresh-cw', est.actualizando ? 'girando' : '') + '</button>';
    }

    function selectorDeporte(contexto, actual, conTodos) {
        const opciones = (conTodos ? [['todos', 'Todos']] : []).concat(Object.entries(L.DEPORTES));
        return '<div class="segmentado' + (COLUMNAS[opciones.length] || '') + '" role="group" aria-label="Deporte">' + opciones.map(([valor, texto]) =>
            '<button type="button" class="seg-' + valor + '" data-accion="deporte" data-contexto="' + contexto + '" data-valor="' + valor + '"'
            + ' data-foco="dep-' + contexto + '-' + valor + '" aria-pressed="' + (actual === valor) + '">' + texto + '</button>').join('') + '</div>';
    }

    function noEncontrado(texto, volver) {
        return {
            html: cabecera('No encontrado', { volver }) + '<main class="contenido"><div class="vacio"><p>' + esc(texto) + '</p></div></main>',
            tab: ''
        };
    }

    // Por qué ese día no hay clases: la academia todavía no abre, ya cerró o es un mes sin clases.
    function vacioCerrada(fecha) {
        const t = est.cal.de(fecha);
        const deAhora = t.anio === est.cal.vigente(hoy()).anio;
        let titulo = 'En ' + soloMes(mesDe(fecha)) + ' no hay clases.';
        let detalle = 'Empiezan en ' + L.nombreMes(est.cal.mover(mesDe(fecha), 1)) + '.';
        if (t.puesta && fecha < t.abre) {
            titulo = 'La academia está cerrada.';
            detalle = 'Abre el ' + L.fechaLarga(t.abre) + ' de ' + t.abre.slice(0, 4) + '.';
        } else if (t.puesta) {
            titulo = 'La academia cerró el ' + L.fechaLarga(t.cierra) + '.';
            detalle = !deAhora ? '' : puedeHorarios() ? 'Si van a seguir, cambia el último día de clases.' : 'Si van a seguir, pide al administrador que cambie el último día de clases.';
        }
        return '<div class="vacio">' + icono('calendar-clock', 'icono-grande') + '<p><strong>' + esc(titulo) + '</strong></p>' + (detalle ? '<p>' + esc(detalle) + '</p>' : '')
            + (t.puesta && deAhora && puedeHorarios() ? '<a class="boton boton-secundario" href="#temporada">Cambiar fechas</a>' : '') + '</div>';
    }

    function vacioSinHorarios() {
        return '<div class="vacio">' + icono('calendar-clock', 'icono-grande') + '<p><strong>Todavía no hay horarios.</strong></p>'
            + (puedeHorarios()
                ? '<p>Crea los horarios de natación, vóley y fútbol para empezar a pasar lista.</p><a class="boton boton-primario" href="#nuevo-horario">' + icono('plus') + 'Crear el primer horario</a>'
                : '<p>Pide al administrador que cree los horarios.</p>')
            + '</div>';
    }

    function botonesContacto(celular) {
        const numero = L.limpiarCelular(celular);
        if (!L.celularValido(numero)) return '';
        return '<div class="botones-fila"><a class="boton boton-secundario boton-chico" href="tel:+51' + numero + '">' + icono('phone') + 'Llamar</a>'
            + '<a class="boton boton-whatsapp boton-chico" href="https://wa.me/51' + numero + '" target="_blank" rel="noopener">' + icono('message-circle') + 'WhatsApp</a></div>';
    }

    // ---------- Pantallas sin sesión ----------

    function pantallaSinLibreria() {
        return '<main class="pantalla-centro"><section class="tarjeta tarjeta-entrar" role="alert">' + icono('cloud-off', 'icono-grande')
            + '<h1>No se pudo cargar la página</h1>'
            + '<p>Falta una parte que se descarga de internet. Revisa la señal (datos o WiFi) y vuelve a cargar.</p>'
            + '<button type="button" class="boton boton-primario boton-ancho" data-accion="recargar">' + icono('refresh-cw') + 'Recargar página</button>'
            + '</section></main>';
    }

    function pantallaCargando(texto) {
        return '<main class="pantalla-centro"><p class="cargando" role="status">' + esc(texto) + '</p></main>';
    }

    function pantallaConectar() {
        const { url } = leerConexion();
        return '<main class="pantalla-centro"><section class="tarjeta tarjeta-entrar">'
            + '<span class="sobretitulo">Academia</span><h1>Conectar este celular</h1>'
            + '<p class="texto-2">Se hace una sola vez por celular. Usa la dirección y la clave pública de Supabase '
            + '(Supabase → Project Settings → API Keys). Si el celular ya usa el sistema de canchas, no hace falta.</p>'
            + '<form data-form="conectar" class="formulario" novalidate>'
            + '<div class="campo"><label for="con-url">Dirección (Project URL)</label><input id="con-url" name="url" type="url" autocomplete="off" '
            + 'autocapitalize="none" spellcheck="false" placeholder="https://xxxx.supabase.co" value="' + esc(url) + '"></div>'
            + '<div class="campo"><label for="con-key">Clave pública (anon o publishable)</label><textarea id="con-key" name="key" rows="3" '
            + 'autocomplete="off" autocapitalize="none" spellcheck="false"></textarea></div>'
            + (est.conectarError ? '<p class="error-texto" role="alert">' + esc(est.conectarError) + '</p>' : '')
            + '<button type="submit" class="boton boton-primario boton-ancho">Guardar y conectar</button>'
            + (est.volverDeConectar ? '<button type="button" class="boton boton-texto boton-ancho" data-accion="cancelar-conectar">Cancelar</button>' : '')
            + '</form></section></main>';
    }

    function pantallaEntrar() {
        return '<main class="pantalla-centro"><section class="tarjeta tarjeta-entrar">'
            + '<span class="sobretitulo">Academia</span><h1>Natación, vóley y fútbol</h1>'
            + '<p class="texto-2">Entra con tu correo y tu contraseña.</p>'
            + '<form data-form="entrar" class="formulario" novalidate>'
            + '<div class="campo"><label for="correo">Correo</label><input id="correo" name="correo" type="email" inputmode="email" '
            + 'autocomplete="username" autocapitalize="none" spellcheck="false" data-campo="login.email" value="' + esc(est.loginEmail) + '"></div>'
            + '<div class="campo"><label for="clave">Contraseña</label><input id="clave" name="clave" type="password" autocomplete="current-password"></div>'
            + '<label class="check"><input type="checkbox" data-accion="ver-clave" data-objetivo="clave"> Mostrar contraseña</label>'
            + (est.loginError ? '<p class="error-texto" role="alert">' + esc(est.loginError) + '</p>' : '')
            + '<button type="submit" class="boton boton-primario boton-ancho" id="boton-entrar">Entrar</button>'
            + '</form>'
            + '<p class="texto-2 chico">¿No tienes usuario o te olvidaste la contraseña? Pídeselo al administrador de la academia.</p>'
            + '</section></main>';
    }

    function pantallaSinPermiso() {
        return '<main class="pantalla-centro"><section class="tarjeta tarjeta-entrar">'
            + '<span class="sobretitulo">Academia</span><h1>Sin permiso</h1>'
            + '<p>El correo <strong>' + esc(est.email) + '</strong> no tiene permiso para entrar a la academia, o su acceso está desactivado.</p>'
            + '<p class="texto-2">Pide al administrador que te agregue y vuelve a entrar.</p>'
            + '<button type="button" class="boton boton-primario boton-ancho" data-accion="salir">' + icono('log-out') + 'Salir</button>'
            + '</section></main>';
    }

    function pantallaErrorCarga() {
        return '<main class="pantalla-centro"><section class="tarjeta tarjeta-entrar" role="alert">' + icono('cloud-off', 'icono-grande')
            + '<h1>No se pudo cargar</h1><p>' + esc(est.errorCarga) + '</p>'
            + '<button type="button" class="boton boton-primario boton-ancho" data-accion="reintentar">' + icono('refresh-cw') + 'Intentar otra vez</button>'
            + (est.email ? '<button type="button" class="boton boton-texto boton-ancho" data-accion="salir">Salir</button>' : '')
            + '</section></main>';
    }

    // ---------- Asistencia: clases del día ----------

    function vistaAsistencia(fechaRuta) {
        const hoyISO = hoy();
        const fecha = L.esFecha(fechaRuta) ? fechaRuta : hoyISO;
        const deporte = est.deporte.asistencia;
        const etiqueta = fecha === hoyISO ? 'Hoy' : fecha === L.sumarDias(hoyISO, -1) ? 'Ayer' : fecha === L.sumarDias(hoyISO, 1) ? 'Mañana' : '';
        const extra = '<div class="fecha-nav">'
            + '<a class="boton-icono" href="#asistencia/' + L.sumarDias(fecha, -1) + '" aria-label="Día anterior" data-foco="dia-anterior">' + icono('chevron-left') + '</a>'
            + '<div class="fecha-actual">' + (etiqueta ? '<strong>' + etiqueta + '</strong>' : '') + '<span>' + esc(primeraMayuscula(L.fechaLarga(fecha))) + '</span></div>'
            + '<a class="boton-icono" href="#asistencia/' + L.sumarDias(fecha, 1) + '" aria-label="Día siguiente" data-foco="dia-siguiente">' + icono('chevron-right') + '</a>'
            + '</div>'
            + (fecha !== hoyISO ? '<a class="enlace-hoy" href="#asistencia">Volver a hoy</a>' : '')
            + selectorDeporte('asistencia', deporte, true);
        const activos = est.grupos.filter(g => g.activo);
        const datos = datosDelMes(mesDe(fecha));
        let cuerpo;
        if (!est.grupos.length) {
            cuerpo = vacioSinHorarios();
        } else if (!est.cal.hayClases(fecha)) {
            cuerpo = vacioCerrada(fecha);
        } else if (datos.estado !== 'listo') {
            cuerpo = bloqueMesNoListo(datos, mesDe(fecha));
        } else {
            const clasesDia = datos.clases.filter(c => c.fecha === fecha);
            const primera = empiezanClases(mesDe(fecha), datos);
            const dia = L.diaSemana(fecha);
            // Un horario con todos sus alumnos inscritos para más adelante todavía no tiene clases.
            const empezo = g => alumnosDeLista(g.id, mesDe(fecha)).length > 0 || !alumnosDelGrupo(g.id).length;
            const conClase = est.grupos.filter(g => (g.activo && (g.dias || []).includes(dia) && empezo(g)) || clasesDia.some(c => c.grupo_id === g.id));
            const visibles = conClase.filter(g => deporte === 'todos' || g.deporte === deporte).sort(porHora);
            if (visibles.length) {
                cuerpo = '<h2 class="subtitulo">' + plural(visibles.length, 'clase', 'clases') + '</h2>'
                    + visibles.map(g => tarjetaClase(g, fecha, clasesDia.find(c => c.grupo_id === g.id) || null, Boolean(primera) && fecha >= primera)).join('');
            } else {
                cuerpo = '<div class="vacio">' + icono('calendar-clock', 'icono-grande') + '<p>No hay clases '
                    + (deporte === 'todos' ? '' : 'de ' + L.DEPORTES[deporte].toLowerCase() + ' ') + 'este día.</p></div>';
            }
            const otros = activos.filter(g => !conClase.includes(g) && (deporte === 'todos' || g.deporte === deporte)).sort(porHora);
            if (fecha <= hoyISO && otros.length) {
                cuerpo += '<details class="otros"><summary>¿Clase extra o de recuperación? Elige el grupo</summary><div class="lista-enlaces">'
                    + otros.map(g => '<a href="#pasar/' + g.id + '/' + fecha + '">' + esc(g.nombre) + ' · ' + esc(L.DEPORTES[g.deporte]) + ' · ' + esc(L.rangoHoras(g)) + '</a>').join('')
                    + '</div></details>';
            }
        }
        // De abril a julio es muy pronto para recordar las fechas del año que viene. Igual se pueden poner en Horarios.
        const recordar = L.veranoDe(hoyISO) === est.cal.vigente(hoyISO).anio;
        return { html: cabecera('Asistencia', { extra, acciones: botonActualizar() }) + '<main class="contenido">' + (recordar ? avisoFaltanFechas() : '') + cuerpo + '</main>', tab: 'asistencia' };
    }

    function tarjetaClase(grupo, fecha, clase, empezo) {
        const hoyISO = hoy();
        const alumnos = alumnosDeLista(grupo.id, mesDe(fecha));
        const estado = L.estadoDelDia({ grupo, clase, fecha, hoy: hoyISO, ahora: minutosAhora(), empezo: empezo && alumnos.length > 0 });
        const tono = { tomada: 'verde', pendiente: 'ambar', olvidada: 'rojo' }[estado.tipo] || 'gris';
        const aparte = sinRegistrar(grupo.id, mesDe(fecha)).length;
        let resumen = plural(alumnos.length, 'alumno', 'alumnos') + (aparte ? ' · ' + aparte + ' sin registrar para ' + soloMes(mesDe(fecha)) : '');
        if (clase && clase.estado === 'dictada') {
            const vinieron = (clase.asistencias || []).filter(a => a.estado === 'vino').length;
            const faltaron = (clase.asistencias || []).filter(a => a.estado === 'falto').length;
            resumen = conteo(vinieron, faltaron);
        }
        const borrador = leerBorradorLista(grupo.id, fecha);
        let boton = '';
        if (fecha <= hoyISO) {
            const texto = clase ? 'Ver o corregir la lista' : 'Pasar lista';
            const primario = !clase && (estado.tipo === 'pendiente' || estado.tipo === 'olvidada');
            boton = '<a class="boton ' + (primario ? 'boton-primario' : 'boton-secundario') + '" href="#pasar/' + grupo.id + '/' + fecha + '">' + texto + '</a>';
        }
        return '<article class="tarjeta tarjeta-clase borde-' + grupo.deporte + '">'
            + '<div class="fila-entre"><span class="hora-grande">' + esc(L.horaCorta(grupo.hora_inicio)) + '</span>'
            + '<span class="pildora pildora-' + tono + '">' + esc(estado.texto) + '</span></div>'
            + '<span class="titulo-tarjeta">' + esc(grupo.nombre) + ' <span class="texto-deporte deporte-' + grupo.deporte + '">' + L.DEPORTES[grupo.deporte] + '</span></span>'
            + '<span class="texto-2">' + icono('clock') + esc(L.rangoHoras(grupo)) + (grupo.profesor ? ' · ' + esc(grupo.profesor) : '') + '</span>'
            + '<span class="texto-3">' + esc(resumen) + '</span>'
            + (borrador ? '<span class="nota tono-ambar">' + icono('triangle-alert') + ' Tienes marcas sin guardar en este celular</span>' : '')
            + boton + '</article>';
    }

    // ---------- Pasar lista ----------

    function prepararPasar(grupo, fecha, clase) {
        const clave = grupo.id + '|' + fecha;
        if (est.pasar && est.pasar.clave === clave) return est.pasar;
        const borrador = leerBorradorLista(grupo.id, fecha);
        const marcas = {};
        let origen = 'nueva';
        if (borrador) {
            Object.assign(marcas, borrador.marcas);
            origen = 'borrador';
        } else if (clase && clase.estado === 'dictada') {
            (clase.asistencias || []).forEach(a => { marcas[a.alumno_id] = a.estado; });
            origen = 'guardada';
        }
        est.pasar = {
            clave, grupoId: grupo.id, fecha, marcas, origen,
            modo: clase && clase.estado === 'suspendida' && !borrador ? 'suspendida' : 'lista',
            intento: false, guardando: false, error: '', motivo: '', resultado: null
        };
        return est.pasar;
    }

    function vistaPasar(grupoId, fechaRuta) {
        const hoyISO = hoy();
        const fecha = L.esFecha(fechaRuta) ? fechaRuta : hoyISO;
        const volver = { href: fecha === hoyISO ? '#asistencia' : '#asistencia/' + fecha, texto: 'Asistencia' };
        const grupo = grupoPorId(grupoId);
        if (!grupo) return noEncontrado('No se encontró ese horario.', volver);
        const encabezado = cabecera('Pasar lista', { volver, sobretitulo: L.DEPORTES[grupo.deporte] });
        const tarjetaGrupo = '<section class="tarjeta borde-' + grupo.deporte + '">'
            + '<h2 class="titulo-grupo">' + esc(grupo.nombre) + '</h2>'
            + '<span class="texto-2">' + esc(primeraMayuscula(L.fechaLarga(fecha))) + ' · ' + esc(L.rangoHoras(grupo)) + '</span>'
            + (grupo.profesor ? '<span class="texto-2">' + icono('circle-user') + esc(grupo.profesor) + '</span>' : '')
            + '</section>';
        const envolver = (cuerpo, barra) => ({
            html: encabezado + '<main class="contenido' + (barra ? ' con-barra' : '') + '">' + tarjetaGrupo + cuerpo + '</main>' + (barra || ''),
            sinNav: Boolean(barra),
            tab: 'asistencia'
        });
        if (!est.cal.hayClases(fecha)) return envolver(vacioCerrada(fecha));
        if (fecha > hoyISO) return envolver('<div class="vacio"><p>Esta clase todavía no pasa. Podrás pasar lista ese día.</p></div>');
        const datos = datosDelMes(mesDe(fecha));
        if (datos.estado !== 'listo') return envolver(bloqueMesNoListo(datos, mesDe(fecha)));

        const clase = claseGuardada(grupo.id, fecha);
        const p = prepararPasar(grupo, fecha, clase);
        const alumnos = alumnosDeLista(grupo.id, mesDe(fecha));
        const aparte = sinRegistrar(grupo.id, mesDe(fecha));
        const lista = listaDelGrupo(grupo, mesDe(fecha), datos, alumnos);

        if (p.modo === 'guardada') return envolver(vistaListaGuardada(p, grupo, alumnos, lista));
        if (p.modo === 'suspendida') {
            return envolver('<section class="tarjeta"><span class="pildora pildora-gris">No hubo clase</span>'
                + '<p>' + (clase && clase.motivo ? 'Motivo: <strong>' + esc(clase.motivo) + '</strong>. ' : '')
                + (clase ? 'Lo guardó ' + esc(nombreUsuario(clase.actualizado_por)) + ' ' + esc(cuandoFue(clase.actualizado_en)) + '.' : '') + '</p>'
                + '<button type="button" class="boton boton-secundario" data-accion="pasar-igual">Sí hubo clase: pasar lista</button></section>');
        }
        if (p.modo === 'suspender') {
            const motivos = MOTIVOS.comunes.concat(MOTIVOS[grupo.deporte]);
            const cuerpo = '<section class="tarjeta"><h2 class="subtitulo">No hubo clase</h2>'
                + '<p>Se guardará que el ' + esc(L.fechaLarga(fecha)) + ' no hubo clase de ' + esc(grupo.nombre) + '. No cuenta como falta para nadie.</p>'
                + '<div class="chips" role="group" aria-label="Motivos frecuentes">' + motivos.map(m =>
                    '<button type="button" class="chip" data-accion="motivo" data-valor="' + esc(m) + '" data-foco="motivo-' + esc(m) + '" aria-pressed="' + (p.motivo === m) + '">' + esc(m) + '</button>').join('') + '</div>'
                + '<div class="campo"><label for="motivo">Motivo</label><input id="motivo" type="text" data-campo="motivo" maxlength="80" '
                + 'placeholder="Ej.: feriado, lluvia" value="' + esc(p.motivo) + '"></div></section>';
            const barra = '<div class="barra-accion">' + (p.error ? '<p class="error-texto" role="alert">' + esc(p.error) + '</p>' : '')
                + '<div class="botones-fila"><button type="button" class="boton boton-secundario" data-accion="cancelar-suspender">Cancelar</button>'
                + '<button type="button" class="boton boton-primario" data-accion="guardar-suspendida" data-foco="guardar-suspendida"' + (p.guardando ? ' disabled' : '') + '>'
                + (p.guardando ? 'Guardando…' : 'Guardar') + '</button></div></div>';
            return envolver(cuerpo, barra);
        }

        if (!alumnos.length && !aparte.length) {
            return envolver('<div class="vacio"><p>' + (alumnosDelGrupo(grupo.id).length ? 'Los alumnos de este grupo empiezan más adelante.' : 'Este grupo todavía no tiene alumnos.') + '</p>'
                + (puedeAlumnos() ? '<a class="boton boton-primario" href="#inscribir/horario/' + grupo.id + '">' + icono('user-plus') + 'Inscribir alumno</a>' : '') + '</div>'
                + '<button type="button" class="boton boton-texto" data-accion="suspender">¿No hubo clase? (feriado, lluvia…)</button>');
        }

        const marcadas = alumnos.filter(a => p.marcas[a.id]).length;
        const vinieron = alumnos.filter(a => p.marcas[a.id] === 'vino').length;
        const faltaron = alumnos.filter(a => p.marcas[a.id] === 'falto').length;
        let aviso = '';
        if (p.origen === 'borrador') {
            aviso = '<div class="nota-caja nota-ambar" role="status">' + icono('triangle-alert') + '<span>Estas marcas todavía no se guardaron en la nube. Revísalas y toca «Guardar lista».</span></div>';
        } else if (clase && clase.estado === 'dictada') {
            aviso = '<div class="nota-caja nota-verde">' + icono('check') + '<span>Lista guardada por ' + esc(nombreUsuario(clase.actualizado_por)) + ' '
                + esc(cuandoFue(clase.actualizado_en)) + '. Si corriges algo, vuelve a guardar.</span></div>';
        }
        const nombres = nombresVisibles(alumnos.concat(aparte));
        const filas = alumnos.map((alumno, i) => filaPasar(alumno, i, p, lista, fecha, nombres)).join('');
        const faltan = alumnos.filter(a => !p.marcas[a.id]);
        const error = p.intento && faltan.length ? 'Falta marcar a ' + L.listaNombres(faltan.map(a => nombres.get(a.id))) + '.' : p.error;
        const cuerpo = aviso
            + (alumnos.length ? '<div class="fila-entre progreso"><strong aria-live="polite">Marcaste ' + marcadas + ' de ' + alumnos.length + '</strong>'
                + '<span class="texto-2">' + conteo(vinieron, faltaron) + '</span></div>'
                + (marcadas < alumnos.length ? '<button type="button" class="boton boton-secundario" data-accion="resto-vino" data-foco="resto-vino">' + icono('check') + 'Los demás vinieron</button>' : '')
                + '<ol class="lista-pasar" aria-label="Alumnos de ' + esc(grupo.nombre) + '">' + filas + '</ol>' : '')
            + seccionSinRegistrar(aparte, p, nombres)
            + '<button type="button" class="boton boton-texto" data-accion="suspender" data-foco="suspender">¿No hubo clase? (feriado, lluvia…)</button>';
        const barra = '<div class="barra-accion">'
            + (error ? '<p class="error-texto" role="alert" id="error-lista">' + esc(error) + '</p>' : '')
            + '<button type="button" class="boton boton-primario boton-ancho" data-accion="guardar-lista" data-foco="guardar-lista"' + (p.guardando ? ' disabled' : '') + '>'
            + (p.guardando ? 'Guardando…' : 'Guardar lista') + '</button></div>';
        return envolver(cuerpo, barra);
    }

    function filaPasar(alumno, indice, p, lista, fecha, nombres) {
        const marca = p.marcas[alumno.id] || '';
        const previo = L.historialPrevio(lista, alumno.id, fecha);
        const nota = marca === 'falto' ? L.notaConFaltaDeHoy(previo) : L.notaPrevia(previo);
        const sinMarcar = p.intento && !marca;
        return '<li class="fila-pasar' + (sinMarcar ? ' sin-marcar' : '') + '">'
            + '<span class="numero" aria-hidden="true">' + (indice + 1) + '</span>'
            + '<span class="fila-texto"><span class="nombre">' + esc(nombres.get(alumno.id)) + '</span>'
            + '<span class="nota tono-' + (sinMarcar ? 'ambar' : nota.tono) + '">' + esc(sinMarcar ? 'Falta marcar' : nota.texto) + '</span></span>'
            + '<span class="botones-marca" role="group" aria-label="' + esc(L.nombreCompleto(alumno)) + '">'
            + botonMarca(alumno.id, 'vino', marca) + botonMarca(alumno.id, 'falto', marca)
            + '</span></li>';
    }

    // No están inscritos ese mes: si alguno vino se puede marcar, pero no se exige ni se le cuenta falta.
    function seccionSinRegistrar(alumnos, p, nombres) {
        if (!alumnos.length) return '';
        const mes = mesDe(p.fecha);
        const titulo = 'Sin registrar para ' + soloMes(mes);
        const suyos = a => inscripcionEn(a, p.grupoId).meses.filter(m => L.veranoDe(m) === L.veranoDe(mes));
        return '<h2 class="subtitulo">' + titulo + ' (' + alumnos.length + ')</h2><p class="texto-2">Si alguno vino, márcalo. A los demás no se les cuenta falta.</p>'
            + '<ul class="lista-pasar" aria-label="' + titulo + '">' + alumnos.map(a => '<li class="fila-pasar"><span class="fila-texto"><span class="nombre">' + esc(nombres.get(a.id)) + '</span>'
                + '<span class="nota tono-ambar">Solo ' + esc(L.mesesSinAnio(suyos(a))) + '</span></span>'
                + '<span class="botones-marca" role="group" aria-label="' + esc(L.nombreCompleto(a)) + '">' + botonMarca(a.id, 'vino', p.marcas[a.id] || '') + '</span></li>').join('') + '</ul>';
    }

    function botonMarca(alumnoId, valor, marca) {
        return '<button type="button" class="marca marca-' + valor + '" data-accion="marcar" data-alumno="' + alumnoId + '" data-valor="' + valor + '"'
            + ' data-foco="marca-' + alumnoId + '-' + valor + '" aria-pressed="' + (marca === valor) + '">' + (valor === 'vino' ? 'Vino' : 'Faltó') + '</button>';
    }

    function vistaListaGuardada(p, grupo, alumnos, lista) {
        const botones = '<div class="botones-columna">'
            + '<a class="boton boton-primario" href="' + (p.fecha === hoy() ? '#asistencia' : '#asistencia/' + p.fecha) + '">Volver a Asistencia</a>'
            + '<button type="button" class="boton boton-secundario" data-accion="corregir">' + icono('pencil') + 'Corregir</button>'
            + '<a class="boton boton-secundario" href="#mes/' + grupo.id + '/' + mesDe(p.fecha) + '">' + icono('table') + 'Ver la lista del mes</a></div>';
        if (p.resultado.estado === 'suspendida') {
            return '<section class="tarjeta tarjeta-exito" role="status">' + icono('check', 'icono-grande') + '<h2>Guardado: no hubo clase</h2>'
                + (p.resultado.motivo ? '<p>' + esc(p.resultado.motivo) + '</p>' : '') + '</section>' + botones;
        }
        const estados = new Map(p.resultado.marcas.map(m => [m.alumno_id, m.estado]));
        const faltaron = alumnos.filter(a => estados.get(a.id) === 'falto');
        const vinieron = p.resultado.marcas.filter(m => m.estado === 'vino').length;
        let html = '<section class="tarjeta tarjeta-exito" role="status">' + icono('check', 'icono-grande') + '<h2>Lista guardada</h2>'
            + '<p>' + conteo(vinieron, faltaron.length) + '</p></section>';
        if (faltaron.length) {
            html += '<h2 class="subtitulo">' + (faltaron.length === 1 ? 'Faltó' : 'Faltaron') + '</h2><p class="texto-2">Si quieres, avisa a la familia por WhatsApp.</p>'
                + '<ul class="lista-tarjetas">' + faltaron.map(alumno => {
                    const nota = L.notaConFaltaDeHoy(L.historialPrevio(lista, alumno.id, p.fecha));
                    const contacto = L.contactoDe(alumno);
                    const enlace = contacto ? L.enlaceWhatsApp(contacto.celular, L.mensajeFalta({ alumno, contacto, grupo, fecha: p.fecha, hoy: hoy() })) : '';
                    return '<li class="tarjeta"><div class="fila-entre"><strong>' + esc(L.nombreCompleto(alumno)) + '</strong>'
                        + '<span class="nota tono-' + nota.tono + '">' + esc(nota.texto) + '</span></div>'
                        + (enlace
                            ? '<a class="boton boton-whatsapp" href="' + esc(enlace) + '" target="_blank" rel="noopener">' + icono('message-circle') + 'Avisar a ' + esc(contacto.etiqueta) + '</a>'
                            : '<span class="texto-2">No tiene celular registrado.</span>')
                        + '</li>';
                }).join('') + '</ul>';
        }
        const aparte = sinRegistrar(grupo.id, mesDe(p.fecha)).filter(a => estados.get(a.id) === 'vino');
        if (aparte.length) {
            html += '<div class="nota-caja nota-ambar">' + icono('info') + '<div><strong>' + (aparte.length === 1 ? 'Vino' : 'Vinieron') + ' sin estar en la lista de ' + soloMes(mesDe(p.fecha)) + ':</strong> '
                + enlacesAlumnos(aparte) + '. ' + (puedeAlumnos() ? 'Toca su nombre para registrar el pago.' : 'Avisa a recepción.') + '</div></div>';
        }
        return html + botones;
    }

    function enlacesAlumnos(alumnos) {
        const nombres = nombresVisibles(alumnos);
        return L.listaNombres(alumnos.map(a => '<a href="#alumno/' + a.id + '">' + esc(nombres.get(a.id)) + '</a>'));
    }

    function marcar(alumnoId, valor) {
        const p = est.pasar;
        if (!p || p.guardando) return;
        if (p.marcas[alumnoId] === valor) delete p.marcas[alumnoId];
        else p.marcas[alumnoId] = valor;
        p.error = '';
        actualizarBorradorLista(p);
        pintar();
    }

    function restoVino() {
        const p = est.pasar;
        if (!p || p.guardando) return;
        alumnosDeLista(p.grupoId, mesDe(p.fecha)).forEach(a => { if (!p.marcas[a.id]) p.marcas[a.id] = 'vino'; });
        p.error = '';
        actualizarBorradorLista(p);
        pintar();
    }

    async function guardarLista(estado) {
        const p = est.pasar;
        if (!p || p.guardando) return;
        const grupo = grupoPorId(p.grupoId);
        const alumnos = alumnosDeLista(p.grupoId, mesDe(p.fecha));
        const aparte = sinRegistrar(p.grupoId, mesDe(p.fecha));
        if (estado === 'dictada' && alumnos.some(a => !p.marcas[a.id])) {
            p.intento = true;
            pintar();
            const primero = app.querySelector('.sin-marcar');
            if (primero) primero.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
        if (estado === 'suspendida' && !p.motivo.trim()) {
            p.error = 'Elige o escribe el motivo.';
            pintar();
            return;
        }
        if (estado === 'dictada' && !alumnos.length && !aparte.some(a => p.marcas[a.id])) {
            p.error = 'Marca a los que vinieron. Si no hubo clase, toca «¿No hubo clase?».';
            pintar();
            return;
        }
        const anterior = claseGuardada(p.grupoId, p.fecha);
        const yaMarcados = ((anterior && anterior.asistencias) || []).map(a => a.alumno_id);
        // De los que no están inscritos ese mes solo van los marcados. Sin estado (null) se borra la marca que tenían.
        const marcas = estado === 'dictada' ? alumnos.concat(aparte.filter(a => p.marcas[a.id] || yaMarcados.includes(a.id)))
            .map(a => ({ alumno_id: a.id, estado: p.marcas[a.id] || null })) : [];
        const conMarca = marcas.filter(m => m.estado);
        const motivo = estado === 'suspendida' ? p.motivo.trim() : null;
        p.guardando = true;
        p.error = '';
        pintar();
        let respuesta;
        try {
            respuesta = await conTiempo(est.sb.rpc('academia_guardar_lista', {
                p_grupo: p.grupoId, p_fecha: p.fecha, p_estado: estado, p_motivo: motivo, p_marcas: marcas
            }));
        } catch (error) {
            respuesta = { error };
        }
        p.guardando = false;
        const guardada = Array.isArray(respuesta.data) ? respuesta.data[0] : respuesta.data;
        if (respuesta.error || !guardada) {
            p.error = 'No se guardó. ' + mensajeError(respuesta.error || 'sin respuesta') + (estado === 'dictada' ? ' Tus marcas siguen en este celular.' : '');
            if (respuesta.error && respuesta.error.code === '23503') cargarTodo({ silencioso: true });
            if (est.pasar === p) pintar();
            return;
        }
        // Actualiza el mes en memoria sin volver a descargarlo.
        const otras = anterior && estado === 'dictada' ? (anterior.asistencias || []).filter(a => !marcas.some(m => m.alumno_id === a.alumno_id)) : [];
        const nueva = Object.assign({}, guardada, { asistencias: otras.concat(conMarca) });
        const datos = est.meses[mesDe(p.fecha)];
        if (datos && datos.estado === 'listo') {
            datos.clases = datos.clases.filter(c => !(c.grupo_id === p.grupoId && c.fecha === p.fecha)).concat(nueva);
        }
        borrarBorradorLista(p.grupoId, p.fecha);
        p.origen = 'guardada';
        p.intento = false;
        p.modo = 'guardada';
        p.resultado = { estado, marcas: conMarca, motivo };
        avisar(estado === 'dictada' ? 'Lista guardada' : 'Guardado: no hubo clase');
        if (est.pasar === p) {
            pintar();
            window.scrollTo(0, 0);
        }
        if (grupo && !grupo.activo) avisar('Lista guardada (el horario está desactivado)');
    }

    // ---------- Lista del mes ----------

    function vistaMes(grupoIdRuta, mesRuta) {
        const hoyISO = hoy();
        const mes = est.cal.cercano(/^\d{4}-\d{2}$/.test(mesRuta || '') ? mesRuta : mesDe(hoyISO));
        const activos = L.ordenarPorNombre(est.grupos.filter(g => g.activo));
        const grupo = grupoPorId(grupoIdRuta) || grupoPorId(est.ultimoGrupoMes) || activos[0] || null;
        if (!grupo) return { html: cabecera('Lista del mes') + '<main class="contenido">' + vacioSinHorarios() + '</main>', tab: 'mes' };
        est.ultimoGrupoMes = grupo.id;
        const delDeporte = activos.filter(g => g.deporte === grupo.deporte);
        if (!grupo.activo) delDeporte.push(grupo);
        const extra = selectorDeporte('mes', grupo.deporte, false) + selectorGrupo(grupo, delDeporte)
            + '<div class="fecha-nav">'
            + '<a class="boton-icono" href="#mes/' + grupo.id + '/' + est.cal.mover(mes, -1) + '" aria-label="Mes anterior">' + icono('chevron-left') + '</a>'
            + '<div class="fecha-actual"><strong>' + esc(primeraMayuscula(L.nombreMes(mes))) + '</strong></div>'
            + '<a class="boton-icono" href="#mes/' + grupo.id + '/' + est.cal.mover(mes, 1) + '" aria-label="Mes siguiente">' + icono('chevron-right') + '</a></div>';
        const datos = datosDelMes(mes);
        let cuerpo;
        if (datos.estado !== 'listo') {
            cuerpo = bloqueMesNoListo(datos, mes);
        } else {
            const lista = listaDelGrupo(grupo, mes, datos);
            const dictadas = lista.columnas.filter(c => c.estado === 'dictada').length;
            cuerpo = (lista.columnas.length ? '<div class="estadisticas">'
                + estadistica(lista.porcentaje === null ? '—' : lista.porcentaje + ' %', 'asistencia')
                + estadistica(String(lista.totalFaltas), lista.totalFaltas === 1 ? 'falta' : 'faltas')
                + estadistica(String(dictadas), dictadas === 1 ? 'clase con lista' : 'clases con lista') + '</div>' : '')
                + tablaMes(grupo, lista, mes) + notaSinRegistrar(grupo, mes) + pendientesMes(grupo, lista) + alertasMes(grupo, lista)
                + '<button type="button" class="boton boton-secundario" data-accion="excel-mes" data-mes="' + mes + '">' + icono('download')
                + 'Descargar Excel de ' + esc(L.nombreMes(mes)) + '</button>';
        }
        return { html: cabecera('Lista del mes', { extra, acciones: botonActualizar() }) + '<main class="contenido">' + cuerpo + '</main>', tab: 'mes' };
    }

    // El grupo elegido siempre a la vista. Al tocarlo se abre debajo la lista de los de ese deporte.
    function selectorGrupo(grupo, opciones) {
        const nombre = g => esc(g.nombre) + (g.activo ? '' : ' (desactivado)');
        const abierta = est.gruposAbiertos === location.hash;
        const detalle = '<span class="texto-2">' + esc(L.textoHorario(grupo)) + (grupo.profesor ? ' · ' + esc(grupo.profesor) : '') + '</span>';
        if (opciones.length < 2) return '<div class="elegir-grupo"><div class="grupo-elegido"><strong class="titulo-tarjeta">' + nombre(grupo) + '</strong>' + detalle + '</div></div>';
        return '<div class="elegir-grupo"><button type="button" class="grupo-elegido" data-accion="abrir-grupos" data-foco="abrir-grupos" aria-expanded="' + abierta + '">'
            + '<span class="fila-entre"><strong class="titulo-tarjeta">' + nombre(grupo) + '</strong>'
            + '<span class="grupo-cambiar">' + (abierta ? 'Cerrar' : 'Cambiar') + icono('chevron-down') + '</span></span>' + detalle + '</button>'
            + (abierta ? '<ul class="lista-grupos" aria-label="Grupos de ' + L.DEPORTES[grupo.deporte].toLowerCase() + '">' + opciones.map(g => {
                const actual = g.id === grupo.id;
                return '<li><button type="button" data-accion="grupo-mes" data-id="' + g.id + '" data-foco="grupo-mes-' + g.id + '"' + (actual ? ' aria-current="true"' : '') + '>'
                    + '<span class="opcion-texto"><strong>' + nombre(g) + '</strong><span class="texto-2">' + esc(L.textoHorario(g)) + '</span></span>' + (actual ? icono('check') : '') + '</button></li>';
            }).join('') + '</ul>' : '') + '</div>';
    }

    // Va a la lista de otro grupo sin cambiar de mes. conLista: deja abierta la lista de grupos.
    function irAGrupoMes(id, conLista) {
        const destino = '#mes/' + id + '/' + (rutaActual().partes[1] || mesDe(hoy()));
        est.gruposAbiertos = conLista ? destino : '';
        if (location.hash !== destino) {
            location.hash = destino;
            return;
        }
        pintar();
        window.scrollTo(0, 0);
    }

    function estadistica(valor, texto) {
        return '<div class="estadistica"><span class="estadistica-valor">' + esc(valor) + '</span><span class="estadistica-texto">' + esc(texto) + '</span></div>';
    }

    function celdaMes(estado) {
        const [simbolo, texto] = CELDAS[estado];
        return '<td class="celda celda-' + estado + '"><span aria-hidden="true">' + simbolo + '</span><span class="sr">' + texto + '</span></td>';
    }

    function notaSinRegistrar(grupo, mes) {
        const alumnos = sinRegistrar(grupo.id, mes);
        if (!alumnos.length) return '';
        return '<div class="nota-caja nota-ambar">' + icono('info') + '<div><strong>Sin registrar para ' + soloMes(mes) + ' (' + alumnos.length + '):</strong> '
            + enlacesAlumnos(alumnos) + '. No se les cuenta falta.</div></div>';
    }

    function tablaMes(grupo, lista, mes) {
        const hoyISO = hoy();
        const { puesta, abre } = est.cal.de(mes);
        if (!lista.columnas.length) {
            return '<div class="vacio"><p>' + (mes > mesDe(hoyISO) ? 'Este mes todavía no empieza.'
                : puesta && hoyISO < abre ? 'Las clases empiezan el ' + esc(L.fechaLarga(abre)) + '.'
                : mes === mesDe(hoyISO) ? 'Este grupo todavía no tiene listas este mes. Se pasan en «Asistencia».' : 'Este grupo no tuvo clases este mes.') + '</p></div>';
        }
        if (!lista.filas.length) return '<div class="vacio"><p>Este grupo no tiene alumnos.</p></div>';
        const cabezas = lista.columnas.map(c => {
            const texto = '<span class="dia-semana">' + c.diaMini + '</span><span class="dia-numero">' + c.dia + '</span>';
            const contenido = c.fecha <= hoyISO
                ? '<a href="#pasar/' + grupo.id + '/' + c.fecha + '" aria-label="' + esc(primeraMayuscula(L.fechaLarga(c.fecha))) + ': pasar o corregir la lista">' + texto + '</a>'
                : texto;
            return '<th scope="col" class="col-dia' + (c.esHoy ? ' es-hoy' : '') + '">' + contenido + '</th>';
        }).join('');
        const filas = lista.filas.map(f => '<tr><th scope="row" class="col-alumno"><a href="#alumno/' + f.alumno.id + '">' + esc(L.nombreCorto(f.alumno)) + '</a>'
            + (f.alumno.activo ? '' : ' <span class="texto-2 chico">(de baja)</span>') + '</th>'
            + f.celdas.map(celdaMes).join('')
            + '<td class="col-faltas' + (f.faltas >= 2 ? ' faltas-alerta' : '') + '">' + f.faltas + '</td></tr>').join('');
        const pie = '<tr><th scope="row" class="col-alumno">Vinieron</th>' + lista.totales.map(t => '<td class="total">' + (t === null ? '' : t) + '</td>').join('') + '<td></td></tr>';
        return '<div class="tabla-contenedor" role="region" aria-label="Lista de ' + esc(grupo.nombre) + ', ' + esc(L.nombreMes(mes)) + '" tabindex="0">'
            + '<table class="tabla-mes"><thead><tr><th scope="col" class="col-alumno">Alumno</th>' + cabezas + '<th scope="col" class="col-faltas">Faltas</th></tr></thead>'
            + '<tbody>' + filas + '</tbody><tfoot>' + pie + '</tfoot></table></div>'
            + '<p class="leyenda"><span class="celda-vino">✓</span> vino · <span class="celda-falto">F</span> faltó · <span class="celda-suspendida">—</span> no hubo clase · '
            + '<span class="celda-pendiente">·</span> no se pasó lista. Toca un día para pasar o corregir esa lista.</p>';
    }

    function pendientesMes(grupo, lista) {
        if (!lista.filas.length) return '';
        const hoyISO = hoy();
        const pendientes = lista.pendientes.filter(f => f < hoyISO || minutosAhora() >= L.minutos(grupo.hora_fin));
        if (!pendientes.length) return '';
        return '<div class="nota-caja nota-ambar">' + icono('triangle-alert') + '<div><strong>No se pasó lista:</strong> '
            + pendientes.map(f => '<a href="#pasar/' + grupo.id + '/' + f + '">' + esc(f === hoyISO ? 'hoy' : L.fechaLarga(f)) + '</a>').join(', ') + '</div></div>';
    }

    function alertasMes(grupo, lista) {
        const conFaltas = lista.filas.filter(f => f.faltas >= 2).sort((a, b) => b.racha - a.racha || b.faltas - a.faltas);
        if (!conFaltas.length) return '';
        return '<h2 class="subtitulo">Para avisar a la familia</h2><ul class="lista-tarjetas">' + conFaltas.map(f => {
            const dias = L.listaNombres(f.faltasFechas.map(x => String(Number(x.slice(8)))));
            const seguidas = f.racha >= 2 ? (f.racha === f.faltas ? ', seguidas' : ', las últimas ' + f.racha + ' seguidas') : '';
            const contacto = L.contactoDe(f.alumno);
            const enlace = contacto ? L.enlaceWhatsApp(contacto.celular, L.mensajeFaltasDelMes({ alumno: f.alumno, contacto, grupo, fechas: f.faltasFechas })) : '';
            return '<li class="tarjeta"><strong>' + esc(L.nombreCompleto(f.alumno)) + '</strong>'
                + '<span class="nota tono-' + (f.racha >= 2 ? 'rojo' : 'ambar') + '">' + f.faltas + ' faltas (el ' + esc(dias) + ')' + esc(seguidas) + '</span>'
                + (enlace
                    ? '<a class="boton boton-whatsapp" href="' + esc(enlace) + '" target="_blank" rel="noopener">' + icono('message-circle') + 'Avisar a ' + esc(contacto.etiqueta) + '</a>'
                    : '<span class="texto-2">No tiene celular registrado.</span>')
                + '</li>';
        }).join('') + '</ul>';
    }

    // ---------- Alumnos ----------

    function vistaAlumnos() {
        const acciones = (puedeAlumnos() ? '<a class="boton boton-primario boton-chico" href="#inscribir">' + icono('user-plus') + 'Inscribir</a>' : '') + botonActualizar();
        const extra = '<div class="buscador">' + icono('search') + '<label class="sr" for="buscar">Buscar por nombre o documento</label>'
            + '<input id="buscar" type="search" data-campo="busqueda" placeholder="Buscar por nombre o DNI" autocomplete="off" value="' + esc(est.busqueda) + '"></div>'
            + selectorDeporte('alumnos', est.deporte.alumnos, true)
            + '<div class="chips"><button type="button" class="chip" data-accion="solo-faltas" data-foco="solo-faltas" aria-pressed="' + est.soloConFaltas + '">Con faltas este mes</button>'
            + '<button type="button" class="chip" data-accion="solo-sin-dni" data-foco="solo-sin-dni" aria-pressed="' + est.soloSinDni + '">Sin DNI</button></div>';
        return {
            html: cabecera('Alumnos', { extra, acciones }) + '<main class="contenido"><div id="resultado-alumnos" class="botones-columna">' + listaAlumnosHTML() + '</div></main>',
            tab: 'alumnos'
        };
    }

    function listaAlumnosHTML() {
        if (!est.alumnos.length) {
            return '<div class="vacio">' + icono('users', 'icono-grande') + '<p><strong>Todavía no hay alumnos.</strong></p>'
                + (puedeAlumnos()
                    ? (est.grupos.some(g => g.activo) || puedeHorarios() ? '<a class="boton boton-primario" href="#inscribir">' + icono('user-plus') + 'Inscribir al primer alumno</a>' : '<p>Primero hay que crear los horarios.</p>')
                    : '') + '</div>';
        }
        const faltas = faltasDelMes(mesDe(hoy()));
        const consulta = L.normalizar(est.busqueda);
        const deporte = est.deporte.alumnos;
        const delEstado = est.alumnos.filter(a => Boolean(a.activo) !== est.verBajas);
        const filtrados = L.ordenarAlumnos(delEstado.filter(a => {
            if (deporte !== 'todos' && !gruposDelAlumno(a).some(g => g.deporte === deporte)) return false;
            if (est.soloSinDni && a.documento) return false;
            if (est.soloConFaltas && !((faltas.get(a.id) || {}).faltas)) return false;
            if (consulta) {
                const texto = L.normalizar(L.nombreCompleto(a) + ' ' + (a.documento || ''));
                if (!consulta.split(/\s+/).every(parte => texto.includes(parte))) return false;
            }
            return true;
        }));
        const bajas = est.alumnos.filter(a => !a.activo).length;
        let html = est.verBajas ? '<div class="nota-caja nota-gris">' + icono('user-x') + '<span>Mostrando alumnos dados de baja.</span></div>' : '';
        html += '<p class="contador">' + (filtrados.length === delEstado.length
            ? plural(filtrados.length, 'alumno', 'alumnos')
            : filtrados.length + ' de ' + plural(delEstado.length, 'alumno', 'alumnos')) + '</p>';
        html += filtrados.length
            ? '<ul class="lista-alumnos">' + filtrados.map(a => itemAlumno(a, faltas.get(a.id))).join('') + '</ul>'
            : '<div class="vacio"><p>No hay alumnos con esa búsqueda.</p></div>';
        if (bajas || est.verBajas) {
            html += '<button type="button" class="boton boton-texto" data-accion="ver-bajas" data-foco="ver-bajas">'
                + (est.verBajas ? 'Volver a los alumnos activos' : 'Ver dados de baja (' + bajas + ')') + '</button>';
        }
        if (rol() === 'admin') {
            html += '<button type="button" class="boton boton-secundario" data-accion="excel-alumnos">' + icono('download') + 'Descargar Excel de alumnos</button>';
        }
        return html;
    }

    function chipFaltas(info) {
        if (!info || !info.faltas) return '<span class="pildora pildora-gris">Sin faltas</span>';
        if (info.racha >= 2) return '<span class="pildora pildora-rojo">' + info.racha + ' seguidas</span>';
        return '<span class="pildora pildora-' + (info.faltas >= 2 ? 'ambar' : 'gris') + '">' + plural(info.faltas, 'falta', 'faltas') + '</span>';
    }

    function itemAlumno(a, info) {
        const grupos = gruposDelAlumno(a);
        const edad = L.edadDe(a, hoy());
        return '<li><a class="item-alumno" href="#alumno/' + a.id + '">'
            + '<span class="avatar avatar-' + (grupos[0] ? grupos[0].deporte : 'gris') + '" aria-hidden="true">' + esc(L.iniciales(a)) + '</span>'
            + '<span class="item-texto"><span class="nombre">' + esc(L.nombreCompleto(a)) + '</span>'
            + '<span class="texto-2">' + (edad !== null ? plural(edad, 'año', 'años') + ' · ' : '') + esc(!a.documento ? 'Falta DNI' : a.tipo_documento === 'DNI' ? 'DNI ' + a.documento : a.documento) + '</span>'
            + '<span class="etiquetas">' + (grupos.length
                ? grupos.map(g => '<span class="etiqueta deporte-' + g.deporte + '">' + esc(g.nombre) + ' ' + esc(L.horaCorta(g.hora_inicio)) + '</span>').join('')
                : '<span class="etiqueta">Sin horario</span>') + '</span></span>'
            + '<span class="item-lado">' + (a.activo ? chipFaltas(info) : '<span class="pildora pildora-gris">De baja</span>') + icono('chevron-right') + '</span>'
            + '</a></li>';
    }

    function vistaFicha(id) {
        const a = alumnoPorId(id);
        const volver = { href: '#alumnos', texto: 'Alumnos' };
        if (!a) return noEncontrado('No se encontró ese alumno.', volver);
        const hoyISO = hoy();
        const edad = L.edadDe(a, hoyISO);
        const acciones = puedeAlumnos() ? '<a class="boton boton-secundario boton-chico" href="#editar/' + a.id + '">' + icono('pencil') + 'Editar</a>' : '';
        const grupos = gruposDelAlumno(a);
        const apoderados = (a.apoderados || []).slice().sort((x, y) => x.orden - y.orden);
        const dato = (etiqueta, valor) => '<div class="dato"><dt>' + esc(etiqueta) + '</dt><dd>' + esc(valor) + '</dd></div>';
        let cuerpo = tarjetaReciente(a) + avisoRegistrar(a) + (a.activo ? '' : '<div class="nota-caja nota-gris">' + icono('user-x') + '<span>Dado de baja: no sale en las listas.</span></div>');
        cuerpo += '<section class="tarjeta"><h2 class="subtitulo">Datos</h2><dl class="datos">'
            + dato('Edad', edad !== null ? plural(edad, 'año', 'años') + (edad < L.MAYORIA_DE_EDAD ? ' (menor)' : '') : '—')
            + dato('Nacimiento', L.fechaCorta(a.fecha_nacimiento) || 'Falta')
            + dato(L.TIPOS_DOCUMENTO[a.tipo_documento] || 'Documento', a.documento || 'Falta')
            + '</dl></section>';
        if (a.salud) cuerpo += '<div class="nota-caja nota-ambar">' + icono('info') + '<div><strong>Salud:</strong> ' + esc(a.salud) + '</div></div>';
        cuerpo += '<section class="tarjeta"><h2 class="subtitulo">' + (apoderados.length > 1 ? 'Padres o apoderados' : 'Padre, madre o apoderado') + '</h2>'
            + (apoderados.length ? apoderados.map(ap => '<div class="apoderado"><div class="fila-entre"><strong>' + esc(ap.nombre) + '</strong>'
                + (ap.parentesco ? '<span class="pildora pildora-gris">' + esc(ap.parentesco) + '</span>' : '') + '</div>'
                + '<span class="texto-2">' + esc(L.celularBonito(ap.celular)) + (ap.documento ? ' · DNI ' + esc(ap.documento) : '') + '</span>'
                + botonesContacto(ap.celular) + '</div>').join('')
                : '<p class="texto-2">Sin apoderado registrado.</p>')
            + '</section>';
        cuerpo += '<section class="tarjeta"><h2 class="subtitulo">Horarios</h2>' + (grupos.length
            ? '<ul class="lista-simple">' + grupos.map(g => '<li><a class="item-grupo" href="#horario/' + g.id + '">'
                + '<span class="etiqueta deporte-' + g.deporte + '">' + L.DEPORTES[g.deporte] + '</span>'
                + '<span><strong>' + esc(g.nombre) + '</strong><br><span class="texto-2">' + esc(L.textoHorario(g)) + '</span>'
                + (notaInscripcion(a, g.id) ? '<br><span class="nota tono-ambar">' + esc(notaInscripcion(a, g.id)) + '</span>' : '') + '</span>'
                + icono('chevron-right') + '</a></li>').join('') + '</ul>'
            : '<p class="texto-2">No está en ningún horario.</p>') + '</section>';
        cuerpo += seccionAsistenciaFicha(a) + seccionPagosFicha(a);
        if (a.notas) cuerpo += '<section class="tarjeta"><h2 class="subtitulo">Notas</h2><p>' + esc(a.notas) + '</p></section>';
        cuerpo += '<p class="texto-2 chico">Último cambio: ' + esc(nombreUsuario(a.actualizado_por)) + ', ' + esc(cuandoFue(a.actualizado_en)) + '.</p>';
        if (puedeAlumnos()) {
            cuerpo += a.activo
                ? '<button type="button" class="boton boton-peligro" data-accion="dar-baja" data-id="' + a.id + '">' + icono('user-x') + 'Dar de baja</button>'
                : '<button type="button" class="boton boton-secundario" data-accion="reactivar" data-id="' + a.id + '">' + icono('user-check') + 'Volver a activar</button>';
        }
        cuerpo += panelEliminar('alumno', a.id);
        return { html: cabecera(L.nombreCompleto(a), { volver, sobretitulo: 'Ficha del alumno', acciones }) + '<main class="contenido">' + cuerpo + '</main>', tab: 'alumnos' };
    }

    // Solo pagó los primeros meses: se ofrece registrar el que sigue.
    function avisoRegistrar(a) {
        if (!puedeAlumnos() || datosColecta().estado === 'cargando') return '';
        const faltan = faltaRegistrar(a, mesesPagados());
        return faltan.map(x => {
            const mes = soloMes(x.falta);
            const curso = faltan.length > 1 ? L.textoCurso(x.grupo) + ' · ' : '';
            return '<div class="nota-caja nota-ambar">' + icono('info') + '<div class="nota-con-boton"><span><strong>' + esc(curso + textoSolo(x)) + '.</strong> ¿Deseas registrar también ' + mes + '?</span>'
                + '<a class="boton boton-primario boton-chico" href="#inscribir/alumno/' + a.id + '/' + x.grupo.id + '/' + x.falta + '">' + icono('plus') + 'Registrar ' + mes + '</a></div></div>';
        }).join('');
    }

    function seccionPagosFicha(a) {
        if (!puedeAlumnos()) return '';
        const datos = datosColecta();
        const abrir = '<section class="tarjeta"><h2 class="subtitulo">Pagos</h2>';
        if (datos.estado !== 'listo') return abrir + bloqueColectaNoLista(datos) + '</section>';
        const cobros = datos.filas.filter(c => c.alumno_id === a.id).sort((x, y) => y.fecha.localeCompare(x.fecha));
        return abrir + (cobros.length ? '<ul class="lista-simple">' + cobros.map(c => '<li><a class="item-grupo" href="#recibo/' + c.id + '">'
            + '<strong class="importe">' + esc(L.importeBonito(c.importe)) + '</strong>'
            + '<span><strong>' + esc(primeraMayuscula(L.textoMeses(c.meses))) + '</strong><br><span class="texto-2">' + esc(filaDeCobro(c).curso) + ' · ' + esc(L.fechaCorta(c.fecha)) + ' · ' + esc(L.textoPago(c)) + '</span></span>'
            + icono('chevron-right') + '</a></li>').join('') + '</ul>' : '<p class="texto-2">Sin pagos registrados.</p>')
            + '<a class="boton boton-secundario" href="#inscribir/alumno/' + a.id + '">' + icono('plus') + 'Registrar un pago</a></section>';
    }

    function seccionAsistenciaFicha(a) {
        const hoyISO = hoy();
        const ultimo = est.cal.cercano(mesDe(hoyISO));
        const mes = est.mesFicha && est.mesFicha.id === a.id ? est.mesFicha.mes : ultimo;
        let html = '<section class="tarjeta"><div class="fila-entre"><h2 class="subtitulo">Asistencia</h2><div class="mini-nav">'
            + '<button type="button" class="boton-icono" data-accion="mes-ficha" data-id="' + a.id + '" data-mes="' + est.cal.mover(mes, -1) + '" data-foco="ficha-mes-ant" aria-label="Mes anterior">' + icono('chevron-left') + '</button>'
            + '<span>' + esc(primeraMayuscula(L.nombreMes(mes))) + '</span>'
            + '<button type="button" class="boton-icono" data-accion="mes-ficha" data-id="' + a.id + '" data-mes="' + est.cal.mover(mes, 1) + '" data-foco="ficha-mes-sig" aria-label="Mes siguiente"'
            + (mes >= ultimo ? ' disabled' : '') + '>' + icono('chevron-right') + '</button></div></div>';
        if (mes > mesDe(hoyISO)) return html + '<p class="texto-2">Este mes todavía no empieza.</p></section>';
        const datos = datosDelMes(mes);
        if (datos.estado !== 'listo') return html + bloqueMesNoListo(datos, mes) + '</section>';
        const gruposMes = L.ordenarGrupos(est.grupos.filter(g => estadoEn(a, g.id, mes) === 'inscrito'
            || clasesDelGrupo(datos, g.id).some(c => (c.asistencias || []).some(x => x.alumno_id === a.id))));
        if (!gruposMes.length) return html + '<p class="texto-2">Sin clases este mes.</p></section>';
        gruposMes.forEach(g => {
            const lista = listaDelGrupo(g, mes, datos, [a]);
            const fila = lista.filas[0];
            const conLista = fila.vino + fila.faltas;
            html += '<div class="asistencia-grupo"><div class="fila-entre"><strong>' + esc(g.nombre) + ' <span class="texto-deporte deporte-' + g.deporte + '">' + L.DEPORTES[g.deporte] + '</span></strong>'
                + '<span class="texto-2">' + (conLista ? 'Vino ' + fila.vino + ' de ' + conLista : 'Sin listas todavía') + '</span></div>'
                + (lista.columnas.length
                    ? '<ol class="tira-dias">' + lista.columnas.map((c, i) => '<li class="dia-tira celda-' + fila.celdas[i] + '"><span class="dia-tira-num" aria-hidden="true">' + c.dia + '</span>'
                        + '<span class="dia-tira-marca" aria-hidden="true">' + CELDAS[fila.celdas[i]][0] + '</span>'
                        + '<span class="sr">' + esc(L.fechaLarga(c.fecha)) + ': ' + CELDAS[fila.celdas[i]][1] + '</span></li>').join('') + '</ol>'
                    : '<p class="texto-2">Sin clases.</p>')
                + '</div>';
        });
        return html + '</section>';
    }

    // ---------- Formulario de alumno ----------

    function apoderadoVacio() { return { nombre: '', parentesco: '', documento: '', celular: '' }; }

    function copiarApoderados(alumno) {
        return (alumno.apoderados || []).slice().sort((x, y) => x.orden - y.orden)
            .map(ap => ({ nombre: ap.nombre, parentesco: ap.parentesco || '', documento: ap.documento || '', celular: ap.celular }));
    }

    function iniciarFormAlumno(a, ruta) {
        est.form = {
            tipo: 'alumno', ruta, id: a.id,
            datos: {
                nombres: a.nombres, apellidos: a.apellidos, tipo_documento: a.tipo_documento, documento: a.documento || '',
                fecha_nacimiento: a.fecha_nacimiento || '', edad: a.fecha_nacimiento ? '' : String(L.edadDe(a, hoy()) || ''), salud: a.salud || '', notas: a.notas || ''
            },
            apoderados: copiarApoderados(a),
            grupos: (a.inscripciones || []).filter(i => i.activo).map(i => i.grupo_id),
            errores: [], guardando: false
        };
        if (!est.form.apoderados.length) est.form.apoderados.push(apoderadoVacio());
    }

    function campo(nombre, etiqueta, valor, o) {
        const op = o || {};
        const id = 'f-' + nombre.replace('.', '-') + (op.indice !== undefined ? '-' + op.indice : '');
        const atributos = [
            'id="' + id + '"', 'type="' + (op.tipo || 'text') + '"', 'data-campo="' + nombre + '"',
            op.indice !== undefined ? 'data-indice="' + op.indice + '"' : '',
            op.inputmode ? 'inputmode="' + op.inputmode + '"' : '',
            op.maxlength ? 'maxlength="' + op.maxlength + '"' : '',
            op.min ? 'min="' + op.min + '"' : '',
            op.max ? 'max="' + op.max + '"' : '',
            'autocomplete="' + (op.autocomplete || 'off') + '"',
            op.autocapitalize ? 'autocapitalize="' + op.autocapitalize + '"' : '',
            op.ayuda ? 'aria-describedby="' + id + '-ayuda"' : '',
            op.lista && op.lista.length ? 'list="' + id + '-lista"' : ''
        ].filter(Boolean).join(' ');
        return '<div class="campo"><label for="' + id + '">' + esc(etiqueta) + '</label><input ' + atributos + ' value="' + esc(valor) + '">'
            + (op.lista && op.lista.length ? '<datalist id="' + id + '-lista">' + op.lista.map(x => '<option value="' + esc(x) + '"></option>').join('') + '</datalist>' : '')
            + (op.ayuda ? '<span class="aviso-campo" id="' + id + '-ayuda">' + esc(op.ayuda) + '</span>' : '') + '</div>';
    }

    function campoArea(nombre, etiqueta, valor, ayuda) {
        const id = 'f-' + nombre.replace('.', '-');
        return '<div class="campo"><label for="' + id + '">' + esc(etiqueta) + '</label>'
            + '<textarea id="' + id + '" data-campo="' + nombre + '" rows="2" maxlength="500"' + (ayuda ? ' aria-describedby="' + id + '-ayuda"' : '') + '>' + esc(valor) + '</textarea>'
            + (ayuda ? '<span class="aviso-campo" id="' + id + '-ayuda">' + esc(ayuda) + '</span>' : '') + '</div>';
    }

    function opciones(lista, actual, vacio) {
        return (vacio ? '<option value="">' + esc(vacio) + '</option>' : '')
            + lista.map(([valor, texto]) => '<option value="' + esc(valor) + '"' + (valor === actual ? ' selected' : '') + '>' + esc(texto) + '</option>').join('');
    }

    function avisoDocumento() {
        const f = est.form;
        if (!f || f.tipo !== 'alumno') return '';
        const documento = L.limpiarDocumento(f.datos.documento);
        if (!documento) return '';
        const otro = est.alumnos.find(a => a.id !== f.id && a.documento === documento);
        if (!otro) return '';
        return 'Ya hay un alumno con ese documento: <a href="#alumno/' + otro.id + '">' + esc(L.nombreCompleto(otro)) + '</a>' + (otro.activo ? '' : ' (dado de baja)') + '.';
    }

    function notaApoderados() {
        const edad = L.edadEscrita(est.form.datos, hoy());
        if (edad === null) return 'Obligatorio si es menor de edad.';
        return edad < L.MAYORIA_DE_EDAD ? 'Obligatorio: es menor de edad.' : 'Opcional: es mayor de edad.';
    }

    function textoEdadForm(d) {
        return !d.fecha_nacimiento && L.leerEdad(d.edad) !== null ? 'Se guarda la edad de hoy y avanza sola cada año.' : L.textoEdad(d.fecha_nacimiento, hoy());
    }

    function parentescoYDni(ap, i, etiquetaDni) {
        return '<div class="campo-doble"><div class="campo"><label for="f-apoderado-parentesco-' + i + '">Parentesco</label>'
            + '<select id="f-apoderado-parentesco-' + i + '" data-campo="apoderado.parentesco" data-indice="' + i + '">'
            + opciones(L.PARENTESCOS.map(x => [x, x]), ap.parentesco, 'Elige') + '</select></div>'
            + campo('apoderado.documento', etiquetaDni, ap.documento, { indice: i, inputmode: 'numeric', maxlength: 8 }) + '</div>';
    }

    function cajaApoderado(ap, i, total) {
        return '<fieldset class="apoderado-form"><legend>' + (total > 1 ? 'Apoderado ' + (i + 1) : 'Apoderado') + '</legend>'
            + campo('apoderado.nombre', 'Nombre completo', ap.nombre, { indice: i, autocapitalize: 'words', maxlength: 100 })
            + parentescoYDni(ap, i, 'DNI (opcional)')
            + campo('apoderado.celular', 'Celular', ap.celular, { indice: i, tipo: 'tel', inputmode: 'tel', maxlength: 15 })
            + (total > 1 ? '<button type="button" class="boton boton-texto boton-chico" data-accion="quitar-apoderado" data-indice="' + i + '">' + icono('x') + 'Quitar</button>' : '')
            + '</fieldset>';
    }

    function botonOtroApoderado(f) {
        return f.apoderados.length < 4 ? '<button type="button" class="boton boton-secundario" data-accion="agregar-apoderado" data-foco="agregar-apoderado">' + icono('plus') + 'Agregar otro apoderado</button>' : '';
    }

    // Solo para corregir la ficha de alguien ya registrado. Los nuevos entran por «Inscribir alumno» (vistaInscribir).
    function vistaFormAlumno(id) {
        const volver = { href: '#alumno/' + id, texto: 'Ficha' };
        if (!puedeAlumnos()) return noEncontrado('Tu usuario no puede registrar ni cambiar alumnos.', volver);
        if (!alumnoPorId(id)) return noEncontrado('No se encontró ese alumno.', volver);
        const ruta = location.hash;
        if (!est.form || est.form.ruta !== ruta) iniciarFormAlumno(alumnoPorId(id), ruta);
        const f = est.form;
        const d = f.datos;
        const hoyISO = hoy();
        const esDni = d.tipo_documento === 'DNI';
        let cuerpo = '';
        if (f.errores.length) {
            cuerpo += '<div class="errores" id="errores-form" role="alert" tabindex="-1"><strong>Revisa esto:</strong><ul>'
                + f.errores.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
        }
        cuerpo += '<form data-form="alumno" class="formulario" novalidate>'
            + '<section class="tarjeta"><h2 class="subtitulo">Datos del alumno</h2>'
            + campo('datos.nombres', 'Nombres', d.nombres, { autocapitalize: 'words', maxlength: 80 })
            + campo('datos.apellidos', 'Apellidos', d.apellidos, { autocapitalize: 'words', maxlength: 80 })
            + '<div class="campo-doble"><div class="campo"><label for="f-datos-tipo_documento">Documento</label>'
            + '<select id="f-datos-tipo_documento" data-campo="datos.tipo_documento">' + opciones(Object.entries(L.TIPOS_DOCUMENTO), d.tipo_documento) + '</select></div>'
            + campo('datos.documento', 'Número (si lo tiene)', d.documento, { inputmode: esDni ? 'numeric' : 'text', maxlength: esDni ? 8 : 12 }) + '</div>'
            + '<p class="aviso-campo" id="aviso-documento" aria-live="polite">' + avisoDocumento() + '</p>'
            + campo('datos.fecha_nacimiento', 'Fecha de nacimiento', d.fecha_nacimiento, { tipo: 'date', max: hoyISO })
            + campo('datos.edad', 'O solo la edad', d.edad, { inputmode: 'numeric', maxlength: 3 })
            + '<p class="aviso-campo" id="texto-edad" aria-live="polite">' + esc(textoEdadForm(d)) + '</p>'
            + campoArea('datos.salud', 'Salud (opcional)', d.salud, 'Alergias, asma u otra cosa que el profesor deba saber.')
            + '</section>'
            + '<section class="tarjeta"><h2 class="subtitulo">Padres o apoderados</h2><p class="aviso-campo" id="nota-apoderados">' + esc(notaApoderados()) + '</p>'
            + f.apoderados.map((ap, i) => cajaApoderado(ap, i, f.apoderados.length)).join('') + botonOtroApoderado(f)
            + '</section>'
            + seccionHorariosForm(f)
            + '<section class="tarjeta">' + campoArea('datos.notas', 'Notas (opcional)', d.notas, '') + '</section>'
            + '</form>';
        const barra = '<div class="barra-accion"><div class="botones-fila">'
            + '<button type="button" class="boton boton-secundario" data-accion="cancelar-form" data-destino="' + esc(volver.href) + '">Cancelar</button>'
            + '<button type="button" class="boton boton-primario" data-accion="guardar-alumno" data-foco="guardar-alumno"' + (f.guardando ? ' disabled' : '') + '>'
            + (f.guardando ? 'Guardando…' : 'Guardar cambios') + '</button></div></div>';
        return {
            html: cabecera('Editar alumno', { volver }) + '<main class="contenido con-barra">' + cuerpo + '</main>' + barra,
            sinNav: true,
            tab: 'alumnos'
        };
    }

    function seccionHorariosForm(f) {
        const visibles = L.ordenarGrupos(est.grupos.filter(g => g.activo || f.grupos.includes(g.id)));
        let html = '<section class="tarjeta"><h2 class="subtitulo">Horarios</h2>';
        if (!visibles.length) {
            return html + '<p class="texto-2">Todavía no hay horarios. '
                + (puedeHorarios() ? '<a href="#nuevo-horario">Crea uno primero</a>.' : 'Pide al administrador que los cree.') + '</p></section>';
        }
        html += '<p class="aviso-campo">Marca uno o más.</p>';
        Object.keys(L.DEPORTES).forEach(dep => {
            const delDeporte = visibles.filter(g => g.deporte === dep);
            if (!delDeporte.length) return;
            html += '<fieldset class="grupo-check"><legend class="texto-deporte deporte-' + dep + '">' + L.DEPORTES[dep] + '</legend>'
                + delDeporte.map(g => {
                    const otros = alumnosDelGrupo(g.id).filter(a => a.id !== f.id).length;
                    const marcado = f.grupos.includes(g.id);
                    const total = otros + (marcado ? 1 : 0);
                    const lleno = g.cupo && otros >= g.cupo;
                    return '<label class="opcion-grupo' + (marcado ? ' marcado' : '') + '">'
                        + '<input type="checkbox" id="f-grupo-' + g.id + '" data-accion="grupo-alumno" value="' + g.id + '"' + (marcado ? ' checked' : '') + '>'
                        + '<span class="opcion-texto"><strong>' + esc(g.nombre) + (g.activo ? '' : ' (desactivado)') + '</strong>'
                        + '<span class="texto-2">' + esc(L.textoDias(g.dias)) + ' · ' + esc(L.rangoHoras(g)) + '</span>'
                        + (lleno && marcado ? '<span class="nota tono-ambar">El grupo ya estaba lleno. Igual se puede inscribir.</span>' : '')
                        + '</span><span class="pildora ' + (lleno ? 'pildora-ambar' : 'pildora-gris') + '">'
                        + (g.cupo ? total + ' de ' + g.cupo : plural(total, 'alumno', 'alumnos')) + '</span></label>';
                }).join('') + '</fieldset>';
        });
        return html + '</section>';
    }

    // Lo escrito en el formulario, listo para mandar a la nube.
    function fichaEscrita(d) {
        const limpio = texto => String(texto || '').trim().replace(/\s+/g, ' ');
        return {
            tipo_documento: d.tipo_documento, documento: L.limpiarDocumento(d.documento),
            nombres: limpio(d.nombres), apellidos: limpio(d.apellidos),
            fecha_nacimiento: d.fecha_nacimiento, edad: d.fecha_nacimiento ? '' : String(L.leerEdad(d.edad)),
            salud: d.salud.trim(), notas: d.notas.trim()
        };
    }

    function apoderadosEscritos(apoderados) {
        return apoderados.filter(ap => [ap.nombre, ap.documento, ap.celular].some(v => String(v || '').trim()))
            .map(ap => ({ nombre: ap.nombre.trim().replace(/\s+/g, ' '), parentesco: ap.parentesco || '', documento: L.soloDigitos(ap.documento), celular: L.limpiarCelular(ap.celular) }));
    }

    // La misma ficha como la guarda la tabla, por si la señal no deja leerla de vuelta.
    function fichaComoFila({ edad, ...ficha }) {
        return Object.assign(ficha, { documento: ficha.documento || null, fecha_nacimiento: ficha.fecha_nacimiento || null, edad_anotada: edad ? Number(edad) : null, edad_anotada_el: edad ? hoy() : null });
    }

    async function guardarAlumno() {
        const f = est.form;
        if (!f || f.tipo !== 'alumno' || f.guardando) return;
        const ocupados = est.alumnos.filter(a => a.id !== f.id && a.documento).map(a => a.documento);
        const errores = L.validarAlumno(Object.assign({}, f.datos, { apoderados: f.apoderados, grupos: f.grupos }), { hoy: hoy(), documentosOcupados: ocupados });
        if (errores.length) {
            f.errores = errores;
            pintar();
            enfocarErrores();
            return;
        }
        const ficha = fichaEscrita(f.datos);
        const apoderados = apoderadosEscritos(f.apoderados);
        f.errores = [];
        f.guardando = true;
        pintar();
        let respuesta;
        try {
            respuesta = await conTiempo(est.sb.rpc('academia_guardar_alumno', { p_id: f.id, p_alumno: ficha, p_apoderados: apoderados, p_grupos: f.grupos }));
        } catch (error) {
            respuesta = { error };
        }
        if (respuesta.error || !respuesta.data) {
            f.guardando = false;
            f.errores = [mensajeError(respuesta.error || 'sin respuesta')];
            if (est.form === f) {
                pintar();
                enfocarErrores();
            }
            return;
        }
        await refrescarAlumno(f.id, { alumno: fichaComoFila(ficha), apoderados, grupos: f.grupos });
        est.colecta = null; // si cambió de horario, la nube también pasó sus cobros al nuevo
        f.guardando = false;
        avisar('Cambios guardados');
        if (est.form === f) {
            est.form = null;
            location.hash = '#alumno/' + f.id;
        }
    }

    async function yaSeHabiaGuardado(alumno) {
        try {
            const filtro = alumno.documento ? { documento: alumno.documento } : { nombres: alumno.nombres, apellidos: alumno.apellidos };
            const respuesta = await conTiempo(est.sb.from('academia_alumnos').select('id,actualizado_por,creado_en').match(filtro).order('creado_en', { ascending: false }).limit(1));
            const data = (respuesta.data || [])[0];
            if (data && data.actualizado_por === est.email && Date.now() - new Date(data.creado_en).getTime() < 10 * 60000) return data.id;
        } catch (error) { /* sin señal */ }
        return null;
    }

    async function refrescarAlumno(id, local) {
        let alumno = null;
        try {
            const { data } = await conTiempo(est.sb.from('academia_alumnos').select(SEL_ALUMNO).eq('id', id).maybeSingle());
            alumno = data;
        } catch (error) {
            alumno = null;
        }
        if (!alumno && !local) return;
        if (!alumno) {
            // Se guardó pero no se pudo leer de vuelta: se arma con lo que se envió hasta la próxima carga.
            const previo = alumnoPorId(id);
            const previas = (previo && previo.inscripciones) || [];
            const inscripciones = previas.map(i => Object.assign({}, i, { activo: local.grupos.includes(i.grupo_id) }))
                .concat(local.grupos.filter(g => !previas.some(i => i.grupo_id === g)).map(g => ({ grupo_id: g, activo: true, desde: local.desde || hoy() })))
                .map(i => (i.grupo_id === local.grupoId ? Object.assign({}, i, { meses: Array.from(new Set((i.meses || []).concat(local.meses))).sort() }) : i));
            alumno = Object.assign({ activo: true, creado_en: new Date().toISOString() }, previo || {}, local.alumno, {
                id,
                apoderados: local.apoderados.map((ap, i) => Object.assign({ orden: i + 1 }, ap)),
                inscripciones,
                actualizado_por: est.email,
                actualizado_en: new Date().toISOString()
            });
        }
        const i = est.alumnos.findIndex(a => a.id === id);
        if (i >= 0) est.alumnos[i] = alumno;
        else est.alumnos.push(alumno);
    }

    async function cambiarActivoAlumno(id, activo) {
        const a = alumnoPorId(id);
        if (!a) return;
        const pregunta = activo
            ? '¿Volver a activar a ' + L.nombreCompleto(a) + '? Saldrá otra vez en las listas de sus horarios.'
            : '¿Dar de baja a ' + L.nombreCompleto(a) + '? Ya no saldrá en las listas. Sus datos y su asistencia se quedan guardados.';
        if (!window.confirm(pregunta)) return;
        let respuesta;
        try {
            respuesta = await conTiempo(est.sb.from('academia_alumnos').update({ activo }).eq('id', id).select(SEL_ALUMNO).maybeSingle());
        } catch (error) {
            respuesta = { error };
        }
        if (respuesta.error || !respuesta.data) {
            avisar(respuesta.error ? mensajeError(respuesta.error) : 'No se pudo cambiar. ¿Tienes permiso?', 'error');
            return;
        }
        est.alumnos[est.alumnos.findIndex(x => x.id === id)] = respuesta.data;
        avisar(activo ? 'Alumno activado' : 'Alumno dado de baja');
        pintar();
    }

    function enfocarErrores() {
        const el = document.getElementById('errores-form');
        if (!el) return;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }

    // ---------- Colecta: inscripción y cobro en una sola hoja ----------

    function vistaColecta(mesRuta) {
        if (!puedeAlumnos()) return noEncontrado('Tu usuario no puede ver la colecta.', { href: '#asistencia', texto: 'Asistencia' });
        const mes = /^\d{4}-\d{2}$/.test(mesRuta || '') ? mesRuta : mesDe(hoy());
        const acciones = '<a class="boton boton-primario boton-chico" href="#inscribir">' + icono('user-plus') + 'Inscribir</a>' + botonActualizar();
        const formas = [['todas', 'Todo'], ['yape', L.FORMAS_PAGO.yape], ['efectivo', L.FORMAS_PAGO.efectivo]]; // los mixtos salen en las dos
        const extra = '<div class="fecha-nav">'
            + '<a class="boton-icono" href="#colecta/' + L.moverMes(mes, -1) + '" aria-label="Mes anterior">' + icono('chevron-left') + '</a>'
            + '<div class="fecha-actual"><strong>' + esc(primeraMayuscula(L.nombreMes(mes))) + '</strong></div>'
            + '<a class="boton-icono" href="#colecta/' + L.moverMes(mes, 1) + '" aria-label="Mes siguiente">' + icono('chevron-right') + '</a></div>'
            + '<div class="buscador">' + icono('search') + '<label class="sr" for="buscar-cobro">Buscar por alumno, apoderado, recibo, número de Yape o asesor</label>'
            + '<input id="buscar-cobro" type="search" data-campo="busqueda-colecta" placeholder="Alumno, recibo, N° de Yape…" autocomplete="off" value="' + esc(est.busquedaColecta) + '"></div>'
            + '<div class="segmentado tres" role="group" aria-label="Forma de pago">' + formas.map(([valor, texto]) =>
                '<button type="button" data-accion="forma-colecta" data-valor="' + valor + '" data-foco="forma-' + valor + '" aria-pressed="' + (est.formaColecta === valor) + '">' + texto + '</button>').join('') + '</div>';
        return {
            html: cabecera('Colecta', { extra, acciones }) + '<main class="contenido">' + (mes === mesDe(hoy()) ? porRegistrarHTML() : '')
                + '<div id="resultado-colecta" class="botones-columna" data-mes="' + mes + '">' + colectaHTML(mes) + '</div></main>',
            tab: 'colecta'
        };
    }

    // Quienes solo pagaron los primeros meses, por el mes que les falta. La lista se abre al tocarla.
    function porRegistrarHTML() {
        if (datosColecta().estado !== 'listo') return '';
        const pagados = mesesPagados();
        const porMes = new Map();
        L.ordenarAlumnos(est.alumnos).forEach(a => faltaRegistrar(a, pagados).forEach(x => {
            porMes.set(x.falta, (porMes.get(x.falta) || []).concat(Object.assign({ alumno: a }, x)));
        }));
        return Array.from(porMes.keys()).sort().map(mes => {
            const filas = porMes.get(mes);
            const abierta = est.verSinRegistrar === mes;
            return '<div class="nota-caja nota-ambar">' + icono('info') + '<div class="nota-con-boton"><strong>Sin registrar para ' + soloMes(mes) + ': '
                + plural(new Set(filas.map(x => x.alumno.id)).size, 'alumno', 'alumnos') + '</strong>'
                + '<button type="button" class="boton boton-secundario boton-chico" data-accion="ver-sin-registrar" data-mes="' + mes + '" data-foco="sin-registrar-' + mes + '" aria-expanded="' + abierta + '">'
                + (abierta ? 'Ocultar' : 'Ver quiénes') + '</button></div></div>'
                + (abierta ? '<ul class="lista-alumnos">' + filas.map(x => '<li><a class="item-alumno" href="#alumno/' + x.alumno.id + '"><span class="item-texto"><span class="nombre">' + esc(L.nombreCompleto(x.alumno)) + '</span>'
                    + '<span class="texto-2">' + esc(textoSolo(x)) + ' · ' + esc(L.textoCurso(x.grupo)) + '</span></span><span class="item-lado">' + icono('chevron-right') + '</span></a></li>').join('') + '</ul>' : '');
        }).join('');
    }

    // Desde cuándo sale en la lista de asistencia quien se acaba de registrar.
    function desdeCuandoSale(inscripcion) {
        const mes = mesDe(hoy());
        if (est.cal.hayClases(hoy()) && est.cal.estado(inscripcion, mes) === 'inscrito') return 'Ya sale en la lista de asistencia.';
        const { puesta, abre } = est.cal.vigente(hoy());
        const primero = est.cal.primerMes(inscripcion, mes);
        if (!primero) return '';
        return 'Saldrá en la lista de asistencia desde ' + (puesta && primero === mesDe(abre) ? 'el ' + L.fechaLarga(abre) : L.nombreMes(primero)) + '.';
    }

    // Arriba de la ficha, justo después de inscribir o registrar un pago.
    function tarjetaReciente(a) {
        const r = est.reciente;
        if (!r || r.alumnoId !== a.id) return '';
        const grupo = grupoPorId(r.grupoId);
        const inscripcion = inscripcionEn(a, r.grupoId);
        const c = r.cobro;
        return '<section class="tarjeta tarjeta-exito" role="status">' + icono('check', 'icono-grande') + '<h2>' + (r.soloPago ? 'Pago guardado' : 'Inscripción guardada') + '</h2>'
            + '<p>' + (grupo ? esc(L.textoCurso(grupo)) + ' · ' : '') + esc(L.textoMeses(r.meses)) + '<br>'
            + (c ? '<strong>' + esc(L.importeBonito(c.importe)) + '</strong> · ' + esc(L.textoPago(c)) + (c.recibo ? ' · Recibo ' + esc(c.recibo) : '') : '<strong>Falta registrar su pago</strong>') + '</p>'
            + '<p class="texto-2">' + (inscripcion ? esc(desdeCuandoSale(inscripcion)) : '') + '</p></section>'
            + '<div class="botones-columna"><a class="boton boton-primario" href="#inscribir/otro">' + icono('user-plus') + 'Inscribir a otro</a>'
            + ((a.apoderados || []).length ? '<a class="boton boton-secundario" href="#inscribir/hermano/' + a.id + '">Inscribir a su hermano/a</a>' : '') + '</div>';
    }

    function bloqueColectaNoLista(datos) {
        if (datos.estado === 'error') {
            return '<div class="tarjeta tarjeta-error" role="alert"><p>No se pudo cargar la colecta. ' + esc(datos.error) + '</p>'
                + '<button type="button" class="boton boton-secundario" data-accion="reintentar-colecta">' + icono('refresh-cw') + 'Intentar otra vez</button></div>';
        }
        return '<p class="cargando">Cargando la colecta…</p>';
    }

    function colectaHTML(mes) {
        const datos = datosColecta();
        if (datos.estado !== 'listo') return bloqueColectaNoLista(datos);
        const delMes = datos.filas.filter(c => mesDe(c.fecha) === mes);
        if (!delMes.length) {
            return '<div class="vacio">' + icono('banknote', 'icono-grande') + '<p><strong>No hay cobros en ' + esc(L.nombreMes(mes)) + '.</strong></p>'
                + '<p>Inscribe a un alumno y su pago sale aquí.</p><a class="boton boton-primario" href="#inscribir">' + icono('user-plus') + 'Inscribir alumno</a></div>';
        }
        const consulta = L.normalizar(est.busquedaColecta).split(/\s+/).filter(Boolean);
        const filas = delMes.map(c => ({ cobro: c, fila: filaDeCobro(c) })).filter(({ cobro, fila }) => {
            if (est.formaColecta !== 'todas' && cobro.forma_pago !== est.formaColecta && cobro.forma_pago !== 'mixto') return false;
            const texto = L.normalizar([fila.alumno, fila.documento, fila.apoderado, fila.contacto, cobro.recibo, fila.curso, cobro.numero_yape, cobro.asesor, cobro.promo, cobro.medio].filter(Boolean).join(' '));
            return consulta.every(parte => texto.includes(parte));
        }).sort((x, y) => y.cobro.fecha.localeCompare(x.cobro.fecha) || String(y.cobro.creado_en).localeCompare(String(x.cobro.creado_en)));
        const todo = L.resumenColecta(delMes);
        const visto = L.resumenColecta(filas.map(f => f.cobro));
        // Con el filtro de Yape o efectivo, de los mixtos solo se suma esa parte.
        const sumaVista = est.formaColecta === 'todas' ? L.importeBonito(visto.total)
            : L.importeBonito(visto[est.formaColecta]) + ' en ' + (est.formaColecta === 'yape' ? 'Yape' : 'efectivo');
        return '<div class="estadisticas estadisticas-colecta">' + estadistica(L.importeBonito(todo.total), 'total del mes') + estadistica(L.importeBonito(todo.yape), 'Yape')
            + estadistica(L.importeBonito(todo.efectivo), 'efectivo') + '</div>'
            + '<p class="contador">' + (filas.length === delMes.length ? plural(delMes.length, 'cobro', 'cobros')
                : filas.length + ' de ' + plural(delMes.length, 'cobro', 'cobros') + ' · ' + esc(sumaVista)) + '</p>'
            + (filas.length ? '<ul class="lista-alumnos">' + filas.map(itemCobro).join('') + '</ul>' : '<div class="vacio"><p>No hay cobros con esa búsqueda.</p></div>')
            + '<button type="button" class="boton boton-secundario" data-accion="excel-colecta" data-mes="' + mes + '">' + icono('download') + 'Descargar Excel de ' + esc(L.nombreMes(mes)) + '</button>';
    }

    function itemCobro({ cobro, fila }) {
        return '<li><a class="item-alumno" href="#recibo/' + cobro.id + '"><span class="item-texto">'
            + '<span class="fila-entre"><span class="nombre">' + esc(fila.alumno) + '</span><strong class="importe">' + esc(L.importeBonito(cobro.importe)) + '</strong></span>'
            + '<span class="texto-2">' + esc(L.fechaCorta(cobro.fecha).slice(0, 5)) + ' · ' + (cobro.recibo ? 'Recibo ' + esc(cobro.recibo) : 'Sin recibo') + ' · ' + esc(fila.formaPago) + (cobro.numero_yape ? ' · N° ' + esc(cobro.numero_yape) : '') + '</span>'
            + '<span class="texto-2">' + esc(fila.curso) + ' · ' + esc(fila.horario) + '</span>'
            + '<span class="etiquetas"><span class="etiqueta">' + esc(primeraMayuscula(fila.mes)) + '</span>'
            + (cobro.promo ? '<span class="etiqueta">' + esc(cobro.promo) + '</span>' : '')
            + (cobro.asesor ? '<span class="etiqueta">Asesor: ' + esc(cobro.asesor) + '</span>' : '')
            + (cobro.medio ? '<span class="etiqueta">Medio: ' + esc(cobro.medio) + '</span>' : '')
            + (cobro.alumno_id ? '' : '<span class="etiqueta">Alumno eliminado</span>') + '</span></span>'
            + '<span class="item-lado">' + icono('chevron-right') + '</span></a></li>';
    }

    // Identificador que pone el celular: si se corta la señal y se reintenta, la nube reconoce el mismo cobro.
    function nuevoId() {
        if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
        const b = crypto.getRandomValues(new Uint8Array(16));
        b[6] = (b[6] & 15) | 64;
        b[8] = (b[8] & 63) | 128;
        const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
        return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
    }

    function ponerAlumnoEnForm(f, alumno) {
        f.alumnoId = alumno.id;
        const grupos = gruposDelAlumno(alumno).filter(g => g.activo);
        if (grupos.length && !f.datos.grupoId) {
            f.deporte = grupos[0].deporte;
            if (grupos.length === 1) f.datos.grupoId = grupos[0].id;
        }
    }

    // «Inscribir» está en varias pantallas: al cancelar se vuelve a la misma.
    function volverDesde(modo, id) {
        if (modo === 'alumno') return { href: '#alumno/' + id, texto: 'Ficha' };
        const nombres = { colecta: 'Colecta', horario: 'Horario', pasar: 'Pasar lista' };
        const vista = est.hashAnterior.replace(/^#\/?/, '').split('/')[0];
        return nombres[vista] ? { href: est.hashAnterior, texto: nombres[vista] } : { href: '#alumnos', texto: 'Alumnos' };
    }

    function tieneMasDatos(f) {
        const ap = f.apoderados[0] || {};
        return f.apoderados.length > 1 || Boolean(ap.parentesco || ap.documento) || f.datos.tipo_documento !== 'DNI'
            || ['fecha_nacimiento', 'salud', 'notas'].some(c => String(f.datos[c] || '').trim());
    }

    // grupoId y mes: vienen puestos desde el aviso «Solo pagó enero» de la ficha.
    function iniciarFormColecta(modo, id, ruta, grupoId, mes) {
        const primero = L.ordenarGrupos(est.grupos.filter(g => g.activo))[0];
        const f = {
            tipo: 'colecta', ruta, id: null, cobroId: nuevoId(), alumnoId: null, crear: false, mas: false, conPago: true, soloPago: false,
            clave: modo && modo !== 'otro' ? [modo, id].concat(grupoId ? [grupoId, mes] : []).join('|') : 'nuevo',
            volver: volverDesde(modo, id),
            deporte: primero ? primero.deporte : 'natacion',
            datos: { nombres: '', apellidos: '', tipo_documento: 'DNI', documento: '', fecha_nacimiento: '', edad: '', salud: '', notas: '', fecha: hoy(), recibo: '', grupoId: '', importe: '', forma_pago: '', efectivo: '', yape: '', numero_yape: '', asesor: '', promo: '', medio: '', otroMedio: false },
            apoderados: [apoderadoVacio()],
            nuevo: { nombre: '', dias: [], hora_inicio: '', hora_fin: '' },
            meses: [], errores: [], guardando: false, recuperado: false, reciboSugerido: null
        };
        est.form = f;
        const borrador = leerBorradorColecta();
        if (borrador && borrador.clave === f.clave) {
            Object.assign(f.datos, borrador.datos);
            // Si el número lo había puesto el sistema, se vuelve a calcular: otro pudo haberlo usado.
            if (borrador.reciboSugerido && f.datos.recibo === borrador.reciboSugerido) f.datos.recibo = '';
            Object.assign(f.nuevo, borrador.nuevo);
            f.cobroId = borrador.cobroId;
            f.deporte = L.DEPORTES[borrador.deporte] ? borrador.deporte : f.deporte;
            f.crear = Boolean(borrador.crear) && puedeHorarios();
            f.meses = borrador.meses || [];
            f.conPago = borrador.conPago !== false;
            f.apoderados = borrador.apoderados.map(ap => Object.assign(apoderadoVacio(), ap));
            f.mas = tieneMasDatos(f);
            f.alumnoId = alumnoPorId(borrador.alumnoId) ? borrador.alumnoId : null;
            if (!grupoPorId(f.datos.grupoId)) f.datos.grupoId = '';
            f.soloPago = modo === 'alumno' && f.alumnoId === id;
            f.recuperado = true;
            return;
        }
        if ((modo === 'otro' || modo === 'hermano') && est.repetir) {
            f.datos.fecha = est.repetir.fecha;
            f.datos.asesor = est.repetir.asesor;
            f.meses = est.repetir.meses.slice();
            f.deporte = est.repetir.deporte;
        }
        const alumno = alumnoPorId(id);
        if (modo === 'alumno' && alumno) {
            const grupo = grupoPorId(grupoId);
            if (grupo && grupo.activo) {
                f.datos.grupoId = grupo.id;
                f.deporte = grupo.deporte;
            }
            if (est.cal.mesesParaElegir(hoy()).includes(mes)) f.meses = [mes];
            ponerAlumnoEnForm(f, alumno);
            f.soloPago = true;
        }
        if (modo === 'horario' && grupoPorId(id)) {
            f.datos.grupoId = id;
            f.deporte = grupoPorId(id).deporte;
        }
        if (modo === 'hermano' && alumno) {
            f.datos.apellidos = alumno.apellidos;
            if ((alumno.apoderados || []).length) f.apoderados = copiarApoderados(alumno);
            ponerMedio(f.datos, medioAnterior(id));
        }
    }

    function ponerMedio(datos, medio) {
        datos.medio = medio;
        datos.otroMedio = Boolean(medio) && !L.MEDIOS.includes(medio);
    }

    // El medio de informes se pregunta una sola vez: el alumno conserva el de su último cobro que lo tenga.
    function medioAnterior(alumnoId) {
        const cobros = ((est.colecta && est.colecta.filas) || []).filter(c => alumnoId && c.alumno_id === alumnoId && c.medio);
        return cobros.length ? cobros.sort((a, b) => b.fecha.localeCompare(a.fecha))[0].medio : '';
    }

    function iniciarFormRecibo(c, ruta) {
        const grupo = grupoPorId(c.grupo_id);
        const partes = c.forma_pago === 'mixto' ? L.partesPago(c) : { efectivo: '', yape: '' };
        est.form = {
            tipo: 'colecta', ruta, id: c.id, cobroId: c.id, alumnoId: c.alumno_id, crear: false, conPago: true, soloPago: true, clave: 'recibo',
            deporte: grupo ? grupo.deporte : 'natacion',
            datos: {
                fecha: c.fecha, recibo: c.recibo || '', grupoId: grupo ? grupo.id : '', importe: String(c.importe), forma_pago: c.forma_pago,
                efectivo: String(partes.efectivo), yape: String(partes.yape), numero_yape: c.numero_yape || '', asesor: c.asesor || '', promo: c.promo || ''
            },
            nuevo: { nombre: '', dias: [], hora_inicio: '', hora_fin: '' },
            meses: (c.meses || []).slice(), errores: [], guardando: false, recuperado: false
        };
        ponerMedio(est.form.datos, c.medio || '');
    }

    function vistaInscribir(modo, id, grupoId, mes) {
        if (!puedeAlumnos()) return noEncontrado('Tu usuario no puede inscribir alumnos.', { href: '#asistencia', texto: 'Asistencia' });
        datosColecta();
        const ruta = location.hash;
        if (!est.form || est.form.ruta !== ruta) iniciarFormColecta(modo, id, ruta, grupoId, mes);
        const volver = est.form.volver;
        const yaGuardado = !est.form.guardando && cobroPorId(est.form.cobroId);
        if (yaGuardado) {
            // La señal cortó la respuesta, pero el cobro sí llegó a la nube.
            return {
                html: cabecera('Ya estaba guardado', { volver }) + '<main class="contenido"><section class="tarjeta tarjeta-exito" role="status">' + icono('check', 'icono-grande')
                    + '<h2>Este cobro sí se guardó</h2><p><strong>' + esc(filaDeCobro(yaGuardado).alumno) + '</strong><br>' + esc(filaDeCobro(yaGuardado).curso) + ' · ' + esc(L.importeBonito(yaGuardado.importe)) + '</p>'
                    + '<p class="texto-2">Se cortó la señal, pero llegó a la nube. No lo registres otra vez.</p></section>'
                    + '<div class="botones-columna"><a class="boton boton-primario" href="#recibo/' + yaGuardado.id + '">Revisar el cobro</a>'
                    + '<button type="button" class="boton boton-secundario" data-accion="form-de-cero">' + icono('user-plus') + 'Inscribir a otro</button></div></main>',
                tab: 'colecta'
            };
        }
        sugerirRecibo(est.form);
        return vistaFormColecta(est.form, est.form.soloPago ? 'Registrar pago' : 'Inscribir alumno', volver, null);
    }

    function vistaRecibo(id) {
        const c = cobroPorId(id);
        const volver = { href: '#colecta' + (c ? '/' + mesDe(c.fecha) : ''), texto: 'Colecta' };
        if (!puedeAlumnos()) return noEncontrado('Tu usuario no puede ver la colecta.', { href: '#asistencia', texto: 'Asistencia' });
        const datos = datosColecta();
        if (datos.estado !== 'listo') return { html: cabecera('Cobro', { volver }) + '<main class="contenido">' + bloqueColectaNoLista(datos) + '</main>', tab: 'colecta' };
        if (!c) return noEncontrado('No se encontró ese cobro.', volver);
        const ruta = location.hash;
        if (!est.form || est.form.ruta !== ruta) iniciarFormRecibo(c, ruta);
        return vistaFormColecta(est.form, c.recibo ? 'Recibo ' + c.recibo : 'Cobro sin recibo', volver, c);
    }

    function vistaFormColecta(f, titulo, volver, cobro) {
        const d = f.datos;
        let cuerpo = '';
        if (f.recuperado) {
            cuerpo += '<div class="nota-caja nota-ambar">' + icono('info') + '<div>Recuperamos lo que estabas escribiendo antes. '
                + '<button type="button" class="boton-enlace" data-accion="form-de-cero">Empezar de cero</button></div></div>';
        }
        if (f.errores.length) {
            cuerpo += '<div class="errores" id="errores-form" role="alert" tabindex="-1"><strong>Revisa esto:</strong><ul>'
                + f.errores.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
        }
        cuerpo += '<form data-form="colecta" class="formulario" novalidate>'
            + seccionAlumnoColecta(f, cobro) + seccionHorarioColecta(f, cobro) + seccionPagoColecta(f) + '</form>';
        if (cobro) {
            cuerpo += '<p class="texto-2 chico">Lo registró ' + esc(nombreUsuario(cobro.creado_por)) + ' ' + esc(cuandoFue(cobro.creado_en)) + '. Último cambio: '
                + esc(nombreUsuario(cobro.actualizado_por)) + ', ' + esc(cuandoFue(cobro.actualizado_en)) + '.</p>' + panelEliminar('cobro', cobro.id);
        }
        const barra = '<div class="barra-accion"><div class="botones-fila">'
            + '<button type="button" class="boton boton-secundario" data-accion="cancelar-form" data-destino="' + esc(volver.href) + '">' + (cobro ? 'Volver' : 'Cancelar') + '</button>'
            + '<button type="button" class="boton boton-primario" data-accion="guardar-inscripcion" data-foco="guardar-inscripcion"' + (f.guardando ? ' disabled' : '') + '>'
            + (f.guardando ? 'Guardando…' : cobro ? 'Guardar cambios' : 'Guardar') + '</button></div></div>';
        return { html: cabecera(titulo, { volver }) + '<main class="contenido con-barra">' + cuerpo + '</main>' + barra, sinNav: true, tab: 'colecta' };
    }

    function mesesColecta(f) {
        return '<fieldset class="campo"><legend>Mes inscrito</legend><div class="chips">' + est.cal.mesesParaElegir(hoy(), f.meses).map(m =>
            '<button type="button" class="chip" data-accion="colecta-mes" data-valor="' + m + '" data-foco="cmes-' + m + '" aria-pressed="' + f.meses.includes(m) + '">'
            + esc(primeraMayuscula(L.nombreMes(m))) + '</button>').join('') + '</div><span class="aviso-campo">Si son varios meses, márcalos todos.</span></fieldset>';
    }

    function seccionPagoColecta(f) {
        const d = f.datos;
        let html = '<section class="tarjeta"><h2 class="subtitulo">Pago</h2>';
        if (!f.soloPago) {
            html += '<div class="segmentado" role="group" aria-label="¿Ya pagó?">' + [['si', 'Ya pagó'], ['no', 'Todavía no']].map(([valor, texto]) =>
                '<button type="button" data-accion="colecta-pago" data-valor="' + valor + '" data-foco="cpago-' + valor + '" aria-pressed="' + (f.conPago === (valor === 'si')) + '">' + texto + '</button>').join('') + '</div>';
            if (!f.conPago) return html + '<p class="texto-2">Queda inscrito y en su lista. Cuando pague, entra a su ficha y toca «Registrar un pago».</p></section>';
        }
        return html + campo('datos.fecha', 'Fecha', d.fecha, { tipo: 'date', max: hoy() })
            + campo('datos.recibo', 'N° de recibo', d.recibo, { maxlength: 30, ayuda: ayudaRecibo(f) })
            + '<p class="aviso-campo aviso-ambar" id="aviso-recibo" aria-live="polite">' + esc(avisoRecibo()) + '</p>'
            + '<fieldset class="campo"><legend>Forma de pago</legend><div class="segmentado tres" role="group" aria-label="Forma de pago">' + [['yape', 'Yape'], ['efectivo', 'Efectivo'], ['mixto', 'Las dos']].map(([valor, texto]) =>
                '<button type="button" data-accion="colecta-forma" data-valor="' + valor + '" data-foco="cforma-' + valor + '" aria-pressed="' + (d.forma_pago === valor) + '">' + texto + '</button>').join('') + '</div></fieldset>'
            + (d.forma_pago === 'mixto'
                ? '<div class="campo-doble campo-mitad">' + campo('datos.efectivo', 'En efectivo (S/)', d.efectivo, { inputmode: 'decimal', maxlength: 12 })
                    + campo('datos.yape', 'En Yape (S/)', d.yape, { inputmode: 'decimal', maxlength: 12 }) + '</div>'
                    + '<p class="total-mixto" id="total-mixto" aria-live="polite">' + esc(textoTotalMixto(d)) + '</p>'
                : campo('datos.importe', 'Importe (S/)', d.importe, { inputmode: 'decimal', maxlength: 12 }))
            + (d.forma_pago === 'yape' || d.forma_pago === 'mixto' ? campo('datos.numero_yape', 'Número de Yape (opcional)', d.numero_yape, { inputmode: 'numeric', maxlength: 30 }) : '')
            + campo('datos.asesor', 'Asesor de ventas (opcional)', d.asesor, { autocapitalize: 'words', maxlength: 60, lista: usadosEnColecta('asesor') })
            + campo('datos.promo', 'Promo (opcional)', d.promo, { maxlength: 80, lista: usadosEnColecta('promo') })
            + medioColecta(f) + '</section>';
    }

    function medioColecta(f) {
        const d = f.datos;
        const anterior = f.id ? '' : medioAnterior(f.alumnoId);
        if (anterior) return '<p class="texto-2">Medio de informes: ' + esc(anterior) + '</p>';
        const chip = (valor, texto, puesto) => '<button type="button" class="chip" data-accion="colecta-medio" data-valor="' + valor + '" data-foco="cmedio-' + valor + '" aria-pressed="' + puesto + '">' + texto + '</button>';
        return '<fieldset class="campo"><legend>Medio de informes (opcional)</legend><div class="chips">'
            + L.MEDIOS.map(m => chip(m, m, !d.otroMedio && d.medio === m)).join('') + chip('otro', 'Otro', d.otroMedio) + '</div></fieldset>'
            + (d.otroMedio ? campo('datos.medio', '¿Qué otro medio?', d.medio, { maxlength: 60, lista: usadosEnColecta('medio').filter(m => !L.MEDIOS.includes(m)) }) : '');
    }

    function textoTotalMixto(d) {
        const suma = L.sumarMixto(d);
        return 'Total del recibo: ' + (suma ? L.importeBonito(suma.total) : 'se suma solo');
    }

    // Lo que casi nunca se llena al inscribir va escondido, para que la hoja sea corta.
    function masDatosColecta(f) {
        const d = f.datos;
        const boton = '<button type="button" class="boton boton-secundario" data-accion="colecta-mas" data-foco="colecta-mas" aria-expanded="' + f.mas + '">' + (f.mas ? 'Ocultar más datos' : icono('plus') + 'Más datos (opcional)') + '</button>';
        if (!f.mas) return boton + '<span class="aviso-campo">Salud, fecha de nacimiento, otro apoderado, notas…</span>';
        return boton + campoArea('datos.salud', 'Salud', d.salud, 'Alergias, asma u otra cosa que el profesor deba saber.')
            + campo('datos.fecha_nacimiento', 'Fecha de nacimiento', d.fecha_nacimiento, { tipo: 'date', max: hoy(), ayuda: 'Si la pones, la edad se calcula sola.' })
            + '<div class="campo"><label for="f-datos-tipo_documento">Tipo de documento del alumno</label><select id="f-datos-tipo_documento" data-campo="datos.tipo_documento">'
            + opciones(Object.entries(L.TIPOS_DOCUMENTO), d.tipo_documento) + '</select></div>'
            + parentescoYDni(f.apoderados[0], 0, 'DNI del apoderado')
            + f.apoderados.slice(1).map((ap, i) => cajaApoderado(ap, i + 1, f.apoderados.length)).join('') + botonOtroApoderado(f)
            + campoArea('datos.notas', 'Notas', d.notas, '');
    }

    function seccionAlumnoColecta(f, cobro) {
        const d = f.datos;
        const a = f.alumnoId ? alumnoPorId(f.alumnoId) : null;
        const abrir = '<section class="tarjeta"><h2 class="subtitulo">Alumno</h2>';
        if (a || cobro) {
            const fila = L.filaColecta(cobro || { fecha: hoy(), meses: [] }, a);
            const detalle = [fila.edad ? plural(fila.edad, 'año', 'años') : '', a ? (a.documento ? 'DNI ' + a.documento : 'Falta DNI') : ''].filter(Boolean).join(' · ');
            return abrir + '<strong>' + esc(fila.alumno) + '</strong>'
                + (detalle ? '<span class="texto-2">' + esc(detalle) + '</span>' : '')
                + (fila.apoderado ? '<span class="texto-2">Apoderado: ' + esc(fila.apoderado) + ' · ' + esc(L.celularBonito(fila.contacto)) + '</span>' : '')
                + (a && !a.activo && !cobro ? '<span class="nota tono-ambar">Está de baja: al guardar vuelve a las listas.</span>' : '')
                + (a ? '' : '<span class="nota tono-ambar">Este alumno fue eliminado. El cobro se conserva.</span>')
                + (cobro ? (a ? '<a class="boton boton-secundario boton-chico" href="#alumno/' + a.id + '">Ver o corregir su ficha</a>' : '')
                    : f.soloPago ? '' : '<button type="button" class="boton boton-secundario boton-chico" data-accion="quitar-alumno">Es otra persona</button>')
                + '</section>';
        }
        return abrir + campo('datos.nombres', 'Nombres', d.nombres, { autocapitalize: 'words', maxlength: 80 })
            + campo('datos.apellidos', 'Apellidos', d.apellidos, { autocapitalize: 'words', maxlength: 80 })
            + '<div id="sugerencias" aria-live="polite">' + sugerenciasHTML() + '</div>'
            + '<div class="campo-doble">' + campo('datos.edad', 'Edad', d.edad, { inputmode: 'numeric', maxlength: 3 })
            + (d.tipo_documento === 'DNI' ? campo('datos.documento', 'DNI (si lo tiene)', d.documento, { inputmode: 'numeric', maxlength: 8 })
                : campo('datos.documento', 'N° de documento', d.documento, { maxlength: 12 })) + '</div>'
            + campo('apoderado.nombre', 'Apoderado', f.apoderados[0].nombre, { indice: 0, autocapitalize: 'words', maxlength: 100 })
            + campo('apoderado.celular', 'Número de contacto', f.apoderados[0].celular, { indice: 0, tipo: 'tel', inputmode: 'tel', maxlength: 15 })
            + '<p class="aviso-campo" id="nota-contacto">' + esc(notaContacto()) + '</p>' + masDatosColecta(f) + '</section>';
    }

    function notaContacto() {
        const edad = L.edadEscrita(est.form.datos, hoy());
        return edad !== null && edad >= L.MAYORIA_DE_EDAD ? 'Es mayor de edad: el apoderado y el número son opcionales.' : 'Si es menor de edad, el apoderado y su número son obligatorios.';
    }

    function sugerenciasHTML() {
        const f = est.form;
        if (!f || f.tipo !== 'colecta' || f.alumnoId || f.id) return '';
        const parecidos = L.alumnosParecidos(est.alumnos, f.datos);
        if (!parecidos.length) return '';
        return '<div class="sugerencias"><strong>¿Ya está registrado?</strong><span class="texto-2">Tócalo y solo llenas el pago.</span>' + parecidos.map(a => {
            const edad = L.edadDe(a, hoy());
            const contacto = L.contactoDe(a);
            const detalle = [edad !== null ? plural(edad, 'año', 'años') : '', a.documento ? 'DNI ' + a.documento : '', contacto ? contacto.etiqueta + ' ' + L.celularBonito(contacto.celular) : '',
                gruposDelAlumno(a).map(L.textoCurso).join(', '), a.activo ? '' : 'de baja'].filter(Boolean).join(' · ');
            return '<button type="button" class="opcion-grupo" data-accion="elegir-alumno" data-id="' + a.id + '"><span class="opcion-texto"><strong>' + esc(L.nombreCompleto(a)) + '</strong>'
                + '<span class="texto-2">' + esc(detalle) + '</span></span>' + icono('chevron-right') + '</button>';
        }).join('') + '</div>';
    }

    function seccionHorarioColecta(f, cobro) {
        const d = f.datos;
        const abrir = '<section class="tarjeta"><h2 class="subtitulo">Curso y horario</h2>';
        const cierre = mesesColecta(f) + '</section>';
        const alumno = f.alumnoId ? alumnoPorId(f.alumnoId) : null;
        // Si el alumno ya no existe, el horario ya no se puede cambiar.
        if (cobro && !alumno) return abrir + '<p>' + esc(filaDeCobro(cobro).curso) + '<br><span class="texto-2">' + esc(filaDeCobro(cobro).horario) + '</span></p>' + cierre;
        const visibles = L.ordenarGrupos(est.grupos.filter(g => g.deporte === f.deporte && (g.activo || g.id === d.grupoId)));
        let html = abrir + '<div class="segmentado' + (COLUMNAS[Object.keys(L.DEPORTES).length] || '') + '" role="group" aria-label="Deporte">' + Object.keys(L.DEPORTES).map(dep =>
            '<button type="button" class="seg-' + dep + '" data-accion="colecta-deporte" data-valor="' + dep + '" data-foco="cdep-' + dep + '" aria-pressed="' + (f.deporte === dep) + '">' + L.DEPORTES[dep] + '</button>').join('') + '</div>';
        if (cobro && !grupoPorId(cobro.grupo_id)) html += '<p class="nota tono-ambar">Se cobró para ' + esc(cobro.curso) + ' (' + esc(cobro.horario) + '), que ya fue eliminado.</p>';
        if (!visibles.length) {
            html += '<p class="texto-2">Todavía no hay horarios de ' + L.DEPORTES[f.deporte].toLowerCase() + '.' + (puedeHorarios() ? '' : ' Pide al administrador que los cree.') + '</p>';
        }
        const opcion = (valor, marcado, texto, lado) => '<label class="opcion-grupo' + (marcado ? ' marcado' : '') + '"><input type="radio" name="colecta-grupo" id="f-cgrupo-' + valor + '" data-accion="colecta-grupo" value="' + valor + '"'
            + (marcado ? ' checked' : '') + '><span class="opcion-texto">' + texto + '</span>' + lado + '</label>';
        html += visibles.map(g => {
            const n = ocupados(g.id, f.alumnoId, f.meses);
            const lleno = g.cupo && n >= g.cupo;
            const marcado = !f.crear && d.grupoId === g.id;
            const total = n + (marcado ? 1 : 0);
            return opcion(g.id, marcado, '<strong>' + esc(g.nombre) + (g.activo ? '' : ' (desactivado)') + '</strong><span class="texto-2">' + esc(L.textoHorario(g)) + '</span>',
                '<span class="pildora ' + (lleno ? 'pildora-ambar' : 'pildora-gris') + '">' + (g.cupo ? total + ' de ' + g.cupo : plural(total, 'alumno', 'alumnos')) + (lleno ? ' · lleno' : '') + '</span>');
        }).join('');
        if (puedeHorarios() && !cobro) {
            html += opcion('nuevo', f.crear, '<strong>Otro horario</strong><span class="texto-2">Escríbelo aquí y se crea al guardar.</span>', '');
            if (f.crear) {
                html += '<div class="apoderado-form">' + campo('nuevo.nombre', 'Nivel o grupo', f.nuevo.nombre, { maxlength: 60, ayuda: 'Por ejemplo: Básico, Intermedio, Sub-12, Adultos.' })
                    + '<fieldset class="campo"><legend>Días de clase</legend><div class="dias-semana">' + [1, 2, 3, 4, 5, 6, 7].map(n =>
                        '<button type="button" class="dia-boton" data-accion="colecta-dia" data-valor="' + n + '" data-foco="cdia-' + n + '" aria-pressed="' + f.nuevo.dias.includes(n) + '" aria-label="' + L.DIAS[n] + '">' + L.DIAS_MINI[n] + '</button>').join('') + '</div></fieldset>'
                    + '<div class="campo-doble campo-mitad">' + campo('nuevo.hora_inicio', 'Empieza', f.nuevo.hora_inicio, { tipo: 'time' }) + campo('nuevo.hora_fin', 'Termina', f.nuevo.hora_fin, { tipo: 'time' }) + '</div></div>';
            }
        }
        // Solo si coinciden en algún mes: quien en febrero pasa a otro horario puede seguir en enero en el suyo.
        const otros = alumno && !cobro ? gruposDelAlumno(alumno).filter(g => g.id !== d.grupoId && (!f.meses.length || f.meses.some(m => estadoEn(alumno, g.id, m) === 'inscrito'))) : [];
        if (otros.length && (d.grupoId || f.crear)) {
            html += '<p class="nota tono-ambar">También está en ' + esc(L.listaNombres(otros.map(L.textoCurso))) + '. Si se cambió de horario, quita el anterior en su ficha.</p>';
        }
        if (cobro) html += '<p class="aviso-campo">Si cambias el horario, el alumno pasa a esa lista.</p>';
        return html + cierre;
    }

    // Pone el recibo que sigue en cuanto se conoce la colecta. No toca lo que la persona ya escribió.
    function sugerirRecibo(f) {
        if (f.id || f.reciboSugerido !== null || !est.colecta || est.colecta.estado !== 'listo') return;
        f.reciboSugerido = L.siguienteRecibo(est.colecta.filas);
        if (!f.datos.recibo.trim()) f.datos.recibo = f.reciboSugerido;
    }

    function ayudaRecibo(f) {
        if (f.id || f.reciboSugerido === null) return '';
        return f.reciboSugerido ? 'Sale el que sigue. Si tu recibo tiene otro número, cámbialo.' : 'Escribe el primero: los siguientes saldrán solos.';
    }

    // Dos celulares pueden tener puesto el mismo número. Antes de guardar se miran los últimos cobros:
    // si alguien ya lo usó, devuelve a quién. Solo para el número que puso el sistema.
    async function reciboGanado(f) {
        if (!f.reciboSugerido || f.datos.recibo.trim() !== f.reciboSugerido) return null;
        try {
            const { data, error } = await conTiempo(est.sb.from('academia_colecta').select(SEL_COLECTA).order('creado_en', { ascending: false }).limit(30));
            if (error) return null;
            (data || []).forEach(ponerEnColecta);
            return (data || []).find(c => c.id !== f.cobroId && L.claveRecibo(c.recibo) === L.claveRecibo(f.reciboSugerido)) || null;
        } catch (error) {
            return null;
        }
    }

    // Solo avisa: un mismo recibo puede ser de dos hermanos.
    function avisoRecibo() {
        const f = est.form;
        const clave = L.claveRecibo(f.datos.recibo);
        if (!clave || !est.colecta || est.colecta.estado !== 'listo') return '';
        const otros = est.colecta.filas.filter(c => c.id !== f.cobroId && L.claveRecibo(c.recibo) === clave);
        if (!otros.length) return '';
        return 'Ese recibo ya está en: ' + L.listaNombres(otros.slice(0, 3).map(c => filaDeCobro(c).alumno + ' (' + L.fechaCorta(c.fecha) + ')'))
            + '. Si es el mismo recibo para hermanos, está bien.';
    }

    function usadosEnColecta(clave) {
        const vistos = new Map();
        ((est.colecta && est.colecta.filas) || []).forEach(c => { if (c[clave]) vistos.set(L.normalizar(c[clave]), c[clave]); });
        return Array.from(vistos.values()).sort((a, b) => a.localeCompare(b, 'es'));
    }

    async function guardarInscripcion() {
        const f = est.form;
        if (!f || f.tipo !== 'colecta' || f.guardando) return;
        const d = f.datos;
        const grupoNuevo = f.crear ? Object.assign({ deporte: f.deporte }, f.nuevo) : null;
        const esNuevo = !f.id && !f.alumnoId;
        const apoderados = esNuevo ? f.apoderados.map(ap => Object.assign({}, ap)) : [];
        // Un adulto puede dejar su propio número sin apoderado.
        if (esNuevo && apoderados[0].celular.trim() && !apoderados[0].nombre.trim() && L.edadEscrita(d, hoy()) >= L.MAYORIA_DE_EDAD) apoderados[0].nombre = L.nombreCompleto(d);
        const errores = L.validarInscripcion(Object.assign({}, d, { alumnoId: f.alumnoId, meses: f.meses, grupoNuevo, apoderados, sinPago: !f.conPago }), { hoy: hoy(), alumnos: est.alumnos, corrigiendo: Boolean(f.id) });
        if (errores.length) {
            f.errores = errores;
            if (esNuevo && tieneMasDatos(f)) f.mas = true;
            pintar();
            enfocarErrores();
            return;
        }
        const limpio = texto => String(texto || '').trim().replace(/\s+/g, ' ');
        const existente = f.alumnoId ? alumnoPorId(f.alumnoId) : null;
        const grupo = grupoNuevo || grupoPorId(d.grupoId);
        const mixto = d.forma_pago === 'mixto' ? L.sumarMixto(d) : null;
        const pago = {
            fecha: d.fecha, recibo: limpio(d.recibo), meses: f.meses.slice().sort(), importe: mixto ? mixto.total : L.leerImporte(d.importe), forma_pago: d.forma_pago,
            importe_yape: mixto ? mixto.yape : null,
            numero_yape: d.forma_pago === 'efectivo' ? '' : limpio(d.numero_yape),
            asesor: limpio(d.asesor), promo: limpio(d.promo), medio: (f.id ? '' : medioAnterior(f.alumnoId)) || limpio(d.medio),
            curso: grupo ? L.textoCurso(grupo) : '', horario: grupo ? L.textoHorario(grupo) : ''
        };
        const ficha = esNuevo ? fichaEscrita(d) : null;
        const contactos = apoderadosEscritos(apoderados);
        if (!f.id) {
            // El cobro guarda también los nombres escritos, por si después se elimina al alumno.
            const fila = L.filaColecta({ fecha: d.fecha, meses: [] }, existente || Object.assign(fichaComoFila(ficha), { apoderados: contactos }));
            Object.assign(pago, { alumno: fila.alumno, apoderado: fila.apoderado, contacto: fila.contacto, edad: fila.edad ? String(fila.edad) : '' });
        }
        f.errores = [];
        f.guardando = true;
        pintar();
        const ganado = f.conPago ? await reciboGanado(f) : null;
        if (ganado) {
            const usado = f.reciboSugerido;
            f.reciboSugerido = L.siguienteRecibo(est.colecta && est.colecta.estado === 'listo' ? est.colecta.filas : [ganado]);
            d.recibo = f.reciboSugerido;
            f.guardando = false;
            f.errores = ['Otra persona acaba de usar el recibo ' + usado + ' (' + ganado.alumno + '). Ahora sale ' + f.reciboSugerido + ': revísalo y toca «Guardar» otra vez.'];
            guardarBorradorColecta();
            if (est.form === f) {
                pintar();
                enfocarErrores();
            }
            return;
        }
        let respuesta;
        try {
            respuesta = await conTiempo(f.id
                ? est.sb.rpc('academia_corregir_colecta', { p_id: f.id, p_grupo: d.grupoId || null, p_pago: pago })
                : est.sb.rpc('academia_registrar', {
                    p_id: f.cobroId, p_alumno_id: f.alumnoId, p_alumno: ficha, p_apoderados: contactos, p_grupo: f.crear ? null : d.grupoId, p_grupo_nuevo: grupoNuevo,
                    p_meses: pago.meses, p_pago: f.conPago ? pago : null
                }));
        } catch (error) {
            respuesta = { error };
        }
        const datos = Array.isArray(respuesta.data) ? respuesta.data[0] : respuesta.data;
        const guardado = f.id ? datos && { alumno_id: datos.alumno_id, grupo_id: datos.grupo_id, cobro: datos } : datos;
        if (respuesta.error || !guardado || !(f.id ? datos.id : guardado.alumno_id || guardado.cobro)) {
            // Sin pago no hay recibo que reconocer: si el primer intento sí guardó al alumno, se busca por su DNI o nombre.
            const id = esNuevo && respuesta.error && respuesta.error.code === '23505' ? await yaSeHabiaGuardado(ficha) : null;
            f.guardando = false;
            if (id) {
                await refrescarAlumno(id, null);
                if (alumnoPorId(id)) f.alumnoId = id;
                f.errores = ['El alumno ya había quedado registrado antes del corte de señal. Toca «Guardar» otra vez para terminar.'];
            } else {
                f.errores = [mensajeError(respuesta.error || 'sin respuesta')];
            }
            if (respuesta.error && respuesta.error.code === '23503') cargarTodo({ silencioso: true });
            if (est.form === f) {
                pintar();
                enfocarErrores();
            }
            return;
        }
        const cobro = guardado.cobro;
        if (!grupoPorId(guardado.grupo_id) && grupoNuevo) {
            est.grupos.push({ id: guardado.grupo_id, deporte: f.deporte, nombre: limpio(f.nuevo.nombre), dias: f.nuevo.dias.slice().sort((a, b) => a - b), hora_inicio: f.nuevo.hora_inicio, hora_fin: f.nuevo.hora_fin, profesor: null, cupo: null, activo: true });
        }
        if (guardado.alumno_id) {
            const enGrupos = existente ? inscripcionesActivas(existente).map(i => i.grupo_id).filter(g => g !== guardado.grupo_id) : [];
            await refrescarAlumno(guardado.alumno_id, f.id ? null : {
                alumno: existente ? { activo: true } : fichaComoFila(ficha), apoderados: existente ? existente.apoderados || [] : contactos,
                grupos: enGrupos.concat(guardado.grupo_id), desde: pago.meses[0] + '-01', grupoId: guardado.grupo_id, meses: pago.meses
            });
        }
        if (cobro) ponerEnColecta(cobro);
        f.guardando = false;
        if (!f.id) {
            borrarBorradorColecta();
            est.repetir = { fecha: pago.fecha, meses: pago.meses, asesor: pago.asesor, deporte: f.deporte };
        }
        if (est.form !== f) return;
        est.form = null;
        // Si falta correr el SQL nuevo, el cobro se guarda igual, pero la nube no recibe estos dos datos.
        const faltaSql = cobro && !('medio' in cobro) && (pago.numero_yape || pago.medio);
        if (faltaSql) avisar('El cobro se guardó, pero sin el número de Yape ni el medio de informes: el administrador tiene que correr otra vez academia_supabase.sql en Supabase.', 'error');
        if (f.id) {
            if (!faltaSql) avisar('Cambios guardados');
            location.hash = '#colecta/' + mesDe(cobro.fecha);
        } else if (cobro && !mismoCobro(cobro, pago)) {
            // El primer intento sí se había guardado y después se cambió algo: se abre para revisarlo.
            avisar('Este cobro ya se había guardado antes con otros datos. Revísalo.', 'error');
            location.hash = '#recibo/' + cobro.id;
        } else {
            est.reciente = { alumnoId: guardado.alumno_id, grupoId: guardado.grupo_id, meses: pago.meses, soloPago: f.soloPago, cobro };
            location.hash = '#alumno/' + guardado.alumno_id;
        }
    }

    function mismoCobro(fila, pago) {
        const nuevosIguales = !('medio' in fila) || ((fila.numero_yape || '') === pago.numero_yape && (fila.medio || '') === pago.medio);
        return nuevosIguales && fila.fecha === pago.fecha && Number(fila.importe) === pago.importe && fila.forma_pago === pago.forma_pago && Number(fila.importe_yape || 0) === Number(pago.importe_yape || 0) && fila.alumno === pago.alumno && fila.curso === pago.curso
            && (fila.recibo || '') === pago.recibo && (fila.asesor || '') === pago.asesor && (fila.promo || '') === pago.promo && fila.meses.join() === pago.meses.join();
    }

    async function descargarExcelColecta(mes) {
        const datos = datosColecta();
        if (datos.estado !== 'listo') return;
        avisar('Preparando el Excel…');
        let ExcelJS;
        try {
            ExcelJS = await cargarExcelJS();
        } catch (error) {
            avisar(error.message, 'error');
            return;
        }
        const cobros = datos.filas.filter(c => mesDe(c.fecha) === mes).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.creado_en).localeCompare(String(b.creado_en)));
        const libro = new ExcelJS.Workbook();
        libro.creator = 'Academia';
        const hoja = libro.addWorksheet('Colecta');
        hoja.columns = [
            { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
            { header: 'N° de recibo', key: 'recibo', width: 13 },
            { header: 'Apoderado', key: 'apoderado', width: 28 },
            { header: 'Alumno', key: 'alumno', width: 28 },
            { header: 'Número de contacto', key: 'contacto', width: 19 },
            { header: 'Edad', key: 'edad', width: 7 },
            { header: 'Curso', key: 'curso', width: 22 },
            { header: 'Horario', key: 'horario', width: 32 },
            { header: 'Mes inscrito', key: 'mes', width: 22 },
            { header: 'Importe', key: 'importe', width: 13, style: { numFmt: '"S/" #,##0.00' } },
            { header: 'Forma de pago', key: 'forma', width: 15 },
            { header: 'En efectivo', key: 'efectivo', width: 13, style: { numFmt: '"S/" #,##0.00' } },
            { header: 'En Yape', key: 'yape', width: 13, style: { numFmt: '"S/" #,##0.00' } },
            { header: 'Número de Yape', key: 'numeroYape', width: 17 },
            { header: 'Asesor de ventas', key: 'asesor', width: 20 },
            { header: 'Promo', key: 'promo', width: 22 },
            { header: 'Medio de informes', key: 'medio', width: 19 },
            { header: 'DNI del alumno', key: 'documento', width: 15 }
        ];
        cobros.forEach(c => {
            const fila = filaDeCobro(c);
            const [y, m, dia] = c.fecha.split('-').map(Number);
            const partes = L.partesPago(c);
            hoja.addRow({
                fecha: new Date(Date.UTC(y, m - 1, dia)), recibo: c.recibo || '', apoderado: fila.apoderado, alumno: fila.alumno, contacto: fila.contacto, edad: fila.edad,
                curso: fila.curso, horario: fila.horario, mes: fila.mes, importe: Number(c.importe), forma: L.FORMAS_PAGO[c.forma_pago] || c.forma_pago,
                efectivo: partes.efectivo || null, yape: partes.yape || null, numeroYape: c.numero_yape || '', asesor: c.asesor || '', promo: c.promo || '', medio: c.medio || '', documento: fila.documento
            });
        });
        const resumen = L.resumenColecta(cobros);
        hoja.addRow({});
        [['Yape', resumen.yape], ['Efectivo', resumen.efectivo], ['TOTAL', resumen.total]].forEach(([mesTexto, importe]) => { hoja.addRow({ mes: mesTexto, importe }).font = { bold: true }; });
        hoja.getRow(1).font = { bold: true };
        hoja.views = [{ state: 'frozen', ySplit: 1 }];
        hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: cobros.length + 1, column: hoja.columns.length } };
        await descargarLibro(libro, 'Academia - colecta ' + L.nombreMes(mes) + '.xlsx');
        avisar('Excel descargado');
    }

    // ---------- Eliminar para siempre (solo el administrador) ----------

    const ELIMINAR = {
        alumno: { rpc: 'academia_eliminar_alumno', volver: '#alumnos', listo: 'Alumno eliminado' },
        grupo: { rpc: 'academia_eliminar_grupo', volver: '#horarios', listo: 'Horario eliminado' },
        cobro: { volver: '#colecta', listo: 'Cobro eliminado' }
    };

    function panelEliminar(tipo, id) {
        if (!puedeEliminar()) return '';
        const e = est.eliminar;
        if (!e || e.tipo !== tipo || e.id !== id) {
            return '<button type="button" class="boton boton-texto boton-borrar" data-accion="pedir-eliminar" data-tipo="' + tipo + '" data-id="' + id + '" data-foco="pedir-eliminar">' + icono('trash-2')
                + (tipo === 'cobro' ? 'Eliminar este cobro' : 'Eliminar para siempre') + '</button>';
        }
        let titulo = '¿Eliminar este cobro?';
        let puntos = [];
        if (tipo === 'alumno') {
            const a = alumnoPorId(id);
            titulo = '¿Eliminar a ' + L.nombreCompleto(a) + ' para siempre?';
            puntos = ['Se borran sus datos, sus apoderados y sus horarios.', e.listas ? 'Se borra su asistencia: ' + plural(e.listas, 'clase marcada', 'clases marcadas') + '.' : '',
                e.cobros ? (e.cobros === 1 ? 'Su cobro se queda' : 'Sus ' + e.cobros + ' cobros se quedan') + ' en la colecta, para que la plata cuadre.' : '',
                a.activo ? 'Si solo dejó de venir, mejor usa «Dar de baja»: así no pierdes sus datos.' : ''];
        } else if (tipo === 'grupo') {
            const g = grupoPorId(id);
            const n = est.alumnos.filter(a => a.activo && inscripcionEn(a, id)).length;
            titulo = '¿Eliminar el horario ' + g.nombre + ' para siempre?';
            puntos = [n ? (n === 1 ? '1 alumno se queda' : n + ' alumnos se quedan') + ' sin este horario, pero no se borra' + (n === 1 ? '' : 'n') + '.' : 'No tiene alumnos.',
                e.listas ? 'Se ' + (e.listas === 1 ? 'borra 1 lista' : 'borran ' + e.listas + ' listas') + ' de asistencia de este horario, de todos los meses.' : '',
                e.cobros ? (e.cobros === 1 ? 'Su cobro se queda' : 'Sus ' + e.cobros + ' cobros se quedan') + ' en la colecta.' : '',
                g.activo ? 'Si solo terminó la temporada, mejor usa «Desactivar horario»: así no pierdes la asistencia.' : ''];
        } else {
            const c = cobroPorId(id);
            // Si tiene otros cobros en ese horario, deja de estar inscrito en los meses que solo pagaba con este.
            const otros = est.colecta.filas.filter(x => x.id !== c.id && x.alumno_id === c.alumno_id && x.grupo_id === c.grupo_id);
            const pierde = otros.length ? c.meses.filter(m => !otros.some(x => x.meses.includes(m))) : [];
            puntos = ['Se borran ' + L.importeBonito(c.importe) + ' de la colecta.',
                !c.alumno_id ? '' : pierde.length ? 'El alumno sigue registrado, pero ya no saldrá en la lista de ' + L.mesesSinAnio(pierde) + '.' : 'El alumno sigue registrado y en su horario.'];
        }
        return '<section class="tarjeta tarjeta-error" id="panel-eliminar" role="alertdialog" aria-labelledby="titulo-eliminar" tabindex="-1"><h2 class="subtitulo" id="titulo-eliminar">' + esc(titulo) + '</h2>'
            + (e.estado === 'contando' ? '<p class="texto-2">Revisando qué se borraría…</p>'
                : (e.estado === 'sin_conteo' ? '' : '<ul class="lista-puntos">' + puntos.filter(Boolean).map(p => '<li>' + esc(p) + '</li>').join('') + '</ul><p><strong>No se puede deshacer.</strong></p>'))
            + (e.error ? '<p class="error-texto" role="alert">' + esc(e.error) + '</p>' : '')
            + '<div class="botones-fila"><button type="button" class="boton boton-secundario" data-accion="cancelar-eliminar">No eliminar</button>'
            + (e.estado === 'listo' || e.estado === 'borrando'
                ? '<button type="button" class="boton boton-rojo" data-accion="eliminar" data-foco="eliminar"' + (e.estado === 'borrando' ? ' disabled' : '') + '>' + (e.estado === 'borrando' ? 'Eliminando…' : 'Sí, eliminar') + '</button>' : '')
            + '</div></section>';
    }

    // Primero cuenta lo que se perdería, para decirlo antes de borrar.
    async function pedirEliminar(tipo, id) {
        const e = { tipo, id, estado: tipo === 'cobro' ? 'listo' : 'contando', listas: 0, cobros: 0, error: '' };
        est.eliminar = e;
        pintar();
        const panel = document.getElementById('panel-eliminar');
        if (panel) {
            panel.focus({ preventScroll: true });
            panel.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        if (tipo === 'cobro') return;
        const columna = tipo === 'alumno' ? 'alumno_id' : 'grupo_id';
        const contar = async tabla => {
            const { count, error } = await conTiempo(est.sb.from(tabla).select('id', { count: 'exact', head: true }).eq(columna, id));
            if (error) throw error;
            return count || 0;
        };
        try {
            [e.listas, e.cobros] = await Promise.all([contar(tipo === 'alumno' ? 'academia_asistencias' : 'academia_clases'), contar('academia_colecta')]);
            e.estado = 'listo';
        } catch (error) {
            e.estado = 'sin_conteo';
            e.error = mensajeError(error);
        }
        if (est.eliminar === e) pintar();
    }

    async function eliminarParaSiempre() {
        const e = est.eliminar;
        if (!e || e.estado !== 'listo' || !puedeEliminar()) return;
        const plan = ELIMINAR[e.tipo];
        e.estado = 'borrando';
        e.error = '';
        pintar();
        let respuesta;
        try {
            respuesta = await conTiempo(plan.rpc
                ? est.sb.rpc(plan.rpc, { p_id: e.id })
                : est.sb.from('academia_colecta').delete().eq('id', e.id).select('id'));
            if (!respuesta.error && !plan.rpc && !(respuesta.data || []).length) respuesta = { error: { code: 'P0002', message: 'No se eliminó: puede que ya no exista. Actualiza los datos.' } };
        } catch (error) {
            respuesta = { error };
        }
        if (respuesta.error) {
            e.estado = 'listo';
            e.error = 'No se eliminó. ' + mensajeError(respuesta.error);
            if (est.eliminar === e) pintar();
            return;
        }
        const cobro = e.tipo === 'cobro' ? cobroPorId(e.id) : null;
        olvidarEliminado(e.tipo, e.id);
        if (cobro && cobro.alumno_id) refrescarAlumno(cobro.alumno_id, null).then(pintar); // la nube le quitó los meses de ese cobro
        avisar(plan.listo);
        if (est.eliminar !== e) {
            pintar();
            return;
        }
        est.eliminar = null;
        est.form = null;
        location.hash = plan.volver + (cobro ? '/' + mesDe(cobro.fecha) : '');
    }

    function olvidarEliminado(tipo, id) {
        if (tipo === 'cobro') {
            if (est.colecta) est.colecta = Object.assign({}, est.colecta, { filas: est.colecta.filas.filter(c => c.id !== id) });
            return;
        }
        // La colecta se vuelve a pedir: sus filas perdieron el enlace con lo eliminado.
        est.colecta = null;
        const meses = Object.values(est.meses);
        if (tipo === 'alumno') {
            est.alumnos = est.alumnos.filter(a => a.id !== id);
            meses.forEach(m => m.clases.forEach(c => { c.asistencias = (c.asistencias || []).filter(x => x.alumno_id !== id); }));
            return;
        }
        est.grupos = est.grupos.filter(g => g.id !== id);
        est.alumnos.forEach(a => { a.inscripciones = (a.inscripciones || []).filter(i => i.grupo_id !== id); });
        meses.forEach(m => { m.clases = m.clases.filter(c => c.grupo_id !== id); });
        try {
            Object.keys(localStorage).filter(clave => clave.startsWith(PREFIJO_LISTA + id + '_')).forEach(clave => localStorage.removeItem(clave));
        } catch (error) { /* nada */ }
    }

    // ---------- Horarios ----------

    function vistaHorarios() {
        const deporte = est.deporte.horarios;
        const acciones = (puedeHorarios() ? '<a class="boton boton-primario boton-chico" href="#nuevo-horario">' + icono('plus') + 'Nuevo</a>' : '') + botonActualizar();
        const delDeporte = g => deporte === 'todos' || g.deporte === deporte;
        const activos = L.ordenarGrupos(est.grupos.filter(g => g.activo && delDeporte(g)));
        const inactivos = L.ordenarGrupos(est.grupos.filter(g => !g.activo && delDeporte(g)));
        let cuerpo = '';
        if (!est.grupos.length) {
            cuerpo = vacioSinHorarios();
        } else {
            Object.keys(L.DEPORTES).forEach(dep => {
                const lista = activos.filter(g => g.deporte === dep);
                if (lista.length) cuerpo += '<h2 class="subtitulo deporte-' + dep + '">' + L.DEPORTES[dep] + '</h2><ul class="lista-tarjetas">' + lista.map(tarjetaGrupoLista).join('') + '</ul>';
            });
            if (!activos.length) cuerpo += '<div class="vacio"><p>No hay horarios activos' + (deporte === 'todos' ? '' : ' de ' + L.DEPORTES[deporte].toLowerCase()) + '.</p></div>';
            if (inactivos.length) {
                cuerpo += '<details class="otros"><summary>Horarios desactivados (' + inactivos.length + ')</summary><ul class="lista-tarjetas">'
                    + inactivos.map(tarjetaGrupoLista).join('') + '</ul></details>';
            }
        }
        return { html: cabecera('Horarios', { extra: selectorDeporte('horarios', deporte, true), acciones }) + '<main class="contenido">' + tarjetaFechas() + cuerpo + '</main>', tab: 'horarios' };
    }

    // ---------- Cuándo abre y cuándo cierra la academia (lo pone solo el administrador) ----------

    function tarjetaFechas() {
        const t = est.cal.vigente(hoy());
        if (!t.puesta) return avisoFaltanFechas();
        const texto = (hoy() < t.abre ? 'Abre' : 'Abrió') + ' el ' + L.fechaLarga(t.abre) + ' y ' + (hoy() <= t.cierra ? 'cierra' : 'cerró') + ' el ' + L.fechaLarga(t.cierra) + '.';
        return '<section class="tarjeta"><div class="fila-entre"><strong class="titulo-tarjeta">Academia ' + t.anio + '</strong>'
            + (puedeHorarios() ? '<a class="boton boton-secundario boton-chico" href="#temporada">' + icono('pencil') + 'Cambiar fechas</a>' : '') + '</div>'
            + '<span class="texto-2">' + esc(texto) + '</span></section>';
    }

    // Cada año hay que volver a ponerlas: se le recuerda al administrador hasta que lo haga.
    function avisoFaltanFechas() {
        const t = est.cal.vigente(hoy());
        if (t.puesta || !puedeHorarios()) return '';
        return '<div class="nota-caja nota-ambar">' + icono('calendar-clock') + '<div class="nota-con-boton"><strong>Falta poner cuándo abre y cuándo cierra la academia en ' + t.anio + '.</strong>'
            + '<a class="boton boton-primario boton-chico" href="#temporada">Poner fechas</a></div></div>';
    }

    function vistaTemporada() {
        const volver = { href: '#horarios', texto: 'Horarios' };
        if (!puedeHorarios()) return noEncontrado('Solo el administrador puede poner cuándo abre y cuándo cierra la academia.', volver);
        const ruta = location.hash;
        if (!est.form || est.form.ruta !== ruta) {
            const t = est.cal.vigente(hoy());
            est.form = { tipo: 'temporada', ruta, anio: t.anio, datos: { abre: t.puesta ? t.abre : '', cierra: t.puesta ? t.cierra : '' }, errores: [], guardando: false };
        }
        const f = est.form;
        const limites = { tipo: 'date', min: (f.anio - 1) + '-08-01', max: f.anio + '-07-31' };
        const cuerpo = (f.errores.length
            ? '<div class="errores" id="errores-form" role="alert" tabindex="-1"><strong>Revisa esto:</strong><ul>' + f.errores.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>' : '')
            + '<form data-form="temporada" class="formulario" novalidate><section class="tarjeta">'
            + campo('temporada.abre', 'Abre (primer día de clases)', f.datos.abre, limites)
            + campo('temporada.cierra', 'Cierra (último día de clases)', f.datos.cierra, limites)
            + '<p class="aviso-campo" id="texto-temporada" aria-live="polite">' + esc(textoTemporada(f)) + '</p></section></form>'
            + '<p class="texto-2">Fuera de esas fechas no se pide pasar lista ni se cuentan faltas. Si después deciden seguir en marzo, vuelve aquí y cambia el último día.</p>';
        const barra = '<div class="barra-accion"><div class="botones-fila"><a class="boton boton-secundario" href="' + volver.href + '">Cancelar</a>'
            + '<button type="button" class="boton boton-primario" data-accion="guardar-temporada" data-foco="guardar-temporada"' + (f.guardando ? ' disabled' : '') + '>'
            + (f.guardando ? 'Guardando…' : 'Guardar') + '</button></div></div>';
        return { html: cabecera('Fechas de ' + f.anio, { volver, sobretitulo: 'Cuándo abre y cuándo cierra' }) + '<main class="contenido con-barra">' + cuerpo + '</main>' + barra, sinNav: true, tab: 'horarios' };
    }

    // Lo que pasará con las fechas escritas, para revisarlo antes de guardar.
    function textoTemporada(f) {
        if (L.validarTemporada(f.datos, f.anio).length) return '';
        const { abre, cierra } = f.datos;
        return 'Habrá clases del ' + L.fechaLarga(abre) + ' al ' + L.fechaLarga(cierra) + '. Al inscribir se podrá elegir ' + L.mesesSinAnio(L.calendario([{ anio: f.anio, abre, cierra }]).de(cierra).meses) + '.';
    }

    async function guardarTemporada() {
        const f = est.form;
        if (!f || f.tipo !== 'temporada' || f.guardando) return;
        const { abre, cierra } = f.datos;
        f.errores = L.validarTemporada(f.datos, f.anio);
        if (f.errores.length) {
            pintar();
            enfocarErrores();
            return;
        }
        f.guardando = true;
        pintar();
        let respuesta;
        try {
            // Listas que hoy se ven y quedarían fuera de las fechas nuevas.
            const antes = est.cal.de(f.anio + '-01');
            const listas = await traerTodo(() => est.sb.from('academia_clases').select('id,fecha,estado').gte('fecha', antes.abre).lte('fecha', antes.cierra).order('id'));
            const fuera = listas.filter(c => c.estado === 'dictada' && (c.fecha < abre || c.fecha > cierra)).length;
            if (fuera && !window.confirm((fuera === 1 ? 'Hay 1 lista guardada' : 'Hay ' + fuera + ' listas guardadas') + ' fuera de esas fechas. No se '
                + (fuera === 1 ? 'borra, pero ya no se verá ni contará' : 'borran, pero ya no se verán ni contarán') + '. ¿Guardar las fechas?')) {
                f.guardando = false;
                pintar();
                return;
            }
            respuesta = await conTiempo(est.sb.from('academia_temporadas').upsert({ anio: f.anio, abre, cierra }).select('*').single());
        } catch (error) {
            respuesta = { error };
        }
        f.guardando = false;
        if (respuesta.error || !respuesta.data) {
            f.errores = [mensajeError(respuesta.error || 'sin respuesta')];
            if (est.form === f) {
                pintar();
                enfocarErrores();
            }
            return;
        }
        ponerTemporadas(est.temporadas.filter(t => Number(t.anio) !== f.anio).concat(respuesta.data));
        est.meses = {}; // cambió qué días cuentan: se vuelven a traer
        avisar('Fechas guardadas');
        if (est.form === f) {
            est.form = null;
            location.hash = '#horarios';
        }
    }

    function tarjetaGrupoLista(g) {
        const n = alumnosDelGrupo(g.id).length;
        const lleno = g.cupo && n >= g.cupo;
        return '<li><a class="tarjeta tarjeta-enlace borde-' + g.deporte + '" href="#horario/' + g.id + '">'
            + '<div class="fila-entre"><strong class="titulo-tarjeta">' + esc(g.nombre) + '</strong>'
            + '<span class="pildora ' + (lleno ? 'pildora-ambar' : 'pildora-gris') + '">' + (g.cupo ? n + ' de ' + g.cupo : plural(n, 'alumno', 'alumnos')) + (lleno ? ' · lleno' : '') + '</span></div>'
            + '<span class="dias-chips">' + (g.dias || []).slice().sort((a, b) => a - b).map(d => '<span class="dia-chip">' + L.DIAS_CORTOS[d] + '</span>').join('') + '</span>'
            + '<span class="texto-2">' + icono('clock') + esc(L.rangoHoras(g)) + (g.profesor ? ' · ' + esc(g.profesor) : '') + '</span>'
            + '</a></li>';
    }

    function vistaGrupo(id) {
        const g = grupoPorId(id);
        const volver = { href: '#horarios', texto: 'Horarios' };
        if (!g) return noEncontrado('No se encontró ese horario.', volver);
        const hoyISO = hoy();
        const alumnos = alumnosDelGrupo(g.id);
        const acciones = puedeHorarios() ? '<a class="boton boton-secundario boton-chico" href="#editar-horario/' + g.id + '">' + icono('pencil') + 'Editar</a>' : '';
        let cuerpo = '<section class="tarjeta borde-' + g.deporte + '">'
            + '<span class="texto-deporte deporte-' + g.deporte + '">' + L.DEPORTES[g.deporte] + (g.activo ? '' : ' · desactivado') + '</span>'
            + '<span class="titulo-tarjeta">' + esc(L.textoDias(g.dias)) + ' · ' + esc(L.rangoHoras(g)) + '</span>'
            + (g.profesor ? '<span class="texto-2">' + icono('circle-user') + esc(g.profesor) + '</span>' : '')
            + '<span class="texto-2">' + (g.cupo ? alumnos.length + ' de ' + g.cupo + ' alumnos' : plural(alumnos.length, 'alumno', 'alumnos')) + '</span></section>';
        cuerpo += '<div class="botones-columna">'
            + (g.activo && est.cal.hayClases(hoyISO) && (g.dias || []).includes(L.diaSemana(hoyISO)) && (!alumnos.length || alumnosDeLista(g.id, mesDe(hoyISO)).length) ? '<a class="boton boton-primario" href="#pasar/' + g.id + '/' + hoyISO + '">' + icono('clipboard-check') + 'Pasar lista de hoy</a>' : '')
            + '<a class="boton boton-secundario" href="#mes/' + g.id + '/' + mesDe(hoyISO) + '">' + icono('table') + 'Lista del mes</a>'
            + (puedeAlumnos() && g.activo ? '<a class="boton boton-secundario" href="#inscribir/horario/' + g.id + '">' + icono('user-plus') + 'Inscribir alumno</a>' : '')
            + '</div>';
        const lista = quienes => '<ul class="lista-alumnos">' + quienes.map(a => {
            const contacto = L.contactoDe(a);
            const edad = L.edadDe(a, hoyISO);
            const nota = notaInscripcion(a, g.id);
            return '<li><a class="item-alumno" href="#alumno/' + a.id + '"><span class="avatar avatar-' + g.deporte + '" aria-hidden="true">' + esc(L.iniciales(a)) + '</span>'
                + '<span class="item-texto"><span class="nombre">' + esc(L.nombreCompleto(a)) + '</span>'
                + '<span class="texto-2">' + (edad !== null ? plural(edad, 'año', 'años') : '')
                + (contacto ? ' · ' + esc(contacto.etiqueta) + ' ' + esc(L.celularBonito(contacto.celular)) : '') + '</span>'
                + (nota ? '<span class="nota tono-ambar">' + esc(nota) + '</span>' : '') + '</span>'
                + '<span class="item-lado">' + icono('chevron-right') + '</span></a></li>';
        }).join('') + '</ul>';
        const aparte = sinRegistrar(g.id, mesActual());
        cuerpo += '<h2 class="subtitulo">Alumnos (' + alumnos.length + ')</h2>' + (alumnos.length ? lista(alumnos)
            : '<p class="texto-2">' + (aparte.length ? 'Todavía nadie está registrado para ' + soloMes(mesActual()) + '.' : 'Todavía no hay alumnos en este horario.') + '</p>');
        if (aparte.length) cuerpo += '<h2 class="subtitulo">Sin registrar para ' + soloMes(mesActual()) + ' (' + aparte.length + ')</h2>' + lista(aparte);
        if (puedeHorarios()) {
            cuerpo += g.activo
                ? '<button type="button" class="boton boton-peligro" data-accion="desactivar-grupo" data-id="' + g.id + '">Desactivar horario</button>'
                : '<button type="button" class="boton boton-secundario" data-accion="activar-grupo" data-id="' + g.id + '">Volver a activar</button>';
        }
        cuerpo += panelEliminar('grupo', g.id);
        return { html: cabecera(g.nombre, { volver, sobretitulo: 'Horario', acciones }) + '<main class="contenido">' + cuerpo + '</main>', tab: 'horarios' };
    }

    function vistaFormGrupo(id) {
        const volver = id ? { href: '#horario/' + id, texto: 'Horario' } : { href: '#horarios', texto: 'Horarios' };
        if (!puedeHorarios()) return noEncontrado('Solo el administrador puede crear o cambiar horarios.', volver);
        const g = id ? grupoPorId(id) : null;
        if (id && !g) return noEncontrado('No se encontró ese horario.', volver);
        const ruta = location.hash;
        if (!est.form || est.form.ruta !== ruta) {
            est.form = {
                tipo: 'grupo', ruta, id: g ? g.id : null, errores: [], guardando: false,
                datos: g
                    ? { deporte: g.deporte, nombre: g.nombre, dias: (g.dias || []).slice(), hora_inicio: String(g.hora_inicio).slice(0, 5), hora_fin: String(g.hora_fin).slice(0, 5), profesor: g.profesor || '', cupo: g.cupo ? String(g.cupo) : '' }
                    : { deporte: L.DEPORTES[est.deporte.horarios] ? est.deporte.horarios : 'natacion', nombre: '', dias: [], hora_inicio: '', hora_fin: '', profesor: '', cupo: '' }
            };
        }
        const f = est.form;
        const d = f.datos;
        let cuerpo = f.errores.length
            ? '<div class="errores" id="errores-form" role="alert" tabindex="-1"><strong>Revisa esto:</strong><ul>' + f.errores.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>'
            : '';
        cuerpo += '<form data-form="grupo" class="formulario" novalidate><section class="tarjeta">'
            + '<fieldset class="campo"><legend>Deporte</legend><div class="segmentado' + (COLUMNAS[Object.keys(L.DEPORTES).length] || '') + '" role="group" aria-label="Deporte">' + Object.keys(L.DEPORTES).map(dep =>
                '<button type="button" class="seg-' + dep + '" data-accion="grupo-deporte" data-valor="' + dep + '" data-foco="gdep-' + dep + '" aria-pressed="' + (d.deporte === dep) + '">' + L.DEPORTES[dep] + '</button>').join('') + '</div></fieldset>'
            + campo('grupo.nombre', 'Nombre del grupo', d.nombre, { maxlength: 60, ayuda: 'Por ejemplo: Básico, Intermedio, Sub-12, Adultos.' })
            + '<fieldset class="campo"><legend>Días de clase</legend><div class="dias-semana">' + [1, 2, 3, 4, 5, 6, 7].map(n =>
                '<button type="button" class="dia-boton" data-accion="grupo-dia" data-valor="' + n + '" data-foco="gdia-' + n + '" aria-pressed="' + d.dias.includes(n) + '" aria-label="' + L.DIAS[n] + '">' + L.DIAS_MINI[n] + '</button>').join('') + '</div></fieldset>'
            + '<div class="campo-doble">' + campo('grupo.hora_inicio', 'Empieza', d.hora_inicio, { tipo: 'time' }) + campo('grupo.hora_fin', 'Termina', d.hora_fin, { tipo: 'time' }) + '</div>'
            + campo('grupo.profesor', 'Profesor (opcional)', d.profesor, { autocapitalize: 'words', maxlength: 60 })
            + campo('grupo.cupo', 'Cupo máximo (opcional)', d.cupo, { inputmode: 'numeric', maxlength: 3, ayuda: 'Cuántos alumnos entran como máximo.' })
            + '</section></form>';
        const barra = '<div class="barra-accion"><div class="botones-fila">'
            + '<a class="boton boton-secundario" href="' + esc(volver.href) + '">Cancelar</a>'
            + '<button type="button" class="boton boton-primario" data-accion="guardar-grupo" data-foco="guardar-grupo"' + (f.guardando ? ' disabled' : '') + '>'
            + (f.guardando ? 'Guardando…' : 'Guardar horario') + '</button></div></div>';
        return { html: cabecera(id ? 'Editar horario' : 'Nuevo horario', { volver }) + '<main class="contenido con-barra">' + cuerpo + '</main>' + barra, sinNav: true, tab: 'horarios' };
    }

    async function guardarGrupo() {
        const f = est.form;
        if (!f || f.tipo !== 'grupo' || f.guardando) return;
        const d = f.datos;
        const errores = L.validarGrupo(d);
        if (errores.length) {
            f.errores = errores;
            pintar();
            enfocarErrores();
            return;
        }
        const fila = {
            deporte: d.deporte,
            nombre: d.nombre.trim().replace(/\s+/g, ' '),
            dias: d.dias.slice().sort((a, b) => a - b),
            hora_inicio: d.hora_inicio,
            hora_fin: d.hora_fin,
            profesor: d.profesor.trim() || null,
            cupo: String(d.cupo).trim() ? Number(d.cupo) : null
        };
        f.errores = [];
        f.guardando = true;
        pintar();
        const consulta = f.id
            ? est.sb.from('academia_grupos').update(fila).eq('id', f.id).select(SEL_GRUPO).single()
            : est.sb.from('academia_grupos').insert(fila).select(SEL_GRUPO).single();
        let respuesta;
        try {
            respuesta = await conTiempo(consulta);
        } catch (error) {
            respuesta = { error };
        }
        f.guardando = false;
        if (respuesta.error || !respuesta.data) {
            f.errores = [mensajeError(respuesta.error || 'sin respuesta')];
            if (est.form === f) {
                pintar();
                enfocarErrores();
            }
            return;
        }
        const i = est.grupos.findIndex(g => g.id === respuesta.data.id);
        if (i >= 0) est.grupos[i] = respuesta.data;
        else est.grupos.push(respuesta.data);
        avisar('Horario guardado');
        if (est.form === f) {
            est.form = null;
            location.hash = '#horario/' + respuesta.data.id;
        }
    }

    async function cambiarActivoGrupo(id, activo) {
        const g = grupoPorId(id);
        if (!g) return;
        const n = alumnosDelGrupo(id).length;
        const pregunta = activo
            ? '¿Volver a activar ' + g.nombre + '?'
            : '¿Desactivar ' + g.nombre + '? Ya no saldrá para pasar lista.' + (n ? ' Sus ' + plural(n, 'alumno sigue', 'alumnos siguen') + ' registrados.' : '');
        if (!window.confirm(pregunta)) return;
        let respuesta;
        try {
            respuesta = await conTiempo(est.sb.from('academia_grupos').update({ activo }).eq('id', id).select(SEL_GRUPO).maybeSingle());
        } catch (error) {
            respuesta = { error };
        }
        if (respuesta.error || !respuesta.data) {
            avisar(respuesta.error ? mensajeError(respuesta.error) : 'No se pudo cambiar. ¿Tienes permiso?', 'error');
            return;
        }
        est.grupos[est.grupos.findIndex(x => x.id === id)] = respuesta.data;
        avisar(activo ? 'Horario activado' : 'Horario desactivado');
        pintar();
    }

    // ---------- Mi cuenta ----------

    // A propósito no hay "cambiar mi contraseña": las contraseñas las pone y las cambia solo el
    // administrador desde Supabase (ver academia_supabase.sql).
    function vistaCuenta() {
        const u = est.usuario;
        let cuerpo = '<section class="tarjeta"><div class="fila-usuario"><span class="avatar" aria-hidden="true">' + esc(inicialesNombre(u.nombre)) + '</span>'
            + '<div><strong>' + esc(u.nombre) + '</strong><br><span class="texto-2">' + esc(u.email) + '</span><br>'
            + '<span class="pildora pildora-gris">' + esc(ROLES[u.rol] || u.rol) + '</span></div></div>'
            + '<p class="texto-2 chico">' + (u.rol === 'admin'
                ? 'Las contraseñas se crean y se cambian en Supabase, en Authentication → Users.'
                : 'Tu contraseña solo la cambia el administrador de la academia.') + '</p></section>';
        cuerpo += '<div class="botones-columna">'
            + '<button type="button" class="boton boton-secundario" data-accion="actualizar">' + icono('refresh-cw') + 'Actualizar los datos</button>'
            + '<button type="button" class="boton boton-peligro" data-accion="salir">' + icono('log-out') + 'Salir</button></div>';
        if (u.rol === 'admin') {
            cuerpo += '<details class="otros"><summary>Conexión de este celular</summary><p class="texto-2">' + esc(hostDe(leerConexion().url)) + '</p>'
                + '<button type="button" class="boton boton-secundario" data-accion="cambiar-conexion">Cambiar conexión</button></details>';
        }
        cuerpo += '<p class="texto-2 chico">Datos cargados ' + esc(cuandoFue(est.cargadoEn)) + '.</p>';
        return { html: cabecera('Mi cuenta', { volver: { href: '#asistencia', texto: 'Asistencia' }, sinCuenta: true }) + '<main class="contenido">' + cuerpo + '</main>', tab: '' };
    }

    async function salir() {
        borrarBorradorColecta();
        try {
            const { error } = await est.sb.auth.signOut({ scope: 'local' });
            if (error) throw error;
        } catch (error) {
            // Sin señal no se puede avisar al servidor: igual se borra la sesión de este celular.
            try { localStorage.removeItem(CLAVE_SESION); } catch (e) { /* nada */ }
        }
        location.replace(location.pathname + location.search);
    }

    // ---------- Entrar y conectar ----------

    async function entrar(form) {
        const correo = form.correo.value.trim().toLowerCase();
        const clave = form.clave.value;
        est.loginEmail = correo;
        if (!correo || !clave) {
            est.loginError = 'Escribe tu correo y tu contraseña.';
            pintar();
            return;
        }
        const boton = document.getElementById('boton-entrar');
        if (boton) {
            boton.disabled = true;
            boton.textContent = 'Entrando…';
        }
        let respuesta;
        try {
            respuesta = await est.sb.auth.signInWithPassword({ email: correo, password: clave });
        } catch (error) {
            respuesta = { error };
        }
        if (respuesta.error || !respuesta.data || !respuesta.data.session) {
            est.loginError = mensajeErrorEntrar(respuesta.error || {});
            pintar();
            const campoClave = document.getElementById('clave');
            if (campoClave) campoClave.focus();
            return;
        }
        est.loginError = '';
        await alEntrar(respuesta.data.session);
    }

    function conectar(form) {
        const url = form.url.value.trim().replace(/\/+$/, '');
        const key = form.key.value.trim();
        if (!/^https:\/\/[^\s/]+\.[^\s/]+$/i.test(url)) est.conectarError = 'La dirección debe empezar con https:// (por ejemplo https://xxxx.supabase.co).';
        else if (key.length < 20 || /\s/.test(key)) est.conectarError = 'Pega la clave pública completa, sin espacios.';
        else est.conectarError = '';
        if (est.conectarError) {
            pintar();
            return;
        }
        localStorage.setItem(CLAVE_URL, url);
        localStorage.setItem(CLAVE_KEY, key);
        location.replace(location.pathname + location.search);
    }

    // ---------- Excel ----------

    function cargarExcelJS() {
        if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
        if (cargarExcelJS.promesa) return cargarExcelJS.promesa;
        cargarExcelJS.promesa = new Promise((resolver, rechazar) => {
            const script = document.createElement('script');
            script.src = EXCELJS_URL;
            script.onload = () => (window.ExcelJS ? resolver(window.ExcelJS) : rechazar(new Error('No se pudo preparar el Excel.')));
            script.onerror = () => {
                cargarExcelJS.promesa = null;
                script.remove();
                rechazar(new Error('No se pudo descargar la herramienta de Excel. Revisa la señal.'));
            };
            document.head.appendChild(script);
        });
        return cargarExcelJS.promesa;
    }

    async function descargarLibro(libro, nombre) {
        const buffer = await libro.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombre;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    function nombreHoja(texto, usados) {
        const base = texto.replace(/[\\/?*[\]:]/g, '-').slice(0, 28).trim() || 'Hoja';
        let nombre = base;
        for (let n = 2; usados.has(nombre.toLowerCase()); n++) nombre = base.slice(0, 26) + ' ' + n;
        usados.add(nombre.toLowerCase());
        return nombre;
    }

    const RELLENOS = { vino: 'FFDDF3E8', falto: 'FFFDE3E3', suspendida: 'FFE6ECF2' };
    const EXCEL_CELDA = { vino: '✓', falto: 'F', suspendida: '—', pendiente: '', sin_marca: '' };

    async function descargarExcelMes(mes) {
        const datos = est.meses[mes];
        if (!datos || datos.estado !== 'listo') return;
        avisar('Preparando el Excel…');
        let ExcelJS;
        try {
            ExcelJS = await cargarExcelJS();
        } catch (error) {
            avisar(error.message, 'error');
            return;
        }
        const grupos = L.ordenarGrupos(est.grupos.filter(g => g.activo || datos.clases.some(c => c.grupo_id === g.id)));
        if (!grupos.length) {
            avisar('No hay horarios para ese mes.', 'error');
            return;
        }
        const libro = new ExcelJS.Workbook();
        libro.creator = 'Academia';
        const usados = new Set();
        grupos.forEach(grupo => {
            const lista = listaDelGrupo(grupo, mes, datos);
            const hoja = libro.addWorksheet(nombreHoja((PREFIJO_HOJA[grupo.deporte] || '') + grupo.nombre, usados));
            hoja.addRow([L.DEPORTES[grupo.deporte] + ' · ' + grupo.nombre]).font = { bold: true, size: 14 };
            hoja.addRow([L.textoDias(grupo.dias) + ' · ' + L.rangoHoras(grupo) + (grupo.profesor ? ' · Profesor: ' + grupo.profesor : '')]);
            hoja.addRow(['Asistencia de ' + L.nombreMes(mes) + (lista.porcentaje === null ? '' : ' · ' + lista.porcentaje + ' % de asistencia')]);
            hoja.addRow([]);
            const cabeza = hoja.addRow(['N°', 'Alumno', 'Documento'].concat(lista.columnas.map(c => c.diaMini + ' ' + c.dia), ['Vino', 'Faltó', '% asistencia']));
            cabeza.font = { bold: true };
            lista.filas.forEach((f, i) => {
                const conLista = f.vino + f.faltas;
                const fila = hoja.addRow([i + 1, L.nombreCompleto(f.alumno) + (f.alumno.activo ? '' : ' (de baja)'), f.alumno.documento || '']
                    .concat(f.celdas.map(c => EXCEL_CELDA[c]), [f.vino, f.faltas, conLista ? Math.round((f.vino / conLista) * 100) + ' %' : '']));
                f.celdas.forEach((c, j) => {
                    const celda = fila.getCell(4 + j);
                    celda.alignment = { horizontal: 'center' };
                    if (RELLENOS[c]) celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RELLENOS[c] } };
                });
            });
            const pie = hoja.addRow(['', 'Vinieron', ''].concat(lista.totales.map(t => (t === null ? '' : t))));
            pie.font = { bold: true };
            hoja.addRow([]);
            hoja.addRow(['', '✓ vino · F faltó · — no hubo clase · vacío: no se pasó lista']);
            if (!lista.columnas.length) hoja.addRow(['', 'No hubo clases este mes.']);
            hoja.getColumn(1).width = 5;
            hoja.getColumn(2).width = 32;
            hoja.getColumn(3).width = 12;
            lista.columnas.forEach((c, j) => { hoja.getColumn(4 + j).width = 6; });
            hoja.views = [{ state: 'frozen', xSplit: 3, ySplit: 5 }];
        });
        await descargarLibro(libro, 'Academia - asistencia ' + L.nombreMes(mes) + '.xlsx');
        avisar('Excel descargado');
    }

    async function descargarExcelAlumnos() {
        avisar('Preparando el Excel…');
        let ExcelJS;
        try {
            ExcelJS = await cargarExcelJS();
        } catch (error) {
            avisar(error.message, 'error');
            return;
        }
        const hoyISO = hoy();
        const libro = new ExcelJS.Workbook();
        libro.creator = 'Academia';
        const hoja = libro.addWorksheet('Alumnos');
        const maxApoderados = Math.max(1, ...est.alumnos.map(a => (a.apoderados || []).length));
        const columnas = [
            { header: 'Apellidos', key: 'apellidos', width: 24 },
            { header: 'Nombres', key: 'nombres', width: 22 },
            { header: 'Tipo de documento', key: 'tipo', width: 12 },
            { header: 'Documento', key: 'documento', width: 13 },
            { header: 'Nacimiento', key: 'nacimiento', width: 12 },
            { header: 'Edad', key: 'edad', width: 7 }
        ];
        for (let i = 1; i <= maxApoderados; i++) {
            columnas.push(
                { header: 'Apoderado ' + i, key: 'ap' + i, width: 26 },
                { header: 'Parentesco ' + i, key: 'par' + i, width: 12 },
                { header: 'DNI apoderado ' + i, key: 'dni' + i, width: 14 },
                { header: 'Celular apoderado ' + i, key: 'cel' + i, width: 16 }
            );
        }
        columnas.push(
            { header: 'Horarios', key: 'horarios', width: 44 },
            { header: 'Salud', key: 'salud', width: 30 },
            { header: 'Notas', key: 'notas', width: 30 },
            { header: 'Estado', key: 'estado', width: 10 }
        );
        hoja.columns = columnas;
        est.alumnos.slice().sort((a, b) => (a.apellidos + ' ' + a.nombres).localeCompare(b.apellidos + ' ' + b.nombres, 'es')).forEach(a => {
            const fila = {
                apellidos: a.apellidos, nombres: a.nombres, tipo: a.tipo_documento, documento: a.documento || '',
                nacimiento: L.fechaCorta(a.fecha_nacimiento), edad: L.edadDe(a, hoyISO),
                horarios: gruposDelAlumno(a).map(g => L.DEPORTES[g.deporte] + ' ' + g.nombre + ' (' + L.textoDias(g.dias) + ' ' + L.rangoHoras(g) + ')').join('; '),
                salud: a.salud || '', notas: a.notas || '', estado: a.activo ? 'Activo' : 'De baja'
            };
            (a.apoderados || []).slice().sort((x, y) => x.orden - y.orden).forEach((ap, i) => {
                fila['ap' + (i + 1)] = ap.nombre;
                fila['par' + (i + 1)] = ap.parentesco || '';
                fila['dni' + (i + 1)] = ap.documento || '';
                fila['cel' + (i + 1)] = ap.celular || '';
            });
            hoja.addRow(fila);
        });
        hoja.getRow(1).font = { bold: true };
        hoja.views = [{ state: 'frozen', ySplit: 1 }];
        hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
        await descargarLibro(libro, 'Academia - alumnos ' + L.fechaCorta(hoyISO).replace(/\//g, '-') + '.xlsx');
        avisar('Excel descargado');
    }

    // ---------- Acciones ----------

    function elegirDeporte(contexto, valor) {
        if (contexto === 'mes') {
            const visto = grupoPorId(est.ultimoGrupoMes);
            if (visto && visto.deporte === valor) return; // ya está en ese deporte: no se pierde el grupo elegido
            const primero = L.ordenarPorNombre(est.grupos.filter(g => g.activo && g.deporte === valor))[0];
            if (primero) irAGrupoMes(primero.id, Boolean(est.gruposAbiertos));
            else avisar('Todavía no hay horarios de ' + L.DEPORTES[valor].toLowerCase() + '.');
            return;
        }
        est.deporte[contexto] = valor;
        pintar();
    }

    // Cambia algo del formulario de la colecta, guarda el borrador y vuelve a dibujar.
    function enColecta(cambiar) {
        const f = est.form;
        if (!f || f.tipo !== 'colecta' || f.guardando) return;
        cambiar(f);
        guardarBorradorColecta();
        pintar();
    }

    function alternar(lista, valor) {
        if (lista.includes(valor)) lista.splice(lista.indexOf(valor), 1);
        else lista.push(valor);
    }

    const ACCIONES = {
        recargar: () => location.reload(),
        reintentar: () => reintentar(),
        salir: () => salir(),
        actualizar: () => cargarTodo({ silencioso: true, manual: true }),
        'reintentar-mes': el => {
            delete est.meses[el.getAttribute('data-mes')];
            pintar();
        },
        deporte: el => elegirDeporte(el.getAttribute('data-contexto'), el.getAttribute('data-valor')),
        'abrir-grupos': () => {
            est.gruposAbiertos = est.gruposAbiertos ? '' : location.hash;
            pintar();
        },
        'grupo-mes': el => {
            // La lista se cierra: el foco pasa al grupo elegido.
            app.querySelector('[data-foco="abrir-grupos"]').focus({ preventScroll: true });
            irAGrupoMes(el.getAttribute('data-id'), false);
        },
        marcar: el => marcar(el.getAttribute('data-alumno'), el.getAttribute('data-valor')),
        'resto-vino': () => restoVino(),
        'guardar-lista': () => guardarLista('dictada'),
        suspender: () => {
            if (!est.pasar) return;
            est.pasar.modo = 'suspender';
            est.pasar.error = '';
            pintar();
            window.scrollTo(0, 0);
        },
        motivo: el => {
            if (!est.pasar) return;
            est.pasar.motivo = el.getAttribute('data-valor');
            est.pasar.error = '';
            pintar();
        },
        'guardar-suspendida': () => guardarLista('suspendida'),
        'cancelar-suspender': () => {
            if (!est.pasar) return;
            const clase = claseGuardada(est.pasar.grupoId, est.pasar.fecha);
            est.pasar.modo = clase && clase.estado === 'suspendida' ? 'suspendida' : 'lista';
            est.pasar.error = '';
            pintar();
        },
        'pasar-igual': () => {
            if (!est.pasar) return;
            est.pasar.modo = 'lista';
            pintar();
        },
        corregir: () => {
            if (!est.pasar) return;
            est.pasar.modo = 'lista';
            est.pasar.intento = false;
            pintar();
            window.scrollTo(0, 0);
        },
        'solo-faltas': () => {
            est.soloConFaltas = !est.soloConFaltas;
            pintar();
        },
        'ver-bajas': () => {
            est.verBajas = !est.verBajas;
            pintar();
        },
        'mes-ficha': el => {
            est.mesFicha = { id: el.getAttribute('data-id'), mes: el.getAttribute('data-mes') };
            pintar();
        },
        'agregar-apoderado': () => {
            if (!est.form || !est.form.apoderados) return;
            est.form.apoderados.push(apoderadoVacio());
            guardarBorradorColecta();
            pintar();
            const campoNuevo = document.getElementById('f-apoderado-nombre-' + (est.form.apoderados.length - 1));
            if (campoNuevo) campoNuevo.focus();
        },
        'quitar-apoderado': el => {
            if (!est.form || !est.form.apoderados) return;
            est.form.apoderados.splice(Number(el.getAttribute('data-indice')), 1);
            guardarBorradorColecta();
            pintar();
        },
        'form-de-cero': () => {
            borrarBorradorColecta();
            est.form = null;
            pintar();
        },
        'cancelar-form': el => {
            const f = est.form;
            if (f && f.tipo === 'colecta' && !f.id) {
                if (colectaEscrita(f) && !window.confirm('¿Salir sin guardar? Se borrará lo que escribiste.')) return;
                borrarBorradorColecta();
            }
            est.form = null;
            location.hash = el.getAttribute('data-destino') || '#alumnos';
        },
        'guardar-alumno': () => guardarAlumno(),
        'grupo-deporte': el => {
            if (!est.form || est.form.tipo !== 'grupo') return;
            est.form.datos.deporte = el.getAttribute('data-valor');
            pintar();
        },
        'grupo-dia': el => {
            if (!est.form || est.form.tipo !== 'grupo') return;
            const dia = Number(el.getAttribute('data-valor'));
            const dias = est.form.datos.dias;
            if (dias.includes(dia)) dias.splice(dias.indexOf(dia), 1);
            else dias.push(dia);
            pintar();
        },
        'guardar-grupo': () => guardarGrupo(),
        'guardar-temporada': () => guardarTemporada(),
        'ver-sin-registrar': el => {
            const mes = el.getAttribute('data-mes');
            est.verSinRegistrar = est.verSinRegistrar === mes ? '' : mes;
            pintar();
        },
        'solo-sin-dni': () => {
            est.soloSinDni = !est.soloSinDni;
            pintar();
        },
        'forma-colecta': el => {
            est.formaColecta = el.getAttribute('data-valor');
            pintar();
        },
        'reintentar-colecta': () => {
            est.colecta = null;
            pintar();
        },
        'elegir-alumno': el => enColecta(f => {
            const alumno = alumnoPorId(el.getAttribute('data-id'));
            if (alumno) ponerAlumnoEnForm(f, alumno);
        }),
        'quitar-alumno': () => enColecta(f => { f.alumnoId = null; }),
        'colecta-deporte': el => enColecta(f => {
            f.deporte = el.getAttribute('data-valor');
            const grupo = grupoPorId(f.datos.grupoId);
            if (grupo && grupo.deporte !== f.deporte) f.datos.grupoId = '';
        }),
        'colecta-dia': el => enColecta(f => alternar(f.nuevo.dias, Number(el.getAttribute('data-valor')))),
        'colecta-mes': el => enColecta(f => alternar(f.meses, el.getAttribute('data-valor'))),
        'colecta-pago': el => enColecta(f => { f.conPago = el.getAttribute('data-valor') === 'si'; }),
        'colecta-mas': () => enColecta(f => { f.mas = !f.mas; }),
        'colecta-forma': el => enColecta(f => { f.datos.forma_pago = el.getAttribute('data-valor'); }),
        'colecta-medio': el => enColecta(f => {
            const valor = el.getAttribute('data-valor');
            const d = f.datos;
            const puesto = valor === 'otro' ? d.otroMedio : !d.otroMedio && d.medio === valor; // al tocarlo otra vez se quita
            d.otroMedio = valor === 'otro' && !puesto;
            d.medio = valor === 'otro' || puesto ? '' : valor;
        }),
        'guardar-inscripcion': () => guardarInscripcion(),
        'excel-colecta': el => descargarExcelColecta(el.getAttribute('data-mes')),
        'pedir-eliminar': el => pedirEliminar(el.getAttribute('data-tipo'), el.getAttribute('data-id')),
        'cancelar-eliminar': () => {
            est.eliminar = null;
            pintar();
        },
        eliminar: () => eliminarParaSiempre(),
        'dar-baja': el => cambiarActivoAlumno(el.getAttribute('data-id'), false),
        reactivar: el => cambiarActivoAlumno(el.getAttribute('data-id'), true),
        'desactivar-grupo': el => cambiarActivoGrupo(el.getAttribute('data-id'), false),
        'activar-grupo': el => cambiarActivoGrupo(el.getAttribute('data-id'), true),
        'excel-mes': el => descargarExcelMes(el.getAttribute('data-mes')),
        'excel-alumnos': () => descargarExcelAlumnos(),
        'cambiar-conexion': () => {
            est.volverDeConectar = true;
            est.fase = 'conectar';
            pintar();
        },
        'cancelar-conectar': () => {
            est.volverDeConectar = false;
            est.conectarError = '';
            est.fase = est.usuario ? 'listo' : 'entrar';
            pintar();
        }
    };

    function alEscribir(el) {
        const nombre = el.getAttribute('data-campo');
        if (!nombre) return;
        const valor = el.value;
        if (nombre === 'busqueda') {
            est.busqueda = valor;
            const resultado = document.getElementById('resultado-alumnos');
            if (resultado) resultado.innerHTML = listaAlumnosHTML();
            return;
        }
        if (nombre === 'busqueda-colecta') {
            est.busquedaColecta = valor;
            const resultado = document.getElementById('resultado-colecta');
            if (resultado) resultado.innerHTML = colectaHTML(resultado.getAttribute('data-mes'));
            return;
        }
        if (nombre === 'login.email') {
            est.loginEmail = valor;
            return;
        }
        if (nombre === 'motivo') {
            if (!est.pasar) return;
            est.pasar.motivo = valor;
            app.querySelectorAll('[data-accion="motivo"]').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-valor') === valor)));
            return;
        }
        const f = est.form;
        if (!f) return;
        const [seccion, clave] = nombre.split('.');
        if (['datos', 'grupo', 'temporada'].includes(seccion)) f.datos[clave] = valor;
        else if (seccion === 'apoderado' && f.apoderados[Number(el.getAttribute('data-indice'))]) f.apoderados[Number(el.getAttribute('data-indice'))][clave] = valor;
        else if (seccion === 'nuevo' && f.nuevo) f.nuevo[clave] = valor;
        if (f.tipo === 'colecta') {
            const poner = (id, texto) => { const nodo = document.getElementById(id); if (nodo) nodo.textContent = texto; };
            if (['nombres', 'apellidos', 'documento'].includes(clave)) {
                const caja = document.getElementById('sugerencias');
                if (caja) caja.innerHTML = sugerenciasHTML();
            }
            if (clave === 'fecha_nacimiento') {
                const edad = L.calcularEdad(valor, hoy());
                const campoEdad = document.getElementById('f-datos-edad');
                if (edad !== null && edad > 0) f.datos.edad = String(edad);
                if (campoEdad) campoEdad.value = f.datos.edad;
            }
            if (clave === 'edad' && f.datos.fecha_nacimiento && L.leerEdad(valor) !== L.calcularEdad(f.datos.fecha_nacimiento, hoy())) {
                // Escribió otra edad: la fecha ya no vale.
                f.datos.fecha_nacimiento = '';
                const campoFecha = document.getElementById('f-datos-fecha_nacimiento');
                if (campoFecha) campoFecha.value = '';
            }
            if (clave === 'edad' || clave === 'fecha_nacimiento') poner('nota-contacto', notaContacto());
            if (clave === 'tipo_documento') pintar();
            if (clave === 'recibo') poner('aviso-recibo', avisoRecibo());
            if (clave === 'efectivo' || clave === 'yape') poner('total-mixto', textoTotalMixto(f.datos));
            guardarBorradorColecta();
            return;
        }
        if (f.tipo === 'temporada') {
            const texto = document.getElementById('texto-temporada');
            const errores = document.getElementById('errores-form');
            if (texto) texto.textContent = textoTemporada(f);
            if (errores && textoTemporada(f)) { // ya las corrigió: que no quede el aviso rojo
                f.errores = [];
                errores.remove();
            }
        }
        if (f.tipo !== 'alumno') return;
        if (clave === 'fecha_nacimiento' || clave === 'edad') {
            const edad = document.getElementById('texto-edad');
            if (edad) edad.textContent = textoEdadForm(f.datos);
            const nota = document.getElementById('nota-apoderados');
            if (nota) nota.textContent = notaApoderados();
        }
        if (clave === 'documento' || clave === 'tipo_documento') {
            const aviso = document.getElementById('aviso-documento');
            if (aviso) aviso.innerHTML = avisoDocumento();
        }
        if (clave === 'tipo_documento') {
            const documento = document.getElementById('f-datos-documento');
            const esDni = valor === 'DNI';
            if (documento) {
                documento.setAttribute('inputmode', esDni ? 'numeric' : 'text');
                documento.setAttribute('maxlength', esDni ? '8' : '12');
            }
        }
    }

    app.addEventListener('click', evento => {
        const el = evento.target.closest('[data-accion]');
        if (!el || !app.contains(el) || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
        const accion = ACCIONES[el.getAttribute('data-accion')];
        if (!accion) return;
        evento.preventDefault();
        accion(el);
    });

    app.addEventListener('input', evento => alEscribir(evento.target));

    app.addEventListener('change', evento => {
        const el = evento.target;
        if (el.tagName === 'SELECT' && el.getAttribute('data-campo')) {
            alEscribir(el);
            return;
        }
        const accion = el.getAttribute('data-accion');
        if (accion === 'grupo-alumno' && est.form && est.form.tipo === 'alumno') {
            const id = el.value;
            const grupos = est.form.grupos;
            if (el.checked && !grupos.includes(id)) grupos.push(id);
            if (!el.checked && grupos.includes(id)) grupos.splice(grupos.indexOf(id), 1);
            pintar();
        } else if (accion === 'colecta-grupo') {
            enColecta(f => {
                f.crear = el.value === 'nuevo';
                if (!f.crear) f.datos.grupoId = el.value;
            });
        } else if (accion === 'ver-clave') {
            const campoClave = document.getElementById(el.getAttribute('data-objetivo'));
            if (campoClave) campoClave.type = el.checked ? 'text' : 'password';
        }
    });

    app.addEventListener('submit', evento => {
        evento.preventDefault();
        const form = evento.target;
        const tipo = form.getAttribute('data-form');
        if (tipo === 'entrar') entrar(form);
        else if (tipo === 'conectar') conectar(form);
        else if (tipo === 'alumno') guardarAlumno();
        else if (tipo === 'grupo') guardarGrupo();
        else if (tipo === 'temporada') guardarTemporada();
        else if (tipo === 'colecta') guardarInscripcion();
    }); 

    window.addEventListener('hashchange', evento => {
        const { vista, partes } = rutaActual();
        est.hashAnterior = evento.oldURL && evento.oldURL.includes('#') ? evento.oldURL.slice(evento.oldURL.indexOf('#')) : '';
        if (est.pasar && !(vista === 'pasar' && est.pasar.clave === partes[0] + '|' + (L.esFecha(partes[1]) ? partes[1] : hoy()))) est.pasar = null;
        if (est.form && est.form.ruta !== location.hash) est.form = null;
        if (est.gruposAbiertos !== location.hash) est.gruposAbiertos = '';
        if (est.reciente && !(vista === 'alumno' && partes[0] === est.reciente.alumnoId)) est.reciente = null;
        est.eliminar = null;
        if (est.fase === 'listo') {
            pintar();
            window.scrollTo(0, 0);
        }
    });

    function actualizarSinRed() {
        if (sinRedEl) sinRedEl.hidden = navigator.onLine !== false;
    }

    window.addEventListener('online', actualizarSinRed);
    window.addEventListener('offline', actualizarSinRed);

    // Al volver a la página después de un rato, trae lo que otros guardaron.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && est.fase === 'listo' && Date.now() - est.cargadoEn > 120000) cargarTodo({ silencioso: true });
    });

    iniciar();
})(); 
