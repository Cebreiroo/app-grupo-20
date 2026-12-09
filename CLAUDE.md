# app-grupo-20

## Qué es la app
**Wavelog** es una aplicación para organizar sesiones de surf: el material necesario, los horarios y la localización (playa) de las sesiones, el número de alumnos inscritos, etc.

## Grupo 20
- David Bolaños Olveira
- Álvaro Carreira Saborido
- Alexandre Cebreiro Vega

## Tecnología
- Página estática: HTML + CSS + JavaScript, **sin compilación** (sin npm, sin bundlers).
- `supabase-js` cargado desde CDN.
- Base de datos y API: Supabase (proyecto `app-grupo-20`).
- Publicada en GitHub Pages desde la rama `main`: https://cebreiroo.github.io/app-grupo-20/ (Cloudflare Pages se descartó para tener una sola publicación).
- Ficheros de la web: `index.html` (inicio: sesiones públicas, entrar y registro de alumnos), `alumno.html` y `monitor.html` (una página por rol), `estilos.css` (aspecto) y los scripts `comun.js` (conexión con Supabase y utilidades), `calendario.js` (calendario mensual), `inicio.js`, `alumno.js` y `monitor.js`.
- Migraciones SQL en `supabase/migraciones/`.
- **Diseño:** tema de surf, **siempre claro** (fondo arena, tarjetas blancas y letras azul marino, para que se lea bien aunque el sistema esté en modo oscuro), con variables CSS al principio de `estilos.css`: cambiar un color o una fuente ahí cambia toda la web. Tipografías Poppins (títulos) y Nunito (texto) desde Google Fonts, con la del sistema como respaldo. Imágenes propias en SVG: `portada.svg` (surfista sobre una ola, fondo de la cabecera) y `logo.svg` (logo y favicon). Sin emojis. **Animaciones suaves** en CSS puro (la portada se mueve, y hay transiciones en pestañas, filas, calendario, botones y campos), y `comun.js` hace que los avisos salgan deslizándose y que las tarjetas aparezcan al hacer scroll. Todo se apaga solo si el sistema pide "reducir movimiento" (`prefers-reduced-motion`).
- **Versiones anti-caché:** GitHub Pages deja que el navegador guarde los ficheros 10 minutos, y mezclar un HTML nuevo con un CSS o JS viejo rompe la web. Por eso los ficheros se enlazan con `?v=N` (por ejemplo `estilos.css?v=3`). **Al cambiar un CSS, un JS o una imagen, hay que subir ese número en los HTML** (y en `estilos.css` para `portada.svg`). Componentes comunes: tarjetas, botones (normal, principal al enviar y `peligro` en rojo), insignias de color por nivel, pestañas (`iniciarPestanas()` en `comun.js`) y avisos emergentes (`avisar()`). `mostrarMensaje()` saca un aviso emergente, salvo que se le pase `fijo = true` (por ejemplo, "Todavía no hay sesiones"). Los identificadores (`id`) de los elementos los usan los scripts: no se deben cambiar sin mirar el JavaScript.

### Conexión a Supabase (datos públicos)
- Project URL: `https://ecmkodlfmxmwlncxxoik.supabase.co`
- Publishable key: `sb_publishable_ksICiDz4rmTde3bdbNZMeA_EvEI_Xz7`

La publishable key está pensada para ir en el navegador; lo que protege los datos son las políticas RLS. La secret key no se anota aquí ni en ningún otro sitio del repo.

## Modelo de datos (resumen)
El modelo entidad-relación original está en `docs/modelo-er.png`. Nombres en español, minúsculas y sin tildes.

| Tabla | Clave primaria | Para qué sirve |
|---|---|---|
| `alumno` | `dni` | Datos del alumno (nombre, edad, teléfono, nivel, `email` para enlazarlo con su cuenta) |
| `monitor` | `dni_monitor` | Datos del monitor (nombre, edad, teléfono, `email` para enlazarlo con su cuenta) |
| `sesion` | `id_sesion` | Fecha, hora de inicio, playa, nivel, duración y un enlace opcional al punto de encuentro (`punto_encuentro`) |
| `inscripcion` | (`dni_alumno`, `id_sesion`) | Resuelve la N:M alumno–sesión |
| `imparte` | (`id_sesion`, `dni_monitor`) | Resuelve la N:M monitor–sesión |
| `material_escuela` | `id_material` | Catálogo de material con su stock total: una fila por tipo y medida (`tipo_material`, `medida`, `stock`; único por tipo y medida) |
| `prestamo_material` | (`dni_alumno`, `id_sesion`, `id_material`) | Unidad de material que un alumno usa en una sesión; cuelga de `inscripcion` |
| `movimiento_material` | `id_movimiento` | Registro de control: material que un monitor saca (`salida`) o devuelve (`entrada`) del almacén para una sesión |

