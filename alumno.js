// Página del alumno: calendario de sesiones para apuntarse y material prestado.
// Un alumno NO puede crear ni borrar sesiones: la base de datos (RLS) se lo impide aunque
// alguien intentara saltarse esta página.

let usuario = null;
let miAlumno = null;          // ficha del alumno (null si aún no la ha rellenado)
let sesiones = [];            // todas las sesiones programadas por los monitores
let plazas = new Map();       // id_sesion -> plazas libres
let misSesiones = new Set();  // id_sesion de las sesiones en las que estoy inscrito
let sesionElegida = null;
let anio = new Date().getFullYear();
let mes = new Date().getMonth();

async function iniciar() {
  usuario = await exigirSesion('alumno');
  if (!usuario) return;
  document.getElementById('usuario').textContent = usuario.email;
  document.getElementById('btn-salir').addEventListener('click', cerrarSesion);
  iniciarPestanas();
  await cargarFicha();
}

// PARTE 1: ficha del alumno (se rellena la primera vez que entra)
async function cargarFicha() {
  const { data, error } = await cliente
    .from('alumno').select('*').eq('email', usuario.email.toLowerCase()).maybeSingle();
  if (error) {
    mostrarMensaje('mensaje-ficha', 'No se pudo cargar tu ficha: ' + error.message, true);
    return;
  }
  miAlumno = data;
  document.getElementById('zona-ficha').hidden = miAlumno !== null;
  document.getElementById('zona-principal').hidden = miAlumno === null;
  if (miAlumno) {
    rellenarPerfil();
    await cargarTodo();
  }
}

// PARTE 1b: Mi perfil (corregir mis datos, cambiar la contraseña o borrar la cuenta)
function rellenarPerfil() {
  document.getElementById('perfil-dni').value = miAlumno.dni;
  document.getElementById('perfil-nombre').value = miAlumno.nombre;
  document.getElementById('perfil-edad').value = miAlumno.edad ?? '';
  document.getElementById('perfil-telefono').value = miAlumno.telefono ?? '';
  document.getElementById('perfil-nivel').value = miAlumno.nivel ?? 'iniciacion';
}

document.getElementById('form-perfil').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { data, error } = await cliente.from('alumno').update({
    nombre: document.getElementById('perfil-nombre').value.trim(),
    edad: Number(document.getElementById('perfil-edad').value),
    telefono: textoOpcional(document.getElementById('perfil-telefono').value),
    nivel: document.getElementById('perfil-nivel').value
  }).eq('dni', miAlumno.dni).select();
  if (error || data.length === 0) {
    mostrarMensaje('mensaje-perfil', 'No se pudo guardar: ' + (error ? error.message : 'no tienes permiso'), true);
    return;
  }
  miAlumno = data[0];
  avisar('Datos guardados.', false);
});

document.getElementById('form-clave').addEventListener('submit', (evento) => cambiarClave(evento, 'clave-nueva'));

// Borrar la cuenta: la función eliminar_mi_cuenta de la base de datos borra mi ficha, mis
// inscripciones, mis préstamos y mi usuario. Después se cierra la sesión y se vuelve al inicio.
document.getElementById('btn-eliminar-cuenta').addEventListener('click', async () => {
  const seguro = confirm('¿Eliminar tu cuenta y todos tus datos? Se borrarán tu ficha, tus inscripciones ' +
    'y el material que habías pedido. No se puede deshacer.');
  if (!seguro) return;
  const { error } = await cliente.rpc('eliminar_mi_cuenta');
  if (error) {
    avisar('No se pudo eliminar la cuenta: ' + error.message, true);
    return;
  }
  await cliente.auth.signOut({ scope: 'local' });
  location.replace('index.html?cuenta=eliminada');
});

document.getElementById('form-ficha').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { error } = await cliente.from('alumno').insert({
    dni: document.getElementById('ficha-dni').value.trim(),
    nombre: document.getElementById('ficha-nombre').value.trim(),
    edad: Number(document.getElementById('ficha-edad').value),
    telefono: textoOpcional(document.getElementById('ficha-telefono').value),
    nivel: document.getElementById('ficha-nivel').value,
    email: usuario.email.toLowerCase()
  });
  if (error) {
    const texto = error.code === '23505' ? 'Ya existe un alumno con ese DNI o con tu correo.' : error.message;
    mostrarMensaje('mensaje-ficha', 'No se pudo guardar: ' + texto, true);
    return;
  }
  await cargarFicha();
});

