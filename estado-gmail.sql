-- "Conectar con Google": el enlace lleva un código de un solo uso (10 min), ya no el token personal.
create table if not exists public.gmail_estados (
  nonce uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  creado timestamptz not null default now()
);
alter table public.gmail_estados enable row level security;
revoke all on public.gmail_estados from anon, authenticated;
grant all on public.gmail_estados to service_role;

create or replace function public.nuevo_estado_gmail() returns uuid
language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  if auth.uid() is null then return null; end if;
  delete from public.gmail_estados where creado < now() - interval '1 hour';
  insert into public.gmail_estados (user_id) values (auth.uid()) returning nonce into n;
  return n;
end $$;
revoke all on function public.nuevo_estado_gmail() from public, anon;
grant execute on function public.nuevo_estado_gmail() to authenticated;
select 'listo' as estado;
