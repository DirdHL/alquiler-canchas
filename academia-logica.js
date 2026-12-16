/*
 * Academia (natación y vóley): reglas y cálculos, sin pantalla ni base de datos.
 * Lo usa academia.js en el navegador y tests/academia-logica.test.cjs en las pruebas.
 * Las fechas van como texto 'AAAA-MM-DD' en hora local, para no correrse de día.
 */
(function (raiz) {
    'use strict';

    const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const DIAS_MINI = ['', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
    const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const DEPORTES = { natacion: 'Natación', voley: 'Vóley' };
    const PARENTESCOS = ['Mamá', 'Papá', 'Abuelo/a', 'Tío/a', 'Hermano/a', 'Otro'];
    const TIPOS_DOCUMENTO = { DNI: 'DNI', CE: 'Carné de extranjería', PAS: 'Pasaporte' };
    const MAYORIA_DE_EDAD = 18;

    function normalizar(texto) {
        return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    }

    function soloDigitos(texto) {
        return String(texto ?? '').replace(/\D/g, '');
    }

    function dos(numero) {
        return String(numero).padStart(2, '0');
    }

    function fechaISO(fecha) {
        return fecha.getFullYear() + '-' + dos(fecha.getMonth() + 1) + '-' + dos(fecha.getDate());
    }

    function partes(iso) {
        const [y, m, d] = String(iso).split('-').map(Number);
        return { y, m, d };
    }

    function esFecha(iso) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso ?? ''))) return false;
        const { y, m, d } = partes(iso);
        const fecha = new Date(y, m - 1, d);
        return fecha.getFullYear() === y && fecha.getMonth() === m - 1 && fecha.getDate() === d;
    }

    // 1 = lunes ... 7 = domingo
    function diaSemana(iso) {
        const { y, m, d } = partes(iso);
        const dia = new Date(y, m - 1, d).getDay();
        return dia === 0 ? 7 : dia;
    }

    function sumarDias(iso, cuantos) {
        const { y, m, d } = partes(iso);
        return fechaISO(new Date(y, m - 1, d + cuantos));
    }

    function fechaCorta(iso) {
        if (!esFecha(iso)) return '';
        const { y, m, d } = partes(iso);
        return dos(d) + '/' + dos(m) + '/' + y;
    }

    function fechaLarga(iso) {
        const { m, d } = partes(iso);
        return DIAS[diaSemana(iso)] + ' ' + d + ' de ' + MESES[m - 1];
    }

    function nombreMes(mes) {
        const [y, m] = mes.split('-').map(Number);
        return MESES[m - 1] + ' ' + y;
    }

    function moverMes(mes, cuantos) {
        const [y, m] = mes.split('-').map(Number);
        const fecha = new Date(y, m - 1 + cuantos, 1);
        return fecha.getFullYear() + '-' + dos(fecha.getMonth() + 1);
    }

    function ultimoDiaDelMes(mes) {
        const [y, m] = mes.split('-').map(Number);
        return mes + '-' + dos(new Date(y, m, 0).getDate());
    }

    function calcularEdad(nacimiento, hoy) {
        if (!esFecha(nacimiento)) return null;
        const n = partes(nacimiento);
        const h = partes(hoy);
        let edad = h.y - n.y;
        if (h.m < n.m || (h.m === n.m && h.d < n.d)) edad -= 1;
        return edad;
    }

    function esMenor(alumno, hoy) {
        const edad = calcularEdad(alumno.fecha_nacimiento, hoy);
        return edad !== null && edad < MAYORIA_DE_EDAD;
    }

    function textoEdad(nacimiento, hoy) {
        if (!nacimiento) return 'La edad se calcula sola con la fecha.';
        const edad = calcularEdad(nacimiento, hoy);
        if (edad === null || edad < 1 || edad > 100 || nacimiento > hoy) return 'Revisa la fecha de nacimiento.';
        const anios = edad === 1 ? '1 año' : edad + ' años';
        return 'Tiene ' + anios + (edad < MAYORIA_DE_EDAD ? ' (menor de edad).' : '.');
    }

    function validarDocumento(tipo, valor) {
        const texto = String(valor ?? '').trim().toUpperCase();
        if (tipo === 'DNI') return /^\d{8}$/.test(texto) ? '' : 'El DNI debe tener 8 números.';
        if (tipo === 'CE') return /^[A-Z0-9]{8,12}$/.test(texto) ? '' : 'El carné de extranjería debe tener entre 8 y 12 letras o números.';
        if (tipo === 'PAS') return /^[A-Z0-9]{6,12}$/.test(texto) ? '' : 'El pasaporte debe tener entre 6 y 12 letras o números.';
        return 'Elige el tipo de documento.';
    }

    function limpiarDocumento(valor) {
        return String(valor ?? '').trim().toUpperCase().replace(/\s+/g, '');
    }

    // Celular peruano: 9 números que empiezan con 9 (acepta espacios o el +51 delante).
    function limpiarCelular(valor) {
        const numero = soloDigitos(valor);
        return numero.length === 11 && numero.startsWith('51') ? numero.slice(2) : numero;
    }

    function celularValido(valor) {
        return /^9\d{8}$/.test(limpiarCelular(valor));
    }

    function celularBonito(valor) {
        const numero = limpiarCelular(valor);
        return /^\d{9}$/.test(numero) ? numero.slice(0, 3) + ' ' + numero.slice(3, 6) + ' ' + numero.slice(6) : String(valor ?? '');
    }

    function minutos(hora) {
        const [h, m] = String(hora ?? '').split(':').map(Number);
        return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : NaN;
    }

    function horaCorta(hora) {
        const total = minutos(hora);
        if (!Number.isFinite(total)) return '';
        const h = Math.floor(total / 60);
        const sufijo = h >= 12 ? 'pm' : 'am';
        return (h % 12 || 12) + ':' + dos(total % 60) + ' ' + sufijo;
    }

    function rangoHoras(grupo) {
        const inicio = horaCorta(grupo.hora_inicio);
        const fin = horaCorta(grupo.hora_fin);
        if (inicio.slice(-2) === fin.slice(-2)) return inicio.slice(0, -3) + ' a ' + fin;
        return inicio + ' a ' + fin;
    }

    function textoDias(dias) {
        return (dias || []).slice().sort((a, b) => a - b).map(d => DIAS_CORTOS[d]).join(', ');
    }

    function nombreCompleto(persona) {
        return (String(persona.nombres ?? '').trim() + ' ' + String(persona.apellidos ?? '').trim()).trim();
    }

    function nombreCorto(persona) {
        const nombre = String(persona.nombres ?? '').trim().split(/\s+/)[0];
        const apellido = String(persona.apellidos ?? '').trim().split(/\s+/)[0];
        return (nombre + ' ' + apellido).trim();
    }

    function primerNombre(texto) {
        return String(texto ?? '').trim().split(/\s+/)[0];
    }

    function iniciales(persona) {
        return (primerNombre(persona.nombres).charAt(0) + primerNombre(persona.apellidos).charAt(0)).toUpperCase();
    }

    function listaNombres(nombres) {
        if (nombres.length < 2) return nombres.join('');
        return nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1];
    }

    function ordenarAlumnos(alumnos) {
        return alumnos.slice().sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), 'es'));
    }

    function ordenarGrupos(grupos) {
        return grupos.slice().sort((a, b) => (a.deporte === b.deporte ? 0 : a.deporte === 'natacion' ? -1 : 1)
            || minutos(a.hora_inicio) - minutos(b.hora_inicio)
            || String(a.nombre).localeCompare(String(b.nombre), 'es'));
    }

    // Fechas del mes en que el grupo tiene clase según sus días, hasta 'hasta' inclusive (null = todo el mes).
    function fechasDeClase(dias, mes, hasta) {
        const fechas = [];
        const ultimo = partes(ultimoDiaDelMes(mes)).d;
        for (let d = 1; d <= ultimo; d++) {
            const iso = mes + '-' + dos(d);
            if (hasta && iso > hasta) break;
            if ((dias || []).includes(diaSemana(iso))) fechas.push(iso);
        }
        return fechas;
    }

    /*
     * Lista del mes de un grupo, como el registro de un colegio.
     * clases: las del grupo en ese mes [{ id, fecha, estado: 'dictada'|'suspendida', motivo }]
     * asistencias: [{ clase_id, alumno_id, estado: 'vino'|'falto' }]
     * Cada celda queda 'vino', 'falto', 'suspendida' (no hubo clase), 'pendiente' (nadie pasó lista)
     * o 'sin_marca' (se pasó lista pero el alumno no estaba en ella).
     */
    function armarListaMes({ grupo, mes, hoy, alumnos, clases, asistencias }) {
        const hasta = mes < hoy.slice(0, 7) ? null : hoy;
        const programadas = fechasDeClase(grupo.dias, mes, hasta);
        const porFecha = new Map(clases.map(clase => [clase.fecha, clase]));
        const fechas = Array.from(new Set(programadas.concat(clases.map(clase => clase.fecha)))).sort();
        const marcas = new Map(asistencias.map(a => [a.clase_id + '|' + a.alumno_id, a.estado]));
        const columnas = fechas.map(fecha => {
            const clase = porFecha.get(fecha) || null;
            return {
                fecha,
                dia: partes(fecha).d,
                diaMini: DIAS_MINI[diaSemana(fecha)],
                estado: clase ? clase.estado : 'pendiente',
                motivo: clase ? clase.motivo || '' : '',
                claseId: clase ? clase.id : null,
                esHoy: fecha === hoy
            };
        });
        const filas = alumnos.map(alumno => {
            const celdas = columnas.map(columna => columna.estado === 'dictada'
                ? marcas.get(columna.claseId + '|' + alumno.id) || 'sin_marca'
                : columna.estado);
            const faltasFechas = columnas.filter((columna, i) => celdas[i] === 'falto').map(columna => columna.fecha);
            let racha = 0;
            for (let i = celdas.length - 1; i >= 0; i--) {
                if (celdas[i] === 'falto') racha += 1;
                else if (celdas[i] === 'vino') break;
            }
            return {
                alumno,
                celdas,
                faltas: faltasFechas.length,
                faltasFechas,
                racha,
                vino: celdas.filter(celda => celda === 'vino').length
            };
        });
        const totales = columnas.map((columna, i) => columna.estado === 'dictada'
            ? filas.filter(fila => fila.celdas[i] === 'vino').length
            : null);
        const marcadas = filas.reduce((suma, fila) => suma + fila.vino + fila.faltas, 0);
        const vinieron = filas.reduce((suma, fila) => suma + fila.vino, 0);
        return {
            columnas,
            filas,
            totales,
            porcentaje: marcadas ? Math.round((vinieron / marcadas) * 100) : null,
            totalFaltas: filas.reduce((suma, fila) => suma + fila.faltas, 0),
            pendientes: columnas.filter(columna => columna.estado === 'pendiente').map(columna => columna.fecha)
        };
    }

    // Cómo viene faltando un alumno en las clases anteriores a 'fecha' (para verlo al pasar lista).
    function historialPrevio(lista, alumnoId, fecha) {
        const fila = lista.filas.find(f => f.alumno.id === alumnoId);
        let faltas = 0;
        let racha = 0;
        if (!fila) return { faltas, racha };
        lista.columnas.forEach((columna, i) => {
            if (columna.fecha >= fecha) return;
            if (fila.celdas[i] === 'falto') {
                faltas += 1;
                racha += 1;
            } else if (fila.celdas[i] === 'vino') {
                racha = 0;
            }
        });
        return { faltas, racha };
    }

    function notaPrevia({ faltas, racha }) {
        if (racha >= 2) return { texto: racha + ' faltas seguidas', tono: 'rojo' };
        if (faltas >= 2) return { texto: faltas + ' faltas este mes', tono: 'ambar' };
        if (faltas === 1) return { texto: '1 falta este mes', tono: 'gris' };
        return { texto: 'Sin faltas este mes', tono: 'gris' };
    }

    // Lo mismo, contando que hoy también faltó.
    function notaConFaltaDeHoy({ faltas, racha }) {
        if (racha + 1 >= 2) return { texto: 'Lleva ' + (racha + 1) + ' faltas seguidas', tono: 'rojo' };
        if (faltas + 1 >= 2) return { texto: (faltas + 1) + ' faltas este mes', tono: 'ambar' };
        return { texto: 'Primera falta del mes', tono: 'gris' };
    }

    // Estado de un grupo en un día, para la pantalla de asistencia.
    function estadoDelDia({ grupo, clase, fecha, hoy, ahora }) {
        if (clase && clase.estado === 'suspendida') {
            return { tipo: 'suspendida', texto: 'No hubo clase' + (clase.motivo ? ': ' + clase.motivo : '') };
        }
        if (clase) return { tipo: 'tomada', texto: 'Lista tomada' };
        if (fecha > hoy) return { tipo: 'futura', texto: 'Todavía no' };
        if (fecha < hoy) return { tipo: 'olvidada', texto: 'No se pasó lista' };
        if (ahora >= minutos(grupo.hora_inicio)) return { tipo: 'pendiente', texto: 'Falta pasar lista' };
        return { tipo: 'mas_tarde', texto: 'Empieza a las ' + horaCorta(grupo.hora_inicio) };
    }

    // A quién escribir por un alumno: su primer apoderado con celular, o el propio alumno.
    function contactoDe(alumno) {
        const apoderado = (alumno.apoderados || []).find(a => celularValido(a.celular));
        if (apoderado) {
            return {
                nombre: primerNombre(apoderado.nombre),
                etiqueta: primerNombre(apoderado.nombre) + (apoderado.parentesco ? ' (' + apoderado.parentesco.toLowerCase() + ')' : ''),
                celular: limpiarCelular(apoderado.celular),
                esApoderado: true
            };
        }
        if (celularValido(alumno.celular)) {
            const nombre = primerNombre(alumno.nombres);
            return { nombre, etiqueta: nombre, celular: limpiarCelular(alumno.celular), esApoderado: false };
        }
        return null;
    }

    function enlaceWhatsApp(celular, texto) {
        const numero = limpiarCelular(celular);
        if (!/^9\d{8}$/.test(numero)) return '';
        return 'https://wa.me/51' + numero + '?text=' + encodeURIComponent(texto);
    }

    // Aviso de una falta. Si la lista es de otro día, dice "El lunes 14 de diciembre" en vez de "Hoy".
    function mensajeFalta({ alumno, contacto, grupo, fecha, hoy }) {
        const deporte = (DEPORTES[grupo.deporte] || '').toLowerCase();
        const hora = horaCorta(grupo.hora_inicio);
        const cuando = !fecha || fecha === hoy ? 'Hoy' : 'El ' + fechaLarga(fecha);
        const quien = contacto.esApoderado ? ' ' + primerNombre(alumno.nombres) : '';
        return 'Hola ' + contacto.nombre + ', le saludamos de la academia. ' + cuando + quien
            + ' no vino a su clase de ' + deporte + ' de las ' + hora + '. ¿Todo bien?';
    }

    function mensajeFaltasDelMes({ alumno, contacto, grupo, fechas }) {
        const deporte = (DEPORTES[grupo.deporte] || '').toLowerCase();
        const dias = listaNombres(fechas.map(f => String(partes(f).d)));
        const mes = MESES[partes(fechas[0]).m - 1];
        const quien = contacto.esApoderado ? primerNombre(alumno.nombres) + ' faltó' : 'Faltó';
        return 'Hola ' + contacto.nombre + ', le saludamos de la academia. ' + quien + ' ' + fechas.length
            + ' veces este mes a su clase de ' + deporte + ' (el ' + dias + ' de ' + mes + '). ¿Todo bien? Cualquier cosa nos avisa.';
    }

    function validarAlumno(datos, { hoy, documentosOcupados = [] }) {
        const errores = [];
        if (!String(datos.nombres ?? '').trim()) errores.push('Escribe los nombres.');
        if (!String(datos.apellidos ?? '').trim()) errores.push('Escribe los apellidos.');
        const errorDocumento = validarDocumento(datos.tipo_documento, datos.documento);
        if (errorDocumento) errores.push(errorDocumento);
        else if (documentosOcupados.includes(limpiarDocumento(datos.documento))) errores.push('Ese documento ya está registrado.');
        const edad = calcularEdad(datos.fecha_nacimiento, hoy);
        if (!datos.fecha_nacimiento) errores.push('Escribe la fecha de nacimiento.');
        else if (edad === null || edad < 1 || edad > 100 || datos.fecha_nacimiento > hoy) errores.push('Revisa la fecha de nacimiento.');
        if (String(datos.celular ?? '').trim() && !celularValido(datos.celular)) {
            errores.push('El celular del alumno debe tener 9 números y empezar con 9.');
        }
        const apoderados = (datos.apoderados || []).filter(a => [a.nombre, a.documento, a.celular].some(v => String(v ?? '').trim()));
        const menor = edad !== null && edad < MAYORIA_DE_EDAD;
        if (menor && apoderados.length === 0) errores.push('Es menor de edad: registra al menos un apoderado.');
        apoderados.forEach((a, i) => {
            const quien = apoderados.length > 1 ? ' del apoderado ' + (i + 1) : ' del apoderado';
            if (!String(a.nombre ?? '').trim()) errores.push('Escribe el nombre' + quien + '.');
            if (!celularValido(a.celular)) errores.push('El celular' + quien + ' debe tener 9 números y empezar con 9.');
            if (String(a.documento ?? '').trim() && !/^\d{8}$/.test(String(a.documento).trim())) errores.push('El DNI' + quien + ' debe tener 8 números.');
        });
        if (!menor && apoderados.length === 0 && !String(datos.celular ?? '').trim()) {
            errores.push('Escribe un celular: del alumno o de un apoderado.');
        }
        if (!(datos.grupos || []).length) errores.push('Elige al menos un horario.');
        return errores;
    }

    function validarGrupo(datos) {
        const errores = [];
        if (!String(datos.nombre ?? '').trim()) errores.push('Escribe el nombre del grupo.');
        if (!DEPORTES[datos.deporte]) errores.push('Elige el deporte.');
        if (!(datos.dias || []).length) errores.push('Elige al menos un día.');
        const inicio = minutos(datos.hora_inicio);
        const fin = minutos(datos.hora_fin);
        if (!Number.isFinite(inicio) || !Number.isFinite(fin)) errores.push('Escribe la hora de inicio y de fin.');
        else if (fin <= inicio) errores.push('La hora de fin debe ser después de la de inicio.');
        const cupo = String(datos.cupo ?? '').trim();
        if (cupo && !(/^\d+$/.test(cupo) && Number(cupo) >= 1 && Number(cupo) <= 200)) errores.push('El cupo debe ser un número entre 1 y 200.');
        return errores;
    }

    const api = {
        DIAS, DIAS_CORTOS, DIAS_MINI, MESES, DEPORTES, PARENTESCOS, TIPOS_DOCUMENTO, MAYORIA_DE_EDAD,
        normalizar, soloDigitos, fechaISO, esFecha, diaSemana, sumarDias, fechaCorta, fechaLarga, nombreMes, moverMes, ultimoDiaDelMes,
        calcularEdad, esMenor, textoEdad, validarDocumento, limpiarDocumento, limpiarCelular, celularValido, celularBonito,
        minutos, horaCorta, rangoHoras, textoDias, nombreCompleto, nombreCorto, primerNombre, iniciales, listaNombres,
        ordenarAlumnos, ordenarGrupos, fechasDeClase, armarListaMes, historialPrevio, notaPrevia, notaConFaltaDeHoy,
        estadoDelDia, contactoDe, enlaceWhatsApp, mensajeFalta, mensajeFaltasDelMes, validarAlumno, validarGrupo
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else raiz.AcademiaLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
