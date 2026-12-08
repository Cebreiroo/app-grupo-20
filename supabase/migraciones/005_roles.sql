-- 005_roles.sql
-- Roles alumno / monitor.
--   * Monitor = usuario cuyo correo acaba en @monitor.surf.es. Todos los demas usuarios son alumnos.
--   * Sustituye las politicas "cualquier usuario con sesion puede todo" por politicas por rol.
--   * Enlaza cada usuario con su fila de alumno o monitor mediante el correo.
--   * Anade el registro de material que los monitores sacan y devuelven al almacen.
-- IMPORTANTE: esto solo es seguro si en Supabase esta activado "Confirm email"
-- (Authentication > Sign In / Providers > Email). Si no, cualquiera podria registrarse con
-- un correo @monitor.surf.es y hacerse pasar por monitor.
-- BORRADOR: no aplicar en Supabase hasta tener la aprobacion del grupo.

-- 1. Identidad: correo en alumno y monitor --------------------------------------------------
alter table public.alumno  add column email text;
alter table public.monitor add column email text;
create unique index alumno_email_key  on public.alumno  (lower(email));
create unique index monitor_email_key on public.monitor (lower(email));

-- Correo del usuario que hace la peticion (sale del token firmado por Supabase, no se puede falsear)
create function public.mi_email() returns text
language sql stable set search_path = public as $$
  select lower(auth.jwt() ->> 'email');
$$;

create function public.es_monitor() returns boolean
language sql stable set search_path = public as $$
  select coalesce(public.mi_email() like '%@monitor.surf.es', false);
$$;

-- DNI del alumno / monitor que corresponde al usuario. Son "security definer" para poder leer
-- las tablas sin que las politicas se llamen a si mismas en bucle.
create function public.mi_dni_alumno() returns text
language sql stable security definer set search_path = public as $$
  select dni from public.alumno where lower(email) = public.mi_email();
$$;

create function public.mi_dni_monitor() returns text
language sql stable security definer set search_path = public as $$
  select dni_monitor from public.monitor where lower(email) = public.mi_email();
$$;

revoke execute on function public.mi_email(), public.es_monitor(),
  public.mi_dni_alumno(), public.mi_dni_monitor() from public, anon;
grant execute on function public.mi_email(), public.es_monitor(),
  public.mi_dni_alumno(), public.mi_dni_monitor() to authenticated;

-- 2. Las comprobaciones (triggers) deben ver TODAS las filas, no solo las del usuario ------------
-- Con las politicas nuevas un alumno solo ve sus propias inscripciones y prestamos. Si estas
-- funciones corrieran con sus permisos contarian de menos y se podria sobrepasar el aforo o el stock.
alter function public.comprobar_max_monitores()     security definer;
alter function public.comprobar_aforo()             security definer;
alter function public.comprobar_quitar_monitor()    security definer;
alter function public.comprobar_prestamo_material() security definer;
alter function public.stock_disponible(bigint, bigint) security definer;

-- Los triggers no se llaman a mano desde la API
revoke execute on function public.comprobar_max_monitores(), public.comprobar_aforo(),
  public.comprobar_quitar_monitor(), public.comprobar_prestamo_material()
  from public, anon, authenticated;

-- 3. Plazas libres de todas las sesiones (solo numeros, sin datos personales) ---------------------
create function public.plazas_libres_sesiones()
returns table (id_sesion bigint, plazas_libres integer)
language sql stable security definer set search_path = public as $$
  select s.id_sesion,
         greatest(0,
           5 * (select count(*) from public.imparte i where i.id_sesion = s.id_sesion)
             - (select count(*) from public.inscripcion n where n.id_sesion = s.id_sesion))::integer
  from public.sesion s;
$$;
revoke execute on function public.plazas_libres_sesiones() from public, anon;
grant execute on function public.plazas_libres_sesiones() to authenticated;

