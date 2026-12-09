// Página del monitor: apuntarse a sesiones, crear y borrar sesiones y anotar el material
// que se saca y se devuelve al almacén. Quién puede hacer qué lo decide la base de datos (RLS).

let usuario = null;
let miMonitor = null;   // ficha del monitor (null si aún no la ha rellenado)
let sesiones = [];
let materiales = [];

async function iniciar() {
  usuario = await exigirSesion('monitor');
  if (!usuario) return;
  document.getElementById('usuario').textContent = usuario.email;
  document.getElementById('btn-salir').addEventListener('click', cerrarSesion);
  iniciarPestanas();
  await cargarFicha();
}

// PARTE 1: ficha del monitor (se rellena la primera vez que entra)
async function cargarFicha() {
  const { data, error } = await cliente
    .from('monitor').select('*').eq('email', usuario.email.toLowerCase()).maybeSingle();
  if (error) {
    mostrarMensaje('mensaje-ficha', 'No se pudo cargar tu ficha: ' + error.message, true);
    return;
  }
  miMonitor = data;
  document.getElementById('zona-ficha').hidden = miMonitor !== null;
  document.getElementById('zona-principal').hidden = miMonitor === null;
  if (miMonitor) {
    rellenarPerfil();
    await cargarMateriales();
    await cargarSesiones();
  }
}

// PARTE 1b: Mi perfil (corregir mis datos o cambiar la contraseña)
function rellenarPerfil() {
  document.getElementById('perfil-dni').value = miMonitor.dni_monitor;
  document.getElementById('perfil-nombre').value = miMonitor.nombre;
  document.getElementById('perfil-edad').value = miMonitor.edad ?? '';
  document.getElementById('perfil-telefono').value = miMonitor.telefono ?? '';
}

document.getElementById('form-perfil').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { data, error } = await cliente.from('monitor').update({
    nombre: document.getElementById('perfil-nombre').value.trim(),
    edad: Number(document.getElementById('perfil-edad').value),
    telefono: textoOpcional(document.getElementById('perfil-telefono').value)
  }).eq('dni_monitor', miMonitor.dni_monitor).select();
  if (error || data.length === 0) {
    mostrarMensaje('mensaje-perfil', 'No se pudo guardar: ' + (error ? error.message : 'no tienes permiso'), true);
    return;
  }
  miMonitor = data[0];
  avisar('Datos guardados.', false);
});

document.getElementById('form-clave').addEventListener('submit', (evento) => cambiarClave(evento, 'clave-nueva'));

document.getElementById('form-ficha').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { error } = await cliente.from('monitor').insert({
    dni_monitor: document.getElementById('ficha-dni').value.trim(),
    nombre: document.getElementById('ficha-nombre').value.trim(),
    edad: Number(document.getElementById('ficha-edad').value),
    telefono: textoOpcional(document.getElementById('ficha-telefono').value),
    email: usuario.email.toLowerCase()
  });
  if (error) {
    const texto = error.code === '23505'
      ? 'Ya existe un monitor con ese DNI o con tu correo. Si el grupo ya te creó una ficha, pídele que enlace tu correo.'
      : error.message;
    mostrarMensaje('mensaje-ficha', 'No se pudo guardar: ' + texto, true);
    return;
  }
  await cargarFicha();
});

// PARTE 2: sesiones, con sus monitores y las plazas libres
async function cargarSesiones() {
  const { data, error } = await cliente
    .from('sesion')
    .select('*, imparte(dni_monitor, monitor(nombre)), inscripcion(count)')
    .order('fecha')
    .order('hora_inicio');
  if (error) {
    document.getElementById('lista').replaceChildren();
    mostrarMensaje('mensaje-lista', 'No se pudieron cargar las sesiones: ' + error.message, true, true);
    return;
  }
  sesiones = data;
  mostrarMensaje('mensaje-lista', sesiones.length === 0 ? 'Todavía no hay sesiones.' : '', false, true);
  pintarSesiones();
  rellenarSelector('almacen-sesion', sesiones.map((s) => ({ valor: s.id_sesion, texto: textoSesion(s) })));
  await cargarMovimientos();
}

function soyDeLaSesion(sesion) {
  return sesion.imparte.some((i) => i.dni_monitor === miMonitor.dni_monitor);
}

