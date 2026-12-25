-- Fiche de chantier : les formations nécessaires et les documents du chantier au même endroit. Les responsables du
-- chantier (et l'admin) la mettent à jour ; tous les agents de l'entreprise la consultent, sauf si l'admin la réserve
-- aux agents inscrits. Lire « J'ai lu » et signer restent l'affaire des agents inscrits. Rien ne change pour les dossiers
-- personnels (habilitations, accès aux emprises) : ils restent privés.

-- Qui consulte la fiche : « tous » les agents de l'entreprise, ou les « inscrits » seulement.
alter table public.asp_doc_chantiers add column if not exists consultation text not null default 'tous'
  check (consultation in ('tous', 'inscrits'));

-- Photos du chantier, en haut de sa fiche : une catégorie de plus (des images seulement, rien à signer).
do $$
declare k text;
begin
  for k in select conname from pg_constraint
           where conrelid = 'public.asp_documents'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%ppsps%' loop
    execute format('alter table public.asp_documents drop constraint %I', k);
  end loop;
end $$;
alter table public.asp_documents
  add constraint asp_documents_categorie_check
    check (categorie in ('isf', 'csf', 'ppsps', 'pdp', 'acces', 'plan', 'photo', 'habilitation', 'emprise', 'autre')),
  add constraint asp_documents_categorie_chantier_check
    check (chantier_id is null or categorie in ('isf', 'csf', 'ppsps', 'pdp', 'acces', 'plan', 'photo', 'autre'));
alter table public.asp_documents drop constraint if exists asp_documents_photo_check;
alter table public.asp_documents add constraint asp_documents_photo_check
  check (categorie <> 'photo' or (type <> 'application/pdf' and not a_signer));

create table if not exists public.asp_doc_formations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  chantier_id uuid not null references public.asp_doc_chantiers(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 120),
  -- Précision : qui est concerné, niveau, organisme…
  detail text check (detail is null or char_length(detail) <= 300),
  modifie_par text not null check (char_length(modifie_par) between 1 and 120),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);
create index if not exists asp_doc_formations_chantier on public.asp_doc_formations (chantier_id);
create index if not exists asp_doc_formations_entreprise on public.asp_doc_formations (entreprise_id);

alter table public.asp_doc_formations enable row level security;
revoke all on public.asp_doc_formations from anon;
grant select, insert, update, delete on public.asp_doc_formations to authenticated;
drop policy if exists asp_doc_formations_admin on public.asp_doc_formations;
create policy asp_doc_formations_admin on public.asp_doc_formations for all to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)))
  with check (
    (select public.asp_peut_gerer(entreprise_id))
    and exists (select 1 from public.asp_doc_chantiers c where c.id = chantier_id and c.entreprise_id = asp_doc_formations.entreprise_id)
  );

-- Ce code peut-il consulter la fiche de ce chantier (pas rangé) ? Inscrit, ou agent de l'entreprise quand la fiche est
-- ouverte à tous (pas un code de démonstration).
create or replace function public.asp_doc_consulte(p_chantier uuid, p_code uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.asp_doc_chantiers ch
    join public.asp_codes c on c.id = p_code and c.entreprise_id = ch.entreprise_id
    where ch.id = p_chantier and ch.range_le is null
      and ((ch.consultation = 'tous' and not c.demo)
           or exists (select 1 from public.asp_doc_membres m where m.chantier_id = ch.id and m.code_id = c.id)));
$function$;
revoke all on function public.asp_doc_consulte(uuid, uuid) from public, anon, authenticated;

