-- Contrat mobile v2. Le code est vérifié comme auparavant. Les deux identifiants
-- publics lient l'opération à un code précis dans son entreprise, sans recopier le secret.
begin;

create or replace function public.asp_verifier_code(p_code text, p_appareil text default null, p_agent text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  a text := public.asp_appareil_net(p_appareil);
  r public.asp_codes;
  e public.asp_entreprises;
begin
  if char_length(n) <> 8 then
    return jsonb_build_object('ok', false, 'raison', 'inconnu');
  end if;
  select * into r from public.asp_codes where code = n;
  if not found then
    return jsonb_build_object('ok', false, 'raison', 'inconnu');
  end if;
  if r.coupe_le is not null then
    return jsonb_build_object('ok', false, 'raison', 'coupe');
  end if;
  if r.expire_le is not null and r.expire_le <= now() then
    return jsonb_build_object('ok', false, 'raison', 'fin');
  end if;
  update public.asp_codes set derniere_utilisation = now()
    where id = r.id and (derniere_utilisation is null or derniere_utilisation < now() - interval '45 seconds');
  if char_length(a) >= 8 then
    if exists (select 1 from public.asp_appareils where code_id = r.id and appareil = a) then
      update public.asp_appareils set dernier = now(), agent = left(coalesce(p_agent, ''), 60)
        where code_id = r.id and appareil = a and dernier < now() - interval '45 seconds';
    elsif (select count(*) from public.asp_appareils where code_id = r.id) < 20 then
      insert into public.asp_appareils (code_id, appareil, agent) values (r.id, a, left(coalesce(p_agent, ''), 60))
        on conflict (code_id, appareil) do nothing;
    end if;
  end if;
  select * into e from public.asp_entreprises where id = r.entreprise_id;
  return jsonb_build_object('ok', true, 'nom', r.nom, 'hors_ligne_h', r.hors_ligne_h, 'expire_le', r.expire_le,
    'chef', r.chef, 'demo', r.demo, 'proprietaire', r.entreprise_id::text || '/' || r.id::text,
    'entreprise', case when e.id is null then null else jsonb_build_object('id', e.id, 'nom', e.nom, 'modules', e.modules, 'logo_v', e.logo_v) end);
end;
$$;

-- Ne jamais choisir l'auteur d'après le nom libre du PDF. Garder la ligne du
-- code stable jusqu'à la fin de la transaction qui écrit la signature/lecture.
create or replace function public.asp_proprietaire_concorde(p_code text, p_proprietaire text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.asp_codes c where c.id = public.asp_code_valide(p_code)
    and (c.entreprise_id::text || '/' || c.id::text) = p_proprietaire and not c.demo
    for share
  );
$$;

create or replace function public.asp_doc_lu_v2(p_code text, p_doc uuid, p_proprietaire text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.asp_proprietaire_concorde(p_code, p_proprietaire) then
    return jsonb_build_object('ok', false, 'raison', 'identite');
  end if;
  return public.asp_doc_lu(p_code, p_doc);
end;
$$;

create or replace function public.asp_doc_signer_v2(p_code text, p_doc uuid, p_signature text, p_proprietaire text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.asp_proprietaire_concorde(p_code, p_proprietaire) then
    return jsonb_build_object('ok', false, 'raison', 'identite');
  end if;
  return public.asp_doc_signer(p_code, p_doc, p_signature);
end;
$$;

create or replace function public.asp_svc_archive_v2(p_code text, p_ref text, p_proprietaire text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  resultat jsonb;
begin
  if not public.asp_proprietaire_concorde(p_code, p_proprietaire) then
    return jsonb_build_object('ok', false, 'raison', 'identite');
  end if;
  resultat := public.asp_svc_archive(p_code, p_ref);
  if resultat->>'deja' = 'true' and not exists (
    select 1 from public.asp_archives a where a.ref = p_ref
    and (a.entreprise_id::text || '/' || a.code_id::text) = p_proprietaire
  ) then
    return jsonb_build_object('ok', false, 'raison', 'identite');
  end if;
  return resultat;
end;
$$;

-- Les anciens clients ne doivent plus vider les files communes lors d'une reconnexion.
revoke execute on function public.asp_doc_lu(text, uuid), public.asp_doc_signer(text, uuid, text),
  public.asp_proprietaire_concorde(text, text), public.asp_doc_lu_v2(text, uuid, text),
  public.asp_doc_signer_v2(text, uuid, text, text), public.asp_svc_archive_v2(text, text, text)
  from public, anon, authenticated;
grant execute on function public.asp_doc_lu_v2(text, uuid, text), public.asp_doc_signer_v2(text, uuid, text, text)
  to anon, authenticated;
grant execute on function public.asp_svc_archive_v2(text, text, text) to service_role;
commit;
