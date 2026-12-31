(function (raiz) {
    'use strict';

    const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const DIAS_MINI = ['', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
    const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const DEPORTES = { natacion: 'Natación', voley: 'Vóley', futbol: 'Fútbol' };
    const ORDEN_DEPORTES = Object.keys(DEPORTES);
    const PARENTESCOS = ['Mamá', 'Papá', 'Abuelo/a', 'Tío/a', 'Hermano/a', 'Otro'];
    const TIPOS_DOCUMENTO = { DNI: 'DNI', CE: 'Carné de extranjería', PAS: 'Pasaporte' };
    const MAYORIA_DE_EDAD = 18;
    const FORMAS_PAGO = { yape: 'Yape', efectivo: 'Efectivo', mixto: 'Yape y efectivo' };
    // Medio de informes: por dónde llegó la familia. Los demás se escriben en «Otro».
    const MEDIOS = ['WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'Presencial', 'Recomendación', 'Volante'];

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

    // ---------- Cuándo hay clases y en qué meses está inscrito cada alumno ----------

    // La academia es de verano. De agosto a diciembre ya cuenta como el verano que viene, por si un año abre en diciembre.
    function veranoDe(fecha) {
        const [y, m] = String(fecha).split('-').map(Number);
        return m >= 8 ? y + 1 : y;
    }

    // temporadas: lo que puso el administrador, una fila por año: { anio, abre, cierra }.
    // El año que todavía no tiene fechas tiene clases de enero a marzo, y para inscribir ofrece enero y febrero
    // (marzo solo lo hacen a veces).
    function calendario(temporadas) {
        const puestas = new Map((temporadas || []).map(t => [Number(t.anio), t]));
        const mesDe = fecha => String(fecha).slice(0, 7);

        function verano(anio) {
            const t = puestas.get(anio);
            if (!t) return { anio, puesta: false, abre: anio + '-01-01', cierra: anio + '-03-31', meses: [anio + '-01', anio + '-02'] };
            const meses = [];
            for (let mes = mesDe(t.abre); mes <= mesDe(t.cierra); mes = moverMes(mes, 1)) meses.push(mes);
            return { anio, puesta: true, abre: t.abre, cierra: t.cierra, meses };
        }

        // El verano al que pertenece una fecha o un mes.
        function de(fecha) { return verano(veranoDe(fecha)); }

        function hayClases(fecha) { return fecha >= de(fecha).abre && fecha <= de(fecha).cierra; }

        function conClases(mes) { return mes >= mesDe(de(mes).abre) && mes <= mesDe(de(mes).cierra); }

        // El mes de clases más cercano: antes de abrir, el primero; después de cerrar, el último.
        function cercano(mes) {
            if (conClases(mes)) return mes;
            return mesDe(mes < mesDe(de(mes).abre) ? de(mes).abre : de(mes).cierra);
        }

        // El mes que se mira para saber quién está inscrito. Sin fechas puestas, en marzo se sigue mirando febrero:
        // puede que ese año no haya clases en marzo.
        function actual(hoy) {
            const mes = cercano(mesDe(hoy));
            const ultimo = de(mes).meses[de(mes).meses.length - 1];
            return mes > ultimo ? ultimo : mes;
        }

        function mover(mes, paso) {
            let otro = moverMes(mes, paso);
            while (!conClases(otro)) otro = moverMes(otro, paso);
            return otro;
        }

        // El verano que interesa hoy. Después de cerrar se espera un mes: puede faltar un pago, o que alarguen la fecha.
        function vigente(hoy) {
            const t = de(hoy);
            return hoy > (t.puesta ? sumarDias(t.cierra, 30) : t.cierra) ? verano(t.anio + 1) : t;
        }

        // Los meses que se ofrecen al inscribir. Los ya elegidos se agregan para no esconder el mes de un cobro anterior al corregirlo.
        function mesesParaElegir(hoy, elegidos = []) {
            const t = vigente(hoy);
            // Sin fechas puestas, marzo sale recién desde febrero, por si deciden seguir.
            const marzo = !t.puesta && mesDe(hoy) >= t.meses[1] ? [t.anio + '-03'] : [];
            return Array.from(new Set(t.meses.concat(marzo, elegidos))).sort();
        }

        // Quien no tiene meses anotados empieza cuando se registró o, si ese mes no hay clases (diciembre), en el siguiente que sí.
        function mesDeInicio(inscripcion) {
            const mes = mesDe(inscripcion.desde || '');
            return !mes || conClases(mes) ? mes : mover(mes, 1);
        }

        // Cómo está el alumno en ese horario ese mes. 'inscrito': sale en la lista. 'despues': empieza más adelante.
        // 'sin_renovar': solo tiene meses anteriores de ese verano. 'fuera': fue de otro verano.
        function estado(inscripcion, mes) {
            const meses = inscripcion.meses || [];
            if (!meses.length) {
                const inicio = mesDeInicio(inscripcion);
                if (inicio > mes) return 'despues';
                return !inicio || veranoDe(inicio) === veranoDe(mes) ? 'inscrito' : 'fuera';
            }
            if (meses.includes(mes)) return 'inscrito';
            if (meses.some(m => m < mes && veranoDe(m) === veranoDe(mes))) return 'sin_renovar';
            return meses.some(m => m > mes) ? 'despues' : 'fuera';
        }

        // El primer mes, desde ese, en que sale en la lista. '' si ya no le queda ninguno.
        function primerMes(inscripcion, mes) {
            const meses = inscripcion.meses || [];
            if (meses.length) return meses.filter(m => m >= mes).sort()[0] || '';
            const inicio = mesDeInicio(inscripcion);
            return inicio > mes ? inicio : mes;
        }

        // De quien solo tiene los primeros meses del verano: cuáles tiene y cuál le falta. null si está al día.
        function porRenovar(meses, hoy) {
            const t = vigente(hoy);
            const tiene = (meses || []).filter(m => veranoDe(m) === t.anio).sort();
            const falta = tiene.length ? t.meses.find(m => m > tiene[tiene.length - 1] && m >= mesDe(hoy)) : '';
            return falta ? { tiene, falta } : null;
        }

        return { de, hayClases, conClases, cercano, actual, mover, vigente, mesesParaElegir, estado, primerMes, porRenovar };
    }

    // Las fechas que escribe el administrador para el verano de ese año.
    function validarTemporada({ abre, cierra }, anio) {
        const errores = [];
        if (!esFecha(abre)) errores.push('Elige el día en que abre.');
        if (!esFecha(cierra)) errores.push('Elige el último día de clases.');
        if (errores.length) return errores;
        if (cierra <= abre) return ['El último día de clases debe ser después del día en que abre.'];
        if (partes(cierra).y !== anio || veranoDe(cierra) !== anio || veranoDe(abre) !== anio) return ['Revisa el año y el mes: son las fechas del verano ' + anio + '.'];
        if (cierra > sumarDias(abre, 200)) return ['Son más de 6 meses. Revisa las fechas.'];
        return [];
    }

    function calcularEdad(nacimiento, hoy) {
        if (!esFecha(nacimiento)) return null;
        const n = partes(nacimiento);
        const h = partes(hoy);
        let edad = h.y - n.y;
        if (h.m < n.m || (h.m === n.m && h.d < n.d)) edad -= 1;
        return edad;
    }

    // Con fecha de nacimiento la edad es exacta. Sin ella, se parte de la edad que dijeron
    // y se suman los años que pasaron desde ese día.
    function edadDe(alumno, hoy) {
        if (esFecha(alumno.fecha_nacimiento)) return calcularEdad(alumno.fecha_nacimiento, hoy);
        const anotada = Number(alumno.edad_anotada);
        if (!anotada) return null;
        return anotada + Math.max(0, calcularEdad(alumno.edad_anotada_el, hoy) || 0);
    }

    function esMenor(alumno, hoy) {
        const edad = edadDe(alumno, hoy);
        return edad !== null && edad < MAYORIA_DE_EDAD;
    }

    // Edad escrita a mano ("9"). Devuelve null si no es una edad posible.
    function leerEdad(texto) {
        const limpio = String(texto ?? '').trim();
        if (!/^\d{1,3}$/.test(limpio)) return null;
        const edad = Number(limpio);
        return edad >= 1 && edad <= 100 ? edad : null;
    }

    // Edad de lo que hay escrito en el formulario: manda la fecha; si no hay, la edad.
    function edadEscrita(datos, hoy) {
        if (datos.fecha_nacimiento) return calcularEdad(datos.fecha_nacimiento, hoy);
        return leerEdad(datos.edad);
    }

    function textoEdad(nacimiento, hoy) {
        if (!nacimiento) return 'Si no sabes la fecha, escribe solo la edad.';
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
        return grupos.slice().sort((a, b) => ORDEN_DEPORTES.indexOf(a.deporte) - ORDEN_DEPORTES.indexOf(b.deporte)
            || minutos(a.hora_inicio) - minutos(b.hora_inicio)
            || String(a.nombre).localeCompare(String(b.nombre), 'es'));
    }

    // Para buscar un grupo en una lista: por nombre, y GRUPO 2 va antes que GRUPO 10.
    function ordenarPorNombre(grupos) {
        const dias = g => (g.dias || []).slice().sort((a, b) => a - b).join();
        return grupos.slice().sort((a, b) => ORDEN_DEPORTES.indexOf(a.deporte) - ORDEN_DEPORTES.indexOf(b.deporte)
            || String(a.nombre).trim().localeCompare(String(b.nombre).trim(), 'es', { numeric: true, sensitivity: 'base' })
            || dias(a).localeCompare(dias(b))
            || minutos(a.hora_inicio) - minutos(b.hora_inicio));
    }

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

    // empezo: el primer día de clases ('' si todavía no empiezan). cierra: el último. Fuera de esos días no hay clases que contar.
    function armarListaMes({ grupo, mes, hoy, alumnos, clases, asistencias, empezo = mes + '-01', cierra = mes + '-31' }) {
        const hasta = mes < hoy.slice(0, 7) ? null : hoy;
        const programadas = empezo ? fechasDeClase(grupo.dias, mes, hasta).filter(fecha => fecha >= empezo && fecha <= cierra) : [];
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

    function notaConFaltaDeHoy({ faltas, racha }) {
        if (racha + 1 >= 2) return { texto: 'Lleva ' + (racha + 1) + ' faltas seguidas', tono: 'rojo' };
        if (faltas + 1 >= 2) return { texto: (faltas + 1) + ' faltas este mes', tono: 'ambar' };
        return { texto: 'Primera falta del mes', tono: 'gris' };
    }

    // empezo: si las clases ya empezaron. Antes no se reclama ninguna lista.
    function estadoDelDia({ grupo, clase, fecha, hoy, ahora, empezo = true }) {
        if (clase && clase.estado === 'suspendida') {
            return { tipo: 'suspendida', texto: 'No hubo clase' + (clase.motivo ? ': ' + clase.motivo : '') };
        }
        if (clase) return { tipo: 'tomada', texto: 'Lista tomada' };
        if (fecha > hoy) return { tipo: 'futura', texto: 'Todavía no' };
        if (fecha === hoy && ahora < minutos(grupo.hora_inicio)) return { tipo: 'mas_tarde', texto: 'Empieza a las ' + horaCorta(grupo.hora_inicio) };
        if (!empezo) return { tipo: 'sin_lista', texto: 'Sin lista' };
        return fecha < hoy ? { tipo: 'olvidada', texto: 'No se pasó lista' } : { tipo: 'pendiente', texto: 'Falta pasar lista' };
    }

    function contactoDe(alumno) {
        const apoderado = (alumno.apoderados || []).find(a => celularValido(a.celular));
        if (!apoderado) return null;
        return {
            nombre: primerNombre(apoderado.nombre),
            etiqueta: primerNombre(apoderado.nombre) + (apoderado.parentesco ? ' (' + apoderado.parentesco.toLowerCase() + ')' : ''),
            celular: limpiarCelular(apoderado.celular)
        };
    }

    function enlaceWhatsApp(celular, texto) {
        const numero = limpiarCelular(celular);
        if (!/^9\d{8}$/.test(numero)) return '';
        return 'https://wa.me/51' + numero + '?text=' + encodeURIComponent(texto);
    }

    function mensajeFalta({ alumno, contacto, grupo, fecha, hoy }) {
        const deporte = (DEPORTES[grupo.deporte] || '').toLowerCase();
        const hora = horaCorta(grupo.hora_inicio);
        const cuando = !fecha || fecha === hoy ? 'Hoy' : 'El ' + fechaLarga(fecha);
        return 'Hola ' + contacto.nombre + ', le saludamos de la academia. ' + cuando + ' ' + primerNombre(alumno.nombres)
            + ' no vino a su clase de ' + deporte + ' de las ' + hora + '. ¿Todo bien?';
    }

    function mensajeFaltasDelMes({ alumno, contacto, grupo, fechas }) {
        const deporte = (DEPORTES[grupo.deporte] || '').toLowerCase();
        const dias = listaNombres(fechas.map(f => String(partes(f).d)));
        const mes = MESES[partes(fechas[0]).m - 1];
        return 'Hola ' + contacto.nombre + ', le saludamos de la academia. ' + primerNombre(alumno.nombres) + ' faltó ' + fechas.length
            + ' veces este mes a su clase de ' + deporte + ' (el ' + dias + ' de ' + mes + '). ¿Todo bien? Cualquier cosa nos avisa.';
    }

    function validarAlumno(datos, { hoy, documentosOcupados = [], nombreRepetido = false }) {
        const errores = [];
        if (!String(datos.nombres ?? '').trim()) errores.push('Escribe los nombres.');
        if (!String(datos.apellidos ?? '').trim()) errores.push('Escribe los apellidos.');
        // El documento es opcional: no todos lo dan. Sin él, el nombre no se puede repetir.
        if (limpiarDocumento(datos.documento)) {
            const errorDocumento = validarDocumento(datos.tipo_documento, datos.documento);
            if (errorDocumento) errores.push(errorDocumento);
            else if (documentosOcupados.includes(limpiarDocumento(datos.documento))) errores.push('Ese documento ya está registrado.');
        } else if (nombreRepetido) {
            errores.push('Ya hay un alumno que se llama así. Elígelo en «¿Ya está registrado?» o, si es otra persona, escribe su DNI.');
        }
        const edad = edadEscrita(datos, hoy);
        if (!datos.fecha_nacimiento && !String(datos.edad ?? '').trim()) errores.push('Escribe la fecha de nacimiento o la edad.');
        else if (!datos.fecha_nacimiento && edad === null) errores.push('La edad debe ser un número entre 1 y 100.');
        else if (edad === null || edad < 1 || edad > 100 || datos.fecha_nacimiento > hoy) errores.push('Revisa la fecha de nacimiento.');
        // Si es mayor de edad, los apoderados (contactos) son opcionales.
        const apoderados = (datos.apoderados || []).filter(a => [a.nombre, a.documento, a.celular].some(v => String(v ?? '').trim()));
        const menor = edad !== null && edad < MAYORIA_DE_EDAD;
        if (menor && apoderados.length === 0) errores.push('Es menor de edad: registra al menos un apoderado.');
        apoderados.forEach((a, i) => {
            const quien = apoderados.length > 1 ? ' del apoderado ' + (i + 1) : ' del apoderado';
            if (!String(a.nombre ?? '').trim()) errores.push('Escribe el nombre' + quien + '.');
            if (!celularValido(a.celular)) errores.push('El celular' + quien + ' debe tener 9 números y empezar con 9.');
            if (String(a.documento ?? '').trim() && !/^\d{8}$/.test(String(a.documento).trim())) errores.push('El DNI' + quien + ' debe tener 8 números.');
        });
        if (!(datos.grupos || []).length) errores.push('Elige al menos un horario.');
        return errores;
    }

    // ---------- Colecta (inscripción con su cobro) ----------

    function mismoNombre(alumnos, nombres, apellidos) {
        const clave = persona => normalizar(nombreCompleto(persona)).replace(/\s+/g, ' ');
        const buscado = clave({ nombres, apellidos });
        return buscado ? alumnos.find(a => clave(a) === buscado) || null : null;
    }

    // Alumnos ya registrados que se parecen a lo que se está escribiendo, para no crearlos dos veces.
    function alumnosParecidos(alumnos, { nombres, apellidos, documento }, maximo = 4) {
        const dni = limpiarDocumento(documento);
        const partesBuscadas = normalizar(String(nombres ?? '') + ' ' + String(apellidos ?? '')).split(/\s+/).filter(Boolean);
        const buscarNombre = partesBuscadas.join('').length >= 3;
        return ordenarAlumnos(alumnos.filter(a => {
            if (dni.length >= 6 && a.documento === dni) return true;
            if (!buscarNombre) return false;
            const palabras = normalizar(nombreCompleto(a)).split(/\s+/);
            return partesBuscadas.every(parte => palabras.some(palabra => palabra.startsWith(parte)));
        })).slice(0, maximo);
    }

    // "0012" y "12" son el mismo recibo.
    function claveRecibo(texto) {
        const limpio = normalizar(texto);
        return /^\d+$/.test(limpio) ? limpio.replace(/^0+(?=\d)/, '') : limpio;
    }

    // El que sigue al último recibo registrado, con su mismo formato: 0012 → 0013, A-9 → A-10.
    // Se salta los que ya están usados. Si todavía no hay ninguno, devuelve ''.
    function siguienteRecibo(cobros) {
        const ultimo = cobros.filter(c => /\d$/.test(String(c.recibo ?? '').trim()))
            .reduce((a, b) => (!a || Date.parse(b.creado_en) > Date.parse(a.creado_en) ? b : a), null);
        if (!ultimo) return '';
        const usados = new Set(cobros.map(c => claveRecibo(c.recibo)));
        const [, prefijo, numero] = String(ultimo.recibo).trim().match(/^(.*?)(\d+)$/);
        let n = BigInt(numero);
        let siguiente;
        do {
            n += 1n;
            siguiente = prefijo + String(n).padStart(numero.length, '0');
        } while (usados.has(claveRecibo(siguiente)));
        return siguiente;
    }

    function leerImporte(texto) {
        const limpio = String(texto ?? '').trim().replace(/^s\/\.?\s*/i, '').replace(/\s+/g, '');
        if (!/^\d{1,5}([.,]\d{1,2})?$/.test(limpio)) return null;
        return Number(limpio.replace(',', '.'));
    }

    function importeBonito(importe) {
        const centimos = Math.round(Number(importe || 0) * 100);
        const soles = String(Math.floor(centimos / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
        return 'S/ ' + soles + (centimos % 100 ? '.' + dos(centimos % 100) : '');
    }

    // Sin el año: 'enero y febrero'.
    function mesesSinAnio(meses) {
        return listaNombres(meses.slice().sort().map(m => MESES[Number(m.slice(5)) - 1]));
    }

    function textoMeses(meses) {
        const orden = (meses || []).slice().sort();
        if (!orden.length) return '';
        const mismoAnio = orden.every(m => m.slice(0, 4) === orden[0].slice(0, 4));
        return mismoAnio ? mesesSinAnio(orden) + ' ' + orden[0].slice(0, 4) : listaNombres(orden.map(nombreMes));
    }

    function textoCurso(grupo) {
        return (DEPORTES[grupo.deporte] || '') + ' ' + String(grupo.nombre ?? '').trim();
    }

    function textoHorario(grupo) {
        return textoDias(grupo.dias) + ' · ' + rangoHoras(grupo);
    }

    // Una fila de la colecta lista para mostrar. Los datos del alumno salen de su ficha y el curso de
    // su horario (así, si se corrigen ahí, se corrigen aquí); si ya fueron eliminados, quedan los que
    // se guardaron con el cobro.
    function filaColecta(cobro, alumno, grupo) {
        const apoderado = alumno && (alumno.apoderados || []).slice().sort((a, b) => a.orden - b.orden)[0];
        return {
            alumno: alumno ? nombreCompleto(alumno) : cobro.alumno,
            documento: alumno ? alumno.documento || '' : '',
            apoderado: apoderado ? apoderado.nombre : cobro.apoderado || '',
            contacto: apoderado ? apoderado.celular : cobro.contacto || '',
            edad: (alumno && edadDe(alumno, cobro.fecha)) || cobro.edad || null,
            curso: grupo ? textoCurso(grupo) : cobro.curso || '',
            horario: grupo ? textoHorario(grupo) : cobro.horario || '',
            mes: textoMeses(cobro.meses),
            formaPago: textoPago(cobro)
        };
    }

    function enCentimos(importe) {
        return Math.round(Number(importe || 0) * 100);
    }

    // Cuánto de un cobro fue en Yape y cuánto en efectivo. En los mixtos la nube guarda el total y la parte de Yape.
    function partesPago(cobro) {
        const total = enCentimos(cobro.importe);
        const yape = cobro.forma_pago === 'mixto' ? enCentimos(cobro.importe_yape) : cobro.forma_pago === 'yape' ? total : 0;
        return { yape: yape / 100, efectivo: (total - yape) / 100 };
    }

    function textoPago(cobro) {
        if (cobro.forma_pago !== 'mixto') return FORMAS_PAGO[cobro.forma_pago] || cobro.forma_pago;
        const partes = partesPago(cobro);
        return 'Efectivo ' + importeBonito(partes.efectivo) + ' + Yape ' + importeBonito(partes.yape);
    }

    // Lo escrito en las dos casillas de un pago mixto, ya sumado. null si falta alguna parte.
    function sumarMixto(datos) {
        const efectivo = leerImporte(datos.efectivo);
        const yape = leerImporte(datos.yape);
        return efectivo && yape ? { total: (enCentimos(efectivo) + enCentimos(yape)) / 100, yape } : null;
    }

    function resumenColecta(cobros) {
        const centimos = { total: 0, yape: 0, efectivo: 0 };
        cobros.forEach(cobro => {
            const partes = partesPago(cobro);
            centimos.total += enCentimos(cobro.importe);
            centimos.yape += enCentimos(partes.yape);
            centimos.efectivo += enCentimos(partes.efectivo);
        });
        return { cantidad: cobros.length, total: centimos.total / 100, yape: centimos.yape / 100, efectivo: centimos.efectivo / 100 };
    }

    // datos.alumnoId = alumno ya registrado: no se vuelven a pedir sus datos.
    // datos.grupoNuevo = horario que se crea en el mismo paso; si no, datos.grupoId.
    // datos.sinPago = se inscribe pero todavía no paga.
    function validarInscripcion(datos, { hoy, alumnos = [], corrigiendo = false }) {
        const errores = [];
        if (!datos.alumnoId && !corrigiendo) {
            errores.push(...validarAlumno(Object.assign({}, datos, { grupos: ['se revisa abajo'] }), {
                hoy,
                documentosOcupados: alumnos.map(a => a.documento).filter(Boolean),
                nombreRepetido: Boolean(mismoNombre(alumnos, datos.nombres, datos.apellidos))
            }));
        }
        if (datos.grupoNuevo) errores.push(...validarGrupo(datos.grupoNuevo));
        else if (!datos.grupoId && !corrigiendo) errores.push('Elige el curso y horario.');
        if (!(datos.meses || []).length) errores.push('Elige el mes inscrito.');
        if (datos.sinPago) return errores;
        if (!esFecha(datos.fecha)) errores.push('Escribe la fecha del recibo.');
        else if (datos.fecha > hoy) errores.push('La fecha del recibo no puede ser después de hoy.');
        if (datos.forma_pago === 'mixto') {
            if (!sumarMixto(datos)) errores.push('Escribe cuánto fue en efectivo y cuánto en Yape, solo con números. Si todo fue de una sola forma, elige esa.');
            return errores;
        }
        if (leerImporte(datos.importe) === null) errores.push('Escribe el importe solo con números. Por ejemplo: 120 o 120.50.');
        if (!FORMAS_PAGO[datos.forma_pago]) errores.push('Elige la forma de pago: Yape, efectivo o las dos.');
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
        DIAS, DIAS_CORTOS, DIAS_MINI, MESES, DEPORTES, PARENTESCOS, TIPOS_DOCUMENTO, MAYORIA_DE_EDAD, FORMAS_PAGO, MEDIOS,
        normalizar, soloDigitos, fechaISO, esFecha, diaSemana, sumarDias, fechaCorta, fechaLarga, nombreMes, moverMes, ultimoDiaDelMes, veranoDe, calendario, validarTemporada,
        calcularEdad, edadDe, edadEscrita, leerEdad, esMenor, textoEdad, validarDocumento, limpiarDocumento, limpiarCelular, celularValido, celularBonito,
        minutos, horaCorta, rangoHoras, textoDias, nombreCompleto, nombreCorto, primerNombre, iniciales, listaNombres,
        ordenarAlumnos, ordenarGrupos, ordenarPorNombre, fechasDeClase, armarListaMes, historialPrevio, notaPrevia, notaConFaltaDeHoy,
        estadoDelDia, contactoDe, enlaceWhatsApp, mensajeFalta, mensajeFaltasDelMes, validarAlumno, validarGrupo,
        mismoNombre, alumnosParecidos, claveRecibo, siguienteRecibo, leerImporte, importeBonito, mesesSinAnio, textoMeses, textoCurso, textoHorario,
        filaColecta, partesPago, textoPago, sumarMixto, resumenColecta, validarInscripcion
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else raiz.AcademiaLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
