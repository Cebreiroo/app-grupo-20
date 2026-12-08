# Políticas RLS por rol

Este documento resume quién puede hacer qué en cada tabla. Lo aplica la migración `supabase/migraciones/005_roles.sql`, que sustituye a las políticas de `002_seguridad.sql` y `003_ajustes.sql`.

## Qué es RLS
RLS (Row Level Security) es un filtro de Supabase que decide, tabla por tabla, quién puede leer, insertar, modificar o borrar filas. Con RLS activado y sin política, nadie puede nada. Cada política abre un permiso concreto. Es lo que protege los datos: las páginas solo esconden botones.

## Quién es quién
- **Visitante:** quien abre la web sin iniciar sesión.
- **Monitor:** usuario con sesión cuyo correo acaba en `@monitor.surf.es`.
- **Alumno:** cualquier otro usuario con sesión.

El correo sale del token que firma Supabase, así que el usuario no puede falsearlo. **Solo es seguro si en Supabase está activado "Confirm email"**; si no, cualquiera podría registrarse con un correo `@monitor.surf.es`.

Cada usuario se enlaza con su fila de `alumno` o `monitor` por la columna `email`.

## Permisos

| Tabla | Visitante | Alumno | Monitor |
|---|---|---|---|
| `sesion` | leer | leer | leer, crear, editar y borrar |
| `alumno` | nada | leer, crear y editar solo la suya | leer todas |
| `monitor` | nada | nada | leer todos; crear y editar solo la suya |
| `inscripcion` | nada | leer, crear y cancelar solo las suyas | leer todas y cancelar cualquiera |
| `imparte` | nada | nada | leer todas; apuntarse y desapuntarse solo él |
| `material_escuela` | nada | leer | leer, crear, editar y borrar |
| `prestamo_material` | nada | pedir, ver y devolver solo el suyo | ver todos y quitar cualquiera |
| `movimiento_material` | nada | nada | leer todos; anotar y borrar solo los suyos |

## Cosas que conviene saber
- Borrar una sesión con alumnos inscritos sigue bloqueado: primero hay que cancelar las inscripciones.
- Un alumno solo puede apuntarse a sesiones ya creadas; no puede crear ni borrar ninguna.
- Los alumnos ven las plazas libres de cada sesión gracias a la función `plazas_libres_sesiones()`, que devuelve solo números y no datos personales.
- Las comprobaciones de aforo (3 monitores, 5 alumnos por monitor) y de stock de material se ejecutan con permisos del propietario (`security definer`), para contar todas las filas aunque el usuario solo vea las suyas.
- Las cuentas de monitor las crea el grupo en el panel de Supabase, con el correo confirmado. Para que un monitor que ya tenga ficha pueda usarla, hay que rellenar su `email` en la tabla `monitor`.
