-- =====================================================================
-- ACADEMIA (natación, vóley y fútbol): tablas, permisos y funciones en Supabase
-- =====================================================================
-- Cómo instalarlo (se puede volver a correr sin perder datos):
--
-- Si ya lo tenías instalado y este archivo cambió: haz solo el paso 1, ANTES de publicar
-- la página nueva.
--
-- 1. Supabase → SQL Editor → New query → pega TODO este archivo → Run.
-- 2. Authentication → Users → Add user → Create new user.
--    Pon el correo y una contraseña de cada persona y marca "Auto Confirm User".
-- 3. Dale permiso a cada correo con el ejemplo del final de este archivo.
--    Roles:
--      admin     → todo, también crear y cambiar horarios, poner cuándo abre y cierra la academia, y eliminar para siempre.
--      recepcion → inscribir y cobrar (colecta), registrar y editar alumnos, y pasar lista.
--      profesor  → pasar lista y ver alumnos y horarios. No ve la colecta.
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
    documento text,
    nombres text not null,
    apellidos text not null,
    fecha_nacimiento date,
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

-- No todos dan su DNI ni su fecha de nacimiento: ahora los dos pueden quedar vacíos.
-- Sin fecha se guarda la edad que dijeron y el día en que la dijeron, para que siga avanzando sola.
alter table public.academia_alumnos alter column documento drop not null;
alter table public.academia_alumnos alter column fecha_nacimiento drop not null;
alter table public.academia_alumnos add column if not exists edad_anotada smallint;
alter table public.academia_alumnos add column if not exists edad_anotada_el date;
alter table public.academia_alumnos drop constraint if exists academia_alumnos_edad_valida;
alter table public.academia_alumnos add constraint academia_alumnos_edad_valida
    check (edad_anotada is null or (edad_anotada between 1 and 100 and edad_anotada_el is not null));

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
-- Los meses en que está inscrito en ese horario ('2027-01', '2027-02'). Vacío = no se sabe hasta cuándo:
-- sale en las listas desde que empezó hasta que cierre la academia.
alter table public.academia_inscripciones add column if not exists meses text[];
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

-- La colecta: una fila por cada cobro (recibo). Guarda también los nombres y el horario en texto,
-- para que la plata siga cuadrando aunque después se elimine al alumno o el horario.
-- Mientras existan, la página muestra los datos de la ficha y del horario, no este texto.
create table if not exists public.academia_colecta (
    id uuid primary key,
    fecha date not null,
    recibo text,
    alumno_id uuid references public.academia_alumnos (id) on delete set null,
    grupo_id uuid references public.academia_grupos (id) on delete set null,
    alumno text not null,
    apoderado text,
    contacto text,
    edad smallint,
    curso text not null,
    horario text not null,
    meses text[] not null,
    importe numeric(8, 2) not null,
    forma_pago text not null,
    importe_yape numeric(8, 2),
    asesor text,
    promo text,
    creado_en timestamptz not null default now(),
    creado_por text,
    actualizado_en timestamptz not null default now(),
    actualizado_por text,
    constraint academia_colecta_meses_validos check (cardinality(meses) between 1 and 12),
    constraint academia_colecta_importe_valido check (importe >= 0)
);

-- El pago con Yape y efectivo juntos se agregó después: si la tabla ya existía, esto la actualiza.
-- 'mixto': importe es el total del recibo, importe_yape lo que fue en Yape, y el resto es efectivo.
-- En los demás cobros importe_yape queda vacío. Los cobros ya registrados no cambian.
alter table public.academia_colecta add column if not exists importe_yape numeric(8, 2);
alter table public.academia_colecta drop constraint if exists academia_colecta_forma_valida;
alter table public.academia_colecta add constraint academia_colecta_forma_valida
    check (forma_pago in ('yape', 'efectivo', 'mixto'));
alter table public.academia_colecta drop constraint if exists academia_colecta_yape_valido;
alter table public.academia_colecta add constraint academia_colecta_yape_valido
    check (case when forma_pago = 'mixto' then importe_yape is not null and importe_yape > 0 and importe_yape < importe else importe_yape is null end);
-- También se agregaron después, y son opcionales: el número de Yape con que se ubica el pago
-- y el medio de informes (por dónde llegó la familia: Facebook, recomendación...).
alter table public.academia_colecta add column if not exists numero_yape text;
alter table public.academia_colecta add column if not exists medio text;
create index if not exists academia_colecta_fecha on public.academia_colecta (fecha);
create index if not exists academia_colecta_alumno on public.academia_colecta (alumno_id);
create index if not exists academia_colecta_grupo on public.academia_colecta (grupo_id);

