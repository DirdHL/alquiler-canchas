-- =====================================================================
-- ACADEMIA (natación, vóley y fútbol): tablas, permisos y funciones en Supabase
-- =====================================================================
-- Cómo instalarlo (una sola vez; se puede volver a correr sin perder datos):
--
-- 1. Supabase → SQL Editor → New query → pega TODO este archivo → Run.
-- 2. Authentication → Users → Add user → Create new user.
--    Pon el correo y una contraseña de cada persona y marca "Auto Confirm User".
-- 3. Dale permiso a cada correo con el ejemplo del final de este archivo.
--    Roles:
--      admin     → todo, también crear y cambiar horarios.
--      recepcion → registrar y editar alumnos, y pasar lista.
--      profesor  → pasar lista y ver alumnos y horarios.
-- 4. Authentication → Sign In / Providers → apaga "Allow new users to sign up",
--    para que nadie pueda crearse una cuenta por su cuenta.
--
-- Quitarle el acceso a alguien:
--   update public.academia_usuarios set activo = false where email = 'correo@gmail.com';
-- Si alguien olvida su contraseña: en Authentication → Users bórralo y créalo
-- otra vez con el mismo correo. No se pierde nada de la academia.
--
-- Seguridad: estas tablas NO tienen acceso público. Solo las ve quien entra
-- con su correo y contraseña y está activo en academia_usuarios.
-- =====================================================================


-- ---------- Tablas ----------

create table if not exists public.academia_usuarios (
    email text primary key,
    nombre text not null,
    rol text not null default 'recepcion',
    activo boolean not null default true,
    creado_en timestamptz not null default now(),
    constraint academia_usuarios_email_minusculas check (email = lower(trim(email))),
    constraint academia_usuarios_rol_valido check (rol in ('admin', 'recepcion', 'profesor'))
);

