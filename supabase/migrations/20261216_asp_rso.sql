-- Métier RSO (représentant de la sécurité opérationnelle) : ses missions se sauvegardent, se clôturent (dossier PDF
-- envoyé à l'entreprise) et du matériel peut lui être attribué, comme pour les autres métiers.
alter table public.asp_sauvegardes drop constraint if exists asp_sauvegardes_type_check;
alter table public.asp_sauvegardes add constraint asp_sauvegardes_type_check check (type in ('asp', 'pn', 'lam', 'rso', 'chaine'));

alter table public.asp_archives drop constraint if exists asp_archives_type_check;
alter table public.asp_archives add constraint asp_archives_type_check check (type in ('asp', 'pn', 'lam', 'rso', 'chaine'));

alter table public.asp_materiel drop constraint if exists asp_materiel_metier_check;
alter table public.asp_materiel add constraint asp_materiel_metier_check check (metier in ('tous', 'asp', 'chaine', 'pn', 'lam', 'rso'));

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
  if p_type not in ('asp', 'pn', 'lam', 'rso', 'chaine') or char_length(coalesce(p_ref, '')) not between 1 and 60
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