## Roles (migración `005_roles.sql`)
- **Monitor:** usuario cuyo correo acaba en `@monitor.surf.es`. Las cuentas de monitor las crea el grupo a mano en el panel de Supabase, con el correo ya confirmado. Un monitor se apunta y se desapunta de sesiones (`imparte`), crea y elimina sesiones, y anota el material que sale y vuelve al almacén (`movimiento_material`).
- **Alumno:** cualquier otro usuario con sesión. Se registra solo desde `index.html` y confirma su correo. Ve el calendario de sesiones que han programado los monitores, solo puede apuntarse y desapuntarse él mismo (`inscripcion`) y pedir material prestado para sus sesiones (`prestamo_material`). No puede crear ni borrar sesiones.
- **La seguridad la dan las políticas RLS**, no las páginas: ocultar botones no protege nada. Las funciones `es_monitor()`, `mi_email()`, `mi_dni_alumno()` y `mi_dni_monitor()` leen el correo del token firmado por Supabase.
- Las comprobaciones de aforo y de stock son `security definer` para contar todas las filas aunque el usuario solo vea las suyas.
- **Requisito en Supabase:** en Authentication, "Confirm email" debe estar activado. Si no, cualquiera podría registrarse con un correo `@monitor.surf.es` y hacerse pasar por monitor. En URL Configuration, la Site URL debe ser la de la web publicada para que el enlace del correo de confirmación funcione.

## Cuenta, privacidad y mantenimiento (migración `006_cuenta_y_sesiones.sql`)
- **Recuperar la contraseña:** `index.html` envía el correo de Supabase (`resetPasswordForEmail`) y el enlace lleva a `restablecer.html`. En Supabase, en Authentication → URL Configuration, hay que añadir a **Redirect URLs** `https://cebreiroo.github.io/app-grupo-20/**` (con los dos asteriscos).
- **Mi perfil:** pestaña en `alumno.html` y `monitor.html` para corregir los datos y cambiar la contraseña. El DNI no se puede cambiar.
- **Privacidad:** `privacidad.html` (enlazada en el pie de todas las páginas) y casilla de consentimiento al registrarse; la fecha de aceptación se guarda en los metadatos de la cuenta (`acepta_privacidad`). El correo de contacto del grupo (alexcebreirovega2004@gmail.com) aparece en esa página.
- **Borrar mi cuenta (alumnos):** la función `eliminar_mi_cuenta()` borra la ficha del alumno (sus inscripciones y préstamos caen en cascada) y su usuario de Auth. Es `security definer`, solo borra la cuenta de quien llama y no vale para monitores.
- **Sesiones que ya han empezado:** el trigger `inscripcion_no_pasada` impide inscribir a nadie (se compara con la hora de Madrid).
- **Cambiar el horario de una sesión:** el trigger `sesion_cambio_horario` rechaza el cambio si el material prestado dejara de alcanzar al coincidir con otras sesiones.
- **Editar y repetir sesiones (monitores):** botón **Editar** en la tabla de sesiones (fecha, hora, playa, nivel y duración) y, al crear, el campo "Repetir cada semana durante N semanas" (de 1 a 12) crea N sesiones iguales, una por semana (`sumarDias()` en `comun.js`).
- **Mantener Supabase activo:** `.github/workflows/mantener-activo.yml` hace una consulta pública los lunes y los jueves para que el plan gratuito no pause el proyecto. GitHub desactiva las tareas programadas tras 60 días sin actividad en el repo.

## Punto de encuentro (migración `007_punto_encuentro.sql`)
- Al crear o editar una sesión, el monitor puede pegar un **enlace al punto de encuentro** (por ejemplo, de Google Maps). Se guarda en `sesion.punto_encuentro` y es opcional; si se crea una sesión repetida cada semana, todas llevan el mismo enlace.
- El **nombre de la playa se convierte en un enlace** que se abre en otra pestaña, en el detalle de la sesión del alumno, en la tabla del monitor y en la lista pública del inicio. Sin enlace, la playa se ve como texto.
- **Seguridad:** solo se admiten direcciones `https://`, sin espacios y de menos de 500 caracteres. Lo comprueban la base de datos (`check` de la columna) y la web (`urlSegura()` en `comun.js`), para que nadie pueda guardar o pintar algo como `javascript:...`. Los enlaces se abren con `rel="noopener noreferrer"`.

## Reglas de negocio
Niveles `iniciacion`, `medio` o `avanzado`; máximo 3 monitores por sesión y 5 alumnos por monitor.

Stock de material (migración `004_stock_material.sql`): 60 tablas (15 de cada medida: 6'0, 6'6, 7'0 y 8'0) y 70 neoprenos (S 15, M 25, L 20, XL 10).
- El stock disponible no se guarda: se calcula como stock total − unidades prestadas en las sesiones que coinciden en el tiempo. Cada sesión ocupa el material desde su inicio hasta 30 minutos después de acabar. Así, sesiones simultáneas (en cualquier playa) comparten stock y, entre sesiones que no coinciden, el stock está completo.
- Cada alumno puede coger como máximo 1 tabla y 1 neopreno por sesión. Lo comprueba un trigger de la base de datos, que también rechaza el préstamo si no queda stock.
- Funciones de la base de datos: `stock_disponible(id_material, id_sesion)` y `material_disponible(id_sesion)`.
- Un préstamo no se edita: se devuelve (se borra la fila) y se vuelve a prestar.
Las sesiones se ofrecen en franjas horarias fijas a la semana y los alumnos se apuntan a la que les encaje.

## Reglas de trabajo
1. **Explicar cada cambio para principiantes**: qué se ha hecho, por qué y qué efecto tiene, sin dar nada por sabido.
2. **No cambiar tablas sin aprobación** del grupo: ni crear, ni modificar, ni borrar, ni aplicar migraciones en Supabase hasta que lo aprueben.
3. **No usar nunca la secret key de Supabase.** En el navegador solo se usa la publishable (anon) key; la seguridad la dan las políticas RLS.
4. Trabajar siempre en una rama nueva, nunca directamente en `main`.
