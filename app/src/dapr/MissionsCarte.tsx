import {useMemo,useState} from 'react';
import {SituationCarte} from './SituationCarte';
import type {MissionDapr} from './modele';
import type {Situation,VoieDapr,Placement} from './situation-modele';
import './situation.css';
export default function MissionsCarte({missions,jour}:{missions:MissionDapr[];jour:string}){
 const [selected,setSelected]=useState<Set<string>>(new Set());
 const s=useMemo<Situation>(()=>{
  const tracks=new Map<string,VoieDapr>();
  const placements:Placement[]=[];
  for(const m of missions){
   const id=m.ligne+'|'+m.voie;
   if(!tracks.has(id))tracks.set(id,{id,nom:m.voie||'Voie non précisée',ligne:m.ligne,sens:'deux',role:'autre',debut:'',fin:'',longueur:'',poa:'',rearmement:''});
   placements.push({id:m.id,voie_id:id,type:m.type_boitier,numero:m.numero,boitier_id:m.boitier_id,pk:m.pk_cible,pk_depart:m.pk_depart,mouvement:m.mouvement as Placement['mouvement'],membre_id:'',groupe:m.groupe_dispatch,consigne:'',confirme:false});
  }
  return {id:jour+':'+missions.map(m=>m.id).join(','),jour,agence_id:'',chantier:'Missions autorisées',reference:'',voies:[...tracks.values()],placements,revision:0,etat:'affecte'};
 },[missions,jour]);
 return <SituationCarte s={s} selected={selected} toggle={id=>setSelected(v=>{const x=new Set(v);if(x.has(id))x.delete(id);else x.add(id);return x})}/>
}
