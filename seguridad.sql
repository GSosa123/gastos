-- Seguridad: topes de tamaño y límite de ritmo. Pegar en Supabase → SQL Editor → Run.
alter table public.movimientos drop constraint if exists mov_tope;
alter table public.movimientos add constraint mov_tope check (monto < 1000000000 and length(comercio) <= 120 and length(tarjeta) <= 60 and length(coalesce(categoria,'')) <= 60 and length(coalesce(ref,'')) <= 160) not valid;
alter table public.reglas drop constraint if exists reglas_tope;
alter table public.reglas add constraint reglas_tope check (length(patron) <= 120 and length(categoria) <= 60) not valid;

-- registrar(): rechaza montos absurdos y más de 300 registros por hora por usuario (evita inundación con el token).
do $$
declare src text;
begin
  select pg_get_functiondef('public.registrar(jsonb)'::regprocedure) into src;
  if position('limite' in src) = 0 then
    src := replace(src, 'if m is null or m <= 0 then return ''monto inválido''; end if;',
      'if m is null or m <= 0 or m >= 1000000000 then return ''monto inválido''; end if;' || chr(10) ||
      '  if (select count(*) from public.movimientos where user_id = u and creado > now() - interval ''1 hour'') >= 300 then return ''limite''; end if;');
    execute src;
  end if;
end $$;
select position('limite' in pg_get_functiondef('public.registrar(jsonb)'::regprocedure)) > 0 as listo;
