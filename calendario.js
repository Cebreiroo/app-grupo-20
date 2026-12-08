// Calendario mensual sin librerías. Solo dibuja: no habla con Supabase.

const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NOMBRES_DIA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

// Casillas de un mes empezando en lunes: null = hueco, número = día del mes
function diasDelMes(anio, mes) {
  const hueco = (new Date(anio, mes, 1).getDay() + 6) % 7; // getDay: domingo = 0
  const total = new Date(anio, mes + 1, 0).getDate();
  const casillas = [];
  for (let i = 0; i < hueco; i++) casillas.push(null);
  for (let dia = 1; dia <= total; dia++) casillas.push(dia);
  while (casillas.length % 7 !== 0) casillas.push(null);
  return casillas;
}

// Fecha en el mismo formato que guarda Supabase: AAAA-MM-DD
function claveFecha(anio, mes, dia) {
  return anio + '-' + String(mes + 1).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
}

// Dibuja el mes dentro de "contenedor".
//   sesiones: lista de sesiones (con fecha, hora_inicio, playa y nivel)
//   opciones.etiqueta(sesion): texto pequeño extra para cada sesión (por ejemplo, las plazas)
//   opciones.estado(sesion): 'libre', 'pocas', 'llena' o 'inscrito'; decide el color de fondo
//   opciones.alElegir(sesion): qué hacer cuando se pulsa una sesión
// El borde izquierdo de cada sesión tiene el color de su nivel y el día de hoy va resaltado.
function pintarCalendario(contenedor, anio, mes, sesiones, opciones) {
  contenedor.replaceChildren();

  const porDia = new Map();
  for (const sesion of sesiones) {
    if (!porDia.has(sesion.fecha)) porDia.set(sesion.fecha, []);
    porDia.get(sesion.fecha).push(sesion);
  }

  const ahora = new Date();
  const hoy = claveFecha(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

  const rejilla = document.createElement('div');
  rejilla.className = 'calendario-rejilla';

  for (const nombre of NOMBRES_DIA) {
    const cabecera = document.createElement('div');
    cabecera.className = 'calendario-cabecera';
    cabecera.textContent = nombre;
    rejilla.appendChild(cabecera);
  }

  for (const dia of diasDelMes(anio, mes)) {
    const clave = dia === null ? null : claveFecha(anio, mes, dia);
    const casilla = document.createElement('div');
    casilla.className = 'calendario-dia' + (dia === null ? ' vacio' : '') + (clave === hoy ? ' hoy' : '');
    if (dia !== null) {
      const numero = document.createElement('span');
      numero.className = 'calendario-numero';
      numero.textContent = dia;
      casilla.appendChild(numero);

      const delDia = (porDia.get(clave) ?? [])
        .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));
      for (const sesion of delDia) {
        // La hora siempre se ve; la playa y la etiqueta se ocultan en pantallas pequeñas
        const hora = sesion.hora_inicio.slice(0, 5);
        const detalle = ' ' + sesion.playa + (opciones.etiqueta ? ' · ' + opciones.etiqueta(sesion) : '');
        const boton = crearBoton('', () => opciones.alElegir(sesion));
        const spanHora = document.createElement('span');
        spanHora.className = 'cal-hora';
        spanHora.textContent = hora;
        const spanDetalle = document.createElement('span');
        spanDetalle.className = 'cal-detalle';
        spanDetalle.textContent = detalle;
        boton.append(spanHora, spanDetalle);
        boton.setAttribute('aria-label', hora + detalle);
        boton.className = 'calendario-sesion' + (sesion.nivel ? ' nivel-' + sesion.nivel : '') +
          (opciones.estado ? ' estado-' + opciones.estado(sesion) : '');
        casilla.appendChild(boton);
      }
    }
    rejilla.appendChild(casilla);
  }
  contenedor.appendChild(rejilla);
}

function tituloMes(anio, mes) {
  return NOMBRES_MES[mes] + ' ' + anio;
}
