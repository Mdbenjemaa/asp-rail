-- Documents par chantier : chaque chantier a ses agents et ses responsables, choisis par l'admin. Un agent ne voit que
-- les chantiers où il est inscrit. Un responsable partage les documents de son chantier depuis son téléphone (ISF,
-- accueil sécurité…), et peut envoyer à un agent de son chantier son habilitation ou son autorisation d'accès aux
-- emprises (rangée dans le dossier personnel de l'agent). Un document peut être « à signer » : l'agent le lit puis
-- signe au doigt ; son nom, sa signature et l'heure sont gardés. Le responsable et l'admin voient qui a lu et signé.

-- Les agents d'un chantier ; « responsable » : il partage les documents de ce chantier.
create table if not exists public.asp_doc_membres (
  chantier_id uuid not null references public.asp_doc_chantiers(id) on delete cascade,
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  responsable boolean not null default false,
  ajoute_le timestamptz not null default now(),
  primary key (chantier_id, code_id)
);
create index if not exists asp_doc_membres_code on public.asp_doc_membres (code_id);
create index if not exists asp_doc_membres_entreprise on public.asp_doc_membres (entreprise_id);

-- Document à faire signer ; et le responsable (son code) qui l'a déposé depuis son téléphone.
alter table public.asp_documents add column if not exists a_signer boolean not null default false;
alter table public.asp_documents add column if not exists par_code uuid references public.asp_codes(id) on delete set null;

-- Signatures : une par agent et par document (une nouvelle version se signe à nouveau).
create table if not exists public.asp_doc_signatures (
  document_id uuid not null references public.asp_documents(id) on delete cascade,
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 120),
  signature text not null check (signature like 'data:image/png;base64,%' and octet_length(signature) <= 80000),
  signe_le timestamptz not null default now(),
  primary key (document_id, code_id)
);
create index if not exists asp_doc_signatures_entreprise on public.asp_doc_signatures (entreprise_id);

alter table public.asp_doc_membres enable row level security;
alter table public.asp_doc_signatures enable row level security;
revoke all on public.asp_doc_membres, public.asp_doc_signatures from anon;
grant select, insert, update, delete on public.asp_doc_membres to authenticated;
grant select on public.asp_doc_signatures to authenticated;

drop policy if exists asp_doc_membres_admin on public.asp_doc_membres;
create policy asp_doc_membres_admin on public.asp_doc_membres for all to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)))
  with check (
    (select public.asp_peut_gerer(entreprise_id))
    and exists (select 1 from public.asp_doc_chantiers c where c.id = chantier_id and c.entreprise_id = asp_doc_membres.entreprise_id)
    and exists (select 1 from public.asp_codes c where c.id = code_id and c.entreprise_id = asp_doc_membres.entreprise_id)
  );
drop policy if exists asp_doc_signatures_admin on public.asp_doc_signatures;
create policy asp_doc_signatures_admin on public.asp_doc_signatures for select to authenticated
  using ((select public.asp_peut_gerer(entreprise_id)));

-- L'inscription d'un code à un chantier encore ouvert (pas rangé), ou null.
create or replace function public.asp_doc_membre(p_chantier uuid, p_code uuid)
 returns public.asp_doc_membres
 language sql
 stable security definer
 set search_path to ''
as $function$
  select m.* from public.asp_doc_membres m
  join public.asp_doc_chantiers ch on ch.id = m.chantier_id and ch.entreprise_id = m.entreprise_id and ch.range_le is null
  where m.chantier_id = p_chantier and m.code_id = p_code;
$function$;
revoke all on function public.asp_doc_membre(uuid, uuid) from public, anon, authenticated;

-- Un document tel que l'agent le voit (sans le chemin du fichier), avec sa lecture et sa signature.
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
    'par_responsable', x.par_code is not null, 'a_signer', x.a_signer,
    'lu_le', (select l.lu_le from public.asp_doc_lectures l where l.document_id = x.id and l.code_id = p_code),
    'signe_le', (select s.signe_le from public.asp_doc_signatures s where s.document_id = x.id and s.code_id = p_code));
