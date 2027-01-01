-- Les VD font partie des mêmes droits de modules ; la suspension bloque les nouvelles créations,
-- pas la consultation ou le traitement des déclarations existantes.
alter table asp_org.modules_metiers drop constraint modules_metiers_module_check;
alter table asp_org.modules_metiers add constraint modules_metiers_module_check check(module in ('rapport','planning','heures','incident','habilitation','materiel','vd'));
create or replace function asp_org.metiers(e uuid,mois date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=asp_org.identite();j jsonb;
begin
 if u is null or mois is null or not (asp_org.admin(e) or public.asp_est_super() or exists(select 1 from asp_org.membres where user_id=u and entreprise_id=e and actif)) then raise exception 'Accès refusé' using errcode='42501';end if;
 select jsonb_build_object(
 'entreprise_id',e,'plateforme',public.asp_est_super(),
 'modules', (select jsonb_object_agg(t,asp_org.module_actif(e,t)) from unnest(array['rapport','planning','heures','incident','habilitation','materiel','vd']) t),
 'module_config',(select jsonb_object_agg(t,jsonb_build_object('actif',coalesce(m.actif,true),'autorise',coalesce(m.autorise,true))) from unnest(array['rapport','planning','heures','incident','habilitation','materiel','vd']) t left join asp_org.modules_metiers m on m.entreprise_id=e and m.module=t),
 'plateforme_entreprises',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'nom',x.nom,'modules',(select jsonb_object_agg(t,asp_org.module_actif(x.id,t)) from unnest(array['rapport','planning','heures','incident','habilitation','materiel','vd']) t)) order by x.nom)
    from public.asp_entreprises x where public.asp_est_super()),'[]'::jsonb),
 'agents',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'nom',m.nom,'agence_id',m.agence_id,'equipe_id',m.equipe_id,'user_id',m.user_id) order by m.nom) from asp_org.membres m
    where m.entreprise_id=e and m.actif and m.role='agent' and (asp_org.admin(e) or asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation'))),'[]'::jsonb),
 'codes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'nom',c.nom,'actif',c.coupe_le is null and(c.expire_le is null or c.expire_le>now()),'user_id',l.user_id,'lie',coalesce(l.actif,false)) order by c.nom)
    from public.asp_codes c left join asp_org.liens_terrain l on l.code_id=c.id where c.entreprise_id=e and not c.demo and asp_org.admin(e)),'[]'::jsonb),
 'archives_a_rattacher',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'titre',a.titre,'nom',a.agent,'type',a.type,'date',a.date_mission,'code_id',a.code_id) order by a.recu_le desc)
    from (select aa.* from public.asp_archives aa where aa.entreprise_id=e and asp_org.admin(e) and not exists(select 1 from asp_org.dossiers d where d.archive_id=aa.id) order by aa.recu_le desc limit 200) a),'[]'::jsonb),
 'materiel',coalesce((select jsonb_agg(jsonb_build_object('id',mt.id,'nom',mt.nom,'genre',mt.genre,'numero',mt.numero,'echeance',mt.echeance,'remis_le',mt.remis_le,'rendu_le',mt.rendu_le,'agent',m.nom) order by mt.nom)
    from public.asp_materiel mt join asp_org.liens_terrain l on l.code_id=mt.code_id and l.actif
    join asp_org.membres m on m.entreprise_id=l.entreprise_id and m.user_id=l.user_id and m.actif and m.role='agent'
    where mt.entreprise_id=e and mt.rendu_le is null and (m.user_id=u or asp_org.droit(e,m.agence_id,m.equipe_id,'chef') or asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation'))),'[]'::jsonb),
 'dossiers',coalesce((select jsonb_agg((to_jsonb(v)-'cree_par')||jsonb_build_object(
     'archive',case when a.id is not null then jsonb_build_object('nom',a.nom_fichier,'chemin',a.chemin) else null end,
     'journal',coalesce((select jsonb_agg(jsonb_build_object('action',j.action,'acteur',j.acteur_nom,'commentaire',j.commentaire,'instant',j.instant) order by j.id) from asp_org.dossiers_journal j where j.dossier_id=v.id),'[]'::jsonb),
     'pieces',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'nom',f.nom,'mime',f.mime,'chemin',f.chemin) order by f.cree_le) from asp_org.pieces f where f.dossier_id=v.id and f.etat='prete'),'[]'::jsonb))
     order by v.jour desc,v.cree_le desc)
     from asp_org.dossiers v left join public.asp_archives a on a.id=v.archive_id
     where v.entreprise_id=e and (v.type='habilitation' or (v.jour>=date_trunc('month',mois)::date and v.jour<(date_trunc('month',mois)+interval '1 month')::date) or v.statut in ('soumis','controle','en_traitement','a_corriger')) and asp_org.voir_dossier(v)),'[]'::jsonb)
 ) into j;
 return j;
