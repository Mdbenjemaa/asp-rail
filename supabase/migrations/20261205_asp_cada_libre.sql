-- Fiches CADA sans équipe importée : l'ASP choisit les annonceurs parmi les agents de son entreprise, et un annonceur
-- sans code d'accès signe sur le téléphone de l'ASP (comme sur le papier). Avec une équipe, rien ne change.

alter table public.asp_fiches_cada add column if not exists sur_place boolean not null default false;
alter table public.asp_fiches_cada drop constraint if exists asp_fiches_cada_sur_place_signee;
-- Signée sur le téléphone de l'ASP : signée dès sa création.
alter table public.asp_fiches_cada add constraint asp_fiches_cada_sur_place_signee check (not sur_place or signe_le is not null);

create or replace function public.asp_cada_json(x public.asp_fiches_cada)
 returns jsonb
 language sql
 stable
 set search_path to ''
as $function$
  select jsonb_build_object(
    'id', x.id, 'numero', x.numero, 'equipe_id', x.equipe_id, 'membre_id', x.membre_id, 'date', x.date, 'heure', x.heure,
    'chantier', x.chantier, 'ligne_de', x.ligne_de, 'ligne_a', x.ligne_a, 'colonnes', x.colonnes,
    'asp_nom', x.asp_nom, 'asp_signature', x.asp_signature, 'annonceur_nom', x.annonceur_nom,
    'annonceur_signature', x.annonceur_signature, 'signe_le', x.signe_le, 'sur_place', x.sur_place, 'cree_le', x.cree_le);
$function$;

