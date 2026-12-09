// Código compartido por todas las páginas: conexión con Supabase, quién es monitor y utilidades.

// Conexión con Supabase (la publishable key es pública por diseño; la seguridad la da RLS)
const SUPABASE_URL = 'https://ecmkodlfmxmwlncxxoik.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ksICiDz4rmTde3bdbNZMeA_EvEI_Xz7';
const cliente = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Los monitores se reconocen por su correo. Esto solo decide qué página se muestra:
// la protección real está en las políticas RLS de la base de datos.
const DOMINIO_MONITOR = '@monitor.surf.es';
const ALUMNOS_POR_MONITOR = 5;

function esCorreoMonitor(correo) {
  return (correo ?? '').toLowerCase().endsWith(DOMINIO_MONITOR);
}

// Comprueba que hay sesión iniciada y que es del rol que corresponde a esta página.
// Si no, manda al usuario a donde toca. Devuelve el usuario, o null si ha redirigido.
async function exigirSesion(rol) {
  const { data } = await cliente.auth.getSession();
  if (!data.session) {
    location.replace('index.html');
    return null;
  }
  const esMonitor = esCorreoMonitor(data.session.user.email);
  if (esMonitor !== (rol === 'monitor')) {
    location.replace(esMonitor ? 'monitor.html' : 'alumno.html');
    return null;
  }
  return data.session.user;
}

async function cerrarSesion() {
  await cliente.auth.signOut();
  location.replace('index.html');
}

// Quita un aviso deslizándolo hacia fuera (la animación dura 0,22 s)
function quitarAviso(aviso) {
  if (aviso.classList.contains('saliendo')) return;
  aviso.classList.add('saliendo');
  setTimeout(() => aviso.remove(), 220);
}

// Aviso emergente abajo a la derecha: se cierra solo (los errores tardan más)
function avisar(texto, esError) {
  let zona = document.getElementById('avisos');
  if (!zona) {
    zona = document.createElement('div');
    zona.id = 'avisos';
    zona.setAttribute('role', 'status');
    zona.setAttribute('aria-live', 'polite');
    document.body.appendChild(zona);
  }
  const aviso = document.createElement('div');
  aviso.className = 'aviso ' + (esError ? 'aviso-error' : 'aviso-ok');
  const mensaje = document.createElement('span');
  mensaje.textContent = texto; // textContent evita que se cuele HTML en la página
  const cerrar = crearBoton('×', () => quitarAviso(aviso));
  cerrar.className = 'aviso-cerrar';
  cerrar.setAttribute('aria-label', 'Cerrar aviso');
  aviso.append(mensaje, cerrar);
  zona.appendChild(aviso);
  setTimeout(() => quitarAviso(aviso), esError ? 9000 : 5000);
}

// Las tarjetas aparecen suavemente cuando llegan a la pantalla al hacer scroll.
// La clase "revelar" (que las esconde un instante) solo la pone este código: si algo fallara,
// nada queda escondido. No se usa si el sistema pide "reducir movimiento".
function iniciarRevelado() {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const observador = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (entrada.isIntersecting) {
        entrada.target.classList.add('visible');
        observador.unobserve(entrada.target);
      }
    }
  }, { threshold: 0.08 });
  for (const bloque of document.querySelectorAll('.contenedor > section:not(.panel-pestana), .columnas > section')) {
    bloque.classList.add('revelar');
    observador.observe(bloque);
  }
}
iniciarRevelado();

// Los mensajes de lo que acaba de pasar salen como aviso emergente.
// Con fijo = true (por ejemplo "Todavía no hay sesiones") se quedan escritos en su sitio.
function mostrarMensaje(id, texto, esError, fijo = false) {
  const elemento = document.getElementById(id);
  if (fijo || texto === '') {
    elemento.textContent = texto;
    elemento.className = 'mensaje ' + (esError ? 'error' : 'ok');
    return;
  }
  elemento.textContent = '';
  avisar(texto, esError);
}

// Vacía un desplegable y le pone una opción por cada elemento
function rellenarSelector(idSelect, opciones) {
  const select = document.getElementById(idSelect);
  select.replaceChildren();
  for (const { valor, texto } of opciones) {
    const opcion = document.createElement('option');
    opcion.value = valor;
    opcion.textContent = texto;
    select.appendChild(opcion);
  }
}