function pintarSesiones() {
  const lista = document.getElementById('lista');
  lista.replaceChildren();
  for (const sesion of sesiones) {
    const inscritos = sesion.inscripcion[0].count;
    const libres = Math.max(0, ALUMNOS_POR_MONITOR * sesion.imparte.length - inscritos);
    // Una sesión sin monitor se destaca: mientras no tenga uno, ningún alumno puede apuntarse
    let monitores = sesion.imparte.map((i) => i.monitor.nombre).join(', ');
    if (monitores === '') {
      monitores = document.createElement('span');
      monitores.className = 'insignia nivel-medio';
      monitores.textContent = 'Sin monitor';
    }

    const fila = document.createElement('tr');
    for (const contenido of [formatoFecha(sesion.fecha), sesion.hora_inicio.slice(0, 5), crearEnlacePlaya(sesion),
      crearInsigniaNivel(sesion.nivel), sesion.duracion + ' min', monitores,
      inscritos + ' inscritos · ' + libres + ' libres']) {
      const celda = document.createElement('td');
      celda.append(contenido); // append con texto no interpreta HTML: es seguro
      // Las columnas de monitores y de alumnos pueden partirse en varias líneas
      if (contenido === monitores || String(contenido).endsWith('libres')) celda.className = 'col-monitores';
      fila.appendChild(celda);
    }

    const acciones = document.createElement('td');
    acciones.className = 'acciones';
    acciones.appendChild(soyDeLaSesion(sesion)
      ? crearBoton('Dejar de darla', () => dejarDeDarla(sesion))
      : crearBoton('Apuntarme', () => apuntarme(sesion)));
    acciones.appendChild(crearBoton('Alumnos', () => mostrarAlumnos(sesion)));
    acciones.appendChild(crearBoton('Editar', () => abrirEdicion(sesion)));
    acciones.appendChild(crearBoton('Eliminar', () => eliminarSesion(sesion), 'peligro'));
    fila.appendChild(acciones);
    lista.appendChild(fila);
  }
}

async function apuntarme(sesion) {
  const { error } = await cliente.from('imparte').insert({
    id_sesion: sesion.id_sesion,
    dni_monitor: miMonitor.dni_monitor
  });
  if (error) {
    // Si la sesión ya tiene 3 monitores, el mensaje lo da la base de datos
    mostrarMensaje('mensaje-lista', 'No se pudo apuntar: ' + error.message, true);
    return;
  }
  mostrarMensaje('mensaje-lista', 'Te has apuntado a la sesión.', false);
  await cargarSesiones();
}

async function dejarDeDarla(sesion) {
  const { error } = await cliente.from('imparte').delete()
    .eq('id_sesion', sesion.id_sesion).eq('dni_monitor', miMonitor.dni_monitor);
  if (error) {
    // Si los alumnos inscritos dejarían de caber, el mensaje lo da la base de datos
    mostrarMensaje('mensaje-lista', 'No se pudo dejar la sesión: ' + error.message, true);
    return;
  }
  mostrarMensaje('mensaje-lista', 'Ya no das esta sesión.', false);
  await cargarSesiones();
}

async function eliminarSesion(sesion) {
  // Una sesión con alumnos inscritos no se puede eliminar: la base de datos lo impide
  if (sesion.inscripcion[0].count > 0) {
    mostrarMensaje('mensaje-lista',
      'No se puede eliminar: tiene alumnos inscritos. Quita primero sus inscripciones (botón Alumnos).', true);
    return;
  }
  const seguro = confirm('¿Eliminar la sesión del ' + textoSesion(sesion) + '? No se puede deshacer.');
  if (!seguro) return;
  const { error } = await cliente.from('sesion').delete().eq('id_sesion', sesion.id_sesion);
  if (error) {
    mostrarMensaje('mensaje-lista', 'No se pudo eliminar: ' + error.message, true);
    return;
  }
  mostrarMensaje('mensaje-lista', 'Sesión eliminada.', false);
  document.getElementById('detalle-sesion').hidden = true;
  await cargarSesiones();
}

// Alumnos inscritos en una sesión y el material que han pedido
async function mostrarAlumnos(sesion) {
  const { data, error } = await cliente
    .from('inscripcion')
    .select('alumno(nombre, dni), prestamo_material(id_material, material_escuela(tipo_material, medida))')
    .eq('id_sesion', sesion.id_sesion);
  if (error) {
    mostrarMensaje('mensaje-lista', 'No se pudo cargar el detalle: ' + error.message, true);
    return;
  }
  document.getElementById('detalle-resumen').textContent = textoSesion(sesion);
  const lista = document.getElementById('detalle-alumnos');
  lista.replaceChildren();
  if (data.length === 0) {
    const vacio = document.createElement('li');
    vacio.textContent = 'Todavía no hay alumnos inscritos.';
    lista.appendChild(vacio);
  }
  for (const inscripcion of data) {
    const material = inscripcion.prestamo_material.map((p) => textoPieza(p.material_escuela)).join(', ');
    const elemento = document.createElement('li');
    elemento.textContent = inscripcion.alumno.nombre + ' (' + inscripcion.alumno.dni + ')' +
      (material ? ' · material: ' + material : '') + ' ';
    elemento.appendChild(crearBoton('Quitar inscripción', () => quitarInscripcion(sesion, inscripcion.alumno), 'peligro'));
    lista.appendChild(elemento);
  }
  document.getElementById('detalle-sesion').hidden = false;
}

