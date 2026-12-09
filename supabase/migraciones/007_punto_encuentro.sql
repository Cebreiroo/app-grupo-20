-- 007_punto_encuentro.sql
-- Cada sesion puede tener un enlace al punto de encuentro (por ejemplo, un enlace de Google Maps).
-- Lo escribe el monitor al crear o editar la sesion y los alumnos lo abren pulsando el nombre de la playa.
-- BORRADOR hasta que se aplique en Supabase.

alter table public.sesion add column punto_encuentro text;

-- Solo se admiten enlaces seguros: empiezan por https://, sin espacios y de menos de 500 caracteres.
-- Asi no se puede guardar algo como "javascript:..." que se ejecutaria al pulsar el enlace.
alter table public.sesion add constraint sesion_punto_encuentro_check
  check (punto_encuentro is null
         or (punto_encuentro ~ '^https://[^[:space:]]+$' and length(punto_encuentro) <= 500));