-- Les agents de mon entreprise à qui envoyer une fiche (moi exclu) : ceux du planning de ce jour d'abord.
create or replace function public.asp_cada_agents(p_code text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  moi public.asp_codes;
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_lundi date := v_jour - (extract(isodow from v_jour)::int - 1);
begin
  select * into moi from public.asp_codes where id = public.asp_code_valide(p_code);
  if moi.id is null or moi.entreprise_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  return jsonb_build_object('ok', true, 'agents', coalesce((
    select jsonb_agg(x order by (x->>'planning') is null, x->>'nom')
    from (
      select jsonb_build_object(
        'id', c.id,
        'nom', coalesce(p.nom, c.nom),
        'planning', (select string_agg(l, ' · ') from jsonb_array_elements_text(p.jours -> (extract(isodow from v_jour)::int - 1)) l)
      ) x
      from public.asp_codes c
      left join public.asp_planning_agents p on p.code_id = c.id and p.lundi = v_lundi and p.entreprise_id = moi.entreprise_id
      where c.entreprise_id = moi.entreprise_id and c.coupe_le is null and not coalesce(c.demo, false) and c.id <> moi.id
    ) t), '[]'::jsonb));
end;
$function$;

-- L'ASP remplit la fiche : une fiche numérotée par annonceur.
--  · p_equipe : son équipe d'annonce, ou null (pas d'équipe importée) ;
--  · p_membres : des membres de cette équipe qui ont un code (ils signent sur leur téléphone) ;
--  · p_agents : des agents de l'entreprise, par leur code (ils signent sur leur téléphone) ;
--  · p_sur_place : [{ nom, signature }] : annonceurs sans code, signés sur le téléphone de l'ASP.
create or replace function public.asp_cada_remplir(p_code text, p_equipe uuid, p_fiche jsonb, p_membres uuid[], p_agents uuid[], p_sur_place jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  moi public.asp_codes;
  eq record;
  nom_asp text;
  v_date date := (now() at time zone 'Europe/Paris')::date;
  v_lundi date;
  e public.asp_equipes;
  f public.asp_eq_fiches;
  col jsonb := p_fiche->'colonnes';
  ch text := btrim(coalesce(p_fiche->>'chantier', ''));
  sig text := p_fiche->>'asp_signature';
  h text := nullif(btrim(coalesce(p_fiche->>'heure', '')), '');
  de text := nullif(left(btrim(coalesce(p_fiche->>'ligne_de', '')), 120), '');
  a text := nullif(left(btrim(coalesce(p_fiche->>'ligne_a', '')), 120), '');
  membres uuid[] := coalesce(p_membres, '{}');
  agents uuid[] := coalesce(p_agents, '{}');
  sp jsonb := coalesce(p_sur_place, '[]'::jsonb);
  codes uuid[];
  m record;
  s jsonb;
  n integer;
  sortie jsonb := '[]'::jsonb;
begin
  select * into moi from public.asp_codes where id = public.asp_code_valide(p_code);
  if moi.id is null or moi.entreprise_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if coalesce(moi.demo, false) then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  nom_asp := moi.nom;
  if p_equipe is not null then
    select * into eq from public.asp_equipe_asp(p_code, p_equipe);
    if eq.code_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
    nom_asp := eq.nom;
    select * into e from public.asp_equipes where id = p_equipe;
    select * into f from public.asp_eq_fiches where id = e.fiche_id;
    v_date := e.date;
    if ch = '' then ch := coalesce(f.chantier, ''); end if;
  elsif cardinality(membres) > 0 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  v_lundi := v_date - (extract(isodow from v_date)::int - 1);

  if jsonb_typeof(col) is distinct from 'array' or jsonb_typeof(sp) <> 'array' then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  if ch = '' or char_length(ch) > 120
     or jsonb_array_length(col) not between 1 and 3
     or exists (select 1 from jsonb_array_elements(col) c where not public.asp_cada_colonne_ok(c))
     or sig is null or sig not like 'data:image/png;base64,%' or octet_length(sig) > 80000
     or (h is not null and h !~ '^[0-2][0-9]:[0-5][0-9]$')
     or char_length(coalesce(p_fiche->>'ligne_de', '')) > 120 or char_length(coalesce(p_fiche->>'ligne_a', '')) > 120
     or cardinality(membres) + cardinality(agents) + jsonb_array_length(sp) not between 1 and 30 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  -- Signés sur place : un nom et une signature chacun.
  if exists (select 1 from jsonb_array_elements(sp) x
             where jsonb_typeof(x) <> 'object' or char_length(btrim(coalesce(x->>'nom', ''))) not between 1 and 120
                or coalesce(x->>'signature', '') not like 'data:image/png;base64,%' or octet_length(x->>'signature') > 80000) then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  -- Membres : de cette équipe, présents, avec un code, pas l'ASP.
  if exists (select 1 from unnest(membres) x(id)
             where not exists (select 1 from public.asp_equipe_membres mm
                               where mm.id = x.id and mm.equipe_id = p_equipe and mm.retire_le is null
                                 and mm.code_id is not null and mm.code_id <> moi.id)) then
    return jsonb_build_object('ok', false, 'raison', 'destinataire');
  end if;
  -- Agents : de l'entreprise, code en cours, pas l'ASP.
  if exists (select 1 from unnest(agents) x(id)
             where not exists (select 1 from public.asp_codes c
                               where c.id = x.id and c.entreprise_id = moi.entreprise_id and c.coupe_le is null
                                 and not coalesce(c.demo, false) and c.id <> moi.id)) then
    return jsonb_build_object('ok', false, 'raison', 'destinataire');
  end if;
  -- Chacun une seule fois.
  codes := array(select mm.code_id from public.asp_equipe_membres mm where mm.id = any(membres)) || agents;
  if (select count(distinct x) from unnest(codes) x) <> cardinality(codes) or (select count(distinct x) from unnest(membres) x) <> cardinality(membres) then
    return jsonb_build_object('ok', false, 'raison', 'double');
  end if;

  -- Numéros à la suite dans l'entreprise (un envoi à la fois).
  perform pg_advisory_xact_lock(hashtext('asp_fiches_cada:' || moi.entreprise_id::text));
  select coalesce(max(numero), 0) into n from public.asp_fiches_cada where entreprise_id = moi.entreprise_id;
  h := coalesce(h, to_char(now() at time zone 'Europe/Paris', 'HH24:MI'));
  for m in
    select mm.id as membre, mm.code_id as code, mm.nom, x.o from public.asp_equipe_membres mm join unnest(membres) with ordinality x(id, o) on x.id = mm.id
    union all
    select (select mm.id from public.asp_equipe_membres mm where mm.equipe_id = p_equipe and mm.code_id = c.id and mm.retire_le is null limit 1),
           c.id,
           coalesce((select mm.nom from public.asp_equipe_membres mm where mm.equipe_id = p_equipe and mm.code_id = c.id and mm.retire_le is null limit 1),
                    (select pa.nom from public.asp_planning_agents pa where pa.code_id = c.id and pa.entreprise_id = moi.entreprise_id and pa.lundi = v_lundi limit 1),
                    c.nom),
           1000 + x.o
      from public.asp_codes c join unnest(agents) with ordinality x(id, o) on x.id = c.id
    order by 4
  loop
    n := n + 1;
    insert into public.asp_fiches_cada (entreprise_id, numero, equipe_id, membre_id, date, heure, chantier, ligne_de, ligne_a, colonnes,
                                        asp_code_id, asp_nom, asp_signature, annonceur_code_id, annonceur_nom)
      values (moi.entreprise_id, n, p_equipe, m.membre, v_date, h, ch, de, a, col, moi.id, nom_asp, sig, m.code, left(m.nom, 120));
    sortie := sortie || jsonb_build_object('numero', n, 'annonceur', m.nom, 'sur_place', false);
  end loop;
  for s in select x from jsonb_array_elements(sp) x loop
    n := n + 1;
    insert into public.asp_fiches_cada (entreprise_id, numero, equipe_id, date, heure, chantier, ligne_de, ligne_a, colonnes,
                                        asp_code_id, asp_nom, asp_signature, annonceur_nom, annonceur_signature, signe_le, sur_place)
      values (moi.entreprise_id, n, p_equipe, v_date, h, ch, de, a, col, moi.id, nom_asp, sig, btrim(s->>'nom'), s->>'signature', now(), true);
    sortie := sortie || jsonb_build_object('numero', n, 'annonceur', btrim(s->>'nom'), 'sur_place', true);
  end loop;
  return jsonb_build_object('ok', true, 'fiches', sortie);
end;
$function$;

revoke all on function public.asp_cada_json(public.asp_fiches_cada) from public, anon, authenticated;
revoke all on function public.asp_cada_agents(text) from public;
revoke all on function public.asp_cada_remplir(text, uuid, jsonb, uuid[], uuid[], jsonb) from public;
grant execute on function public.asp_cada_agents(text) to anon, authenticated;
grant execute on function public.asp_cada_remplir(text, uuid, jsonb, uuid[], uuid[], jsonb) to anon, authenticated;