end $$;

create or replace function asp_org.deplacement(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); v asp_org.vd%rowtype; m asp_org.membres%rowtype;
  i uuid:=(p->>'id')::uuid; commentaire text:=coalesce(btrim(p->>'commentaire'),''); t numeric;
begin
  if u is null then raise exception 'Connexion nominative requise' using errcode='42501'; end if;
  if length(commentaire)>500 then raise exception 'Commentaire trop long' using errcode='22023'; end if;
  if action='creer' then
    select * into m from asp_org.membres where id=(p->>'membre_id')::uuid and user_id=u and actif and role='agent';
    if not found then raise exception 'Affectation agent requise' using errcode='42501'; end if;
    if not asp_org.module_actif(m.entreprise_id,'vd') then raise exception 'Module VD suspendu' using errcode='42501';end if;
    insert into asp_org.vd(id,entreprise_id,agence_id,equipe_id,agent_id,agent_nom,jour,retour,chantier,depart,destination,vehicule,km,note)
      values(i,m.entreprise_id,m.agence_id,m.equipe_id,u,m.nom,(p->>'jour')::date,nullif(p->>'retour','')::date,btrim(p->>'chantier'),btrim(p->>'depart'),btrim(p->>'destination'),btrim(p->>'vehicule'),(p->>'km')::numeric,coalesce(p->>'note',''))
      returning * into v;
  else
    select * into v from asp_org.vd where id=i for update;
    if not found or not asp_org.voir(v) then raise exception 'Déclaration inaccessible' using errcode='42501'; end if;
    if (p->>'revision')::int is distinct from v.revision then raise exception 'Déclaration modifiée ; actualise la liste' using errcode='40001'; end if;
    if action in ('modifier','soumettre') then
      if v.agent_id<>u or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'agent') or v.statut not in ('brouillon','a_corriger')
        then raise exception 'Déclaration non modifiable' using errcode='42501'; end if;
      if action='modifier' then
        update asp_org.vd set jour=(p->>'jour')::date,retour=nullif(p->>'retour','')::date,chantier=btrim(p->>'chantier'),depart=btrim(p->>'depart'),
          destination=btrim(p->>'destination'),vehicule=btrim(p->>'vehicule'),km=(p->>'km')::numeric,note=coalesce(p->>'note',''),taux=null where id=i;
      else
        if p->>'confirme' is distinct from 'true' then raise exception 'Confirmation requise' using errcode='22023'; end if;
        select euro_km into t from asp_org.baremes where entreprise_id=v.entreprise_id;
        if t is null then raise exception 'Barème de l’entreprise non configuré' using errcode='22023'; end if;
        update asp_org.vd set statut='soumis',taux=t,controle_par=null,valide_par=null where id=i;
      end if;
    elsif action='controler' then
      if v.statut<>'soumis' or v.agent_id=u or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef') then raise exception 'Contrôle interdit' using errcode='42501'; end if;
      update asp_org.vd set statut='controle',controle_par=u where id=i;
    elsif action='valider' then
      if v.statut<>'controle' or v.agent_id=u or v.controle_par=u or v.controle_par is null
         or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation') then raise exception 'Validation interdite' using errcode='42501'; end if;
      update asp_org.vd set statut='valide',valide_par=u where id=i;
    elsif action='corriger' then
      if v.agent_id=u or not ((v.statut='soumis' and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef'))
        or (v.statut='controle' and v.controle_par<>u and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation')))
        then raise exception 'Retour interdit' using errcode='42501'; end if;
      if commentaire='' then raise exception 'Motif de correction obligatoire' using errcode='22023'; end if;
      update asp_org.vd set statut='a_corriger',controle_par=null,valide_par=null,taux=null where id=i;
    elsif action in ('transmettre','payer') then
      if v.agent_id=u or v.valide_par=u or v.controle_par=u or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'paie')
        or (action='transmettre' and v.statut<>'valide') or (action='payer' and v.statut<>'transmis')
        then raise exception 'Traitement paie interdit' using errcode='42501'; end if;
      update asp_org.vd set statut=case when action='transmettre' then 'transmis' else 'paye' end where id=i;
    else raise exception 'Action inconnue' using errcode='22023'; end if;
    update asp_org.vd set revision=revision+1,maj_le=now() where id=i returning * into v;
  end if;
  insert into asp_org.vd_journal(vd_id,acteur_id,acteur_nom,action,commentaire,revision,instantane)
    values(v.id,u,coalesce((select mm.nom from asp_org.membres mm where mm.user_id=u and mm.actif and mm.entreprise_id=v.entreprise_id order by mm.role limit 1),'Compte désactivé'),action,commentaire,v.revision,to_jsonb(v));
  return jsonb_build_object('id',v.id,'statut',v.statut,'revision',v.revision);
end $$;
