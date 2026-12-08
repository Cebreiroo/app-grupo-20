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

function mostrarMensaje(id, texto, esError) {
  const elemento = document.getElementById(id);
  elemento.textContent = texto;
  elemento.className = 'mensaje ' + (esError ? 'error' : 'ok');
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

function textoSesion(sesion) {
  return sesion.fecha + ' ' + sesion.hora_inicio.slice(0, 5) + ' ' + sesion.playa;
}

// Crea un botón que ejecuta una acción al pulsarlo
function crearBoton(texto, accion) {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.textContent = texto;
  boton.addEventListener('click', accion);
  return boton;
}

// Quita el texto vacío de un campo opcional: la base de datos guarda null
function textoOpcional(valor) {
  const limpio = valor.trim();
  return limpio === '' ? null : limpio;
}
