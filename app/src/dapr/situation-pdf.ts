import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
import {pkM,fmtM,type Situation} from './situation-modele';
import {ETATS_DAPR,type MissionDapr} from './modele';
import {sb} from '../admin/client';
const DISCLAIMER='Traçabilité logistique – document indicatif, ne vaut pas prescription ni autorisation de sécurité ferroviaire.';
function titre(doc:jsPDF,heading:string,sub:string){
 doc.setFillColor('#142f54');doc.rect(0,0,doc.internal.pageSize.getWidth(),24,'F');
 doc.setFont('helvetica','bold');doc.setFontSize(15);doc.setTextColor('#ffffff');doc.text(heading,12,10);
 doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(doc.splitTextToSize(sub,doc.internal.pageSize.getWidth()-24).slice(0,2),12,16);
 doc.setTextColor('#545f6b');doc.setFontSize(9);doc.text(doc.splitTextToSize(DISCLAIMER,doc.internal.pageSize.getWidth()-24),12,31);
}
const filename=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9-]+/g,'-').slice(0,75);
export function exportSituation(s:Situation){
 const doc=new jsPDF({orientation:'landscape'});const sub=s.jour+' · '+s.chantier+' · '+(s.etat==='brouillon'?'BROUILLON':'Fiches créées');
 titre(doc,'ASP Rail · DAPR — Situation',sub);
 doc.setTextColor('#142f54');doc.setFontSize(11);doc.text(doc.splitTextToSize('Référence déclarée : '+(s.reference||'Non renseignée'),270).slice(0,2),12,42);let y=53;
 for(const v of s.voies){
  if(y>170){doc.addPage();titre(doc,'Situation multi-voies',sub);y=44}
  const items=s.placements.filter(p=>p.voie_id===v.id);
  const pts=[v.debut,v.fin,v.poa,v.rearmement,...items.map(x=>x.pk)].map(pkM).filter((x):x is number=>x!==null);
  const lo=pts.length?Math.min(...pts):0,hi=Math.max(lo+1,pts.length?Math.max(...pts):1000),x=(p:number)=>72+(p-lo)/(hi-lo)*200;
  doc.setFontSize(11);doc.setTextColor('#142f54');doc.text((v.nom||'Voie')+' · '+v.ligne,12,y-5);doc.setFontSize(9);
  doc.text(v.role+' / '+v.sens,12,y+1);
  doc.setDrawColor('#62798e');doc.setLineWidth(1);doc.line(72,y,272,y);
  const a=pkM(v.debut),b=pkM(v.fin);
  if(a!==null&&b!==null){doc.setDrawColor(v.role==='travail'?'#2370d4':v.role==='annoncee'?'#d48818':'#687991');doc.setLineWidth(3.5);doc.line(x(a),y,x(b),y);}
  doc.setFontSize(8);doc.text(fmtM(lo),72,y+9);doc.text(fmtM(hi),272,y+9,{align:'right'});
  for(const [label,p] of [['POA',v.poa],['R',v.rearmement]]){const n=pkM(p);if(n!==null){doc.setFillColor('#8135a0');doc.circle(x(n),y+3,1.3,'F');doc.text(label,x(n),y+13,{align:'center'})}}
  items.forEach((p,i)=>{const n=pkM(p.pk);if(n===null)return;const xx=x(n);doc.setFillColor(p.confirme?'#206246':'#183d67');doc.rect(xx-1.6,y-1.6,3.2,3.2,'F');if(items.length<16){doc.setFontSize(7);doc.text((p.numero||p.type).slice(0,15),xx,y-4-(i%3)*3,{align:'center'})}});
  y+=25;
 }
 doc.addPage();titre(doc,'ASP Rail · DAPR — Positions déclarées',sub);
 autoTable(doc,{startY:42,head:[['Voie','Ligne','Type','PK début','PK fin','POA','Réarmement','Longueur déclarée']],body:s.voies.map(v=>[v.nom,v.ligne,v.role,v.debut,v.fin,v.poa,v.rearmement,v.longueur?v.longueur+' m':'—']),styles:{fontSize:8},headStyles:{fillColor:[20,47,84]}});
 autoTable(doc,{head:[['Matériel','Type','Voie','PK saisi','Groupe','État du PK']],body:s.placements.map(p=>[p.numero||'À identifier',p.type,s.voies.find(v=>v.id===p.voie_id)?.nom??'',p.pk,p.groupe,p.confirme?'Déclaré vérifié':'À vérifier']),styles:{fontSize:8},headStyles:{fillColor:[20,47,84]}});
 for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor('#545f6b');doc.text('DAPR · '+s.jour+' · '+(s.etat==='brouillon'?'BROUILLON · ':'')+'Repérage indicatif uniquement',12,202);doc.text(i+'/'+doc.getNumberOfPages(),282,202,{align:'right'})}
 doc.save('DAPR-situation-'+filename(s.chantier)+'-'+s.jour+'.pdf');
}
async function jpg(blob:Blob):Promise<string>{return new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result));fr.onerror=no;fr.readAsDataURL(blob)})}
export async function exportRapports(missions:MissionDapr[],jour:string,libelle:string,photos:boolean){
 const doc=new jsPDF();titre(doc,'ASP Rail · DAPR — Compte rendu',jour+' · '+libelle);
 autoTable(doc,{startY:42,head:[['Boîtier','Agent / groupe','Voie / PK','Statut','Anomalies']],body:missions.map(m=>[m.numero,m.agent_nom+' / '+(m.groupe_dispatch||'—'),m.voie+' · '+m.pk_cible,ETATS_DAPR[m.statut],String(m.rapports.filter(r=>r.anomalie).length)]),styles:{fontSize:8},headStyles:{fillColor:[20,47,84]}});
 if(photos)for(const m of missions)for(const r of m.rapports){
   doc.addPage();titre(doc,'Preuve de mouvement · '+m.numero,jour+' · '+m.agent_nom+' · '+m.groupe_dispatch);
   doc.setFontSize(10);doc.setTextColor('#142f54');doc.text(doc.splitTextToSize('PK prescrit : '+m.pk_cible+' · PK déclaré : '+r.pk_constate+' · '+new Date(r.cree_le).toLocaleString('fr-FR')+'\n'+(r.latitude!==null?'GPS déclaré : '+r.latitude+', '+r.longitude+' ±'+r.precision_m+' m\n':'GPS non renseigné\n')+(r.anomalie?'ANOMALIE – ':'')+r.note,185).slice(0,12),12,43);
   try{const {data,error}=await sb().storage.from('asp-dapr-photos').download(r.photo);if(error||!data)throw Error('photo');const image=await jpg(data);const d=doc.getImageProperties(image),scale=Math.min(180/d.width,135/d.height);doc.addImage(image,'JPEG',12,108,d.width*scale,d.height*scale)}
   catch{doc.setFontSize(11);doc.text('Photo indisponible : la preuve ne peut pas être incluse.',12,108)}
 }
 for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor('#545f6b');doc.text('DAPR · Traçabilité logistique uniquement',12,286);doc.text(i+'/'+doc.getNumberOfPages(),197,286,{align:'right'})}
 doc.save('DAPR-rapports-'+filename(libelle)+'-'+jour+'.pdf')
}