async function quitarInscripcion(sesion, alumno) {
  const seguro = confirm('¿Quitar a ' + alumno.nombre + ' de la sesión? Su material pedido para ella también se borra.');
  if (!seguro) return;
  const { error } = await cliente.from('inscripcion').delete()
    .eq('dni_alumno', alumno.dni).eq('id_sesion', sesion.id_sesion);
  if (error) {
    mostrarMensaje('mensaje-lista', 'No se pudo quitar: ' + error.message, true);
    return;
  }
  await cargarSesiones();
  await mostrarAlumnos(sesion);
}

document.getElementById('btn-cerrar-detalle').addEventListener('click', () => {
  document.getElementById('detalle-sesion').hidden = true;
});

// Lee el enlace del punto de encuentro de un campo. Vacío = sin enlace (null). Solo vale https://.
function leerEnlace(idCampo) {
  const texto = document.getElementById(idCampo).value.trim();
  if (texto === '') return { valor: null };
  const seguro = urlSegura(texto);
  if (!seguro || seguro.length > 500) {
    return { error: 'El enlace del punto de encuentro debe empezar por https:// (por ejemplo, un enlace de Google Maps).' };
  }
  return { valor: seguro };
}

// PARTE 3: crear una sesión, o varias repetidas cada semana (y apuntarse si se marca la casilla)
document.getElementById('form-sesion').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const enlace = leerEnlace('punto-encuentro');
  if (enlace.error) {
    mostrarMensaje('mensaje-form', enlace.error, true);
    return;
  }
  const semanas = Math.min(12, Math.max(1, Math.floor(Number(document.getElementById('semanas').value)) || 1));
  const fecha = document.getElementById('fecha').value;
  // Una fila por semana: la misma hora, playa y punto de encuentro, con la fecha 7 días después cada vez
  const filas = Array.from({ length: semanas }, (_, i) => ({
    fecha: sumarDias(fecha, 7 * i),
    hora_inicio: document.getElementById('hora').value,
    playa: document.getElementById('playa').value.trim(),
    punto_encuentro: enlace.valor,
    nivel: document.getElementById('nivel').value,
    duracion: Number(document.getElementById('duracion').value)
  }));
  const { data, error } = await cliente.from('sesion').insert(filas).select();
  if (error) {
    mostrarMensaje('mensaje-form', 'No se pudo crear: ' + error.message, true);
    return;
  }
  if (document.getElementById('darla').checked) {
    const { error: errorImparte } = await cliente.from('imparte').insert(
      data.map((s) => ({ id_sesion: s.id_sesion, dni_monitor: miMonitor.dni_monitor })));
    if (errorImparte) {
      mostrarMensaje('mensaje-form', 'Sesión creada, pero no te has podido apuntar: ' + errorImparte.message, true);
      await cargarSesiones();
      return;
    }
  }
  mostrarMensaje('mensaje-form',
    semanas === 1 ? 'Sesión creada.' : 'Se han creado ' + semanas + ' sesiones, una por semana.', false);
  evento.target.reset();
  document.getElementById('darla').checked = true;
  await cargarSesiones();
});

// PARTE 3b: editar una sesión (fecha, hora, playa, nivel y duración)
let sesionEnEdicion = null;

function abrirEdicion(sesion) {
  sesionEnEdicion = sesion;
  document.getElementById('editar-fecha').value = sesion.fecha;
  document.getElementById('editar-hora').value = sesion.hora_inicio.slice(0, 5);
  document.getElementById('editar-playa').value = sesion.playa;
  document.getElementById('editar-punto').value = sesion.punto_encuentro ?? '';
  document.getElementById('editar-nivel').value = sesion.nivel ?? 'iniciacion';
  document.getElementById('editar-duracion').value = sesion.duracion;
  const panel = document.getElementById('panel-editar');
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

document.getElementById('btn-cancelar-edicion').addEventListener('click', () => {
  document.getElementById('panel-editar').hidden = true;
  sesionEnEdicion = null;
});

document.getElementById('form-editar').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const enlace = leerEnlace('editar-punto');
  if (enlace.error) {
    mostrarMensaje('mensaje-lista', enlace.error, true);
    return;
  }
  const { data, error } = await cliente.from('sesion').update({
    fecha: document.getElementById('editar-fecha').value,
    hora_inicio: document.getElementById('editar-hora').value,
    playa: document.getElementById('editar-playa').value.trim(),
    punto_encuentro: enlace.valor,
    nivel: document.getElementById('editar-nivel').value,
    duracion: Number(document.getElementById('editar-duracion').value)
  }).eq('id_sesion', sesionEnEdicion.id_sesion).select();
  if (error) {
    // Si el nuevo horario dejaría sin material a otras sesiones, el mensaje lo da la base de datos
    mostrarMensaje('mensaje-lista', 'No se pudo guardar: ' + error.message, true);
    return;
  }
  if (data.length === 0) {
    mostrarMensaje('mensaje-lista', 'No se pudo guardar: la sesión ya no existe.', true);
    return;
  }
  document.getElementById('panel-editar').hidden = true;
  sesionEnEdicion = null;
  mostrarMensaje('mensaje-lista', 'Sesión actualizada.', false);
  await cargarSesiones();
});