// PARTE 2: calendario de sesiones
async function cargarTodo() {
  const [lista, libres, inscritas] = await Promise.all([
    cliente.from('sesion').select('*').order('fecha').order('hora_inicio'),
    cliente.rpc('plazas_libres_sesiones'),
    cliente.from('inscripcion').select('id_sesion')
  ]);
  const fallo = lista.error || libres.error || inscritas.error;
  if (fallo) {
    mostrarMensaje('mensaje-calendario', 'No se pudieron cargar las sesiones: ' + fallo.message, true);
    return;
  }
  sesiones = lista.data;
  plazas = new Map(libres.data.map((p) => [p.id_sesion, p.plazas_libres]));
  misSesiones = new Set(inscritas.data.map((i) => i.id_sesion));
  mostrarMensaje('mensaje-calendario', sesiones.length === 0 ? 'Todavía no hay sesiones programadas.' : '', false, true);
  pintarMes();
  if (sesionElegida) {
    sesionElegida = sesiones.find((s) => s.id_sesion === sesionElegida.id_sesion) ?? null;
  }
  pintarDetalle();
  rellenarMisSesiones();
  await cargarMisPrestamos();
}

function pintarMes() {
  document.getElementById('titulo-mes').textContent = tituloMes(anio, mes);
  pintarCalendario(document.getElementById('calendario'), anio, mes, sesiones, {
    etiqueta: (s) => {
      if (misSesiones.has(s.id_sesion)) return 'inscrito';
      const libres = plazas.get(s.id_sesion) ?? 0;
      return libres === 0 ? 'sin plazas' : libres + ' plazas';
    },
    // Color de fondo: inscrito, sin plazas, pocas plazas (2 o menos) o con plazas
    estado: (s) => {
      if (misSesiones.has(s.id_sesion)) return 'inscrito';
      const libres = plazas.get(s.id_sesion) ?? 0;
      return libres === 0 ? 'llena' : (libres <= 2 ? 'pocas' : 'libre');
    },
    alElegir: (s) => {
      sesionElegida = s;
      pintarDetalle();
      // En el móvil el detalle queda debajo del calendario: se baja hasta él
      document.getElementById('detalle-sesion').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
}

function cambiarMes(salto) {
  mes += salto;
  if (mes < 0) { mes = 11; anio -= 1; }
  if (mes > 11) { mes = 0; anio += 1; }
  pintarMes();
}
document.getElementById('btn-mes-anterior').addEventListener('click', () => cambiarMes(-1));
document.getElementById('btn-mes-siguiente').addEventListener('click', () => cambiarMes(1));

// PARTE 3: detalle de la sesión elegida, con el botón de apuntarse
function pintarDetalle() {
  const zona = document.getElementById('detalle-sesion');
  zona.hidden = sesionElegida === null;
  if (!sesionElegida) return;

  const s = sesionElegida;
  const libres = plazas.get(s.id_sesion) ?? 0;
  const inscrito = misSesiones.has(s.id_sesion);
  const pasada = new Date(s.fecha + 'T' + s.hora_inicio) < new Date();

  // El nombre de la playa es un enlace al punto de encuentro cuando el monitor lo ha indicado
  document.getElementById('detalle-resumen').replaceChildren(
    formatoFecha(s.fecha) + ' · ' + s.hora_inicio.slice(0, 5) + ' · ',
    crearEnlacePlaya(s),
    ' · nivel ' + (NOMBRES_NIVEL[s.nivel] ?? '-') + ' · ' + s.duracion + ' min · ' + libres + ' plazas libres');
  document.getElementById('detalle-encuentro').textContent = urlSegura(s.punto_encuentro)
    ? 'Pulsa el nombre de la playa para ver en el mapa el punto de encuentro.'
    : 'El monitor todavía no ha indicado el punto de encuentro de esta sesión.';

  const acciones = document.getElementById('detalle-acciones');
  acciones.replaceChildren();
  if (inscrito) {
    acciones.appendChild(crearBoton('Cancelar mi inscripción', cancelarInscripcion, 'peligro'));
  } else if (pasada) {
    acciones.textContent = 'Esta sesión ya ha empezado.';
  } else if (libres === 0) {
    acciones.textContent = 'No te puedes apuntar: la sesión está completa o todavía no tiene ningún monitor. ' +
      'Cada monitor apuntado admite 5 alumnos, así que podrás inscribirte cuando un monitor se apunte a ella.';
  } else {
    acciones.appendChild(crearBoton('Apuntarme', apuntarme));
  }
}

async function apuntarme() {
  const { error } = await cliente.from('inscripcion').insert({
    dni_alumno: miAlumno.dni,
    id_sesion: sesionElegida.id_sesion
  });
  if (error) {
    const texto = error.code === '23505' ? 'Ya estás inscrito en esa sesión.' : error.message;
    mostrarMensaje('mensaje-calendario', 'No se pudo apuntar: ' + texto, true);
    return;
  }
  await cargarTodo(); // recarga el calendario y las plazas
  mostrarMensaje('mensaje-calendario', 'Te has apuntado a la sesión.', false);
}

async function cancelarInscripcion() {
  const seguro = confirm('¿Cancelar tu inscripción? Si habías pedido material para esta sesión, ' +
    'también se cancela.');
  if (!seguro) return;
  const { error } = await cliente.from('inscripcion').delete()
    .eq('dni_alumno', miAlumno.dni).eq('id_sesion', sesionElegida.id_sesion);
  if (error) {
    mostrarMensaje('mensaje-calendario', 'No se pudo cancelar: ' + error.message, true);
    return;
  }
  await cargarTodo();
  mostrarMensaje('mensaje-calendario', 'Inscripción cancelada.', false);
}

// PARTE 4: pedir material prestado (solo para sesiones en las que estoy inscrito)
function rellenarMisSesiones() {
  rellenarSelector('prestar-sesion', sesiones
    .filter((s) => misSesiones.has(s.id_sesion))
    .map((s) => ({ valor: s.id_sesion, texto: textoSesion(s) })));
  actualizarMaterialDisponible();
}

// La función material_disponible calcula cuántas unidades quedan en esa sesión,
// teniendo en cuenta las sesiones que coinciden en el tiempo
async function actualizarMaterialDisponible() {
  const idSesion = Number(document.getElementById('prestar-sesion').value);
  if (!idSesion) {
    rellenarSelector('prestar-material', []);
    return;
  }
  const { data, error } = await cliente.rpc('material_disponible', { p_id_sesion: idSesion });
  if (error) {
    mostrarMensaje('mensaje-prestar', 'No se pudo cargar el material: ' + error.message, true);
    return;
  }
  const conStock = data.filter((m) => m.disponible > 0);
  rellenarSelector('prestar-material', conStock.map((m) => ({
    valor: m.id_material,
    texto: textoPieza(m) + ' (quedan ' + m.disponible + ')'
  })));
  mostrarMensaje('mensaje-prestar', conStock.length === 0 ? 'No queda material libre en esa sesión.' : '', false, true);
}
document.getElementById('prestar-sesion').addEventListener('change', actualizarMaterialDisponible);

document.getElementById('form-prestar').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { error } = await cliente.from('prestamo_material').insert({
    id_material: Number(document.getElementById('prestar-material').value),
    dni_alumno: miAlumno.dni,
    id_sesion: Number(document.getElementById('prestar-sesion').value)
  });
  if (error) {
    // Si no queda stock o ya tienes un material de ese tipo, el mensaje lo da la base de datos
    const texto = error.code === '23505' ? 'Ya has pedido ese material para esa sesión.' : error.message;
    mostrarMensaje('mensaje-prestar', 'No se pudo pedir: ' + texto, true);
    return;
  }
  mostrarMensaje('mensaje-prestar', 'Material pedido.', false);
  await cargarMisPrestamos();
  await actualizarMaterialDisponible();
});

// Mi material: lo que he pedido en cada sesión, con botón para devolverlo
async function cargarMisPrestamos() {
  const { data, error } = await cliente
    .from('inscripcion')
    .select('id_sesion, sesion(fecha, hora_inicio, playa), prestamo_material(id_material, material_escuela(tipo_material, medida))');
  const lista = document.getElementById('mis-prestamos');
  lista.replaceChildren();
  if (error) {
    mostrarMensaje('mensaje-prestar', 'No se pudo cargar tu material: ' + error.message, true);
    return;
  }
  let hay = false;
  for (const inscripcion of data) {
    for (const prestamo of inscripcion.prestamo_material ?? []) {
      hay = true;
      const elemento = document.createElement('li');
      elemento.textContent = textoPieza(prestamo.material_escuela) + ' · ' + textoSesion(inscripcion.sesion) + ' ';
      elemento.appendChild(crearBoton('Devolver', () => devolver(inscripcion.id_sesion, prestamo.id_material)));
      lista.appendChild(elemento);
    }
  }
  if (!hay) {
    const vacio = document.createElement('li');
    vacio.textContent = 'No has pedido material todavía.';
    lista.appendChild(vacio);
  }
}

async function devolver(idSesion, idMaterial) {
  const { error } = await cliente.from('prestamo_material').delete()
    .eq('dni_alumno', miAlumno.dni).eq('id_sesion', idSesion).eq('id_material', idMaterial);
  if (error) {
    mostrarMensaje('mensaje-prestar', 'No se pudo devolver: ' + error.message, true);
    return;
  }
  await cargarMisPrestamos();
  await actualizarMaterialDisponible();
}

iniciar();
