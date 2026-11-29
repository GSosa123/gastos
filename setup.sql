-- Configuración de la base de datos (Supabase → SQL Editor → pegar → Run).
-- Cada usuario solo puede ver y cambiar sus propios datos (Row Level Security).

create extension if not exists pgcrypto;

create table if not exists public.perfiles (
  user_id uuid primary key references auth.users on delete cascade,
  presupuesto numeric not null default 800000,
  token uuid not null unique default gen_random_uuid(),
  ultimo_atajo timestamptz,
  ultimo_correo timestamptz,
  creado timestamptz not null default now()
);

create table if not exists public.movimientos (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fecha timestamptz not null default now(),
  monto numeric not null check (monto > 0),
  comercio text not null default '',
  tarjeta text not null default '',
  categoria text,
  origen text not null default 'manual',   -- applepay | correo | manual
  ref text,
  creado timestamptz not null default now(),
  unique (user_id, ref)
);
create index if not exists movimientos_user_fecha on public.movimientos (user_id, fecha desc);

create table if not exists public.reglas (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  patron text not null,
  categoria text not null,
  primary key (user_id, patron)
);

alter table public.perfiles    enable row level security;
alter table public.movimientos enable row level security;
alter table public.reglas      enable row level security;

drop policy if exists "propio" on public.perfiles;
drop policy if exists "propio_upd" on public.perfiles;
drop policy if exists "propio" on public.movimientos;
drop policy if exists "propio" on public.reglas;
create policy "propio"     on public.perfiles    for select using (user_id = auth.uid());
create policy "propio_upd" on public.perfiles    for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "propio"     on public.movimientos for all    using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "propio"     on public.reglas      for all    using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Perfil automático al crear cuenta
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.nuevo_usuario();

-- Nuevo token personal (invalida el anterior)
create or replace function public.regenerar_token() returns uuid
language sql security definer set search_path = public as $$
  update public.perfiles set token = gen_random_uuid() where user_id = auth.uid() returning token;
$$;

-- Convierte "$12.990", "12.990 CLP", "12,99" en número
create or replace function public.a_numero(t text) returns numeric
language plpgsql immutable as $$
declare s text := regexp_replace(coalesce(t, ''), '[^0-9,.]', '', 'g'); d text;
begin
  if s = '' then return null; end if;
  if s ~ '[.,][0-9]{1,2}$' then
    d := substring(s from '[.,]([0-9]{1,2})$');
    s := regexp_replace(left(s, length(s) - length(d) - 1), '[.,]', '', 'g') || '.' || d;
  else
    s := regexp_replace(s, '[.,]', '', 'g');
  end if;
  return s::numeric;
exception when others then return null;
end $$;

-- Punto de entrada del Atajo de Apple Pay y del lector de correos.
-- Recibe JSON: {token, monto, comercio, tarjeta, fecha?, origen?, ref?}
create or replace function public.registrar(jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  datos alias for $1;
  u uuid; m numeric; f timestamptz; o text; r text; dup bigint;
  c text := left(trim(coalesce(datos->>'comercio', '')), 80);
  tj text := left(trim(coalesce(datos->>'tarjeta', '')), 40);
begin
  select user_id into u from public.perfiles where token::text = trim(coalesce(datos->>'token', ''));
  if u is null then return 'token inválido'; end if;

  m := public.a_numero(datos->>'monto');
  if m is null or m <= 0 then return 'monto inválido'; end if;

  o := case when datos->>'origen' = 'correo' then 'correo' else 'applepay' end;
  r := nullif(left(datos->>'ref', 120), '');
  begin f := coalesce(nullif(datos->>'fecha', '')::timestamptz, now());
  exception when others then f := now(); end;

  if o = 'applepay' then update public.perfiles set ultimo_atajo = now() where user_id = u;
  else update public.perfiles set ultimo_correo = now() where user_id = u; end if;

  if r is not null and exists (select 1 from public.movimientos where user_id = u and ref = r) then
    return 'repetido';
  end if;

  -- Misma compra por la otra vía: mismo monto, ±20 min
  select id into dup from public.movimientos
   where user_id = u and origen <> o and origen <> 'manual'
     and abs(monto - m) < 1
     and fecha between f - interval '20 minutes' and f + interval '20 minutes'
   order by abs(extract(epoch from fecha - f)) limit 1;
  if dup is not null then
    update public.movimientos set
      tarjeta  = case when tarjeta = '' then tj else tarjeta end,
      comercio = case when comercio = '' then c else comercio end,
      ref = coalesce(ref, r)
     where id = dup;
    return 'ya estaba';
  end if;

  insert into public.movimientos (user_id, fecha, monto, comercio, tarjeta, origen, ref)
  values (u, f, m, c, tj, o, r);
  return 'ok';
end $$;

revoke all on function public.registrar(jsonb) from public;
grant execute on function public.registrar(jsonb) to anon, authenticated;
grant execute on function public.regenerar_token() to authenticated;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.movimientos, public.reglas to authenticated;
grant select, update on public.perfiles to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- La función del servidor (Conectar con Google) usa service_role: necesita permisos explícitos.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
