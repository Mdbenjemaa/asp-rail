-- Sauvegarde des missions en cours : une copie de chaque chantier ou mission pas encore clôturé, liée au code
-- d'accès, pour ne rien perdre si le téléphone casse. Retirée à la clôture (ou à la suppression de la mission),
-- et avec le code s'il est supprimé. Lisible seulement avec le code, par les fonctions ci-dessous.
create table if not exists public.asp_sauvegardes (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  appareil text not null default '',
  type text not null check (type in ('asp', 'pn', 'lam', 'chaine')),
  ref text not null check (char_length(ref) between 1 and 60),
  titre text not null default '',
  donnees jsonb not null,
  maj timestamptz not null default now(),
  unique (code_id, type, ref)
);
alter table public.asp_sauvegardes enable row level security;
revoke all on public.asp_sauvegardes from anon, authenticated;

create or replace function public.asp_sauvegarder(p_code text, p_appareil text, p_type text, p_ref text, p_titre text, p_donnees jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  est_demo boolean;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select demo into est_demo from public.asp_codes where id = cid;
  if est_demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  if p_type not in ('asp', 'pn', 'lam', 'chaine') or char_length(coalesce(p_ref, '')) not between 1 and 60
     or jsonb_typeof(p_donnees) is distinct from 'object' or pg_column_size(p_donnees) > 400000 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  if not exists (select 1 from public.asp_sauvegardes where code_id = cid and type = p_type and ref = p_ref)
     and (select count(*) from public.asp_sauvegardes where code_id = cid) >= 30 then
    return jsonb_build_object('ok', false, 'raison', 'plein');
  end if;
  insert into public.asp_sauvegardes (code_id, appareil, type, ref, titre, donnees, maj)
    values (cid, left(public.asp_appareil_net(p_appareil), 40), p_type, p_ref, left(coalesce(p_titre, ''), 120), p_donnees, now())
    on conflict (code_id, type, ref) do update
      set appareil = excluded.appareil, titre = excluded.titre, donnees = excluded.donnees, maj = now();
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.asp_retirer_sauvegarde(p_code text, p_type text, p_ref text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  delete from public.asp_sauvegardes where code_id = cid and type = p_type and ref = p_ref;
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.asp_mes_sauvegardes(p_code text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  return jsonb_build_object('ok', true, 'sauvegardes', coalesce((
    select jsonb_agg(jsonb_build_object('type', s.type, 'ref', s.ref, 'titre', s.titre, 'appareil', s.appareil, 'maj', s.maj, 'donnees', s.donnees) order by s.maj desc)
    from public.asp_sauvegardes s where s.code_id = cid), '[]'::jsonb));
end;
$function$;

revoke all on function public.asp_sauvegarder(text, text, text, text, text, jsonb) from public;
revoke all on function public.asp_retirer_sauvegarde(text, text, text) from public;
revoke all on function public.asp_mes_sauvegardes(text) from public;
grant execute on function public.asp_sauvegarder(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.asp_retirer_sauvegarde(text, text, text) to anon, authenticated;
grant execute on function public.asp_mes_sauvegardes(text) to anon, authenticated;
