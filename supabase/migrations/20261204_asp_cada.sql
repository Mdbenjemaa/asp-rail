-- Fiches CADA : remplies par l'ASP d'après le calcul de son chantier, une par annonceur de son équipe d'annonce,
-- signées par l'annonceur sur son propre téléphone, visibles par l'admin de l'entreprise.
-- Chaque fiche porte un numéro, à la suite dans l'entreprise. Une fois signée, elle ne change plus.

create table if not exists public.asp_fiches_cada (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  numero integer not null check (numero > 0),
  equipe_id uuid references public.asp_equipes(id) on delete set null,
  membre_id uuid references public.asp_equipe_membres(id) on delete set null,
  date date not null,
  heure text check (heure is null or heure ~ '^[0-2][0-9]:[0-5][0-9]$'),
  chantier text not null check (char_length(chantier) between 1 and 120),
  ligne_de text check (ligne_de is null or char_length(ligne_de) <= 120),
  ligne_a text check (ligne_a is null or char_length(ligne_a) <= 120),
  -- 1 à 3 colonnes : { cote_sens, voies, degagement, marge, delai, vitesse, distance }
  colonnes jsonb not null check (jsonb_typeof(colonnes) = 'array' and jsonb_array_length(colonnes) between 1 and 3),
  asp_code_id uuid references public.asp_codes(id) on delete set null,
  asp_nom text not null check (char_length(asp_nom) between 1 and 120),
  asp_signature text not null check (asp_signature like 'data:image/png;base64,%' and octet_length(asp_signature) <= 80000),
  annonceur_code_id uuid references public.asp_codes(id) on delete set null,
  annonceur_nom text not null check (char_length(annonceur_nom) between 1 and 120),
  annonceur_signature text check (annonceur_signature is null or (annonceur_signature like 'data:image/png;base64,%' and octet_length(annonceur_signature) <= 80000)),
  signe_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (entreprise_id, numero),
  check ((annonceur_signature is null) = (signe_le is null))
);
create index if not exists asp_fiches_cada_annonceur on public.asp_fiches_cada (annonceur_code_id, signe_le);
create index if not exists asp_fiches_cada_asp on public.asp_fiches_cada (asp_code_id, date);
create index if not exists asp_fiches_cada_entreprise on public.asp_fiches_cada (entreprise_id, date);
create index if not exists asp_fiches_cada_equipe on public.asp_fiches_cada (equipe_id);

alter table public.asp_fiches_cada enable row level security;
revoke all on public.asp_fiches_cada from anon;
grant select, delete on public.asp_fiches_cada to authenticated;
drop policy if exists asp_fiches_cada_admin_lire on public.asp_fiches_cada;
create policy asp_fiches_cada_admin_lire on public.asp_fiches_cada for select to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)));
drop policy if exists asp_fiches_cada_admin_effacer on public.asp_fiches_cada;
create policy asp_fiches_cada_admin_effacer on public.asp_fiches_cada for delete to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)));

-- Une colonne de fiche bien formée, et une distance qui n'est jamais plus courte que le calcul (vitesse ÷ 3,6 × délai).
create or replace function public.asp_cada_colonne_ok(c jsonb)
 returns boolean
 language sql
 immutable
 set search_path to ''
as $function$
  select jsonb_typeof(c) = 'object'
    and char_length(coalesce(c->>'cote_sens', '')) <= 60
    and char_length(coalesce(c->>'voies', '')) <= 60
    and coalesce(c->>'degagement', '') ~ '^[0-9]{1,3}$' and (c->>'degagement')::int <= 600
    and coalesce(c->>'marge', '') ~ '^[0-9]{1,3}$' and (c->>'marge')::int <= 600
    and coalesce(c->>'delai', '') ~ '^[0-9]{1,3}$' and (c->>'delai')::int between 1 and 900
    and coalesce(c->>'vitesse', '') ~ '^[0-9]{1,3}$' and (c->>'vitesse')::int between 1 and 400
    and coalesce(c->>'distance', '') ~ '^[0-9]{1,5}$'
    and (c->>'distance')::numeric >= (c->>'vitesse')::numeric * (c->>'delai')::numeric / 3.6 - 0.5;
$function$;

-- L'ASP envoie la fiche aux annonceurs de son équipe : une fiche numérotée par annonceur.
create or replace function public.asp_cada_envoyer(p_code text, p_equipe uuid, p_fiche jsonb, p_membres uuid[])
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  moi record;
  e public.asp_equipes;
  f public.asp_eq_fiches;
  m public.asp_equipe_membres;
  col jsonb := p_fiche->'colonnes';
  ch text := btrim(coalesce(p_fiche->>'chantier', ''));
  sig text := p_fiche->>'asp_signature';
  h text := nullif(btrim(coalesce(p_fiche->>'heure', '')), '');
  n integer;
  sortie jsonb := '[]'::jsonb;