function rellenarLista(idLista, textos, textoVacio) {
  const lista = document.getElementById(idLista);
  lista.replaceChildren();
  for (const texto of (textos.length > 0 ? textos : [textoVacio])) {
    const elemento = document.createElement('li');
    elemento.textContent = texto;
    lista.appendChild(elemento);
  }
}

// "unica" es la medida de lo que no tiene tallas; no hace falta enseñarla
function textoPieza(pieza) {
  return pieza.tipo_material + (pieza.medida && pieza.medida !== 'unica' ? ' ' + pieza.medida : '');
}

// "2026-12-11" -> "vie 11 dic"
function formatoFecha(fecha) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-ES',
    { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
}

function textoSesion(sesion) {
  return formatoFecha(sesion.fecha) + ' · ' + sesion.hora_inicio.slice(0, 5) + ' · ' + sesion.playa;
}

// Devuelve el enlace si es una dirección https:// válida; si no, null. Así nunca se pinta como
// enlace algo como "javascript:..." que se ejecutaría al pulsarlo. (La base de datos también lo comprueba.)
function urlSegura(valor) {
  if (!valor) return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// El nombre de la playa. Si la sesión tiene punto de encuentro, es un enlace que lo abre en otra pestaña.
function crearEnlacePlaya(sesion) {
  const direccion = urlSegura(sesion.punto_encuentro);
  if (!direccion) return document.createTextNode(sesion.playa);
  const enlace = document.createElement('a');
  enlace.href = direccion;
  enlace.target = '_blank';
  enlace.rel = 'noopener noreferrer'; // la página abierta no puede controlar esta
  enlace.className = 'enlace-playa';
  enlace.textContent = sesion.playa; // textContent evita que se cuele HTML en la página
  enlace.title = 'Ver el punto de encuentro en el mapa';
  return enlace;
}

// Crea un botón que ejecuta una acción al pulsarlo. "variante" puede ser 'peligro' (rojo).
function crearBoton(texto, accion, variante) {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.textContent = texto;
  if (variante) boton.className = variante;
  boton.addEventListener('click', accion);
  return boton;
}

// Etiqueta de color con el nivel de una sesión o de un alumno
const NOMBRES_NIVEL = { iniciacion: 'Iniciación', medio: 'Medio', avanzado: 'Avanzado' };

function crearInsigniaNivel(nivel) {
  const insignia = document.createElement('span');
  insignia.className = 'insignia' + (nivel ? ' nivel-' + nivel : '');
  insignia.textContent = NOMBRES_NIVEL[nivel] ?? '-';
  return insignia;
}

// Quita el texto vacío de un campo opcional: la base de datos guarda null
function textoOpcional(valor) {
  const limpio = valor.trim();
  return limpio === '' ? null : limpio;
}

// "2026-12-11" + 7 días = "2026-12-18". Se calcula en UTC para que el cambio de hora no afecte.
function sumarDias(fecha, dias) {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Cambia la contraseña del usuario que tiene la sesión iniciada. Lo usan las pestañas "Mi perfil".
async function cambiarClave(evento, idCampo) {
  evento.preventDefault();
  const campo = document.getElementById(idCampo);
  if (campo.value.length < 8) {
    avisar('La contraseña debe tener al menos 8 caracteres.', true);
    return;
  }
  const { error } = await cliente.auth.updateUser({ password: campo.value });
  campo.value = '';
  if (error) {
    avisar('No se pudo cambiar la contraseña: ' + error.message, true);
    return;
  }
  avisar('Contraseña cambiada.', false);
}

// Pestañas: cada botón .pestana (data-pestana="x") muestra el panel con id "pestana-x"
function iniciarPestanas() {
  const botones = [...document.querySelectorAll('.pestana')];
  function mostrar(nombre) {
    for (const boton of botones) {
      const activa = boton.dataset.pestana === nombre;
      boton.classList.toggle('activa', activa);
      boton.setAttribute('aria-selected', String(activa));
    }
    for (const panel of document.querySelectorAll('.panel-pestana')) {
      panel.hidden = panel.id !== 'pestana-' + nombre;
    }
  }
  for (const boton of botones) {
    boton.addEventListener('click', () => mostrar(boton.dataset.pestana));
  }
  if (botones.length > 0) mostrar(botones[0].dataset.pestana);
}
