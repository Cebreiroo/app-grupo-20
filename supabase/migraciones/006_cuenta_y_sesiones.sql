-- 006_cuenta_y_sesiones.sql
--   1. eliminar_mi_cuenta(): un alumno puede borrar su cuenta y todos sus datos (derecho de supresion, RGPD).
--   2. No se puede inscribir a nadie en una sesion que ya ha empezado (lo impide la base de datos, no solo la pagina).
--   3. Al cambiar el horario de una sesion se vuelve a comprobar que el material compartido sigue alcanzando.
-- BORRADOR hasta que se aplique en Supabase.

-- 1. Borrar la propia cuenta ---------------------------------------------------------------------
-- Borra la ficha del alumno (sus inscripciones y prestamos se borran en cascada) y su usuario de
-- Supabase Auth. Es "security definer" porque desde la web no se puede borrar un usuario de Auth.
-- Solo borra la cuenta de quien hace la llamada; las cuentas de monitor las gestiona el grupo.
create function public.eliminar_mi_cuenta() returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  v_id    uuid := auth.uid();
  v_email text := public.mi_email();
begin
  if v_id is null then
    raise exception 'Hay que iniciar sesion';
  end if;
  if public.es_monitor() then
    raise exception 'Las cuentas de monitor las gestiona el grupo';
  end if;

  delete from public.alumno where lower(email) = v_email;
  delete from auth.users where id = v_id;
end $$;

revoke execute on function public.eliminar_mi_cuenta() from public, anon;
grant execute on function public.eliminar_mi_cuenta() to authenticated;

-- 2. Sesiones que ya han empezado: no admiten inscripciones -------------------------------------------
-- fecha + hora_inicio es la hora local de la playa, asi que se compara con la hora de Madrid.
create function public.bloquear_inscripcion_pasada() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_inicio timestamp;
begin
  select fecha + hora_inicio into v_inicio from sesion where id_sesion = new.id_sesion;
  if v_inicio < (now() at time zone 'Europe/Madrid') then
    raise exception 'La sesion ya ha empezado: no se puede inscribir a nadie';
  end if;
  return new;
end $$;

revoke execute on function public.bloquear_inscripcion_pasada() from public, anon, authenticated;

create trigger inscripcion_no_pasada
  before insert or update of id_sesion on public.inscripcion
  for each row execute function public.bloquear_inscripcion_pasada();

-- 3. Cambiar el horario de una sesion con material prestado ---------------------------------------------
-- Si al mover la sesion coincide en el tiempo con otras y el material prestado ya no alcanza,
-- se rechaza el cambio. Corre DESPUES del cambio, para calcular con el horario nuevo.
create function public.comprobar_cambio_horario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_material bigint;
begin
  if (new.fecha, new.hora_inicio, new.duracion) is not distinct from (old.fecha, old.hora_inicio, old.duracion) then
    return new;
  end if;

  for v_material in select distinct id_material from prestamo_material where id_sesion = new.id_sesion loop
    perform pg_advisory_xact_lock(v_material);
    if coalesce(stock_disponible(v_material, new.id_sesion), 0) < 0 then
      raise exception 'No se puede cambiar el horario: coincidiria con otras sesiones y no habria material suficiente para todos';
    end if;
  end loop;
  return new;
end $$;

revoke execute on function public.comprobar_cambio_horario() from public, anon, authenticated;

create trigger sesion_cambio_horario
  after update of fecha, hora_inicio, duracion on public.sesion
  for each row execute function public.comprobar_cambio_horario();