begin
  select * into moi from public.asp_equipe_asp(p_code, p_equipe);
  if moi.code_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if moi.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  select * into e from public.asp_equipes where id = p_equipe;
  select * into f from public.asp_eq_fiches where id = e.fiche_id;
  if ch = '' then ch := coalesce(f.chantier, ''); end if;
  if ch = '' or char_length(ch) > 120
     or jsonb_typeof(col) <> 'array' or jsonb_array_length(col) not between 1 and 3
     or exists (select 1 from jsonb_array_elements(col) c where not public.asp_cada_colonne_ok(c))
     or sig is null or sig not like 'data:image/png;base64,%' or octet_length(sig) > 80000
     or (h is not null and h !~ '^[0-2][0-9]:[0-5][0-9]$')
     or char_length(coalesce(p_fiche->>'ligne_de', '')) > 120 or char_length(coalesce(p_fiche->>'ligne_a', '')) > 120
     or p_membres is null or cardinality(p_membres) not between 1 and 30 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  -- Chaque destinataire : un membre de cette équipe, avec un code d'accès, pas l'ASP lui-même.
  if exists (select 1 from unnest(p_membres) x(id)
             where not exists (select 1 from public.asp_equipe_membres mm
                               where mm.id = x.id and mm.equipe_id = p_equipe and mm.retire_le is null
                                 and mm.code_id is not null and mm.code_id <> moi.code_id)) then
    return jsonb_build_object('ok', false, 'raison', 'destinataire');
  end if;
  -- Numéros à la suite dans l'entreprise (un envoi à la fois).
  perform pg_advisory_xact_lock(hashtext('asp_fiches_cada:' || moi.entreprise_id::text));
  select coalesce(max(numero), 0) into n from public.asp_fiches_cada where entreprise_id = moi.entreprise_id;
  for m in select mm.* from public.asp_equipe_membres mm join unnest(p_membres) with ordinality x(id, o) on x.id = mm.id order by x.o loop
    n := n + 1;
    insert into public.asp_fiches_cada (entreprise_id, numero, equipe_id, membre_id, date, heure, chantier, ligne_de, ligne_a, colonnes,
                                        asp_code_id, asp_nom, asp_signature, annonceur_code_id, annonceur_nom)
      values (moi.entreprise_id, n, e.id, m.id, e.date, coalesce(h, to_char(now() at time zone 'Europe/Paris', 'HH24:MI')), ch,
              nullif(left(btrim(coalesce(p_fiche->>'ligne_de', '')), 120), ''), nullif(left(btrim(coalesce(p_fiche->>'ligne_a', '')), 120), ''),
              col, moi.code_id, moi.nom, sig, m.code_id, m.nom);
    sortie := sortie || jsonb_build_object('numero', n, 'annonceur', m.nom);
  end loop;
  return jsonb_build_object('ok', true, 'fiches', sortie);
end;
$function$;

-- Ce que la fiche montre à ses deux signataires.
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
    'annonceur_signature', x.annonceur_signature, 'signe_le', x.signe_le, 'cree_le', x.cree_le);
$function$;

-- Les fiches de l'agent sur la période : celles qu'il a envoyées (ASP) et celles qu'il a reçues (annonceur).
create or replace function public.asp_cada_mes_fiches(p_code text, p_du date, p_au date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if p_du is null or p_au is null or p_au < p_du or p_au - p_du > 31 then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  return jsonb_build_object('ok', true,
    'envoyees', coalesce((select jsonb_agg(public.asp_cada_json(x) order by x.date desc, x.numero desc)
                          from public.asp_fiches_cada x where x.asp_code_id = cid and x.date between p_du and p_au), '[]'::jsonb),
    'recues', coalesce((select jsonb_agg(public.asp_cada_json(x) order by x.signe_le is not null, x.cree_le desc)
                        from public.asp_fiches_cada x
                        where x.annonceur_code_id = cid and (x.date between p_du and p_au or (x.signe_le is null and x.cree_le > now() - interval '3 days'))),
                       '[]'::jsonb));
end;
$function$;

-- L'annonceur signe sa fiche, sur son téléphone. Une seule fois.
create or replace function public.asp_cada_signer(p_code text, p_id uuid, p_signature text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  x public.asp_fiches_cada;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if exists (select 1 from public.asp_codes where id = cid and coalesce(demo, false)) then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' or octet_length(p_signature) > 80000 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  update public.asp_fiches_cada set annonceur_signature = p_signature, signe_le = now()
    where id = p_id and annonceur_code_id = cid and signe_le is null returning * into x;
  if x.id is null then
    if exists (select 1 from public.asp_fiches_cada where id = p_id and annonceur_code_id = cid) then
      return jsonb_build_object('ok', false, 'raison', 'deja');
    end if;
    return jsonb_build_object('ok', false, 'raison', 'acces');
  end if;
  return jsonb_build_object('ok', true, 'fiche', public.asp_cada_json(x));
end;
$function$;

revoke all on function public.asp_cada_colonne_ok(jsonb) from public, anon, authenticated;
revoke all on function public.asp_cada_json(public.asp_fiches_cada) from public, anon, authenticated;
revoke all on function public.asp_cada_envoyer(text, uuid, jsonb, uuid[]) from public;
revoke all on function public.asp_cada_mes_fiches(text, date, date) from public;
revoke all on function public.asp_cada_signer(text, uuid, text) from public;
grant execute on function public.asp_cada_envoyer(text, uuid, jsonb, uuid[]) to anon, authenticated;
grant execute on function public.asp_cada_mes_fiches(text, date, date) to anon, authenticated;
grant execute on function public.asp_cada_signer(text, uuid, text) to anon, authenticated;
