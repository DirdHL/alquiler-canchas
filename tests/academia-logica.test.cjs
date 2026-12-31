const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const L = require(path.join(__dirname, '..', 'js/academia-logica.js'));

// En diciembre de 2026 el 16 cae miércoles. Grupo de lunes, miércoles y viernes.
const GRUPO = { id: 'g1', deporte: 'natacion', nombre: 'Básico', dias: [1, 3, 5], hora_inicio: '16:00:00', hora_fin: '17:00:00' };
const ANA = { id: 'a1', nombres: 'Ana Lucía', apellidos: 'Pérez Soto' };
const BETO = { id: 'a2', nombres: 'Beto', apellidos: 'Ramos' };

function listaDeEjemplo() {
    const clases = [
        { id: 'c2', fecha: '2026-12-02', estado: 'dictada' },
        { id: 'c4', fecha: '2026-12-04', estado: 'dictada' },
        { id: 'c7', fecha: '2026-12-07', estado: 'suspendida', motivo: 'Mantenimiento de piscina' },
        { id: 'c9', fecha: '2026-12-09', estado: 'dictada' },
        { id: 'c14', fecha: '2026-12-14', estado: 'dictada' }
    ];
    const asistencias = [
        { clase_id: 'c2', alumno_id: 'a1', estado: 'vino' },
        { clase_id: 'c2', alumno_id: 'a2', estado: 'falto' },
        { clase_id: 'c4', alumno_id: 'a1', estado: 'vino' },
        { clase_id: 'c4', alumno_id: 'a2', estado: 'falto' },
        { clase_id: 'c9', alumno_id: 'a1', estado: 'falto' },
        { clase_id: 'c9', alumno_id: 'a2', estado: 'vino' },
        { clase_id: 'c14', alumno_id: 'a1', estado: 'falto' }
    ];
    return L.armarListaMes({ grupo: GRUPO, mes: '2026-12', hoy: '2026-12-16', alumnos: [ANA, BETO], clases, asistencias });
}

test('días de la semana y fechas de clase del mes', () => {
    assert.equal(L.diaSemana('2026-12-16'), 3);
    assert.equal(L.diaSemana('2026-12-20'), 7);
    assert.deepEqual(L.fechasDeClase([1, 3, 5], '2026-12', '2026-12-16'),
        ['2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16']);
    assert.equal(L.fechasDeClase([1, 3, 5], '2026-12', null).length, 13);
    assert.deepEqual(L.fechasDeClase([], '2026-12', null), []);
    assert.equal(L.fechaLarga('2026-12-16'), 'miércoles 16 de diciembre');
});