// PARTE 4: material que los monitores sacan y devuelven al almacén (registro de control)
async function cargarMateriales() {
  const { data, error } = await cliente.from('material_escuela').select('*').order('tipo_material').order('medida');
  if (error) {
    mostrarMensaje('mensaje-almacen', 'No se pudo cargar el material: ' + error.message, true);
    return;
  }
  materiales = data;
  rellenarSelector('almacen-material', data.map((m) => ({ valor: m.id_material, texto: textoPieza(m) })));
}

async function cargarMovimientos() {
  const idSesion = Number(document.getElementById('almacen-sesion').value);
  const cuerpo = document.getElementById('almacen-lista');
  cuerpo.replaceChildren();
  rellenarLista('almacen-pendiente', [], 'Elige una sesión.');
  if (!idSesion) return;

  const { data, error } = await cliente
    .from('movimiento_material')
    .select('*, material_escuela(tipo_material, medida), monitor(nombre)')
    .eq('id_sesion', idSesion)
    .order('fecha_hora', { ascending: false });
  if (error) {
    mostrarMensaje('mensaje-almacen', 'No se pudieron cargar los movimientos: ' + error.message, true);
    return;
  }

  // Pendiente de devolver = lo que ha salido menos lo que ha vuelto, por material
  const pendiente = new Map();
  for (const m of data) {
    const texto = textoPieza(m.material_escuela);
    pendiente.set(texto, (pendiente.get(texto) ?? 0) + (m.tipo === 'salida' ? m.cantidad : -m.cantidad));
  }
  const pendientes = [...pendiente].filter(([, n]) => n > 0).map(([texto, n]) => texto + ': ' + n);
  rellenarLista('almacen-pendiente', pendientes, 'Nada pendiente de devolver.');

  for (const m of data) {
    const fila = document.createElement('tr');
    for (const texto of [new Date(m.fecha_hora).toLocaleString('es-ES'), m.monitor.nombre,
      m.tipo === 'salida' ? 'Sale del almacén' : 'Vuelve al almacén',
      textoPieza(m.material_escuela), m.cantidad]) {
      const celda = document.createElement('td');
      celda.textContent = texto;
      fila.appendChild(celda);
    }
    const celdaBoton = document.createElement('td');
    if (m.dni_monitor === miMonitor.dni_monitor) {
      celdaBoton.appendChild(crearBoton('Borrar', () => borrarMovimiento(m.id_movimiento), 'peligro'));
    }
    fila.appendChild(celdaBoton);
    cuerpo.appendChild(fila);
  }
}
document.getElementById('almacen-sesion').addEventListener('change', cargarMovimientos);

document.getElementById('form-almacen').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { error } = await cliente.from('movimiento_material').insert({
    id_sesion: Number(document.getElementById('almacen-sesion').value),
    id_material: Number(document.getElementById('almacen-material').value),
    dni_monitor: miMonitor.dni_monitor,
    tipo: document.getElementById('almacen-tipo').value,
    cantidad: Number(document.getElementById('almacen-cantidad').value)
  });
  if (error) {
    // Devolver más de lo que ha salido, o sacar más del stock total, lo avisa la base de datos
    mostrarMensaje('mensaje-almacen', 'No se pudo anotar: ' + error.message, true);
    return;
  }
  mostrarMensaje('mensaje-almacen', 'Movimiento anotado.', false);
  document.getElementById('almacen-cantidad').value = '';
  await cargarMovimientos();
});

async function borrarMovimiento(idMovimiento) {
  const { error } = await cliente.from('movimiento_material').delete().eq('id_movimiento', idMovimiento);
  if (error) {
    mostrarMensaje('mensaje-almacen', 'No se pudo borrar: ' + error.message, true);
    return;
  }
  await cargarMovimientos();
}

iniciar();