$function$;
revoke all on function public.asp_doc_json(public.asp_documents, uuid) from public, anon, authenticated;

-- Ce que l'agent voit : les chantiers en cours où il est inscrit et leurs documents, puis son dossier personnel. Le
-- responsable d'un chantier voit en plus ses agents, qui a lu et signé, et ce qu'il leur a envoyé.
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
        'id', ch.id, 'nom', ch.nom, 'ligne', ch.ligne, 'lieu', ch.lieu, 'du', ch.du, 'au', ch.au, 'responsable', m.responsable,
        'documents', coalesce((
          select jsonb_agg(public.asp_doc_json(d, cid) || case when m.responsable then jsonb_build_object('suivi', coalesce((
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
      join public.asp_doc_membres m on m.chantier_id = ch.id and m.code_id = cid
      where ch.entreprise_id = c.entreprise_id and ch.range_le is null
        and (ch.au is null or ch.au >= (now() at time zone 'Europe/Paris')::date - 7)), '[]'::jsonb),
    'perso', coalesce((select jsonb_agg(public.asp_doc_json(d, cid) order by d.categorie, d.valide_au nulls last, d.titre)
                       from public.asp_documents d where d.code_id = cid and d.retire_le is null), '[]'::jsonb));
end;
$function$;

-- « J'ai lu » : seulement un document d'un chantier où l'agent est inscrit.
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
  if not exists (select 1 from public.asp_documents d
                 where d.id = p_doc and d.entreprise_id = c.entreprise_id and d.chantier_id is not null and d.retire_le is null
                   and (public.asp_doc_membre(d.chantier_id, cid)).code_id is not null) then
    return jsonb_build_object('ok', false, 'raison', 'document');
  end if;
  insert into public.asp_doc_lectures (document_id, code_id, entreprise_id, nom)
  values (p_doc, cid, c.entreprise_id, left(c.nom, 120))
  on conflict (document_id, code_id) do nothing;
  select l.lu_le into t from public.asp_doc_lectures l where l.document_id = p_doc and l.code_id = cid;
  return jsonb_build_object('ok', true, 'lu_le', t);
end;
$function$;

-- Signer un document « à signer » : un document d'un chantier où l'agent est inscrit, ou de son propre dossier. La
-- signature vaut lecture. Une signature donnée ne change plus.
create or replace function public.asp_doc_signer(p_code text, p_doc uuid, p_signature text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  c public.asp_codes;
  d public.asp_documents;
  t timestamptz;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into c from public.asp_codes where id = cid;
  select * into d from public.asp_documents x
  where x.id = p_doc and x.entreprise_id = c.entreprise_id and x.retire_le is null and x.a_signer
    and (x.code_id = cid or (x.chantier_id is not null and (public.asp_doc_membre(x.chantier_id, cid)).code_id is not null));
  if d.id is null then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' or octet_length(p_signature) > 80000 then
    return jsonb_build_object('ok', false, 'raison', 'signature');
  end if;
  insert into public.asp_doc_signatures (document_id, code_id, entreprise_id, nom, signature)
  values (d.id, cid, c.entreprise_id, left(c.nom, 120), p_signature)
  on conflict (document_id, code_id) do nothing;
  if d.chantier_id is not null then
    insert into public.asp_doc_lectures (document_id, code_id, entreprise_id, nom)
    values (d.id, cid, c.entreprise_id, left(c.nom, 120))
    on conflict (document_id, code_id) do nothing;
  end if;
  select s.signe_le into t from public.asp_doc_signatures s where s.document_id = d.id and s.code_id = cid;
  return jsonb_build_object('ok', true, 'signe_le', t);
end;
$function$;

grant execute on function public.asp_docs(text), public.asp_doc_lu(text, uuid), public.asp_doc_signer(text, uuid, text) to anon, authenticated;

-- Pour la fonction serveur asp-documents : le fichier d'un document que ce code peut lire (chantier où il est
-- inscrit, son dossier, ou ce qu'un responsable a envoyé à un agent d'un chantier dont il est responsable).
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
         or (x.chantier_id is not null and (public.asp_doc_membre(x.chantier_id, cid)).code_id is not null)
         or (x.code_id is not null and x.par_code is not null and exists (
               select 1 from public.asp_doc_membres r join public.asp_doc_membres a on a.chantier_id = r.chantier_id
               where r.code_id = cid and r.responsable and a.code_id = x.code_id
                 and (public.asp_doc_membre(r.chantier_id, cid)).code_id is not null)));
  if d.id is null then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  return jsonb_build_object('ok', true, 'chemin', d.chemin, 'type', d.type, 'nom_fichier', d.nom_fichier);
end;
$function$;

-- Pour la fonction serveur asp-documents : le responsable peut-il déposer dans ce chantier, ou dans le dossier de cet
-- agent du chantier ? (200 documents par chantier, 30 par dossier.) Une nouvelle version garde la catégorie de
-- l'ancienne ; dans un dossier, seuls les documents envoyés par un responsable se remplacent ici.
create or replace function public.asp_svc_doc_partage(p_code text, p_chantier uuid, p_agent uuid, p_remplace uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  c public.asp_codes;
  m public.asp_doc_membres;
  a public.asp_doc_membres;
  r public.asp_documents;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into c from public.asp_codes where id = cid;
  if c.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  m := public.asp_doc_membre(p_chantier, cid);
  if m.code_id is null or not m.responsable then return jsonb_build_object('ok', false, 'raison', 'responsable'); end if;
  if p_agent is not null then
    a := public.asp_doc_membre(p_chantier, p_agent);
    if a.code_id is null then return jsonb_build_object('ok', false, 'raison', 'agent'); end if;
    if (select count(*) from public.asp_documents d where d.code_id = p_agent and d.retire_le is null) >= 30 then
      return jsonb_build_object('ok', false, 'raison', 'trop');
    end if;
  elsif (select count(*) from public.asp_documents d where d.chantier_id = p_chantier and d.retire_le is null) >= 200 then
    return jsonb_build_object('ok', false, 'raison', 'trop');
  end if;
  if p_remplace is not null then
    select * into r from public.asp_documents x
    where x.id = p_remplace and x.retire_le is null
      and (case when p_agent is null then x.chantier_id = p_chantier else x.code_id = p_agent and x.par_code is not null end);
    if r.id is null then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  end if;
  return jsonb_build_object('ok', true, 'entreprise_id', c.entreprise_id, 'code_id', c.id, 'nom', c.nom, 'categorie', r.categorie);
end;
$function$;

-- Pour la fonction serveur asp-documents : le responsable retire un document de son chantier, ou un document qu'un
-- responsable a envoyé à un agent de son chantier. Rend le chemin du fichier, à effacer.
create or replace function public.asp_svc_doc_retirer(p_code text, p_doc uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
  d public.asp_documents;
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into d from public.asp_documents x
  where x.id = p_doc and x.retire_le is null
    and ((x.chantier_id is not null and (public.asp_doc_membre(x.chantier_id, cid)).responsable)
         or (x.code_id is not null and x.par_code is not null and exists (
               select 1 from public.asp_doc_membres r join public.asp_doc_membres a on a.chantier_id = r.chantier_id
               where r.code_id = cid and r.responsable and a.code_id = x.code_id
                 and (public.asp_doc_membre(r.chantier_id, cid)).code_id is not null)));
  if d.id is null then return jsonb_build_object('ok', false, 'raison', 'document'); end if;
  update public.asp_documents set retire_le = now() where id = d.id;
  return jsonb_build_object('ok', true, 'chemin', d.chemin);
end;
$function$;

revoke all on function public.asp_svc_doc_lien(text, uuid), public.asp_svc_doc_partage(text, uuid, uuid, uuid), public.asp_svc_doc_retirer(text, uuid)
  from public, anon, authenticated;
grant execute on function public.asp_svc_doc_lien(text, uuid), public.asp_svc_doc_partage(text, uuid, uuid, uuid), public.asp_svc_doc_retirer(text, uuid)
  to service_role;