-- 4. Registro de material que los monitores sacan y devuelven al almacen ---------------------------
create table public.movimiento_material (
  id_movimiento bigint generated always as identity primary key,
  id_sesion     bigint not null references public.sesion (id_sesion) on delete cascade,
  id_material   bigint not null references public.material_escuela (id_material) on delete restrict,
  dni_monitor   text   not null references public.monitor (dni_monitor) on delete restrict,
  tipo          text   not null check (tipo in ('salida', 'entrada')),
  cantidad      integer not null check (cantidad > 0),
  fecha_hora    timestamptz not null default now()
);
create index movimiento_material_sesion_idx   on public.movimiento_material (id_sesion, id_material);
create index movimiento_material_material_idx on public.movimiento_material (id_material);
create index movimiento_material_monitor_idx  on public.movimiento_material (dni_monitor);
revoke all on public.movimiento_material from anon;

-- No se puede devolver mas de lo que esta fuera, ni sacar mas de lo que hay en el almacen
create function public.comprobar_movimiento_material() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_salidas  integer;
  v_entradas integer;
  v_stock    integer;
begin
  perform pg_advisory_xact_lock(hashtext('mov-' || new.id_sesion::text || '-' || new.id_material::text));

  select coalesce(sum(cantidad) filter (where tipo = 'salida'), 0),
         coalesce(sum(cantidad) filter (where tipo = 'entrada'), 0)
    into v_salidas, v_entradas
    from movimiento_material
    where id_sesion = new.id_sesion and id_material = new.id_material;

  if new.tipo = 'entrada' and new.cantidad > v_salidas - v_entradas then
    raise exception 'No se pueden devolver % unidades: en esa sesion solo hay % pendientes de devolver',
      new.cantidad, v_salidas - v_entradas;
  end if;

  select stock into v_stock from material_escuela where id_material = new.id_material;
  if new.tipo = 'salida' and v_salidas - v_entradas + new.cantidad > v_stock then
    raise exception 'No se pueden sacar tantas unidades: el stock total de ese material es %', v_stock;
  end if;

  return new;
end $$;
revoke execute on function public.comprobar_movimiento_material() from public, anon, authenticated;

create trigger movimiento_material_comprobar
  before insert on public.movimiento_material
  for each row execute function public.comprobar_movimiento_material();

-- 5. Politicas RLS por rol ---------------------------------------------------------------------------
-- Se quitan las antiguas (cualquier usuario con sesion podia todo)
drop policy if exists "sesion_lectura_publica" on public.sesion;
drop policy if exists "sesion_insertar"        on public.sesion;
drop policy if exists "sesion_actualizar"      on public.sesion;
drop policy if exists "sesion_borrar"          on public.sesion;
drop policy if exists "alumno_leer"            on public.alumno;
drop policy if exists "alumno_insertar"        on public.alumno;
drop policy if exists "alumno_actualizar"      on public.alumno;
drop policy if exists "alumno_borrar"          on public.alumno;
drop policy if exists "monitor_leer"           on public.monitor;
drop policy if exists "monitor_insertar"       on public.monitor;
drop policy if exists "monitor_actualizar"     on public.monitor;
drop policy if exists "monitor_borrar"         on public.monitor;
drop policy if exists "inscripcion_leer"       on public.inscripcion;
drop policy if exists "inscripcion_insertar"   on public.inscripcion;
drop policy if exists "inscripcion_actualizar" on public.inscripcion;
drop policy if exists "inscripcion_borrar"     on public.inscripcion;
drop policy if exists "imparte_leer"           on public.imparte;
drop policy if exists "imparte_insertar"       on public.imparte;
drop policy if exists "imparte_actualizar"     on public.imparte;
drop policy if exists "imparte_borrar"         on public.imparte;
drop policy if exists "material_leer"          on public.material_escuela;
drop policy if exists "material_insertar"      on public.material_escuela;
drop policy if exists "material_actualizar"    on public.material_escuela;
drop policy if exists "material_borrar"        on public.material_escuela;
drop policy if exists "prestamo_leer"          on public.prestamo_material;
drop policy if exists "prestamo_insertar"      on public.prestamo_material;
drop policy if exists "prestamo_actualizar"    on public.prestamo_material;
drop policy if exists "prestamo_borrar"        on public.prestamo_material;

alter table public.movimiento_material enable row level security;

-- SESION: la ve cualquiera; solo los monitores crean, cambian y borran
create policy "sesion_ver" on public.sesion
  for select to anon, authenticated using (true);
create policy "sesion_monitor_crear" on public.sesion
  for insert to authenticated with check (public.es_monitor());