-- Cuándo abre y cuándo cierra la academia: una fila por año (el año en que cierra). Las pone el administrador
-- desde la página, en Horarios. El verano va de agosto a julio, por si algún año abre en diciembre.
create table if not exists public.academia_temporadas (
    anio smallint primary key,
    abre date not null,
    cierra date not null,
    actualizado_en timestamptz not null default now(),
    actualizado_por text,
    constraint academia_temporadas_fechas_validas check (
        cierra > abre and cierra - abre <= 200
        and extract(year from cierra) = anio and extract(month from cierra) <= 7
        and abre >= make_date(anio - 1, 8, 1)
    )
);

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

drop trigger if exists academia_colecta_cambio on public.academia_colecta;
create trigger academia_colecta_cambio before insert or update on public.academia_colecta
    for each row execute function public.academia_marcar_cambio();

drop trigger if exists academia_temporadas_cambio on public.academia_temporadas;
create trigger academia_temporadas_cambio before insert or update on public.academia_temporadas
    for each row execute function public.academia_marcar_cambio();


-- ---------- Permisos (nada público) ----------
alter table public.academia_usuarios enable row level security;
alter table public.academia_grupos enable row level security;
alter table public.academia_alumnos enable row level security;
alter table public.academia_apoderados enable row level security;
alter table public.academia_inscripciones enable row level security;
alter table public.academia_clases enable row level security;
alter table public.academia_asistencias enable row level security;
alter table public.academia_colecta enable row level security;
alter table public.academia_temporadas enable row level security;

revoke all on public.academia_usuarios, public.academia_grupos, public.academia_alumnos, public.academia_apoderados,
    public.academia_inscripciones, public.academia_clases, public.academia_asistencias, public.academia_colecta,
    public.academia_temporadas from anon;
revoke all on public.academia_usuarios from authenticated;
grant select on public.academia_usuarios to authenticated;
grant select, insert, update, delete on public.academia_grupos, public.academia_alumnos, public.academia_apoderados,
    public.academia_inscripciones, public.academia_clases, public.academia_asistencias, public.academia_colecta to authenticated;
revoke all on public.academia_temporadas from authenticated;
grant select, insert, update on public.academia_temporadas to authenticated;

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

-- Las fechas de la academia: todos las ven, solo admin las pone.
drop policy if exists ver on public.academia_temporadas;
create policy ver on public.academia_temporadas for select to authenticated using ((select public.academia_rol()) is not null);
drop policy if exists crear on public.academia_temporadas;
create policy crear on public.academia_temporadas for insert to authenticated
    with check ((select public.academia_rol()) = 'admin');
drop policy if exists cambiar on public.academia_temporadas;
create policy cambiar on public.academia_temporadas for update to authenticated
    using ((select public.academia_rol()) = 'admin') with check ((select public.academia_rol()) = 'admin');

-- La colecta (plata y recibos) no la ven los profesores.
drop policy if exists ver on public.academia_colecta;
create policy ver on public.academia_colecta for select to authenticated using ((select public.academia_rol()) in ('admin', 'recepcion'));

-- Eliminar para siempre: solo admin.
drop policy if exists borrar on public.academia_grupos;
create policy borrar on public.academia_grupos for delete to authenticated using ((select public.academia_rol()) = 'admin');
drop policy if exists borrar on public.academia_alumnos;
create policy borrar on public.academia_alumnos for delete to authenticated using ((select public.academia_rol()) = 'admin');
drop policy if exists borrar on public.academia_inscripciones;
create policy borrar on public.academia_inscripciones for delete to authenticated using ((select public.academia_rol()) = 'admin');
drop policy if exists borrar on public.academia_clases;
create policy borrar on public.academia_clases for delete to authenticated using ((select public.academia_rol()) = 'admin');
drop policy if exists borrar on public.academia_colecta;
create policy borrar on public.academia_colecta for delete to authenticated using ((select public.academia_rol()) = 'admin');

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

drop policy if exists crear on public.academia_colecta;
create policy crear on public.academia_colecta for insert to authenticated
    with check ((select public.academia_rol()) in ('admin', 'recepcion'));
drop policy if exists cambiar on public.academia_colecta;
create policy cambiar on public.academia_colecta for update to authenticated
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
-- p_marcas: [{"alumno_id": "...", "estado": "vino" | "falto" | null}, ...]. null borra la marca que tenía:
-- pasa con quien no está inscrito ese mes, porque a ellos solo se les marca si vinieron.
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
        delete from public.academia_asistencias a
        using jsonb_array_elements(coalesce(p_marcas, '[]'::jsonb)) as m
        where a.clase_id = v_clase.id and a.alumno_id = (m ->> 'alumno_id')::uuid and m ->> 'estado' is null;
        insert into public.academia_asistencias as a (clase_id, alumno_id, estado)
        select v_clase.id, (m ->> 'alumno_id')::uuid, m ->> 'estado'
        from jsonb_array_elements(coalesce(p_marcas, '[]'::jsonb)) as m
        where m ->> 'estado' is not null
        on conflict (clase_id, alumno_id) do update set estado = excluded.estado;
    end if;

    return v_clase;
