-- Documents : un « sac à documents » par chantier (ISF, CSF, PPSPS, plan de prévention, livret des accès…), rempli
-- par l'admin et ouvert par tous les agents de l'entreprise, qui confirment leur lecture (« J'ai lu ») ; et le dossier
-- personnel de chaque agent (habilitations, autorisation d'accès aux emprises), rempli par l'agent ou l'admin et vu
-- par eux seuls. Les fichiers sont dans un espace de stockage privé : l'admin y lit et dépose directement (ses droits) ;
-- l'agent passe par la fonction serveur asp-documents, qui vérifie son code d'accès.

create table if not exists public.asp_doc_chantiers (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 120),
  ligne text check (ligne is null or char_length(ligne) <= 40),
  lieu text check (lieu is null or char_length(lieu) <= 120),
  du date,
  au date,
  cree_le timestamptz not null default now(),
  cree_par text check (cree_par is null or char_length(cree_par) <= 120),
  -- Chantier rangé : plus montré aux agents (ses documents restent pour l'admin).
  range_le timestamptz,
  check (du is null or au is null or au >= du)
);
create index if not exists asp_doc_chantiers_entreprise on public.asp_doc_chantiers (entreprise_id, range_le);

create table if not exists public.asp_documents (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  -- Soit le sac d'un chantier, soit le dossier personnel d'un agent (son code d'accès).
  chantier_id uuid references public.asp_doc_chantiers(id) on delete cascade,
  code_id uuid references public.asp_codes(id) on delete cascade,
  categorie text not null check (categorie in ('isf', 'csf', 'ppsps', 'pdp', 'acces', 'plan', 'habilitation', 'emprise', 'autre')),
  titre text not null check (char_length(titre) between 1 and 160),
  reference text check (reference is null or char_length(reference) <= 80),
  valide_du date,
  valide_au date,
  chemin text not null unique check (char_length(chemin) <= 300),
  nom_fichier text not null check (char_length(nom_fichier) between 1 and 160),
  type text not null check (type in ('application/pdf', 'image/jpeg', 'image/png')),
  taille integer not null check (taille between 1 and 20971520),
  -- Nouvelle version d'un document : l'ancienne est retirée et garde le lien.
  remplace_id uuid references public.asp_documents(id) on delete set null,
  ajoute_par text not null check (char_length(ajoute_par) between 1 and 120),
  par_agent boolean not null default false,
  cree_le timestamptz not null default now(),
  retire_le timestamptz,
  check ((chantier_id is null) <> (code_id is null)),
  check (chantier_id is null or categorie in ('isf', 'csf', 'ppsps', 'pdp', 'acces', 'plan', 'autre')),
  check (code_id is null or categorie in ('habilitation', 'emprise', 'autre')),
  check (valide_du is null or valide_au is null or valide_au >= valide_du)
);
create index if not exists asp_documents_chantier on public.asp_documents (chantier_id) where retire_le is null;
create index if not exists asp_documents_code on public.asp_documents (code_id) where retire_le is null;
create index if not exists asp_documents_entreprise on public.asp_documents (entreprise_id, cree_le);

create table if not exists public.asp_doc_lectures (
  document_id uuid not null references public.asp_documents(id) on delete cascade,
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 120),
  lu_le timestamptz not null default now(),
  primary key (document_id, code_id)
);
create index if not exists asp_doc_lectures_entreprise on public.asp_doc_lectures (entreprise_id);

-- Droits : l'admin de l'entreprise gère tout ; les agents passent par les fonctions plus bas.
alter table public.asp_doc_chantiers enable row level security;
alter table public.asp_documents enable row level security;
alter table public.asp_doc_lectures enable row level security;
revoke all on public.asp_doc_chantiers, public.asp_documents, public.asp_doc_lectures from anon;
grant select, insert, update, delete on public.asp_doc_chantiers, public.asp_documents to authenticated;
grant select on public.asp_doc_lectures to authenticated;

drop policy if exists asp_doc_chantiers_admin on public.asp_doc_chantiers;
create policy asp_doc_chantiers_admin on public.asp_doc_chantiers for all to authenticated
  using ((select public.asp_peut_gerer(entreprise_id))) with check ((select public.asp_peut_gerer(entreprise_id)));
drop policy if exists asp_documents_admin on public.asp_documents;
create policy asp_documents_admin on public.asp_documents for all to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)))
  with check (
    (select public.asp_peut_gerer(entreprise_id))
    and (chantier_id is null or exists (select 1 from public.asp_doc_chantiers c where c.id = chantier_id and c.entreprise_id = asp_documents.entreprise_id))
    and (code_id is null or exists (select 1 from public.asp_codes c where c.id = code_id and c.entreprise_id = asp_documents.entreprise_id))
    and split_part(chemin, '/', 1) = entreprise_id::text
  );
drop policy if exists asp_doc_lectures_admin on public.asp_doc_lectures;
create policy asp_doc_lectures_admin on public.asp_doc_lectures for select to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)));

