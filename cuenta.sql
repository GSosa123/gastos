-- Permite que cada usuario elimine su propia cuenta y todos sus datos.
create or replace function public.borrar_mi_cuenta() returns void
language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.borrar_mi_cuenta() from public, anon;
grant execute on function public.borrar_mi_cuenta() to authenticated;
