-- Journalisation de situations logistiques : aucune validation ou prescription de sécurité.
create table asp_org.dapr_situation (
 id uuid primary key,
 entreprise_id uuid not null,
 agence_id uuid not null,
 jour date not null,
 contenu jsonb not null check(jsonb_typeof(contenu)='object' and octet_length(contenu::text)<=200000),
 revision int not null check(revision>0),
 etat text not null check(etat in ('brouillon','affecte')),
 cree_par uuid not null references auth.users(id),
 modifie_le timestamptz not null default now(),
 foreign key(entreprise_id,agence_id) references asp_org.agences(entreprise_id,id)
);
create index dapr_situation_jour on asp_org.dapr_situation(entreprise_id,agence_id,jour desc);
alter table asp_org.dapr_situation enable row level security;
revoke all on asp_org.dapr_situation from public,anon,authenticated;

create function asp_org.dapr_situation_action(action text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite();
 e uuid:=(p->>'entreprise_id')::uuid; a uuid:=(p->>'agence_id')::uuid;
 s jsonb:=p->'situation'; plan asp_org.dapr_situation%rowtype;
 sid uuid; j date; rev int; v jsonb; b jsonb; m asp_org.membres%rowtype; boite asp_org.dapr_boitier%rowtype;
 vu jsonb:='[]'::jsonb; materiels jsonb:='[]'::jsonb; items_vus jsonb:='[]'::jsonb; result jsonb;
begin
 if u is null or not asp_org.dapr_actif(e) or not asp_org.droit(e,a,null,'exploitation') or
   not exists(select 1 from asp_org.agences where entreprise_id=e and id=a)
 then raise exception 'Situation réservée à l’exploitation de cette agence' using errcode='42501';end if;
 if action='lire' then
   j:=(p->>'jour')::date;
   return coalesce((select jsonb_agg(contenu||jsonb_build_object('id',id,'agence_id',agence_id,'jour',jour,'revision',revision,'etat',etat) order by modifie_le desc)
     from asp_org.dapr_situation where entreprise_id=e and agence_id=a and jour=j),'[]'::jsonb);
 end if;
 if action not in ('sauver','affecter') then raise exception 'Action inconnue' using errcode='22023';end if;
 if jsonb_typeof(s) is distinct from 'object' or octet_length(s::text)>200000 or
    length(coalesce(btrim(s->>'chantier'),'')) not between 1 and 160 or length(coalesce(s->>'reference',''))>200 or
    jsonb_typeof(s->'voies') is distinct from 'array' or jsonb_typeof(s->'placements') is distinct from 'array' or
    (s - array['id','agence_id','jour','chantier','reference','voies','placements','revision','etat'])<>'{}'::jsonb
 then raise exception 'Situation invalide' using errcode='22023';end if;
 if jsonb_array_length(s->'voies') not between 1 and 12 or jsonb_array_length(s->'placements')>200
 then raise exception 'Trop de voies ou de matériels' using errcode='22023';end if;
 sid:=(s->>'id')::uuid;j:=(s->>'jour')::date;rev:=(s->>'revision')::int;
 if sid is null or j is null or rev is null or rev<0 or (s->>'agence_id')::uuid is distinct from a then raise exception 'Clé de situation invalide' using errcode='22023';end if;
 for v in select value from jsonb_array_elements(s->'voies') loop
   if jsonb_typeof(v) is distinct from 'object' or
      (v - array['id','nom','ligne','sens','role','debut','fin','longueur','poa','rearmement'])<>'{}'::jsonb or
      length(coalesce(btrim(v->>'nom'),'')) not between 1 and 60 or
      coalesce(v->>'ligne','') !~ '^[0-9]{6}$' or
      coalesce(v->>'sens','') not in ('croissant','decroissant','deux') or
      coalesce(v->>'role','') not in ('travail','annoncee','autre') or
      length(coalesce(v->>'debut',''))>60 or length(coalesce(v->>'fin',''))>60 or length(coalesce(v->>'poa',''))>60 or
      length(coalesce(v->>'longueur',''))>20 or length(coalesce(v->>'rearmement',''))>60 or
      (v->>'id')::uuid is null or vu @> jsonb_build_array(v->>'id')
   then raise exception 'Voie invalide ou dupliquée' using errcode='22023';end if;
   if v->>'role' in ('travail','annoncee') and (coalesce(v->>'debut','') !~ '^-?[0-9]{1,4}\+[0-9]{3}$' or coalesce(v->>'fin','') !~ '^-?[0-9]{1,4}\+[0-9]{3}$')
   then raise exception 'Bornes PK requises en format exact' using errcode='22023';end if;
   if v->>'role'='annoncee' and (coalesce(v->>'poa','') !~ '^-?[0-9]{1,4}\+[0-9]{3}$' or coalesce(v->>'longueur','') !~ '^[0-9]+([.][0-9]+)?$')
   then raise exception 'POA et longueur déclarée requis' using errcode='22023';end if;
   if v->>'role'='annoncee' and (v->>'longueur')::numeric<=0 then raise exception 'Longueur déclarée invalide' using errcode='22023';end if;
   if nullif(v->>'rearmement','') is not null and v->>'rearmement' !~ '^-?[0-9]{1,4}\+[0-9]{3}$' then raise exception 'PK de réarmement invalide' using errcode='22023';end if;
   vu:=vu||jsonb_build_array(v->>'id');
 end loop;
 for b in select value from jsonb_array_elements(s->'placements') loop
   if jsonb_typeof(b) is distinct from 'object' or
      (b - array['id','voie_id','type','numero','boitier_id','pk','pk_depart','mouvement','membre_id','groupe','consigne','confirme'])<>'{}'::jsonb or
      (b->>'id')::uuid is null or not vu @> jsonb_build_array(b->>'voie_id') or
      length(coalesce(btrim(b->>'type'),'')) not between 1 and 80 or length(coalesce(b->>'numero',''))>40 or
      coalesce(b->>'pk','') !~ '^-?[0-9]{1,4}\+[0-9]{3}$' or length(coalesce(b->>'pk_depart',''))>60 or
      length(coalesce(b->>'groupe',''))>80 or length(coalesce(b->>'consigne',''))>1000 or
      jsonb_typeof(b->'confirme') is distinct from 'boolean' or
      coalesce(b->>'mouvement','') not in ('installer','deplacer','recuperer','retirer')
   then raise exception 'Repère invalide' using errcode='22023';end if;
   if items_vus @> jsonb_build_array(b->>'id') then raise exception 'Identifiant de repère dupliqué' using errcode='22023';end if;
   items_vus:=items_vus||jsonb_build_array(b->>'id');
   if nullif(b->>'boitier_id','') is not null then
     if materiels @> jsonb_build_array(b->>'boitier_id') then raise exception 'Matériel en double' using errcode='22023';end if;
     select * into boite from asp_org.dapr_boitier where id=(b->>'boitier_id')::uuid and entreprise_id=e and agence_id=a;
     if not found or boite.numero is distinct from b->>'numero' then raise exception 'Matériel hors agence ou numéro invalide' using errcode='42501';end if;
     materiels:=materiels||jsonb_build_array(b->>'boitier_id');
   end if;
   if nullif(b->>'membre_id','') is not null then
     if not exists(select 1 from asp_org.membres where id=(b->>'membre_id')::uuid and actif and role='agent' and entreprise_id=e and agence_id=a)
     then raise exception 'Agent hors agence' using errcode='42501';end if;
   end if;
   if action='affecter' and (b->>'confirme' is distinct from 'true' or nullif(b->>'boitier_id','') is null or
      nullif(b->>'membre_id','') is null or length(coalesce(btrim(b->>'pk_depart'),''))=0)
   then raise exception 'Chaque PK et numéro du parc doivent être confirmés ; agent et départ requis' using errcode='22023';end if;
 end loop;
 if action='affecter' and (length(coalesce(btrim(s->>'reference'),''))=0 or jsonb_array_length(s->'placements')=0)
 then raise exception 'Référence de prescription et mouvements requis' using errcode='22023';end if;
 select * into plan from asp_org.dapr_situation where id=sid for update;
 if found then
   if plan.entreprise_id<>e or plan.agence_id<>a or plan.jour<>j then raise exception 'Situation inaccessible' using errcode='42501';end if;
   if plan.etat<>'brouillon' or plan.revision<>rev then raise exception 'Situation déjà affectée ou modifiée : recharge' using errcode='40001';end if;
   update asp_org.dapr_situation set contenu=s,revision=rev+1,etat=case when action='affecter' then 'affecte' else 'brouillon' end,modifie_le=now()
    where id=sid returning * into plan;
 else
   if rev<>0 then raise exception 'Situation inconnue : recharge' using errcode='40001';end if;
   insert into asp_org.dapr_situation(id,entreprise_id,agence_id,jour,contenu,revision,etat,cree_par)
    values(sid,e,a,j,s,1,case when action='affecter' then 'affecte' else 'brouillon' end,u) returning * into plan;
 end if;
 if action='affecter' then
   -- All items and all tracks in one transaction. If a box or agent conflicts, nothing is committed.
   for b in select value from jsonb_array_elements(s->'placements') loop
     select value into v from jsonb_array_elements(s->'voies') where value->>'id'=b->>'voie_id';
     result:=asp_org.dapr_action('affecter',jsonb_build_object('entreprise_id',e,'jour',j,'chantier',s->>'chantier','ligne',v->>'ligne','voie',v->>'nom','groupe_dispatch',coalesce(b->>'groupe',''),
        'items',jsonb_build_array(jsonb_build_object('membre_id',b->>'membre_id','boitier_id',b->>'boitier_id','pk_depart',b->>'pk_depart','pk_cible',b->>'pk','mouvement',b->>'mouvement','consigne',coalesce(b->>'consigne','')))));
   end loop;
 end if;
 insert into asp_org.organisation_journal(entreprise_id,acteur_id,action,cible,detail)
 values(e,u,'dapr_situation_'||action,sid,jsonb_build_object('jour',j,'revision',plan.revision,'agence_id',a));
 return plan.contenu||jsonb_build_object('id',plan.id,'agence_id',plan.agence_id,'jour',plan.jour,'revision',plan.revision,'etat',plan.etat);
end $$;
revoke all on function asp_org.dapr_situation_action(text,jsonb) from public,anon,authenticated;
grant execute on function asp_org.dapr_situation_action(text,jsonb) to authenticated;
create function public.asp_org_dapr_situation(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.dapr_situation_action(action,p)$$;
revoke all on function public.asp_org_dapr_situation(text,jsonb) from public,anon,authenticated;
grant execute on function public.asp_org_dapr_situation(text,jsonb) to authenticated;
