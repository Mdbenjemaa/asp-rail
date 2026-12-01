-- Matériel remis aux agents : véhicules (immatriculation…) et équipements (numéro…), attribués par l'administrateur
-- de l'entreprise, confirmés par l'agent (signature) à la remise et au retour, avec échéance de contrôle ou de
-- péremption. Ce que l'agent a signé ne peut plus être modifié ; seules ses fonctions écrivent ses confirmations.
create table if not exists public.asp_materiel (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  genre text not null default 'equipement' check (genre in ('equipement', 'vehicule')),
  nom text not null check (char_length(nom) between 1 and 80),
  numero text not null default '' check (char_length(numero) <= 60),
  metier text not null default 'tous' check (metier in ('tous', 'asp', 'chaine', 'pn', 'lam')),
  modele text not null default '' check (char_length(modele) <= 80),
  km_remise integer check (km_remise between 0 and 9999999),
  carte_carburant text not null default '' check (char_length(carte_carburant) <= 40),
  etat_remise text not null default 'bon' check (etat_remise in ('neuf', 'bon', 'abime')),
  remis_le date not null default current_date,
  retour_prevu date,
  echeance date,
  echeance_quoi text not null default '' check (char_length(echeance_quoi) <= 40),
  note text not null default '' check (char_length(note) <= 300),
  remise_par text not null default '' check (char_length(remise_par) <= 60),
  remise_sign_admin text,
  recu_le timestamptz,
  remise_sign_agent text,
  rendu_le date,
  etat_retour text check (etat_retour in ('bon', 'abime', 'perdu')),
  km_retour integer check (km_retour between 0 and 9999999),
  retour_par text not null default '' check (char_length(retour_par) <= 60),
  retour_sign_admin text,
  retour_confirme_le timestamptz,
  retour_sign_agent text,
  cree_le timestamptz not null default now(),
  maj timestamptz not null default now(),
  constraint asp_materiel_signatures check (
    coalesce(octet_length(remise_sign_admin), 0) <= 80000 and coalesce(octet_length(remise_sign_agent), 0) <= 80000
    and coalesce(octet_length(retour_sign_admin), 0) <= 80000 and coalesce(octet_length(retour_sign_agent), 0) <= 80000)
);
create index if not exists asp_materiel_entreprise on public.asp_materiel (entreprise_id);
create index if not exists asp_materiel_code on public.asp_materiel (code_id);
alter table public.asp_materiel enable row level security;
revoke all on public.asp_materiel from anon;
grant select, insert, update, delete on public.asp_materiel to authenticated;

create or replace function public.asp_materiel_garde()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  rpc boolean := coalesce(current_setting('asp.materiel_rpc', true), '') = '1';
begin
  new.maj := now();
  if tg_op = 'INSERT' and not rpc then
    new.recu_le := null; new.remise_sign_agent := null; new.retour_confirme_le := null; new.retour_sign_agent := null;
  end if;
  if tg_op = 'UPDATE' and not rpc then
    new.recu_le := old.recu_le; new.remise_sign_agent := old.remise_sign_agent;
    new.retour_confirme_le := old.retour_confirme_le; new.retour_sign_agent := old.retour_sign_agent;
    if old.recu_le is not null and
       (new.code_id, new.nom, new.numero, new.genre, new.etat_remise, new.remis_le, new.modele, new.km_remise, new.carte_carburant, new.remise_par, new.remise_sign_admin)
       is distinct from
       (old.code_id, old.nom, old.numero, old.genre, old.etat_remise, old.remis_le, old.modele, old.km_remise, old.carte_carburant, old.remise_par, old.remise_sign_admin) then
      raise exception 'deja_signe';
    end if;
    if old.retour_confirme_le is not null and
       (new.rendu_le, new.etat_retour, new.km_retour, new.retour_par, new.retour_sign_admin)
       is distinct from (old.rendu_le, old.etat_retour, old.km_retour, old.retour_par, old.retour_sign_admin) then
      raise exception 'deja_signe';
    end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists asp_materiel_garde on public.asp_materiel;
create trigger asp_materiel_garde before insert or update on public.asp_materiel for each row execute function public.asp_materiel_garde();

drop policy if exists asp_materiel_lire on public.asp_materiel;
drop policy if exists asp_materiel_creer on public.asp_materiel;
drop policy if exists asp_materiel_modifier on public.asp_materiel;
drop policy if exists asp_materiel_supprimer on public.asp_materiel;
create policy asp_materiel_lire on public.asp_materiel for select to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_materiel_creer on public.asp_materiel for insert to authenticated
  with check ((select public.asp_peut_gerer(entreprise_id)) and exists (select 1 from public.asp_codes c where c.id = code_id and c.entreprise_id = asp_materiel.entreprise_id));
create policy asp_materiel_modifier on public.asp_materiel for update to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)))
  with check ((select public.asp_peut_gerer(entreprise_id)) and exists (select 1 from public.asp_codes c where c.id = code_id and c.entreprise_id = asp_materiel.entreprise_id));
create policy asp_materiel_supprimer on public.asp_materiel for delete to authenticated using ((select public.asp_peut_gerer(entreprise_id)));

-- L'agent, avec son code : son matériel (en cours, et rendu depuis moins de 60 jours).
create or replace function public.asp_mon_materiel(p_code text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  return jsonb_build_object('ok', true, 'materiel', coalesce((
    select jsonb_agg(to_jsonb(m) - 'entreprise_id' - 'code_id' order by m.remis_le desc, m.cree_le desc)
    from public.asp_materiel m
    where m.code_id = cid and (m.rendu_le is null or m.retour_confirme_le is null or m.rendu_le > current_date - 60)), '[]'::jsonb));
end;
$function$;

-- L'agent confirme, en signant, qu'il a reçu ou rendu un matériel.
create or replace function public.asp_confirmer_materiel(p_code text, p_id uuid, p_etape text, p_signature text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  m public.asp_materiel;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if (select demo from public.asp_codes where id = cid) then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  if p_signature is null or octet_length(p_signature) > 80000 or p_signature not like 'data:image/png;base64,%' then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  perform set_config('asp.materiel_rpc', '1', true);
  if p_etape = 'remise' then
    update public.asp_materiel set recu_le = now(), remise_sign_agent = p_signature
      where id = p_id and code_id = cid and recu_le is null returning * into m;
  elsif p_etape = 'retour' then
    update public.asp_materiel set retour_confirme_le = now(), retour_sign_agent = p_signature
      where id = p_id and code_id = cid and rendu_le is not null and retour_confirme_le is null returning * into m;
  else
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  perform set_config('asp.materiel_rpc', '', true);
  if m.id is null then return jsonb_build_object('ok', false, 'raison', 'deja'); end if;
  return jsonb_build_object('ok', true, 'materiel', to_jsonb(m) - 'entreprise_id' - 'code_id');
end;
$function$;

revoke all on function public.asp_mon_materiel(text) from public;
revoke all on function public.asp_confirmer_materiel(text, uuid, text, text) from public;
grant execute on function public.asp_mon_materiel(text) to anon, authenticated;
grant execute on function public.asp_confirmer_materiel(text, uuid, text, text) to anon, authenticated;
