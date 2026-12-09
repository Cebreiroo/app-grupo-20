// Página de inicio: sesiones visibles para todos, inicio de sesión y registro de alumnos.

// Si ya hay sesión iniciada, se va directo a la página de su rol
async function entrarSiHaySesion() {
  const { data } = await cliente.auth.getSession();
  if (data.session) {
    location.replace(esCorreoMonitor(data.session.user.email) ? 'monitor.html' : 'alumno.html');
  }
}

// PARTE 1: lista pública de sesiones con filtros
let sesionesCargadas = [];

async function cargarSesiones() {
  const { data, error } = await cliente.from('sesion').select('*').order('fecha').order('hora_inicio');
  if (error) {
    document.getElementById('lista').replaceChildren();
    mostrarMensaje('mensaje-lista', 'No se pudieron cargar las sesiones: ' + error.message, true, true);
    return;
  }
  sesionesCargadas = data;
  pintarSesiones();
}

function sesionesFiltradas() {
  const nivel = document.getElementById('filtro-nivel').value;
  const playa = document.getElementById('filtro-playa').value.trim().toLowerCase();
  const fecha = document.getElementById('filtro-fecha').value;
  return sesionesCargadas.filter((s) =>
    (nivel === '' || s.nivel === nivel) &&
    (playa === '' || s.playa.toLowerCase().includes(playa)) &&
    (fecha === '' || s.fecha === fecha)
  );
}

function pintarSesiones() {
  const lista = document.getElementById('lista');
  lista.replaceChildren();
  const sesiones = sesionesFiltradas();

  if (sesionesCargadas.length === 0) {
    mostrarMensaje('mensaje-lista', 'Todavía no hay sesiones. Vuelve pronto: los monitores las irán programando.', false, true);
  } else if (sesiones.length === 0) {
    mostrarMensaje('mensaje-lista', 'Ninguna sesión cumple los filtros.', false, true);
  } else {
    mostrarMensaje('mensaje-lista', '', false, true);
  }

  for (const sesion of sesiones) {
    const fila = document.createElement('tr');
    for (const contenido of [formatoFecha(sesion.fecha), sesion.hora_inicio.slice(0, 5), crearEnlacePlaya(sesion),
      crearInsigniaNivel(sesion.nivel), sesion.duracion + ' min']) {
      const celda = document.createElement('td');
      celda.append(contenido); // append con texto no interpreta HTML: es seguro
      fila.appendChild(celda);
    }
    lista.appendChild(fila);
  }
}

for (const id of ['filtro-nivel', 'filtro-playa', 'filtro-fecha']) {
  document.getElementById(id).addEventListener('input', pintarSesiones);
}
document.getElementById('btn-limpiar-filtros').addEventListener('click', () => {
  document.getElementById('filtro-nivel').value = '';
  document.getElementById('filtro-playa').value = '';
  document.getElementById('filtro-fecha').value = '';
  pintarSesiones();
});

// PARTE 2: iniciar sesión
document.getElementById('form-login').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { data, error } = await cliente.auth.signInWithPassword({
    email: document.getElementById('correo').value.trim(),
    password: document.getElementById('clave').value
  });
  document.getElementById('clave').value = '';
  if (error) {
    const texto = error.message === 'Email not confirmed'
      ? 'Todavía no has confirmado tu correo. Revisa tu bandeja de entrada.'
      : 'No se pudo iniciar sesión: ' + error.message;
    mostrarMensaje('mensaje-login', texto, true);
    return;
  }
  location.replace(esCorreoMonitor(data.user.email) ? 'monitor.html' : 'alumno.html');
});

// PARTE 2b: recuperar la contraseña. Supabase envía un correo con un enlace que lleva a restablecer.html.
document.getElementById('btn-olvide').addEventListener('click', async () => {
  const correo = document.getElementById('correo').value.trim();
  if (correo === '') {
    avisar('Escribe tu correo en el formulario de arriba y vuelve a pulsar.', true);
    return;
  }
  const { error } = await cliente.auth.resetPasswordForEmail(correo, {
    redirectTo: location.origin + location.pathname.replace(/[^/]*$/, '') + 'restablecer.html'
  });
  if (error) {
    avisar('No se pudo enviar el correo: ' + error.message, true);
    return;
  }
  // El mensaje es el mismo exista o no la cuenta, para no revelar qué correos están registrados
  avisar('Si hay una cuenta con ese correo, te hemos enviado un enlace para cambiar la contraseña.', false);
});

// Mensaje tras borrar la cuenta (la página de alumno redirige aquí con ?cuenta=eliminada)
if (new URLSearchParams(location.search).get('cuenta') === 'eliminada') {
  avisar('Tu cuenta y tus datos se han eliminado.', false);
  history.replaceState(null, '', location.pathname);
}

// PARTE 3: registro de alumnos (las cuentas de monitor las crea el grupo)
document.getElementById('form-registro').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const correo = document.getElementById('registro-correo').value.trim();
  const clave = document.getElementById('registro-clave').value;
  if (esCorreoMonitor(correo)) {
    mostrarMensaje('mensaje-registro', 'Las cuentas de monitor ' + DOMINIO_MONITOR + ' las crea el grupo.', true);
    return;
  }
  if (clave.length < 8) {
    mostrarMensaje('mensaje-registro', 'La contraseña debe tener al menos 8 caracteres.', true);
    return;
  }
  const { error } = await cliente.auth.signUp({
    email: correo,
    password: clave,
    options: {
      emailRedirectTo: location.origin + location.pathname,
      // Se guarda cuándo se aceptó la política de privacidad junto con la cuenta
      data: { acepta_privacidad: new Date().toISOString() }
    }
  });
  document.getElementById('registro-clave').value = '';
  if (error) {
    mostrarMensaje('mensaje-registro', 'No se pudo crear la cuenta: ' + error.message, true);
    return;
  }
  mostrarMensaje('mensaje-registro',
    'Cuenta creada. Te hemos enviado un correo: confírmalo y después inicia sesión.', false);
  evento.target.reset();
});

entrarSiHaySesion();
cargarSesiones();