create policy "sesion_monitor_editar" on public.sesion
  for update to authenticated using (public.es_monitor()) with check (public.es_monitor());
create policy "sesion_monitor_borrar" on public.sesion
  for delete to authenticated using (public.es_monitor());

-- ALUMNO: cada alumno crea y edita solo su propia ficha; los monitores pueden verlas todas
create policy "alumno_ver" on public.alumno
  for select to authenticated using (public.es_monitor() or lower(email) = public.mi_email());
create policy "alumno_crear_propio" on public.alumno
  for insert to authenticated
  with check (not public.es_monitor() and lower(email) = public.mi_email());
create policy "alumno_editar_propio" on public.alumno
  for update to authenticated
  using (not public.es_monitor() and lower(email) = public.mi_email())
  with check (not public.es_monitor() and lower(email) = public.mi_email());

-- MONITOR: solo lo ven los monitores; cada uno crea y edita su propia ficha
create policy "monitor_ver" on public.monitor
  for select to authenticated using (public.es_monitor());
create policy "monitor_crear_propio" on public.monitor
  for insert to authenticated
  with check (public.es_monitor() and lower(email) = public.mi_email());
create policy "monitor_editar_propio" on public.monitor
  for update to authenticated
  using (public.es_monitor() and lower(email) = public.mi_email())
  with check (public.es_monitor() and lower(email) = public.mi_email());

-- INSCRIPCION: el alumno ve, crea y cancela solo las suyas; el monitor ve todas y puede cancelar
create policy "inscripcion_ver" on public.inscripcion
  for select to authenticated
  using (public.es_monitor() or dni_alumno = public.mi_dni_alumno());
create policy "inscripcion_crear_propia" on public.inscripcion
  for insert to authenticated
  with check (not public.es_monitor() and dni_alumno = public.mi_dni_alumno());
create policy "inscripcion_cancelar" on public.inscripcion
  for delete to authenticated
  using (public.es_monitor() or dni_alumno = public.mi_dni_alumno());

-- IMPARTE: cada monitor se apunta y se desapunta solo a si mismo
create policy "imparte_ver" on public.imparte
  for select to authenticated using (public.es_monitor());
create policy "imparte_apuntarse" on public.imparte
  for insert to authenticated
  with check (public.es_monitor() and dni_monitor = public.mi_dni_monitor());
create policy "imparte_desapuntarse" on public.imparte
  for delete to authenticated
  using (public.es_monitor() and dni_monitor = public.mi_dni_monitor());

-- MATERIAL_ESCUELA: lo ve cualquier usuario con sesion; solo los monitores lo gestionan
create policy "material_ver" on public.material_escuela
  for select to authenticated using (true);
create policy "material_monitor_crear" on public.material_escuela
  for insert to authenticated with check (public.es_monitor());
create policy "material_monitor_editar" on public.material_escuela
  for update to authenticated using (public.es_monitor()) with check (public.es_monitor());
create policy "material_monitor_borrar" on public.material_escuela
  for delete to authenticated using (public.es_monitor());

-- PRESTAMO_MATERIAL: el alumno pide, ve y devuelve el suyo; el monitor ve todos y puede quitarlos
create policy "prestamo_ver" on public.prestamo_material
  for select to authenticated
  using (public.es_monitor() or dni_alumno = public.mi_dni_alumno());
create policy "prestamo_pedir_propio" on public.prestamo_material
  for insert to authenticated
  with check (not public.es_monitor() and dni_alumno = public.mi_dni_alumno());
create policy "prestamo_devolver" on public.prestamo_material
  for delete to authenticated
  using (public.es_monitor() or dni_alumno = public.mi_dni_alumno());

-- MOVIMIENTO_MATERIAL: solo monitores; cada uno anota y borra solo sus movimientos
create policy "movimiento_ver" on public.movimiento_material
  for select to authenticated using (public.es_monitor());
create policy "movimiento_anotar" on public.movimiento_material
  for insert to authenticated
  with check (public.es_monitor() and dni_monitor = public.mi_dni_monitor());
create policy "movimiento_borrar_propio" on public.movimiento_material
  for delete to authenticated
  using (public.es_monitor() and dni_monitor = public.mi_dni_monitor());
