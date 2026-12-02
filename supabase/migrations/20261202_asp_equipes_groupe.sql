-- Équipes d'annonce : sous-groupe d'une équipe (« ANGES P95 » : colonne d'annonceurs sous l'équipe de l'ASP),
-- enregistré à l'import de la fiche et rendu à l'ASP.
alter table public.asp_equipe_membres
  add column if not exists groupe text check (groupe is null or char_length(groupe) <= 80);

create or replace function public.asp_mon_equipe(p_code text, p_du date, p_au date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if p_du is null or p_au is null or p_au < p_du or p_au - p_du > 14 then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  return jsonb_build_object('ok', true, 'equipes', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'date', e.date, 'nom', e.nom, 'rdv', e.rdv, 'pk', e.pk,
      'chantier', f.chantier, 'nuit', f.nuit, 'consignes', to_jsonb(e.consignes),
      'mon_role', moi.role,
      'membres', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'nom', m.nom, 'tel', m.tel, 'role', m.role, 'vl', m.vl, 'groupe', m.groupe, 'source', m.source,
          'ajoute_par', m.ajoute_par, 'moi', coalesce(m.code_id = cid, false), 'code', m.code_id is not null,
          'retire_le', m.retire_le, 'retire_motif', m.retire_motif, 'retire_commentaire', m.retire_commentaire, 'retire_par', m.retire_par)
          order by (m.role <> 'asp'), (m.role = 'dispatch') desc, m.ordre, m.cree_le), '[]'::jsonb)
        from public.asp_equipe_membres m where m.equipe_id = e.id))
      order by e.date, f.chantier, e.ordre)
    from public.asp_equipe_membres moi
    join public.asp_equipes e on e.id = moi.equipe_id
    join public.asp_eq_fiches f on f.id = e.fiche_id
    where moi.code_id = cid and moi.retire_le is null and e.date between p_du and p_au), '[]'::jsonb));
end;
$function$;

create or replace function public.asp_importer_fiche(p_entreprise uuid, p_fiche jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  d date := (p_fiche->>'date')::date;
  ch text := btrim(coalesce(p_fiche->>'chantier', ''));
  fid uuid;
  eid uuid;
  eq jsonb;
  mb jsonb;
  i int := 0;
  j int;
  doubles text[];
begin
  if not public.asp_peut_gerer(p_entreprise) then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if d is null or ch = '' or jsonb_typeof(p_fiche->'equipes') <> 'array' then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  -- Codes d'une autre entreprise : refusés.
  if exists (select 1 from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
             where nullif(x->>'code_id', '') is not null
               and not exists (select 1 from public.asp_codes c where c.id = (x->>'code_id')::uuid and c.entreprise_id = p_entreprise)) then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  -- Un agent deux fois sur la fiche.
  select array_agg(distinct n) into doubles from (
    select x->>'nom' n, x->>'code_id' c from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
    where nullif(x->>'code_id', '') is not null) t
    where c in (select x->>'code_id' from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
                where nullif(x->>'code_id', '') is not null group by 1 having count(*) > 1);
  if doubles is not null then return jsonb_build_object('ok', false, 'raison', 'double', 'noms', to_jsonb(doubles)); end if;
  -- Déjà dans une équipe d'un autre chantier ce jour-là.
  select array_agg(distinct m.nom) into doubles
    from public.asp_equipe_membres m join public.asp_equipes e on e.id = m.equipe_id join public.asp_eq_fiches f on f.id = e.fiche_id
    where m.entreprise_id = p_entreprise and m.date = d and m.retire_le is null and f.chantier <> ch
      and m.code_id in (select (x->>'code_id')::uuid from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
                        where nullif(x->>'code_id', '') is not null);
  if doubles is not null then return jsonb_build_object('ok', false, 'raison', 'ailleurs', 'noms', to_jsonb(doubles)); end if;

  delete from public.asp_eq_fiches where entreprise_id = p_entreprise and date = d and chantier = ch;
  insert into public.asp_eq_fiches (entreprise_id, date, nuit, chantier, consignes, fichier, importe_par)
    values (p_entreprise, d, coalesce((p_fiche->>'nuit')::boolean, true), ch,
            coalesce((select array_agg(c) from jsonb_array_elements_text(coalesce(p_fiche->'consignes', '[]'::jsonb)) c), '{}'),
            left(p_fiche->>'fichier', 200), (select email from auth.users where id = auth.uid()))
    returning id into fid;
  for eq in select * from jsonb_array_elements(p_fiche->'equipes') loop
    i := i + 1;
    insert into public.asp_equipes (fiche_id, entreprise_id, date, nom, rdv, pk, ordre, consignes)
      values (fid, p_entreprise, d, left(coalesce(nullif(btrim(eq->>'nom'), ''), 'Équipe ' || i), 120), left(eq->>'rdv', 60), left(eq->>'pk', 60), i,
              coalesce((select array_agg(left(c, 200)) from jsonb_array_elements_text(coalesce(eq->'consignes', '[]'::jsonb)) c), '{}'))
      returning id into eid;
    j := 0;
    for mb in select * from jsonb_array_elements(eq->'membres') loop
      j := j + 1;
      insert into public.asp_equipe_membres (equipe_id, entreprise_id, date, code_id, nom, nom_fiche, tel, role, vl, groupe, ordre)
        values (eid, p_entreprise, d, nullif(mb->>'code_id', '')::uuid, left(mb->>'nom', 120), left(mb->>'nom_fiche', 120),
                left(nullif(mb->>'tel', ''), 30), mb->>'role', coalesce((mb->>'vl')::boolean, false),
                left(nullif(mb->>'groupe', ''), 80), j);
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'id', fid);
end;
$function$;