-- Ce que l'agent voit : les fiches des chantiers en cours qu'il peut consulter (« inscrit » : c'est un de ses chantiers),
-- puis son dossier personnel. Le responsable voit en plus ses agents, qui a lu et signé, et ce qu'il leur a envoyé.
create or replace function public.asp_docs(p_code text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  c public.asp_codes;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into c from public.asp_codes where id = cid;
  return jsonb_build_object('ok', true,
    'chantiers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ch.id, 'nom', ch.nom, 'ligne', ch.ligne, 'lieu', ch.lieu, 'du', ch.du, 'au', ch.au, 'responsable', coalesce(m.responsable, false),
        'inscrit', m.code_id is not null,
        'responsables', coalesce((select jsonb_agg(a.nom order by a.nom)
                                  from public.asp_doc_membres mm join public.asp_codes a on a.id = mm.code_id
                                  where mm.chantier_id = ch.id and mm.responsable), '[]'::jsonb),
        'formations', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom, 'detail', f.detail) order by f.cree_le, f.nom)
                                from public.asp_doc_formations f where f.chantier_id = ch.id), '[]'::jsonb),
        'documents', coalesce((
          select jsonb_agg(public.asp_doc_json(d, cid)
              -- Un agent qui consulte sans être inscrit n'a rien à signer.
              || case when m.code_id is null then '{"a_signer": false}'::jsonb else '{}'::jsonb end
              || case when m.responsable then jsonb_build_object('suivi', coalesce((
              select jsonb_agg(jsonb_build_object('code_id', mm.code_id,
                'lu_le', (select l.lu_le from public.asp_doc_lectures l where l.document_id = d.id and l.code_id = mm.code_id),
                'signe_le', (select s.signe_le from public.asp_doc_signatures s where s.document_id = d.id and s.code_id = mm.code_id)))
              from public.asp_doc_membres mm where mm.chantier_id = ch.id), '[]'::jsonb)) else '{}'::jsonb end
            order by d.categorie, d.titre)
          from public.asp_documents d where d.chantier_id = ch.id and d.retire_le is null), '[]'::jsonb),
        'membres', case when m.responsable then coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom, 'responsable', mm.responsable,
            'documents', coalesce((select jsonb_agg(public.asp_doc_json(d, a.id) order by d.cree_le desc)
                                   from public.asp_documents d
                                   where d.code_id = a.id and d.par_code is not null and d.retire_le is null), '[]'::jsonb))
            order by mm.responsable desc, a.nom)
          from public.asp_doc_membres mm join public.asp_codes a on a.id = mm.code_id
          where mm.chantier_id = ch.id), '[]'::jsonb) else '[]'::jsonb end)
        order by ch.du desc nulls last, ch.nom)
      from public.asp_doc_chantiers ch
      left join public.asp_doc_membres m on m.chantier_id = ch.id and m.code_id = cid
      where ch.entreprise_id = c.entreprise_id and public.asp_doc_consulte(ch.id, cid)
        and (ch.au is null or ch.au >= (now() at time zone 'Europe/Paris')::date - 7)), '[]'::jsonb),
    'perso', coalesce((select jsonb_agg(public.asp_doc_json(d, cid) order by d.categorie, d.valide_au nulls last, d.titre)
                       from public.asp_documents d where d.code_id = cid and d.retire_le is null), '[]'::jsonb));
end;
$function$;

-- Le responsable ajoute une formation nécessaire (p_formation null) ou la corrige. 40 par chantier au plus.
create or replace function public.asp_doc_formation_poser(p_code text, p_chantier uuid, p_formation uuid, p_nom text, p_detail text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  c public.asp_codes;
  n text := btrim(coalesce(p_nom, ''));
  t text := nullif(btrim(coalesce(p_detail, '')), '');
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into c from public.asp_codes where id = cid;
  if c.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  if (public.asp_doc_membre(p_chantier, cid)).responsable is not true then
    return jsonb_build_object('ok', false, 'raison', 'responsable');
  end if;
  if char_length(n) not between 1 and 120 or char_length(t) > 300 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  if p_formation is null then
    if (select count(*) from public.asp_doc_formations f where f.chantier_id = p_chantier) >= 40 then
      return jsonb_build_object('ok', false, 'raison', 'trop');
    end if;
    insert into public.asp_doc_formations (entreprise_id, chantier_id, nom, detail, modifie_par)
    values (c.entreprise_id, p_chantier, n, t, left(c.nom, 120));
  else
    update public.asp_doc_formations set nom = n, detail = t, modifie_par = left(c.nom, 120), modifie_le = now()
    where id = p_formation and chantier_id = p_chantier;
    if not found then return jsonb_build_object('ok', false, 'raison', 'formation'); end if;
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;

-- Le responsable retire une formation de la fiche de son chantier.
create or replace function public.asp_doc_formation_retirer(p_code text, p_formation uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  delete from public.asp_doc_formations f
  where f.id = p_formation and (public.asp_doc_membre(f.chantier_id, cid)).responsable;
  if not found then return jsonb_build_object('ok', false, 'raison', 'formation'); end if;
  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.asp_doc_formation_poser(text, uuid, uuid, text, text), public.asp_doc_formation_retirer(text, uuid) from public;
grant execute on function public.asp_docs(text), public.asp_doc_formation_poser(text, uuid, uuid, text, text), public.asp_doc_formation_retirer(text, uuid)
  to anon, authenticated;

-- Pour la fonction serveur asp-documents : le fichier d'un document que ce code peut lire (fiche de chantier qu'il peut
-- consulter, son dossier, ou ce qu'un responsable a envoyé à un agent d'un chantier dont il est responsable).
create or replace function public.asp_svc_doc_lien(p_code text, p_doc uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  c public.asp_codes;
  d public.asp_documents;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into c from public.asp_codes where id = cid;
  select * into d from public.asp_documents x
  where x.id = p_doc and x.entreprise_id = c.entreprise_id and x.retire_le is null
    and (x.code_id = cid
         or (x.chantier_id is not null and public.asp_doc_consulte(x.chantier_id, cid))
         or (x.code_id is not null and x.par_code is not null and exists (
               select 1 from public.asp_doc_membres r join public.asp_doc_membres a on a.chantier_id = r.chantier_id
               where r.code_id = cid and r.responsable and a.code_id = x.code_id
                 and (public.asp_doc_membre(r.chantier_id, cid)).code_id is not null)));
  if d.id is null then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  return jsonb_build_object('ok', true, 'chemin', d.chemin, 'type', d.type, 'nom_fichier', d.nom_fichier);
end;
$function$;

revoke all on function public.asp_svc_doc_lien(text, uuid) from public, anon, authenticated;
grant execute on function public.asp_svc_doc_lien(text, uuid) to service_role;
