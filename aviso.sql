-- Avisos de pago en Android (MacroDroid): recibe {token, titulo, texto}
create or replace function public.registrar_aviso(jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  t text := regexp_replace(coalesce($1->>'texto', ''), '\s+', ' ', 'g');
  m text; c text;
begin
  m := substring(t from '\$ ?([0-9][0-9.]*(,[0-9]{1,2})?)');
  if m is null then return 'sin monto'; end if;
  c := substring(t from '(?:^| )en (.*)$');
  if c is not null then
    c := regexp_replace(c, ' (el|con|por|a las|hoy|de tu|tarjeta)( .*|$)', '', 'i');
    c := regexp_replace(c, '[.,$].*$', '');
  else
    c := split_part(regexp_replace(t, '\$ ?[0-9.,]+', '', 'g'), '.', 1);
    if c ~* '\m(compra|pago|cargo|transacci)' then c := ''; end if;
  end if;
  return public.registrar(jsonb_build_object(
    'token', $1->>'token', 'monto', m, 'comercio', trim(coalesce(c, '')),
    'ref', 'av:' || md5(t || to_char(now(), 'YYYYMMDDHH24MI'))));
end $$;
grant execute on function public.registrar_aviso(jsonb) to anon, authenticated;
