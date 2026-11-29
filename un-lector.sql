-- Si el usuario conectó Google, solo cuenta el lector del servidor: lo que mande el Apps Script antiguo se ignora (evita dobles y montos mal leídos).
create or replace function public.lector_doble(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role'
     and exists (select 1 from public.gmail_conexiones g where g.user_id = u and g.estado = 'ok');
$$;
revoke all on function public.lector_doble(uuid) from public, anon, authenticated;

do $$
declare src text;
begin
  select pg_get_functiondef('public.registrar(jsonb)'::regprocedure) into src;
  if position('lector_doble' in src) = 0 then
    src := replace(src, 'if r is not null and exists (select 1 from public.movimientos where user_id = u and ref = r) then',
      'if o = ''correo'' and public.lector_doble(u) then return ''ignorado''; end if;' || chr(10) ||
      '  if r is not null and exists (select 1 from public.movimientos where user_id = u and ref = r) then');
    execute src;
  end if;
end $$;
select position('lector_doble' in pg_get_functiondef('public.registrar(jsonb)'::regprocedure)) > 0 as listo;