end;
$$;

-- Sin DNI, lo único que diferencia a una persona es su nombre: no se aceptan dos iguales sin DNI.
create or replace function public.academia_revisar_nombre(p_nombres text, p_apellidos text, p_documento text)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
    if p_documento is null and exists (
        select 1 from public.academia_alumnos a
        where lower(trim(a.nombres)) = lower(trim(p_nombres))
          and lower(trim(a.apellidos)) = lower(trim(p_apellidos))
    ) then
        raise exception 'Ya hay un alumno que se llama así. Si es otra persona, escribe su DNI para diferenciarlos.' using errcode = '23505';
    end if;
end;
$$;

-- Revisa los meses inscritos ('2027-01', '2027-02', ...) y devuelve el primer día del primero.   
create or replace function public.academia_primer_mes(p_meses text[])  
returns date  
language plpgsql  
immutable   
set search_path = ''   
as $$   
begin   
    if coalesce(cardinality(p_meses), 0) = 0
       or exists (select 1 from unnest(p_meses) as m where m is null or m !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$') then
        raise exception 'Elige el mes inscrito.' using errcode = '22023';
    end if;
    return ((select min(m) from unnest(p_meses) as m) || '-01')::date;
end;       
$$;       

-- El primer mes del verano de ese día. Va de agosto a julio: diciembre ya es del verano siguiente.
create or replace function public.academia_inicio_verano(p_dia date)
returns text
language sql
stable
set search_path = ''
as $$
    select to_char(p_dia - interval '7 months', 'YYYY') || '-08'
$$;

-- Junta los meses en que ya estaba inscrito con los nuevos. Si no se sabía hasta cuándo (null),
-- cuenta los de ese mismo verano desde que empezó, para que no salga de las listas en que ya estaba.
create or replace function public.academia_sumar_meses(p_antes text[], p_desde date, p_nuevos text[])
returns text[]
language sql
stable
set search_path = ''
as $$
    select array(
        select unnest(p_antes)
        union
        select unnest(p_nuevos)
        union
        select to_char(d, 'YYYY-MM')
          from (select public.academia_primer_mes(p_nuevos)::timestamp as primero) as n
         cross join generate_series(greatest(date_trunc('month', p_desde::timestamp), date_trunc('year', n.primero)), n.primero, interval '1 month') as d
         where p_antes is null
           and to_char(p_desde, 'YYYY-MM') >= public.academia_inicio_verano(n.primero::date)
        order by 1
    )
$$;

-- Los meses que el alumno pagó en ese horario, o null si no tiene ningún cobro ahí.
create or replace function public.academia_meses_pagados(p_alumno uuid, p_grupo uuid)
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
    select array_agg(distinct m order by m)
      from public.academia_colecta c
     cross join unnest(c.meses) as m
     where c.alumno_id = p_alumno and c.grupo_id = p_grupo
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
    v_documento text := nullif(upper(trim(coalesce(p_alumno ->> 'documento', ''))), '');
    v_nacimiento date := nullif(p_alumno ->> 'fecha_nacimiento', '')::date;
    v_edad smallint := case when v_nacimiento is null then nullif(p_alumno ->> 'edad', '')::smallint end;
    v_desde date;
    v_meses text[];
begin
    if coalesce((select public.academia_rol()), '') not in ('admin', 'recepcion') then
        raise exception 'Tu usuario no puede registrar ni cambiar alumnos.' using errcode = '42501';
    end if;

    if v_id is null then
        perform public.academia_revisar_nombre(p_alumno ->> 'nombres', p_alumno ->> 'apellidos', v_documento);
        insert into public.academia_alumnos (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, edad_anotada, edad_anotada_el, salud, notas)
        values (
            p_alumno ->> 'tipo_documento',
            v_documento,
            trim(p_alumno ->> 'nombres'),
            trim(p_alumno ->> 'apellidos'),
            v_nacimiento,
            v_edad,
            case when v_edad is not null then v_hoy end,
            nullif(trim(coalesce(p_alumno ->> 'salud', '')), ''),
            nullif(trim(coalesce(p_alumno ->> 'notas', '')), '')
        )
        returning id into v_id;
    else
        update public.academia_alumnos set
            tipo_documento = p_alumno ->> 'tipo_documento',
            documento = v_documento,
            nombres = trim(p_alumno ->> 'nombres'),
            apellidos = trim(p_alumno ->> 'apellidos'),
            fecha_nacimiento = v_nacimiento,
            edad_anotada = v_edad,
            edad_anotada_el = case
                when v_edad is null then null
                when v_edad is not distinct from edad_anotada then edad_anotada_el
                else v_hoy
            end,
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

    -- El horario nuevo recibe lo que tenía el que deja (o los que ya tiene, si solo se le agrega otro):
    -- desde cuándo empieza y en qué meses de este verano está inscrito.
    with actuales as (
        select i.desde, i.meses, i.grupo_id <> all (coalesce(p_grupos, '{}'::uuid[])) as lo_deja
          from public.academia_inscripciones i
         where i.alumno_id = v_id and i.activo
    ), origen as (
        select a.desde, a.meses from actuales a where a.lo_deja or not exists (select 1 from actuales where lo_deja)
    )
    select greatest(v_hoy, min(o.desde)),
           case when count(*) = count(o.meses) then array(
               select distinct m from origen x cross join unnest(x.meses) as m where m >= public.academia_inicio_verano(v_hoy) order by m
           ) end
      into v_desde, v_meses
      from origen o;
    -- Solo pasan los meses que faltan. Si ya no le queda ninguno conserva los que tuvo: así se nota que falta registrarlo.
    if exists (select 1 from unnest(v_meses) as m where m >= to_char(v_hoy, 'YYYY-MM')) then
        v_meses := array(select m from unnest(v_meses) as m where m >= to_char(v_hoy, 'YYYY-MM') order by m);
    end if;
    v_meses := nullif(v_meses, '{}');
    if v_meses is not null then
        v_desde := public.academia_primer_mes(v_meses);
    end if;

    update public.academia_inscripciones
       set activo = false, actualizado_en = now()
     where alumno_id = v_id
       and activo
       and grupo_id <> all (coalesce(p_grupos, '{}'::uuid[]));

    insert into public.academia_inscripciones as i (alumno_id, grupo_id, activo, desde, meses)
    select v_id, g.grupo_id, true, v_desde, v_meses
    from unnest(coalesce(p_grupos, '{}'::uuid[])) as g (grupo_id)
    on conflict (alumno_id, grupo_id) do update
        set activo = true,
            desde = case when i.activo then i.desde else excluded.desde end,
            meses = case when i.activo then i.meses else excluded.meses end,
            actualizado_en = now();

    perform public.academia_colecta_al_dia(v_id);
    return v_id;
end;
$$;

-- Inscribe al alumno en un horario para esos meses. Si ya estaba, se suman a los que tenía.
drop function if exists public.academia_poner_en_horario(uuid, uuid, date);
create or replace function public.academia_poner_en_horario(p_alumno uuid, p_grupo uuid, p_meses text[])
returns void
language sql
security invoker
set search_path = ''
as $$
    insert into public.academia_inscripciones as i (alumno_id, grupo_id, activo, desde, meses)
    values (p_alumno, p_grupo, true, public.academia_primer_mes(p_meses), public.academia_sumar_meses('{}', null, p_meses))
    on conflict (alumno_id, grupo_id) do update
        set activo = true,
            desde = case when i.activo then least(i.desde, excluded.desde) else excluded.desde end,
            meses = case when i.activo then public.academia_sumar_meses(i.meses, i.desde, excluded.meses) else excluded.meses end,
            actualizado_en = now();
$$;

-- Cuando se corrige o se elimina un cobro: quita los meses que ya no paga, salvo los que cubre otro cobro
-- de ese mismo horario. Si no le queda ningún cobro ahí, no toca nada.
create or replace function public.academia_ajustar_meses(p_alumno uuid, p_grupo uuid, p_quitar text[])
returns void
language sql
security invoker
set search_path = ''
as $$
    update public.academia_inscripciones i
       set meses = q.meses, desde = public.academia_primer_mes(q.meses), actualizado_en = now()
      from (
          select n.id, array(
                     select m from unnest(n.meses) as m where m <> all (p_quitar)
                     union
                     select unnest(p.meses)
                     order by 1
                 ) as meses
            from public.academia_inscripciones n
           cross join (select public.academia_meses_pagados(p_alumno, p_grupo) as meses) as p
           where n.alumno_id = p_alumno and n.grupo_id = p_grupo and p.meses is not null
      ) as q
     where i.id = q.id
$$;

-- Si se eliminó un cobro por error (otro alumno, otro mes), el alumno sale de la lista de los meses que solo pagaba con ese.
create or replace function public.academia_cobro_eliminado()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    perform public.academia_ajustar_meses(old.alumno_id, old.grupo_id, old.meses);
    return null;
end;
$$;
drop trigger if exists academia_colecta_eliminada on public.academia_colecta;
create trigger academia_colecta_eliminada after delete on public.academia_colecta
    for each row execute function public.academia_cobro_eliminado();

-- El curso y el horario escritos como en la página: 'Natación Básico' y 'Mar, Jue · 3:30 a 5:00 pm'.
create or replace function public.academia_textos_horario(p_grupo uuid)
returns table (curso text, horario text)
language sql
stable
security invoker
set search_path = ''
as $$
    select case g.deporte when 'natacion' then 'Natación' when 'voley' then 'Vóley' when 'futbol' then 'Fútbol' else g.deporte end || ' ' || trim(g.nombre),
           (select string_agg((array['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'])[d], ', ' order by d) from unnest(g.dias) as d)
               || ' · ' || to_char(h.inicio, case when to_char(h.inicio, 'am') = to_char(h.fin, 'am') then 'FMHH12:MI' else 'FMHH12:MI am' end)
               || ' a ' || to_char(h.fin, 'FMHH12:MI am')
      from public.academia_grupos g
     cross join lateral (select date '2000-01-01' + g.hora_inicio as inicio, date '2000-01-01' + g.hora_fin as fin) as h
     where g.id = p_grupo
$$;

-- Si a un alumno se le cambió el horario en su ficha, sus cobros de este mes en adelante pasan al nuevo.
-- Solo cuando no hay duda: ya no está en el horario del cobro y tiene un único horario sin cobro.
-- Los meses que ya terminaron no se tocan. Con p_alumno = null revisa a todos.
create or replace function public.academia_colecta_al_dia(p_alumno uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
    with vigentes as (
        select c.id, c.alumno_id, c.grupo_id, coalesce(c.grupo_id::text, c.curso || ' ' || c.horario) as pagado,
               exists (
                   select 1 from public.academia_inscripciones i
                   where i.alumno_id = c.alumno_id and i.grupo_id = c.grupo_id and i.activo
               ) as sigue
          from public.academia_colecta c
         where c.alumno_id is not null
           and (p_alumno is null or c.alumno_id = p_alumno)
           and exists (select 1 from unnest(c.meses) as m where m >= to_char(now() at time zone 'America/Lima', 'YYYY-MM'))
    ), cambiados as (
        select v.alumno_id from vigentes v where not v.sigue group by v.alumno_id having count(distinct v.pagado) = 1
    ), nuevos as (
        select i.alumno_id, min(i.grupo_id::text)::uuid as grupo_id
          from public.academia_inscripciones i
          join cambiados using (alumno_id)
         where i.activo
           and not exists (select 1 from vigentes v where v.alumno_id = i.alumno_id and v.grupo_id = i.grupo_id)
         group by i.alumno_id
        having count(*) = 1
    )
    update public.academia_colecta c
       set grupo_id = n.grupo_id, curso = t.curso, horario = t.horario
      from vigentes v
      join nuevos n using (alumno_id)
     cross join lateral public.academia_textos_horario(n.grupo_id) as t
     where c.id = v.id and not v.sigue
$$;

-- Horario escrito en el mismo formulario: si ya existe uno igual usa ese; si no, lo crea (solo admin).
create or replace function public.academia_horario_nuevo(p_grupo_nuevo jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_grupo uuid;
    v_dias smallint[] := array(select d::smallint from jsonb_array_elements_text(p_grupo_nuevo -> 'dias') as d order by 1);
begin
    if coalesce((select public.academia_rol()), '') <> 'admin' then
        raise exception 'Solo el administrador puede crear horarios.' using errcode = '42501';
    end if;
    select g.id into v_grupo
    from public.academia_grupos g
    where g.activo
      and g.deporte = p_grupo_nuevo ->> 'deporte'
      and lower(trim(g.nombre)) = lower(trim(p_grupo_nuevo ->> 'nombre'))
      and g.dias @> v_dias and g.dias <@ v_dias
      and g.hora_inicio = (p_grupo_nuevo ->> 'hora_inicio')::time
      and g.hora_fin = (p_grupo_nuevo ->> 'hora_fin')::time
    limit 1;
    if v_grupo is null then
        insert into public.academia_grupos (deporte, nombre, dias, hora_inicio, hora_fin)
        values (
            p_grupo_nuevo ->> 'deporte',
            trim(p_grupo_nuevo ->> 'nombre'),
            v_dias,
            (p_grupo_nuevo ->> 'hora_inicio')::time,
            (p_grupo_nuevo ->> 'hora_fin')::time
        )
        returning id into v_grupo;
    end if;
    return v_grupo;
end;
$$;

-- Inscripción en un solo paso (la colecta): registra el cobro y reparte los datos en
-- alumno, apoderado y horario, para que ya salga en la lista del profesor.
-- p_id lo pone el celular: si se corta la señal y se reintenta, no se cobra ni se registra dos veces.
-- p_alumno_id null = alumno nuevo (usa p_alumno). p_grupo null = horario nuevo (usa p_grupo_nuevo, solo admin).
create or replace function public.academia_inscribir(
    p_id uuid,
    p_alumno_id uuid,
    p_alumno jsonb,
    p_grupo uuid,
    p_grupo_nuevo jsonb,
    p_pago jsonb
)
returns public.academia_colecta
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_fila public.academia_colecta;
    v_alumno uuid := p_alumno_id;
    v_grupo uuid := p_grupo;
    v_documento text;
    v_edad smallint;
    v_meses text[] := array(select distinct m from jsonb_array_elements_text(p_pago -> 'meses') as m order by m);
begin
    if coalesce((select public.academia_rol()), '') not in ('admin', 'recepcion') then
        raise exception 'Tu usuario no puede inscribir alumnos.' using errcode = '42501';
    end if;

    select * into v_fila from public.academia_colecta where id = p_id;
    if found then
        return v_fila;
    end if;

    if v_grupo is null then
        v_grupo := public.academia_horario_nuevo(p_grupo_nuevo);
    end if;

    if v_alumno is null then
        v_documento := nullif(upper(trim(coalesce(p_alumno ->> 'documento', ''))), '');
        v_edad := nullif(p_alumno ->> 'edad', '')::smallint;
        perform public.academia_revisar_nombre(p_alumno ->> 'nombres', p_alumno ->> 'apellidos', v_documento);
        insert into public.academia_alumnos (documento, nombres, apellidos, edad_anotada, edad_anotada_el)
        values (
            v_documento,
            trim(p_alumno ->> 'nombres'),
            trim(p_alumno ->> 'apellidos'),
            v_edad,
            case when v_edad is not null then (now() at time zone 'America/Lima')::date end
        )
        returning id into v_alumno;
        if nullif(trim(coalesce(p_alumno ->> 'apoderado', '')), '') is not null then
            insert into public.academia_apoderados (alumno_id, nombre, celular)
            values (v_alumno, trim(p_alumno ->> 'apoderado'), trim(p_alumno ->> 'contacto'));
        end if;
    else
        -- Si estaba de baja y se vuelve a inscribir, regresa a las listas.
        update public.academia_alumnos set activo = true where id = v_alumno and not activo;
    end if;

    perform public.academia_poner_en_horario(v_alumno, v_grupo, v_meses);

    insert into public.academia_colecta (
        id, fecha, recibo, alumno_id, grupo_id, alumno, apoderado, contacto, edad, curso, horario,
        meses, importe, forma_pago, importe_yape, numero_yape, asesor, promo, medio, creado_por
    )
    values (
        p_id,
        (p_pago ->> 'fecha')::date,
        nullif(trim(coalesce(p_pago ->> 'recibo', '')), ''),
        v_alumno,
        v_grupo,
        trim(p_pago ->> 'alumno'),
        nullif(trim(coalesce(p_pago ->> 'apoderado', '')), ''),
        nullif(trim(coalesce(p_pago ->> 'contacto', '')), ''),
        nullif(p_pago ->> 'edad', '')::smallint,
        p_pago ->> 'curso',
        p_pago ->> 'horario',
        v_meses,
        (p_pago ->> 'importe')::numeric,
        p_pago ->> 'forma_pago',
        case when p_pago ->> 'forma_pago' = 'mixto' then nullif(p_pago ->> 'importe_yape', '')::numeric end,
        case when p_pago ->> 'forma_pago' <> 'efectivo' then nullif(trim(coalesce(p_pago ->> 'numero_yape', '')), '') end,
        nullif(trim(coalesce(p_pago ->> 'asesor', '')), ''),
        nullif(trim(coalesce(p_pago ->> 'promo', '')), ''),
        nullif(trim(coalesce(p_pago ->> 'medio', '')), ''),
        lower(auth.jwt() ->> 'email')
    )
    returning * into v_fila;

    return v_fila;
end;
$$;

-- El formulario único «Inscribir alumno»: guarda al alumno con todos sus datos y apoderados, lo pone en su
-- horario desde el primer mes inscrito y, si ya pagó, registra el cobro. Todo o nada.
-- p_pago null = todavía no pagó. Lo demás funciona igual que en academia_inscribir.
create or replace function public.academia_registrar(
    p_id uuid,
    p_alumno_id uuid,
    p_alumno jsonb,
    p_apoderados jsonb,
    p_grupo uuid,
    p_grupo_nuevo jsonb,
    p_meses text[],
    p_pago jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_cobro public.academia_colecta;
    v_alumno uuid := p_alumno_id;
    v_grupo uuid := p_grupo;
begin
    if coalesce((select public.academia_rol()), '') not in ('admin', 'recepcion') then
        raise exception 'Tu usuario no puede inscribir alumnos.' using errcode = '42501';
    end if;

    -- Reintento después de un corte de señal: ya estaba guardado.
    select * into v_cobro from public.academia_colecta where id = p_id;
    if found then
        return jsonb_build_object('alumno_id', v_cobro.alumno_id, 'grupo_id', v_cobro.grupo_id, 'cobro', to_jsonb(v_cobro));
    end if;

    if v_alumno is null then
        v_alumno := public.academia_guardar_alumno(null, p_alumno, p_apoderados, '{}'::uuid[]);
    end if;
    if v_grupo is null then
        v_grupo := public.academia_horario_nuevo(p_grupo_nuevo);
    end if;

    if p_pago is not null then
        v_cobro := public.academia_inscribir(p_id, v_alumno, null, v_grupo, null, p_pago);
        return jsonb_build_object('alumno_id', v_alumno, 'grupo_id', v_grupo, 'cobro', to_jsonb(v_cobro));
    end if;

    update public.academia_alumnos set activo = true where id = v_alumno and not activo;
    perform public.academia_poner_en_horario(v_alumno, v_grupo, p_meses);
    return jsonb_build_object('alumno_id', v_alumno, 'grupo_id', v_grupo, 'cobro', null);
end;
$$;

-- Corrige un cobro. Si se cambia el horario, el alumno pasa de la lista equivocada a la correcta.
create or replace function public.academia_corregir_colecta(p_id uuid, p_grupo uuid, p_pago jsonb)
returns public.academia_colecta
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_antes public.academia_colecta;
    v_fila public.academia_colecta;
    v_meses text[] := array(select distinct m from jsonb_array_elements_text(p_pago -> 'meses') as m order by m);
begin
    if coalesce((select public.academia_rol()), '') not in ('admin', 'recepcion') then
        raise exception 'Tu usuario no puede cambiar la colecta.' using errcode = '42501';
    end if;
    perform public.academia_primer_mes(v_meses);
    select * into v_antes from public.academia_colecta where id = p_id for update;
    if not found then
        raise exception 'Ese recibo ya no existe. Actualiza los datos.' using errcode = 'P0002';
    end if;

    update public.academia_colecta set
        fecha = (p_pago ->> 'fecha')::date,
        recibo = nullif(trim(coalesce(p_pago ->> 'recibo', '')), ''),
        meses = v_meses,
        importe = (p_pago ->> 'importe')::numeric,
        forma_pago = p_pago ->> 'forma_pago',
        importe_yape = case when p_pago ->> 'forma_pago' = 'mixto' then nullif(p_pago ->> 'importe_yape', '')::numeric end,
        asesor = nullif(trim(coalesce(p_pago ->> 'asesor', '')), ''),
        promo = nullif(trim(coalesce(p_pago ->> 'promo', '')), ''),
        -- Un celular que sigue con la página de antes no manda estos dos datos: se quedan los que ya estaban.
        numero_yape = case when p_pago ->> 'forma_pago' = 'efectivo' then null
                           when p_pago -> 'numero_yape' is null then numero_yape
                           else nullif(trim(coalesce(p_pago ->> 'numero_yape', '')), '') end,
        medio = case when p_pago -> 'medio' is null then medio else nullif(trim(coalesce(p_pago ->> 'medio', '')), '') end,
        grupo_id = coalesce(p_grupo, grupo_id),
        curso = case when p_grupo is not null and p_grupo is distinct from v_antes.grupo_id then p_pago ->> 'curso' else curso end,
        horario = case when p_grupo is not null and p_grupo is distinct from v_antes.grupo_id then p_pago ->> 'horario' else horario end
    where id = p_id
    returning * into v_fila;

    if v_fila.alumno_id is not null and v_fila.grupo_id is not null then
        if v_fila.grupo_id is distinct from v_antes.grupo_id then
            -- Sale del horario equivocado, salvo que tenga otro cobro en ese horario.
            update public.academia_inscripciones i
               set activo = false, actualizado_en = now()
             where i.alumno_id = v_fila.alumno_id
               and i.grupo_id = v_antes.grupo_id
               and public.academia_meses_pagados(i.alumno_id, i.grupo_id) is null;
            perform public.academia_ajustar_meses(v_fila.alumno_id, v_antes.grupo_id, v_antes.meses);
            perform public.academia_poner_en_horario(v_fila.alumno_id, v_fila.grupo_id, v_meses);
        elsif v_antes.meses is distinct from v_meses then
            -- Cambió el mes: el alumno pasa a la lista de los meses correctos.
            perform public.academia_ajustar_meses(v_fila.alumno_id, v_fila.grupo_id, v_antes.meses);
        end if;
    end if;

    return v_fila;
end;
$$;

-- Elimina un alumno para siempre: sus datos, apoderados, horarios y asistencia.
-- Sus cobros se quedan en la colecta con el nombre escrito, para que la plata cuadre.
create or replace function public.academia_eliminar_alumno(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if coalesce((select public.academia_rol()), '') <> 'admin' then
        raise exception 'Solo el administrador puede eliminar alumnos.' using errcode = '42501';
    end if;
    update public.academia_colecta c
       set alumno = trim(a.nombres) || ' ' || trim(a.apellidos),
           apoderado = coalesce((select p.nombre from public.academia_apoderados p where p.alumno_id = a.id order by p.orden limit 1), c.apoderado),
           contacto = coalesce((select p.celular from public.academia_apoderados p where p.alumno_id = a.id order by p.orden limit 1), c.contacto),
           alumno_id = null
      from public.academia_alumnos a
     where a.id = p_id and c.alumno_id = a.id;
    delete from public.academia_alumnos where id = p_id;
end;
$$;

-- Elimina un horario para siempre, con todas sus listas de asistencia. Los alumnos no se borran.
create or replace function public.academia_eliminar_grupo(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if coalesce((select public.academia_rol()), '') <> 'admin' then
        raise exception 'Solo el administrador puede eliminar horarios.' using errcode = '42501';
    end if;
    update public.academia_colecta c
       set curso = t.curso, horario = t.horario, grupo_id = null
      from public.academia_textos_horario(p_id) as t
     where c.grupo_id = p_id;
    delete from public.academia_clases where grupo_id = p_id;
    delete from public.academia_inscripciones where grupo_id = p_id;
    delete from public.academia_grupos where id = p_id;
end;
$$;

revoke execute on function public.academia_rol() from public, anon;
revoke execute on function public.academia_guardar_lista(uuid, date, text, text, jsonb) from public, anon;
revoke execute on function public.academia_guardar_alumno(uuid, jsonb, jsonb, uuid[]) from public, anon;
grant execute on function public.academia_rol() to authenticated;
grant execute on function public.academia_guardar_lista(uuid, date, text, text, jsonb) to authenticated;
grant execute on function public.academia_guardar_alumno(uuid, jsonb, jsonb, uuid[]) to authenticated;
revoke execute on function public.academia_revisar_nombre(text, text, text) from public, anon;
revoke execute on function public.academia_poner_en_horario(uuid, uuid, text[]) from public, anon;
revoke execute on function public.academia_inicio_verano(date) from public, anon;
revoke execute on function public.academia_sumar_meses(text[], date, text[]) from public, anon;
revoke execute on function public.academia_meses_pagados(uuid, uuid) from public, anon;
revoke execute on function public.academia_ajustar_meses(uuid, uuid, text[]) from public, anon;
revoke execute on function public.academia_cobro_eliminado() from public, anon, authenticated;
revoke execute on function public.academia_textos_horario(uuid) from public, anon;
revoke execute on function public.academia_colecta_al_dia(uuid) from public, anon;
revoke execute on function public.academia_primer_mes(text[]) from public, anon;
revoke execute on function public.academia_horario_nuevo(jsonb) from public, anon;
revoke execute on function public.academia_registrar(uuid, uuid, jsonb, jsonb, uuid, jsonb, text[], jsonb) from public, anon;
revoke execute on function public.academia_inscribir(uuid, uuid, jsonb, uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.academia_corregir_colecta(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.academia_eliminar_alumno(uuid) from public, anon;
revoke execute on function public.academia_eliminar_grupo(uuid) from public, anon;
grant execute on function public.academia_revisar_nombre(text, text, text) to authenticated;
grant execute on function public.academia_poner_en_horario(uuid, uuid, text[]) to authenticated;
grant execute on function public.academia_inicio_verano(date) to authenticated;
grant execute on function public.academia_sumar_meses(text[], date, text[]) to authenticated;
grant execute on function public.academia_meses_pagados(uuid, uuid) to authenticated;
grant execute on function public.academia_ajustar_meses(uuid, uuid, text[]) to authenticated;
grant execute on function public.academia_textos_horario(uuid) to authenticated;
grant execute on function public.academia_colecta_al_dia(uuid) to authenticated;
grant execute on function public.academia_primer_mes(text[]) to authenticated;
grant execute on function public.academia_horario_nuevo(jsonb) to authenticated;
grant execute on function public.academia_registrar(uuid, uuid, jsonb, jsonb, uuid, jsonb, text[], jsonb) to authenticated;
grant execute on function public.academia_inscribir(uuid, uuid, jsonb, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.academia_corregir_colecta(uuid, uuid, jsonb) to authenticated;
grant execute on function public.academia_eliminar_alumno(uuid) to authenticated;
grant execute on function public.academia_eliminar_grupo(uuid) to authenticated;

-- Pone al día los cobros de quienes ya habían cambiado de horario en su ficha antes de este arreglo.
do $$ begin perform public.academia_colecta_al_dia(null); end $$;

-- En diciembre de 2026 todavía no había clases: quien quedó con una fecha de ese mes empieza en el primer mes que pagó
-- en ese horario o, si no pagó, en enero.
update public.academia_inscripciones i
   set desde = coalesce(
           (select min(public.academia_primer_mes(c.meses))
              from public.academia_colecta c
             where c.alumno_id = i.alumno_id and c.grupo_id = i.grupo_id and public.academia_primer_mes(c.meses) > i.desde),
           date '2027-01-01')
 where i.activo and i.desde between date '2026-12-01' and date '2026-12-31';

-- A quienes ya estaban inscritos se les anotan los meses que pagaron en ese horario. Sin pagos queda vacío.
update public.academia_inscripciones i
   set meses = public.academia_sumar_meses(null, i.desde, p.meses)
  from (
      select n.id, public.academia_meses_pagados(n.alumno_id, n.grupo_id) as meses
        from public.academia_inscripciones n
       where n.meses is null
  ) as p
 where i.id = p.id and p.meses is not null;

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