-- Espace de stockage privé : <entreprise>/chantiers/<chantier>/… et <entreprise>/agents/<code>/…
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asp-documents', 'asp-documents', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists asp_documents_fichiers_lire on storage.objects;
create policy asp_documents_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'asp-documents' and public.asp_peut_gerer(public.asp_uuid_ou_null((storage.foldername(name))[1])));
drop policy if exists asp_documents_fichiers_deposer on storage.objects;
create policy asp_documents_fichiers_deposer on storage.objects for insert to authenticated
  with check (bucket_id = 'asp-documents' and public.asp_peut_gerer(public.asp_uuid_ou_null((storage.foldername(name))[1])));
drop policy if exists asp_documents_fichiers_supprimer on storage.objects;
create policy asp_documents_fichiers_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'asp-documents' and public.asp_peut_gerer(public.asp_uuid_ou_null((storage.foldername(name))[1])));

-- Un document tel que l'agent le voit (sans le chemin du fichier).
create or replace function public.asp_doc_json(x public.asp_documents, p_code uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select jsonb_build_object(
    'id', x.id, 'chantier_id', x.chantier_id, 'categorie', x.categorie, 'titre', x.titre, 'reference', x.reference,
    'valide_du', x.valide_du, 'valide_au', x.valide_au, 'nom_fichier', x.nom_fichier, 'type', x.type, 'taille', x.taille,
    'remplace', x.remplace_id is not null, 'ajoute_par', x.ajoute_par, 'par_agent', x.par_agent, 'cree_le', x.cree_le,
    'lu_le', (select l.lu_le from public.asp_doc_lectures l where l.document_id = x.id and l.code_id = p_code));
$function$;
revoke all on function public.asp_doc_json(public.asp_documents, uuid) from public, anon, authenticated;

-- Ce que l'agent voit : les chantiers en cours de son entreprise et leurs documents, puis son dossier personnel.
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
        'id', ch.id, 'nom', ch.nom, 'ligne', ch.ligne, 'lieu', ch.lieu, 'du', ch.du, 'au', ch.au,
        'documents', coalesce((select jsonb_agg(public.asp_doc_json(d, cid) order by d.categorie, d.titre)
                               from public.asp_documents d where d.chantier_id = ch.id and d.retire_le is null), '[]'::jsonb))
        order by ch.du desc nulls last, ch.nom)
      from public.asp_doc_chantiers ch
      where ch.entreprise_id = c.entreprise_id and ch.range_le is null
        and (ch.au is null or ch.au >= (now() at time zone 'Europe/Paris')::date - 7)), '[]'::jsonb),
    'perso', coalesce((select jsonb_agg(public.asp_doc_json(d, cid) order by d.categorie, d.valide_au nulls last, d.titre)
                       from public.asp_documents d where d.code_id = cid and d.retire_le is null), '[]'::jsonb));
end;
$function$;

-- « J'ai lu » : seulement un document de chantier de son entreprise.
create or replace function public.asp_doc_lu(p_code text, p_doc uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  c public.asp_codes;
  t timestamptz;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into c from public.asp_codes where id = cid;
  if not exists (select 1 from public.asp_documents d where d.id = p_doc and d.entreprise_id = c.entreprise_id and d.chantier_id is not null) then
    return jsonb_build_object('ok', false, 'raison', 'document');
  end if;
  insert into public.asp_doc_lectures (document_id, code_id, entreprise_id, nom)
  values (p_doc, cid, c.entreprise_id, left(c.nom, 120))
  on conflict (document_id, code_id) do nothing;
  select l.lu_le into t from public.asp_doc_lectures l where l.document_id = p_doc and l.code_id = cid;
  return jsonb_build_object('ok', true, 'lu_le', t);
end;
$function$;

-- L'agent retire un document qu'il a lui-même mis dans son dossier (ceux de l'admin restent à l'admin).
create or replace function public.asp_doc_retirer_perso(p_code text, p_doc uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  update public.asp_documents set retire_le = now()
  where id = p_doc and code_id = cid and par_agent and retire_le is null;
  if not found then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  return jsonb_build_object('ok', true);
end;
$function$;

grant execute on function public.asp_docs(text), public.asp_doc_lu(text, uuid), public.asp_doc_retirer_perso(text, uuid) to anon, authenticated;

-- Pour la fonction serveur asp-documents (clé de service seulement) : le fichier d'un document que ce code peut lire.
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
    and (x.code_id = cid or exists (select 1 from public.asp_doc_chantiers ch where ch.id = x.chantier_id and ch.range_le is null));
  if d.id is null then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  return jsonb_build_object('ok', true, 'chemin', d.chemin, 'type', d.type, 'nom_fichier', d.nom_fichier);
end;
$function$;

-- Pour la fonction serveur asp-documents : l'agent peut-il déposer dans son dossier ? (30 documents au plus)
create or replace function public.asp_svc_doc_depot(p_code text)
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
  if c.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  if (select count(*) from public.asp_documents d where d.code_id = cid and d.retire_le is null) >= 30 then
    return jsonb_build_object('ok', false, 'raison', 'trop');
  end if;
  return jsonb_build_object('ok', true, 'entreprise_id', c.entreprise_id, 'code_id', c.id, 'nom', c.nom);
end;
$function$;

revoke all on function public.asp_svc_doc_lien(text, uuid), public.asp_svc_doc_depot(text) from public, anon, authenticated;
grant execute on function public.asp_svc_doc_lien(text, uuid), public.asp_svc_doc_depot(text) to service_role;