create table if not exists public.academia_grupos (
    id uuid primary key default gen_random_uuid(),
    deporte text not null,
    nombre text not null,
    dias smallint[] not null,
    hora_inicio time not null,
    hora_fin time not null,
    profesor text,
    cupo smallint,
    activo boolean not null default true,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    actualizado_por text,
    constraint academia_grupos_deporte_valido check (deporte in ('natacion', 'voley', 'futbol')),
    constraint academia_grupos_nombre_valido check (length(trim(nombre)) between 1 and 60),
    constraint academia_grupos_dias_validos check (cardinality(dias) between 1 and 7 and dias <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
    constraint academia_grupos_horas_validas check (hora_fin > hora_inicio),
    constraint academia_grupos_cupo_valido check (cupo is null or cupo between 1 and 200)
);
-- Fútbol se agregó después: si la tabla ya existía, esto actualiza la regla de deportes.
alter table public.academia_grupos drop constraint if exists academia_grupos_deporte_valido;
alter table public.academia_grupos add constraint academia_grupos_deporte_valido
    check (deporte in ('natacion', 'voley', 'futbol'));

create table if not exists public.academia_alumnos (
    id uuid primary key default gen_random_uuid(),
    tipo_documento text not null default 'DNI',
    documento text not null,
    nombres text not null,
    apellidos text not null,
    fecha_nacimiento date not null,
    -- Sin celular propio: casi todos son menores. El contacto va en academia_apoderados.
    salud text,
    notas text,
    activo boolean not null default true,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    actualizado_por text,
    constraint academia_alumnos_documento_unico unique (documento),
    constraint academia_alumnos_tipo_valido check (tipo_documento in ('DNI', 'CE', 'PAS')),
    constraint academia_alumnos_documento_valido check (documento ~ '^[A-Z0-9]{6,12}$'),
    constraint academia_alumnos_nombre_valido check (length(trim(nombres)) > 0 and length(trim(apellidos)) > 0)
);

-- Padres o apoderados de cada alumno (uno o varios).
create table if not exists public.academia_apoderados (
    id uuid primary key default gen_random_uuid(),
    alumno_id uuid not null references public.academia_alumnos (id) on delete cascade,
    nombre text not null,
    parentesco text,
    documento text,
    celular text not null,
    orden smallint not null default 1
);
create index if not exists academia_apoderados_alumno on public.academia_apoderados (alumno_id);

-- En qué horarios está cada alumno. Si deja un horario, queda activo = false (no se borra).
create table if not exists public.academia_inscripciones (
    id uuid primary key default gen_random_uuid(),
    alumno_id uuid not null references public.academia_alumnos (id) on delete cascade,
    grupo_id uuid not null references public.academia_grupos (id) on delete restrict,
    activo boolean not null default true,
    desde date not null default ((now() at time zone 'America/Lima')::date),
    actualizado_en timestamptz not null default now(),
    constraint academia_inscripciones_unica unique (alumno_id, grupo_id)
);
create index if not exists academia_inscripciones_grupo on public.academia_inscripciones (grupo_id);

-- Cada clase en que se pasó lista. 'suspendida' = ese día no hubo clase (feriado, lluvia, piscina cerrada).
create table if not exists public.academia_clases (
    id uuid primary key default gen_random_uuid(),
    grupo_id uuid not null references public.academia_grupos (id) on delete restrict,
    fecha date not null,
    estado text not null default 'dictada',
    motivo text,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    actualizado_por text,
    constraint academia_clases_unica unique (grupo_id, fecha),
    constraint academia_clases_estado_valido check (estado in ('dictada', 'suspendida'))
);
create index if not exists academia_clases_fecha on public.academia_clases (fecha);

-- Quién vino y quién faltó en cada clase.
create table if not exists public.academia_asistencias (
    id uuid primary key default gen_random_uuid(),
    clase_id uuid not null references public.academia_clases (id) on delete cascade,
    alumno_id uuid not null references public.academia_alumnos (id) on delete cascade,
    estado text not null,
    constraint academia_asistencias_unica unique (clase_id, alumno_id),
    constraint academia_asistencias_estado_valido check (estado in ('vino', 'falto'))
);
create index if not exists academia_asistencias_alumno on public.academia_asistencias (alumno_id);


-- ---------- Quién es quién ----------

-- Rol del usuario que hace la consulta, o null si no está autorizado o está desactivado.
create or replace function public.academia_rol()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select u.rol
    from public.academia_usuarios u
    where u.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and u.activo
$$;

-- Anota cuándo y quién hizo el último cambio.
create or replace function public.academia_marcar_cambio()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.actualizado_en := now();
    new.actualizado_por := coalesce(lower(auth.jwt() ->> 'email'), 'sistema');
    return new;
end;
$$;

drop trigger if exists academia_grupos_cambio on public.academia_grupos;
create trigger academia_grupos_cambio before insert or update on public.academia_grupos
    for each row execute function public.academia_marcar_cambio();

drop trigger if exists academia_alumnos_cambio on public.academia_alumnos;
create trigger academia_alumnos_cambio before insert or update on public.academia_alumnos
    for each row execute function public.academia_marcar_cambio();

drop trigger if exists academia_clases_cambio on public.academia_clases;
create trigger academia_clases_cambio before insert or update on public.academia_clases
    for each row execute function public.academia_marcar_cambio();


-- ---------- Permisos (nada público) ----------

alter table public.academia_usuarios enable row level security;
alter table public.academia_grupos enable row level security;
alter table public.academia_alumnos enable row level security;
alter table public.academia_apoderados enable row level security;
alter table public.academia_inscripciones enable row level security;
alter table public.academia_clases enable row level security;
alter table public.academia_asistencias enable row level security;

revoke all on public.academia_usuarios, public.academia_grupos, public.academia_alumnos, public.academia_apoderados,
    public.academia_inscripciones, public.academia_clases, public.academia_asistencias from anon;
revoke all on public.academia_usuarios from authenticated;
grant select on public.academia_usuarios to authenticated;
grant select, insert, update, delete on public.academia_grupos, public.academia_alumnos, public.academia_apoderados,
    public.academia_inscripciones, public.academia_clases, public.academia_asistencias to authenticated;

-- El personal activo ve los nombres de sus compañeros (para mostrar "Lista guardada por Ana").
-- Alguien sin permiso solo ve su propia fila, para que la página le diga que no tiene acceso.
drop policy if exists ver_mi_usuario on public.academia_usuarios;
drop policy if exists ver_usuarios on public.academia_usuarios;
create policy ver_usuarios on public.academia_usuarios for select to authenticated
    using (email = lower(coalesce(auth.jwt() ->> 'email', '')) or (select public.academia_rol()) is not null);

-- Ver: cualquier usuario activo de la academia.
drop policy if exists ver on public.academia_grupos;
create policy ver on public.academia_grupos for select to authenticated using ((select public.academia_rol()) is not null);
drop policy if exists ver on public.academia_alumnos;
create policy ver on public.academia_alumnos for select to authenticated using ((select public.academia_rol()) is not null);
drop policy if exists ver on public.academia_apoderados;
create policy ver on public.academia_apoderados for select to authenticated using ((select public.academia_rol()) is not null);
drop policy if exists ver on public.academia_inscripciones;
create policy ver on public.academia_inscripciones for select to authenticated using ((select public.academia_rol()) is not null);
drop policy if exists ver on public.academia_clases;
create policy ver on public.academia_clases for select to authenticated using ((select public.academia_rol()) is not null);
drop policy if exists ver on public.academia_asistencias;
create policy ver on public.academia_asistencias for select to authenticated using ((select public.academia_rol()) is not null);

-- Horarios: solo admin los crea o cambia.
drop policy if exists crear on public.academia_grupos;
create policy crear on public.academia_grupos for insert to authenticated
    with check ((select public.academia_rol()) = 'admin');
drop policy if exists cambiar on public.academia_grupos;
create policy cambiar on public.academia_grupos for update to authenticated
    using ((select public.academia_rol()) = 'admin') with check ((select public.academia_rol()) = 'admin');

-- Alumnos, apoderados e inscripciones: admin y recepción.
drop policy if exists crear on public.academia_alumnos;
create policy crear on public.academia_alumnos for insert to authenticated
    with check ((select public.academia_rol()) in ('admin', 'recepcion'));
drop policy if exists cambiar on public.academia_alumnos;
create policy cambiar on public.academia_alumnos for update to authenticated
    using ((select public.academia_rol()) in ('admin', 'recepcion')) with check ((select public.academia_rol()) in ('admin', 'recepcion'));

drop policy if exists crear on public.academia_apoderados;
create policy crear on public.academia_apoderados for insert to authenticated
    with check ((select public.academia_rol()) in ('admin', 'recepcion'));
drop policy if exists cambiar on public.academia_apoderados;
create policy cambiar on public.academia_apoderados for update to authenticated
    using ((select public.academia_rol()) in ('admin', 'recepcion')) with check ((select public.academia_rol()) in ('admin', 'recepcion'));
drop policy if exists borrar on public.academia_apoderados;
create policy borrar on public.academia_apoderados for delete to authenticated
    using ((select public.academia_rol()) in ('admin', 'recepcion'));

drop policy if exists crear on public.academia_inscripciones;
create policy crear on public.academia_inscripciones for insert to authenticated
    with check ((select public.academia_rol()) in ('admin', 'recepcion'));
drop policy if exists cambiar on public.academia_inscripciones;
create policy cambiar on public.academia_inscripciones for update to authenticated
    using ((select public.academia_rol()) in ('admin', 'recepcion')) with check ((select public.academia_rol()) in ('admin', 'recepcion'));

-- Clases y asistencias: cualquier usuario activo puede pasar lista.
drop policy if exists crear on public.academia_clases;
create policy crear on public.academia_clases for insert to authenticated
    with check ((select public.academia_rol()) is not null);
drop policy if exists cambiar on public.academia_clases;
create policy cambiar on public.academia_clases for update to authenticated
    using ((select public.academia_rol()) is not null) with check ((select public.academia_rol()) is not null);

drop policy if exists crear on public.academia_asistencias;
create policy crear on public.academia_asistencias for insert to authenticated
    with check ((select public.academia_rol()) is not null);
drop policy if exists cambiar on public.academia_asistencias;
create policy cambiar on public.academia_asistencias for update to authenticated
    using ((select public.academia_rol()) is not null) with check ((select public.academia_rol()) is not null);
drop policy if exists borrar on public.academia_asistencias;
create policy borrar on public.academia_asistencias for delete to authenticated
    using ((select public.academia_rol()) is not null);


-- ---------- Guardar en un solo paso (si se corta la señal, no queda a medias) ----------

-- Guarda la lista de una clase: quién vino y quién faltó, o que ese día no hubo clase.
-- p_marcas: [{"alumno_id": "...", "estado": "vino" | "falto"}, ...]
create or replace function public.academia_guardar_lista(
    p_grupo uuid,
    p_fecha date,
    p_estado text,
    p_motivo text,
    p_marcas jsonb
)
returns public.academia_clases
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_clase public.academia_clases;
begin
    if (select public.academia_rol()) is null then
        raise exception 'Tu usuario no tiene permiso en la academia.' using errcode = '42501';
    end if;
    if p_estado not in ('dictada', 'suspendida') then
        raise exception 'Estado de clase no válido.' using errcode = '22023';
    end if;
    if p_fecha > (now() at time zone 'America/Lima')::date then
        raise exception 'No se puede pasar lista de una clase que todavía no pasa.' using errcode = '22023';
    end if;

    insert into public.academia_clases as c (grupo_id, fecha, estado, motivo)
    values (p_grupo, p_fecha, p_estado, nullif(trim(coalesce(p_motivo, '')), ''))
    on conflict (grupo_id, fecha) do update
        set estado = excluded.estado, motivo = excluded.motivo
    returning * into v_clase;

    if p_estado = 'suspendida' then
        delete from public.academia_asistencias a where a.clase_id = v_clase.id;
    else
        insert into public.academia_asistencias as a (clase_id, alumno_id, estado)
        select v_clase.id, (m ->> 'alumno_id')::uuid, m ->> 'estado'
        from jsonb_array_elements(coalesce(p_marcas, '[]'::jsonb)) as m
        on conflict (clase_id, alumno_id) do update set estado = excluded.estado;
    end if;

    return v_clase;
end;
$$;

-- Guarda un alumno con sus apoderados y sus horarios. p_id null = alumno nuevo.
create or replace function public.academia_guardar_alumno(
    p_id uuid,
    p_alumno jsonb,
    p_apoderados jsonb,
    p_grupos uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_id uuid := p_id;
    v_hoy date := (now() at time zone 'America/Lima')::date;
begin
    if coalesce((select public.academia_rol()), '') not in ('admin', 'recepcion') then
        raise exception 'Tu usuario no puede registrar ni cambiar alumnos.' using errcode = '42501';
    end if;

    if v_id is null then
        insert into public.academia_alumnos (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, salud, notas)
        values (
            p_alumno ->> 'tipo_documento',
            upper(trim(p_alumno ->> 'documento')),
            trim(p_alumno ->> 'nombres'),
            trim(p_alumno ->> 'apellidos'),
            (p_alumno ->> 'fecha_nacimiento')::date,
            nullif(trim(coalesce(p_alumno ->> 'salud', '')), ''),
            nullif(trim(coalesce(p_alumno ->> 'notas', '')), '')
        )
        returning id into v_id;
    else
        update public.academia_alumnos set
            tipo_documento = p_alumno ->> 'tipo_documento',
            documento = upper(trim(p_alumno ->> 'documento')),
            nombres = trim(p_alumno ->> 'nombres'),
            apellidos = trim(p_alumno ->> 'apellidos'),
            fecha_nacimiento = (p_alumno ->> 'fecha_nacimiento')::date,
            salud = nullif(trim(coalesce(p_alumno ->> 'salud', '')), ''),
            notas = nullif(trim(coalesce(p_alumno ->> 'notas', '')), '')
        where id = v_id;
        if not found then
            raise exception 'No se encontró al alumno. Recarga la página.' using errcode = 'P0002';
        end if;
    end if;

    delete from public.academia_apoderados where alumno_id = v_id;
    insert into public.academia_apoderados (alumno_id, nombre, parentesco, documento, celular, orden)
    select v_id,
           trim(t.a ->> 'nombre'),
           nullif(trim(coalesce(t.a ->> 'parentesco', '')), ''),
           nullif(trim(coalesce(t.a ->> 'documento', '')), ''),
           trim(t.a ->> 'celular'),
           t.orden
    from jsonb_array_elements(coalesce(p_apoderados, '[]'::jsonb)) with ordinality as t (a, orden);

    update public.academia_inscripciones
       set activo = false, actualizado_en = now()
     where alumno_id = v_id
       and activo
       and grupo_id <> all (coalesce(p_grupos, '{}'::uuid[]));

    insert into public.academia_inscripciones as i (alumno_id, grupo_id, activo, desde)
    select v_id, g.grupo_id, true, v_hoy
    from unnest(coalesce(p_grupos, '{}'::uuid[])) as g (grupo_id)
    on conflict (alumno_id, grupo_id) do update
        set activo = true,
            desde = case when i.activo then i.desde else excluded.desde end,
            actualizado_en = now();

    return v_id;
end;
$$;

revoke execute on function public.academia_rol() from public, anon;
revoke execute on function public.academia_guardar_lista(uuid, date, text, text, jsonb) from public, anon;
revoke execute on function public.academia_guardar_alumno(uuid, jsonb, jsonb, uuid[]) from public, anon;
grant execute on function public.academia_rol() to authenticated;
grant execute on function public.academia_guardar_lista(uuid, date, text, text, jsonb) to authenticated;
grant execute on function public.academia_guardar_alumno(uuid, jsonb, jsonb, uuid[]) to authenticated;

notify pgrst, 'reload schema';


-- ---------- Dar permiso a las personas (paso 3) ----------
-- Quita los "--" de las líneas de abajo, cambia los correos y nombres, y corre solo esa parte.
-- Cada correo tiene que existir antes en Authentication → Users.
--
-- insert into public.academia_usuarios (email, nombre, rol) values
--     ('correo.admin@gmail.com', 'Nombre del administrador', 'admin'),
--     ('correo.recepcion@gmail.com', 'Recepción', 'recepcion'),
--     ('correo.profesor@gmail.com', 'Profe de natación', 'profesor')
-- on conflict (email) do update set nombre = excluded.nombre, rol = excluded.rol, activo = true;