test('meses: nombre, mover y último día', () => {
    assert.equal(L.nombreMes('2026-12'), 'diciembre 2026');
    assert.equal(L.moverMes('2026-12', 1), '2027-01');
    assert.equal(L.moverMes('2027-01', -1), '2026-12');
    assert.equal(L.ultimoDiaDelMes('2028-02'), '2028-02-29');
    assert.equal(L.fechaISO(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(L.sumarDias('2026-12-31', 1), '2027-01-01');
    assert.equal(L.sumarDias('2026-03-01', -1), '2026-02-28');
    assert.equal(L.fechaCorta('2017-03-10'), '10/03/2017');
    assert.equal(L.fechaCorta(''), '');
});

test('lista del mes: vino, faltó, clase suspendida y días sin lista', () => {
    const lista = listaDeEjemplo();
    assert.deepEqual(lista.columnas.map(c => c.dia), [2, 4, 7, 9, 11, 14, 16]);
    assert.deepEqual(lista.columnas.map(c => c.estado),
        ['dictada', 'dictada', 'suspendida', 'dictada', 'pendiente', 'dictada', 'pendiente']);
    assert.equal(lista.columnas[2].motivo, 'Mantenimiento de piscina');
    assert.equal(lista.columnas[6].esHoy, true);

    const [ana, beto] = lista.filas;
    assert.deepEqual(ana.celdas, ['vino', 'vino', 'suspendida', 'falto', 'pendiente', 'falto', 'pendiente']);
    assert.equal(ana.faltas, 2);
    assert.equal(ana.racha, 2, 'las clases sin lista o suspendidas no cortan la racha');
    assert.deepEqual(ana.faltasFechas, ['2026-12-09', '2026-12-14']);

    assert.deepEqual(beto.celdas, ['falto', 'falto', 'suspendida', 'vino', 'pendiente', 'sin_marca', 'pendiente']);
    assert.equal(beto.faltas, 2);
    assert.equal(beto.racha, 0, 'si vino después, ya no cuenta como racha');

    assert.deepEqual(lista.totales, [1, 1, null, 1, null, 0, null]);
    assert.equal(lista.totalFaltas, 4);
    assert.equal(lista.porcentaje, 43, '3 asistencias de 7 marcas');
    assert.deepEqual(lista.pendientes, ['2026-12-11', '2026-12-16']);
});

test('lista del mes: clase extra en otro día, mes pasado y mes futuro', () => {
    const extra = L.armarListaMes({
        grupo: GRUPO, mes: '2026-12', hoy: '2026-12-16', alumnos: [ANA],
        clases: [{ id: 'x', fecha: '2026-12-12', estado: 'dictada' }],
        asistencias: [{ clase_id: 'x', alumno_id: 'a1', estado: 'vino' }]
    });
    assert.deepEqual(extra.columnas.map(c => c.dia), [2, 4, 7, 9, 11, 12, 14, 16]);
    assert.equal(extra.filas[0].celdas[5], 'vino');

    const pasado = L.armarListaMes({ grupo: GRUPO, mes: '2026-11', hoy: '2026-12-16', alumnos: [ANA], clases: [], asistencias: [] });
    assert.equal(pasado.columnas.length, 13, 'un mes ya cerrado muestra todas sus clases');
    assert.equal(pasado.porcentaje, null);

    const futuro = L.armarListaMes({ grupo: GRUPO, mes: '2027-01', hoy: '2026-12-16', alumnos: [ANA], clases: [], asistencias: [] });
    assert.equal(futuro.columnas.length, 0);
});

test('historial antes de pasar lista y notas para cada alumno', () => {
    const lista = listaDeEjemplo();
    const ana = L.historialPrevio(lista, 'a1', '2026-12-16');
    assert.deepEqual(ana, { faltas: 2, racha: 2 });
    assert.deepEqual(L.notaPrevia(ana), { texto: '2 faltas seguidas', tono: 'rojo' });
    assert.deepEqual(L.notaConFaltaDeHoy(ana), { texto: 'Lleva 3 faltas seguidas', tono: 'rojo' });

    const beto = L.historialPrevio(lista, 'a2', '2026-12-16');
    assert.deepEqual(beto, { faltas: 2, racha: 0 });
    assert.deepEqual(L.notaPrevia(beto), { texto: '2 faltas este mes', tono: 'ambar' });
    assert.deepEqual(L.notaConFaltaDeHoy(beto), { texto: '3 faltas este mes', tono: 'ambar' });

    assert.deepEqual(L.historialPrevio(lista, 'a1', '2026-12-05'), { faltas: 0, racha: 0 });
    assert.deepEqual(L.historialPrevio(lista, 'nadie', '2026-12-16'), { faltas: 0, racha: 0 });
    assert.equal(L.notaPrevia({ faltas: 0, racha: 0 }).texto, 'Sin faltas este mes');
    assert.equal(L.notaPrevia({ faltas: 1, racha: 1 }).texto, '1 falta este mes');
    assert.equal(L.notaConFaltaDeHoy({ faltas: 0, racha: 0 }).texto, 'Primera falta del mes');
});

test('estado de cada grupo en la pantalla de asistencia', () => {
    const base = { grupo: GRUPO, fecha: '2026-12-16', hoy: '2026-12-16' };
    assert.equal(L.estadoDelDia({ ...base, clase: null, ahora: 15 * 60 }).texto, 'Empieza a las 4:00 pm');
    assert.equal(L.estadoDelDia({ ...base, clase: null, ahora: 16 * 60 + 5 }).tipo, 'pendiente');
    assert.equal(L.estadoDelDia({ ...base, clase: { estado: 'dictada' }, ahora: 0 }).tipo, 'tomada');
    assert.equal(L.estadoDelDia({ ...base, clase: { estado: 'suspendida', motivo: 'Lluvia' }, ahora: 0 }).texto, 'No hubo clase: Lluvia');
    assert.equal(L.estadoDelDia({ ...base, fecha: '2026-12-14', clase: null, ahora: 0 }).tipo, 'olvidada');
    assert.equal(L.estadoDelDia({ ...base, fecha: '2026-12-18', clase: null, ahora: 0 }).tipo, 'futura');
});

test('edad y documentos', () => {
    assert.equal(L.calcularEdad('2016-12-17', '2026-12-16'), 9, 'todavía no cumple');
    assert.equal(L.calcularEdad('2016-12-16', '2026-12-16'), 10, 'cumple hoy');
    assert.equal(L.calcularEdad('2016-02-30', '2026-12-16'), null);
    assert.equal(L.textoEdad('2016-12-16', '2026-12-16'), 'Tiene 10 años (menor de edad).');
    assert.equal(L.textoEdad('1990-05-01', '2026-12-16'), 'Tiene 36 años.');
    assert.equal(L.textoEdad('2027-01-01', '2026-12-16'), 'Revisa la fecha de nacimiento.');
    assert.equal(L.esMenor({ fecha_nacimiento: '2009-12-17' }, '2026-12-16'), true);
    assert.equal(L.esMenor({ fecha_nacimiento: '2008-12-16' }, '2026-12-16'), false);

    assert.equal(L.validarDocumento('DNI', '12345678'), '');
    assert.match(L.validarDocumento('DNI', '1234567'), /8 números/);
    assert.match(L.validarDocumento('CE', 'ab12345'), /entre 8 y 12/);
    assert.equal(L.validarDocumento('CE', 'ab123456'), '');
    assert.equal(L.validarDocumento('PAS', 'X1234567'), '');
    assert.match(L.validarDocumento('', '12345678'), /tipo de documento/);
    assert.equal(L.limpiarDocumento(' ab 123 456 '), 'AB123456');
});

test('celulares peruanos y enlace de WhatsApp', () => {
    assert.equal(L.limpiarCelular('+51 987 654 321'), '987654321');
    assert.equal(L.celularValido('987-654-321'), true);
    assert.equal(L.celularValido('887654321'), false);
    assert.equal(L.celularValido('98765432'), false);
    assert.equal(L.celularBonito('987654321'), '987 654 321');
    assert.equal(L.enlaceWhatsApp('987 654 321', 'Hola ñ'), 'https://wa.me/51987654321?text=Hola%20%C3%B1');
    assert.equal(L.enlaceWhatsApp('12345', 'Hola'), '');
});

test('horas y días en texto', () => {
    assert.equal(L.horaCorta('16:00:00'), '4:00 pm');
    assert.equal(L.horaCorta('09:30'), '9:30 am');
    assert.equal(L.horaCorta('12:15'), '12:15 pm');
    assert.equal(L.horaCorta('00:05'), '12:05 am');
    assert.equal(L.rangoHoras({ hora_inicio: '16:00:00', hora_fin: '17:00:00' }), '4:00 a 5:00 pm');
    assert.equal(L.rangoHoras({ hora_inicio: '11:00', hora_fin: '12:30' }), '11:00 am a 12:30 pm');
    assert.equal(L.textoDias([5, 1, 3]), 'Lun, Mié, Vie');
});

test('nombres, búsqueda y orden', () => {
    assert.equal(L.nombreCompleto(ANA), 'Ana Lucía Pérez Soto');
    assert.equal(L.nombreCorto(ANA), 'Ana Pérez');
    assert.equal(L.iniciales(ANA), 'AP');
    assert.equal(L.normalizar('  PÉREZ Ñandú '), 'perez nandu');
    assert.equal(L.listaNombres(['Ana', 'Luis', 'Eva']), 'Ana, Luis y Eva');
    assert.equal(L.listaNombres(['Ana']), 'Ana');
    assert.deepEqual(L.ordenarAlumnos([BETO, ANA]).map(a => a.id), ['a1', 'a2']);

    const grupos = [
        { id: 'v', deporte: 'voley', nombre: 'Sub-12', hora_inicio: '09:00' },
        { id: 'n2', deporte: 'natacion', nombre: 'Avanzado', hora_inicio: '18:00' },
        { id: 'f', deporte: 'futbol', nombre: 'Sub-10', hora_inicio: '08:00' },
        { id: 'n1', deporte: 'natacion', nombre: 'Básico', hora_inicio: '16:00' }
    ];
    assert.deepEqual(L.ordenarGrupos(grupos).map(g => g.id), ['n1', 'n2', 'v', 'f']);
    assert.deepEqual(L.ordenarGrupos(grupos.slice().reverse()).map(g => g.id), ['n1', 'n2', 'v', 'f']);
});

test('a quién avisar y qué mensaje mandar', () => {
    const alumno = {
        nombres: 'Mateo', apellidos: 'Díaz',
        apoderados: [{ nombre: 'Carla Díaz', parentesco: 'Mamá', celular: '123' }, { nombre: 'Jorge Díaz', parentesco: 'Papá', celular: '912345678' }]
    };
    const contacto = L.contactoDe(alumno);
    assert.deepEqual(contacto, { nombre: 'Jorge', etiqueta: 'Jorge (papá)', celular: '912345678' });
    assert.equal(L.mensajeFalta({ alumno, contacto, grupo: GRUPO, fecha: '2026-12-16', hoy: '2026-12-16' }),
        'Hola Jorge, le saludamos de la academia. Hoy Mateo no vino a su clase de natación de las 4:00 pm. ¿Todo bien?');
    assert.equal(L.mensajeFalta({ alumno, contacto, grupo: GRUPO, fecha: '2026-12-14', hoy: '2026-12-16' }),
        'Hola Jorge, le saludamos de la academia. El lunes 14 de diciembre Mateo no vino a su clase de natación de las 4:00 pm. ¿Todo bien?');
    assert.equal(L.mensajeFaltasDelMes({ alumno, contacto, grupo: GRUPO, fechas: ['2026-12-09', '2026-12-11', '2026-12-14'] }),
        'Hola Jorge, le saludamos de la academia. Mateo faltó 3 veces este mes a su clase de natación (el 9, 11 y 14 de diciembre). ¿Todo bien? Cualquier cosa nos avisa.');

    // Los alumnos no tienen celular propio: sin apoderado no hay a quién avisar,
    // aunque quede un celular viejo guardado en el alumno.
    assert.equal(L.contactoDe({ nombres: 'Rosa', apellidos: 'Vega', celular: '987654321', apoderados: [] }), null);
    const adulto = { nombres: 'Rosa', apellidos: 'Vega', apoderados: [{ nombre: 'Luis Vega', parentesco: 'Otro', celular: '987654321' }] };
    const contactoAdulto = L.contactoDe(adulto);
    assert.equal(contactoAdulto.etiqueta, 'Luis (otro)');
    assert.match(L.mensajeFalta({ alumno: adulto, contacto: contactoAdulto, grupo: GRUPO, fecha: '2026-12-16', hoy: '2026-12-16' }), /^Hola Luis, .* Hoy Rosa no vino a su clase/);
    assert.match(L.mensajeFalta({ alumno, contacto, grupo: { ...GRUPO, deporte: 'futbol' }, fecha: '2026-12-16', hoy: '2026-12-16' }), /su clase de fútbol de las 4:00 pm/);
});

test('validar alumno antes de guardar', () => {
    const hoy = '2026-12-16';
    const nino = {
        nombres: 'Mateo', apellidos: 'Díaz', tipo_documento: 'DNI', documento: '71234567',
        fecha_nacimiento: '2017-03-10', apoderados: [], grupos: ['g1']
    };
    assert.deepEqual(L.validarAlumno(nino, { hoy }), ['Es menor de edad: registra al menos un apoderado.']);

    const conMama = { ...nino, apoderados: [{ nombre: 'Carla', parentesco: 'Mamá', documento: '', celular: '987654321' }] };
    assert.deepEqual(L.validarAlumno(conMama, { hoy }), []);
    assert.deepEqual(L.validarAlumno(conMama, { hoy, documentosOcupados: ['71234567'] }), ['Ese documento ya está registrado.']);

    const malApoderado = { ...nino, apoderados: [{ nombre: '', celular: '123', documento: '12' }] };
    assert.deepEqual(L.validarAlumno(malApoderado, { hoy }), [
        'Escribe el nombre del apoderado.',
        'El celular del apoderado debe tener 9 números y empezar con 9.',
        'El DNI del apoderado debe tener 8 números.'
    ]);

    // Mayor de edad: no hace falta apoderado ni celular, pero si pone un contacto, tiene que estar completo.
    const adulto = { ...nino, fecha_nacimiento: '1990-01-01' };
    assert.deepEqual(L.validarAlumno(adulto, { hoy }), []);
    assert.deepEqual(L.validarAlumno({ ...adulto, apoderados: [{ nombre: 'Luis Vega', celular: '' }] }, { hoy }),
        ['El celular del apoderado debe tener 9 números y empezar con 9.']);

    const vacio = L.validarAlumno({ tipo_documento: 'DNI', apoderados: [{ nombre: '', documento: '', celular: '' }] }, { hoy });
    assert.ok(vacio.includes('Escribe los nombres.'));
    assert.ok(vacio.includes('Escribe la fecha de nacimiento o la edad.'));
    assert.ok(!vacio.some(e => e.includes('DNI')), 'el DNI es opcional');
    assert.ok(vacio.includes('Elige al menos un horario.'));
    assert.ok(!vacio.some(e => e.includes('del apoderado')), 'un apoderado en blanco no cuenta');
});

test('validar horario', () => {
    const bueno = { nombre: 'Básico', deporte: 'natacion', dias: [1, 3], hora_inicio: '16:00', hora_fin: '17:00', cupo: '8' };
    assert.deepEqual(L.validarGrupo(bueno), []);
    assert.deepEqual(L.validarGrupo({ ...bueno, cupo: '' }), []);
    assert.deepEqual(L.validarGrupo({ ...bueno, hora_fin: '15:00' }), ['La hora de fin debe ser después de la de inicio.']);
    assert.deepEqual(L.validarGrupo({ ...bueno, dias: [] }), ['Elige al menos un día.']);
    assert.deepEqual(L.validarGrupo({ ...bueno, cupo: '0' }), ['El cupo debe ser un número entre 1 y 200.']);
    assert.deepEqual(L.validarGrupo({ ...bueno, deporte: 'voley' }), []);
    assert.deepEqual(L.validarGrupo({ ...bueno, deporte: 'futbol' }), []);
    assert.deepEqual(L.validarGrupo({ ...bueno, deporte: 'tenis', nombre: ' ' }), ['Escribe el nombre del grupo.', 'Elige el deporte.']);
});

test('sin DNI y sin fecha de nacimiento', () => {
    const hoy = '2026-12-29';
    const nino = {
        nombres: 'Lucía', apellidos: 'Ramos', tipo_documento: 'DNI', documento: '', fecha_nacimiento: '', edad: '9',
        apoderados: [{ nombre: 'Rosa', celular: '912345678' }], grupos: ['g1']
    };
    assert.deepEqual(L.validarAlumno(nino, { hoy }), []);
    assert.deepEqual(L.validarAlumno({ ...nino, edad: 'nueve' }, { hoy }), ['La edad debe ser un número entre 1 y 100.']);
    assert.deepEqual(L.validarAlumno({ ...nino, apoderados: [] }, { hoy }), ['Es menor de edad: registra al menos un apoderado.']);
    assert.match(L.validarAlumno(nino, { hoy, nombreRepetido: true })[0], /escribe su DNI/);
    assert.deepEqual(L.validarAlumno({ ...nino, documento: '70000001' }, { hoy, nombreRepetido: true }), [], 'con DNI sí se diferencia');

    assert.equal(L.edadDe({ edad_anotada: 9, edad_anotada_el: '2026-12-29' }, hoy), 9);
    assert.equal(L.edadDe({ edad_anotada: 9, edad_anotada_el: '2026-12-29' }, '2028-01-05'), 10, 'avanza sola');
    assert.equal(L.edadDe({ edad_anotada: 9, edad_anotada_el: '2026-12-29' }, '2026-12-01'), 9);
    assert.equal(L.edadDe({ fecha_nacimiento: '2016-12-29', edad_anotada: 3 }, hoy), 10, 'manda la fecha');
    assert.equal(L.edadDe({ fecha_nacimiento: null }, hoy), null);
    assert.equal(L.esMenor({ edad_anotada: 17, edad_anotada_el: hoy }, hoy), true);
});

const SIN_FECHAS = L.calendario([]);
const CON_FECHAS = L.calendario([{ anio: 2027, abre: '2027-01-04', cierra: '2027-02-28' }, { anio: 2028, abre: '2027-12-13', cierra: '2028-03-15' }]);

test('sin meses anotados, el alumno sale desde que se registró hasta que cierra ese verano', () => {
    const estados = (desde, ...meses) => meses.map(m => SIN_FECHAS.estado({ desde }, m));
    assert.deepEqual(estados('2027-01-01', '2026-12', '2027-01', '2027-02', '2027-03'), ['despues', 'inscrito', 'inscrito', 'inscrito']);
    assert.deepEqual(estados('2027-01-17', '2027-01'), ['inscrito'], 'registrado a mitad de mes: sale en todo el mes');
    assert.deepEqual(estados('2026-12-17', '2026-12', '2027-01'), ['despues', 'inscrito'], 'en diciembre no hay clases: empieza en enero');
    assert.deepEqual(estados('2027-01-01', '2027-11', '2028-01'), ['fuera', 'fuera'], 'el verano siguiente se inscribe otra vez');
    assert.equal(SIN_FECHAS.estado({}, '2026-12'), 'inscrito');
    assert.equal(CON_FECHAS.estado({ desde: '2027-12-20' }, '2027-12'), 'inscrito', 'si ese año abre en diciembre');
});

test('con meses anotados, quien solo pagó enero no sale en la lista de febrero', () => {
    const estados = (meses, ...cuando) => cuando.map(m => SIN_FECHAS.estado({ desde: '2027-01-01', meses }, m));
    assert.deepEqual(estados(['2027-01'], '2026-12', '2027-01', '2027-02', '2027-03'), ['despues', 'inscrito', 'sin_renovar', 'sin_renovar']);
    assert.deepEqual(estados(['2027-01', '2027-02'], '2027-02', '2027-03'), ['inscrito', 'sin_renovar']);
    assert.deepEqual(estados(['2027-02'], '2027-01', '2027-02'), ['despues', 'inscrito']);
    assert.deepEqual(estados(['2027-01', '2027-02'], '2027-11', '2028-01'), ['fuera', 'fuera']);
    assert.deepEqual(estados(['2027-01', '2028-01'], '2027-12', '2028-01', '2028-02'), ['despues', 'inscrito', 'sin_renovar'], 'volvió al año siguiente');
    assert.deepEqual(['2026-12', '2027-01', '2027-02'].map(m => SIN_FECHAS.primerMes({ meses: ['2027-01'] }, m)), ['2027-01', '2027-01', '']);
    assert.deepEqual(['2026-12', '2027-02'].map(m => SIN_FECHAS.primerMes({ desde: '2026-12-17' }, m)), ['2027-01', '2027-02']);
});

test('aviso: a quién le falta registrar el mes que sigue', () => {
    const falta = (cal, hoy, ...meses) => { const r = cal.porRenovar(meses, hoy); return r && [L.mesesSinAnio(r.tiene), r.falta]; };
    assert.deepEqual(falta(SIN_FECHAS, '2026-12-31', '2027-01'), ['enero', '2027-02']);
    assert.deepEqual(falta(SIN_FECHAS, '2027-02-20', '2027-01'), ['enero', '2027-02']);
    assert.equal(falta(SIN_FECHAS, '2027-01-10', '2027-01', '2027-02'), null, 'al día');
    assert.equal(falta(SIN_FECHAS, '2027-01-10', '2027-02'), null, 'empieza en febrero: enero no le falta');
    assert.equal(falta(SIN_FECHAS, '2027-03-05', '2027-01'), null, 'sin fechas puestas, marzo no se reclama');
    assert.equal(falta(SIN_FECHAS, '2027-01-10'), null, 'no se sabe qué meses tiene');
    assert.equal(SIN_FECHAS.porRenovar(null, '2027-01-10'), null);
    assert.equal(falta(CON_FECHAS, '2027-03-10', '2027-01'), null, 'la academia ya cerró');
    assert.equal(falta(CON_FECHAS, '2027-12-01', '2027-01', '2027-02'), null, 'es otro verano');
    assert.deepEqual(falta(CON_FECHAS, '2028-01-10', '2028-02', '2028-01'), ['enero y febrero', '2028-03'], 'ese año siguen en marzo');
    assert.deepEqual(falta(CON_FECHAS, '2028-03-02', '2028-01'), ['enero', '2028-03'], 'febrero ya pasó');
});

test('colecta: importes, meses y totales', () => {
    assert.equal(L.leerImporte('120'), 120);
    assert.equal(L.leerImporte(' S/ 120,50 '), 120.5);
    assert.equal(L.leerImporte('s/.80'), 80);
    assert.equal(L.leerImporte('0'), 0, 'beca completa');
    for (const malo of ['', 'abc', '1,200', '-5', '12.345', null]) assert.equal(L.leerImporte(malo), null, String(malo));
    assert.equal(L.importeBonito(1234567.5), 'S/ 1,234,567.50');
    assert.equal(L.importeBonito(120), 'S/ 120');
    assert.equal(L.textoMeses(['2027-02', '2027-01']), 'enero y febrero 2027');
    assert.equal(L.textoMeses(['2026-12', '2027-01']), 'diciembre 2026 y enero 2027');
    assert.equal(L.mesesSinAnio(['2027-03', '2027-01', '2027-02']), 'enero, febrero y marzo');
    assert.deepEqual(L.resumenColecta([
        { importe: 0.1, forma_pago: 'yape' }, { importe: '0.20', forma_pago: 'yape' }, { importe: 100, forma_pago: 'efectivo' }
    ]), { cantidad: 3, total: 100.3, yape: 0.3, efectivo: 100 });
});

test('colecta: encontrar al que ya está registrado', () => {
    const alumnos = [{ ...ANA, documento: '71234567' }, { ...BETO, documento: null }];
    assert.deepEqual(L.alumnosParecidos(alumnos, { nombres: 'ana', apellidos: 'per' }).map(a => a.id), ['a1']);
    assert.deepEqual(L.alumnosParecidos(alumnos, { nombres: 'Be', apellidos: '' }), [], 'con 2 letras todavía no');
    assert.deepEqual(L.alumnosParecidos(alumnos, { nombres: 'Otro', apellidos: 'Nombre', documento: '71234567' }).map(a => a.id), ['a1']);
    assert.equal(L.mismoNombre(alumnos, ' BETO ', 'ramós').id, 'a2');
    assert.equal(L.mismoNombre(alumnos, '', ''), null);
});

test('colecta: validar la inscripción', () => {
    const hoy = '2026-12-29';
    const buena = {
        nombres: 'Lucía', apellidos: 'Vega', edad: '9', documento: '', tipo_documento: 'DNI', apoderados: [{ nombre: 'Rosa Vega', celular: '912 345 678' }],
        grupoId: 'g1', fecha: hoy, recibo: '', meses: ['2027-01'], importe: '120', forma_pago: 'yape'
    };
    const alumnos = [{ ...ANA, documento: '71234567' }];
    assert.deepEqual(L.validarInscripcion(buena, { hoy, alumnos }), []);
    assert.deepEqual(L.validarInscripcion({ ...buena, apoderados: [{ nombre: '', celular: '' }] }, { hoy }), ['Es menor de edad: registra al menos un apoderado.']);
    assert.deepEqual(L.validarInscripcion({ ...buena, tipo_documento: 'CE', documento: '123' }, { hoy }), ['El carné de extranjería debe tener entre 8 y 12 letras o números.']);
    assert.deepEqual(L.validarInscripcion({ ...buena, edad: '30', apoderados: [] }, { hoy }), [], 'adulto: sin apoderado');
    assert.match(L.validarInscripcion({ ...buena, nombres: 'ana lucia', apellidos: 'perez soto' }, { hoy, alumnos })[0], /Ya hay un alumno/);
    assert.deepEqual(L.validarInscripcion({ ...buena, nombres: 'ana lucia', apellidos: 'perez soto', documento: '70000001' }, { hoy, alumnos }), []);
    assert.match(L.validarInscripcion({ ...buena, documento: '71234567' }, { hoy, alumnos })[0], /documento ya está registrado/);

    const pago = { alumnoId: 'a1', grupoId: 'g1', fecha: hoy, meses: ['2027-01'], importe: '120', forma_pago: 'efectivo' };
    assert.deepEqual(L.validarInscripcion(pago, { hoy, alumnos }), [], 'si ya está registrado solo se pide el pago');
    assert.deepEqual(L.validarInscripcion({ ...pago, grupoId: '', fecha: '2026-12-30', meses: [], importe: '', forma_pago: '' }, { hoy }), [
        'Elige el curso y horario.', 'Elige el mes inscrito.', 'La fecha del recibo no puede ser después de hoy.',
        'Escribe el importe solo con números. Por ejemplo: 120 o 120.50.', 'Elige la forma de pago: Yape, efectivo o las dos.'
    ]);
    assert.deepEqual(L.validarInscripcion({ ...buena, sinPago: true, importe: '', forma_pago: '', fecha: '' }, { hoy }), [], 'todavía no pagó: no se pide el recibo');
    assert.deepEqual(L.validarInscripcion({ ...buena, sinPago: true, meses: [] }, { hoy }), ['Elige el mes inscrito.']);
    assert.deepEqual(L.validarInscripcion({ ...pago, grupoId: '', grupoNuevo: { deporte: 'voley', nombre: '', dias: [1], hora_inicio: '09:00', hora_fin: '10:00' } }, { hoy }),
        ['Escribe el nombre del grupo.']);
});

test('mientras no se pongan las fechas, hay clases de enero a marzo', () => {
    const c = SIN_FECHAS;
    assert.deepEqual(['2026-12-31', '2027-01-01', '2027-02-10', '2027-03-31', '2027-04-01'].map(c.hayClases), [false, true, true, true, false]);
    assert.deepEqual(['2026-12', '2027-01', '2027-03', '2027-04', '2027-07', '2027-08'].map(c.cercano), ['2027-01', '2027-01', '2027-03', '2027-03', '2027-03', '2028-01']);
    assert.deepEqual(['2026-12-31', '2027-02-10', '2027-03-10', '2027-06-01', '2027-09-01'].map(c.actual), ['2027-01', '2027-02', '2027-02', '2027-02', '2028-01'], 'marzo no es seguro');
    assert.deepEqual([['2027-01', 1], ['2027-03', 1], ['2027-01', -1], ['2026-12', 1]].map(([mes, paso]) => c.mover(mes, paso)), ['2027-02', '2028-01', '2026-03', '2027-01']);
    assert.deepEqual(['2026-12-31', '2027-03-31', '2027-04-01'].map(d => [c.vigente(d).anio, c.vigente(d).puesta]), [[2027, false], [2027, false], [2028, false]]);
    assert.deepEqual(c.mesesParaElegir('2026-12-29'), ['2027-01', '2027-02'], 'solo enero y febrero');
    assert.deepEqual(c.mesesParaElegir('2027-01-31'), ['2027-01', '2027-02']);
    assert.deepEqual(c.mesesParaElegir('2027-02-01'), ['2027-01', '2027-02', '2027-03'], 'marzo recién desde febrero');
    assert.deepEqual(c.mesesParaElegir('2027-03-31'), ['2027-01', '2027-02', '2027-03']);
    assert.deepEqual(c.mesesParaElegir('2027-04-01'), ['2028-01', '2028-02']);
    assert.deepEqual(c.mesesParaElegir('2026-12-29', ['2026-12', '2027-01']), ['2026-12', '2027-01', '2027-02'], 'no esconde el mes de un cobro anterior');
});

test('con las fechas puestas solo hay clases desde que abre hasta que cierra', () => {
    const c = CON_FECHAS;
    assert.deepEqual(['2027-01-03', '2027-01-04', '2027-02-28', '2027-03-01', '2027-12-12', '2027-12-13', '2028-03-15', '2028-03-16'].map(c.hayClases), [false, true, true, false, false, true, true, false]);
    assert.deepEqual(['2026-12', '2027-03', '2027-07', '2027-08', '2027-12', '2028-04'].map(c.cercano), ['2027-01', '2027-02', '2027-02', '2027-12', '2027-12', '2028-03']);
    assert.deepEqual(['2027-01-02', '2027-03-10', '2027-12-20', '2028-03-10', '2028-04-01'].map(c.actual), ['2027-01', '2027-02', '2027-12', '2028-03', '2028-03']);
    assert.deepEqual([['2027-02', 1], ['2027-12', -1], ['2028-03', 1]].map(([mes, paso]) => c.mover(mes, paso)), ['2027-12', '2027-02', '2029-01']);
    assert.deepEqual(['2027-03-30', '2027-03-31'].map(d => c.vigente(d).anio), [2027, 2028], 'se espera un mes después de cerrar');
    assert.deepEqual(c.mesesParaElegir('2027-02-10'), ['2027-01', '2027-02'], 'cierra en febrero: marzo no sale');
    assert.deepEqual(c.mesesParaElegir('2027-03-20'), ['2027-01', '2027-02'], 'un pago atrasado');
    assert.deepEqual(c.mesesParaElegir('2027-10-01'), ['2027-12', '2028-01', '2028-02', '2028-03']);
});

test('fechas que escribe el administrador', () => {
    const v = (abre, cierra) => L.validarTemporada({ abre, cierra }, 2027)[0] || 'bien';
    assert.equal(v('2027-01-04', '2027-02-28'), 'bien');
    assert.equal(v('2026-12-14', '2027-03-31'), 'bien');
    assert.deepEqual(L.validarTemporada({ abre: '', cierra: '' }, 2027), ['Elige el día en que abre.', 'Elige el último día de clases.']);
    assert.match(v('2027-02-28', '2027-01-04'), /después del día en que abre/);
    assert.match(v('2027-01-04', '2027-01-04'), /después del día en que abre/);
    assert.match(v('2028-01-03', '2028-02-28'), /son las fechas del verano 2027/, 'puso otro año');
    assert.match(v('2027-01-04', '2028-02-28'), /son las fechas del verano 2027/);
    assert.match(v('2027-01-04', '2027-08-15'), /son las fechas del verano 2027/);
    assert.match(v('2026-08-10', '2027-07-15'), /más de 6 meses/);
    assert.equal(v('2027-02-30', '2027-03-15'), 'Elige el día en que abre.', 'ese día no existe');
});

test('antes de la primera lista del mes no se reclama ninguna clase', () => {
    const base = { grupo: GRUPO, mes: '2027-01', hoy: '2027-01-08', alumnos: [ANA], clases: [], asistencias: [] };
    assert.deepEqual(L.armarListaMes({ ...base, empezo: '' }).columnas, [], 'nadie pasó lista todavía');
    assert.deepEqual(L.armarListaMes({ ...base, empezo: '2027-01-04' }).pendientes, ['2027-01-04', '2027-01-06', '2027-01-08'], 'el feriado del 1 no cuenta');
    assert.deepEqual(L.armarListaMes({ ...base, hoy: '2027-01-20', empezo: '2027-01-04', cierra: '2027-01-11' }).pendientes, ['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11'], 'después de cerrar no hay más clases');
    const dia = { grupo: GRUPO, clase: null, hoy: '2027-01-08', ahora: 17 * 60 };
    assert.equal(L.estadoDelDia({ ...dia, fecha: '2027-01-01', empezo: false }).texto, 'Sin lista');
    assert.equal(L.estadoDelDia({ ...dia, fecha: '2027-01-08', empezo: false }).texto, 'Sin lista');
    assert.equal(L.estadoDelDia({ ...dia, fecha: '2027-01-08', ahora: 0, empezo: false }).tipo, 'mas_tarde');
    assert.equal(L.estadoDelDia({ ...dia, fecha: '2027-01-06', empezo: true }).tipo, 'olvidada');
});

test('los grupos se ordenan por nombre para elegirlos: GRUPO 2 antes que GRUPO 10', () => {
    const g = (nombre, dias = [1], hora_inicio = '08:00', deporte = 'natacion') => ({ nombre, dias, hora_inicio, deporte });
    const orden = lista => L.ordenarPorNombre(lista).map(x => [x.deporte, x.nombre, x.dias.join(''), x.hora_inicio].join(' '));
    assert.deepEqual(orden([g('Sub-12', [2], '09:00', 'voley'), g('GRUPO 10'), g('Grupo 9 '), g('GRUPO 2', [5, 1, 3], '16:00'), g('GRUPO 2', [2, 4], '07:00'), g('GRUPO 2', [1, 3, 5], '08:00'), g('Ábaco')]),
        ['natacion Ábaco 1 08:00', 'natacion GRUPO 2 135 08:00', 'natacion GRUPO 2 513 16:00', 'natacion GRUPO 2 24 07:00', 'natacion Grupo 9  1 08:00', 'natacion GRUPO 10 1 08:00', 'voley Sub-12 2 09:00']);
});

test('colecta: la fila usa la ficha del alumno y su horario y, si ya no existen, lo que se guardó con el cobro', () => {
    const cobro = { fecha: '2026-12-29', alumno: 'Ana Peres', apoderado: 'Rosa', contacto: '911111111', edad: 9, curso: 'Natación Basico', horario: 'Lun, Mié, Vie · 4:00 a 5:00 am', meses: ['2027-01'], forma_pago: 'yape' };
    const alumno = { ...ANA, documento: null, edad_anotada: 10, edad_anotada_el: '2026-12-29', apoderados: [{ nombre: 'Rosa Soto', celular: '922222222', orden: 1 }] };
    assert.deepEqual(L.filaColecta(cobro, alumno, GRUPO),
        { alumno: 'Ana Lucía Pérez Soto', documento: '', apoderado: 'Rosa Soto', contacto: '922222222', edad: 10, curso: 'Natación Básico', horario: 'Lun, Mié, Vie · 4:00 a 5:00 pm', mes: 'enero 2027', formaPago: 'Yape' });
    assert.deepEqual(L.filaColecta(cobro, null, null),
        { alumno: 'Ana Peres', documento: '', apoderado: 'Rosa', contacto: '911111111', edad: 9, curso: 'Natación Basico', horario: 'Lun, Mié, Vie · 4:00 a 5:00 am', mes: 'enero 2027', formaPago: 'Yape' });
    assert.equal(L.textoCurso(GRUPO), 'Natación Básico');
    assert.equal(L.textoHorario(GRUPO), 'Lun, Mié, Vie · 4:00 a 5:00 pm');
});

test('colecta: un recibo pagado parte en efectivo y parte en Yape', () => {
    const cobro = { importe: '250.00', forma_pago: 'mixto', importe_yape: '50.00', fecha: '2026-12-29', alumno: 'Ana', meses: ['2027-01'] };
    assert.deepEqual(L.partesPago(cobro), { yape: 50, efectivo: 200 });
    assert.equal(L.textoPago(cobro), 'Efectivo S/ 200 + Yape S/ 50');
    assert.equal(L.filaColecta(cobro, null).formaPago, 'Efectivo S/ 200 + Yape S/ 50');
    assert.deepEqual(L.partesPago({ importe: 100.3, forma_pago: 'mixto', importe_yape: 0.1 }), { yape: 0.1, efectivo: 100.2 }, 'sin errores de céntimos');
    assert.deepEqual(L.partesPago({ importe: 120, forma_pago: 'yape', importe_yape: null }), { yape: 120, efectivo: 0 });
    assert.deepEqual(L.resumenColecta([cobro, { importe: 100, forma_pago: 'yape' }, { importe: 30, forma_pago: 'efectivo' }]),
        { cantidad: 3, total: 380, yape: 150, efectivo: 230 }, 'cada parte suma donde corresponde');

    assert.deepEqual(L.sumarMixto({ efectivo: '200', yape: 'S/ 50,50' }), { total: 250.5, yape: 50.5 });
    for (const [efectivo, yape] of [['200', ''], ['', '50'], ['200', '0'], ['0', '50'], ['abc', '50'], [undefined, undefined]]) {
        assert.equal(L.sumarMixto({ efectivo, yape }), null, efectivo + ' y ' + yape);
    }

    const hoy = '2026-12-29';
    const pago = { alumnoId: 'a1', grupoId: 'g1', fecha: hoy, meses: ['2027-01'], importe: '', forma_pago: 'mixto', efectivo: '200', yape: '50' };
    assert.deepEqual(L.validarInscripcion(pago, { hoy }), [], 'el total no se escribe: se suma solo');
    assert.deepEqual(L.validarInscripcion({ ...pago, yape: '' }, { hoy }),
        ['Escribe cuánto fue en efectivo y cuánto en Yape, solo con números. Si todo fue de una sola forma, elige esa.']);
});

test('colecta: el N° de recibo que sigue', () => {
    const c = (recibo, minuto) => ({ recibo, creado_en: '2026-12-29T10:' + minuto + ':00+00:00' });
    assert.equal(L.siguienteRecibo([]), '', 'el primero se escribe a mano');
    assert.equal(L.siguienteRecibo([c(null, '01')]), '');
    assert.equal(L.siguienteRecibo([c('0011', '01'), c('0012', '02')]), '0013');
    assert.equal(L.siguienteRecibo([c('0012', '02'), c('0011', '01'), c(null, '03')]), '0013', 'no importa el orden ni los que no tienen recibo');
    assert.equal(L.siguienteRecibo([c('099', '01')]), '100');
    assert.equal(L.siguienteRecibo([c('A-9', '01')]), 'A-10');
    assert.equal(L.siguienteRecibo([c('001-00099', '01')]), '001-00100');
    assert.equal(L.siguienteRecibo([c('0020', '01'), c('0021', '02'), c('0019', '03')]), '0022', 'si se registra uno atrasado, se salta los usados');
    assert.equal(L.siguienteRecibo([c('0012', '01'), c('0500', '02')]), '0501', 'si lo cambian, sigue desde ahí');
    assert.equal(L.claveRecibo(' 0012 '), L.claveRecibo('12'));
    assert.equal(L.claveRecibo('000'), '0');
});
