import { readFileSync } from 'node:fs';
import { expect, openApp, test } from './helpers';
import type { VD, Attribution, RoleOrg } from '../src/organisation/modele';

test('VD : quatre comptes nominatifs, contrôle chef, validation exploitation et export paie à 320 px',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  const now=Math.floor(Date.now()/1000);
  const roles:RoleOrg[]=['agent','chef','exploitation','paie'];
  const b64=(o:object)=>Buffer.from(JSON.stringify(o)).toString('base64url');
  let role:RoleOrg='agent';
  let v:VD|null=null;
  const calls:string[]=[];
  const uid=()=>role+'-id';
  const email=()=>role+'@test.invalid';
  const user=()=>({id:uid(),email:email(),aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()});
  const attribution=():Attribution=>({id:'m-'+role,entreprise_id:'e',agence_id:'a',equipe_id:['agent','chef'].includes(role)?'q':null,nom:role,role,actif:true});
  await page.route('**/auth/v1/token?grant_type=password',async r=>{
    const id=r.request().postDataJSON().email.split('@')[0] as RoleOrg;
    expect(roles).toContain(id);role=id;
    const token=`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:uid(),email:email(),aud:'authenticated',role:'authenticated',exp:now+3600})}.sig`;
    await r.fulfill({json:{access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:'refresh-'+uid(),user:user()}});
  });
  await page.route('**/auth/v1/user**',r=>r.fulfill({json:user()}));
  await page.route('**/auth/v1/logout**',r=>r.fulfill({status:204,body:''}));
  await page.route('**/rest/v1/rpc/asp_org_espace',r=>{
    const visible=v&&(role==='agent'||role==='chef'&&v.statut!=='brouillon'||role==='exploitation'&&['controle','valide','transmis','paye'].includes(v.statut)||role==='paie'&&['valide','transmis','paye'].includes(v.statut));
    return r.fulfill({json:{user_id:uid(),entreprises:[{id:'e',nom:'Entreprise fictive',admin:false,taux:0.45}],agences:[{id:'a',entreprise_id:'e',nom:'Agence Île-de-France'}],equipes:[{id:'q',entreprise_id:'e',agence_id:'a',nom:'Équipe 1'}],roles:[attribution()],membres:[],vd:visible?[v]:[],journal_org:[]}});
  });
  await page.route('**/rest/v1/rpc/asp_org_deplacement',async r=>{
    const {action,p}=r.request().postDataJSON();calls.push(action);
    if(action==='creer'){
      expect(role).toBe('agent');v={...p,entreprise_id:'e',agence_id:'a',equipe_id:'q',agent_id:uid(),agent_nom:'Agent fictif',statut:'brouillon',revision:1,montant:null,taux:null,controle_par:null,valide_par:null,journal:[]};
    }else if(v){
      expect(p.revision).toBe(v.revision);v.revision++;
      if(action==='soumettre'){expect(role).toBe('agent');expect(p.confirme).toBe(true);v.statut='soumis';v.taux=0.45;v.montant=45;}
      if(action==='controler'){expect(role).toBe('chef');v.statut='controle';v.controle_par=uid();}
      if(action==='valider'){expect(role).toBe('exploitation');v.statut='valide';v.valide_par=uid();}
      if(action==='transmettre'){expect(role).toBe('paie');v.statut='transmis';}
      if(action==='payer'){expect(role).toBe('paie');v.statut='paye';}
    }
    await r.fulfill({json:{id:v?.id,statut:v?.statut,revision:v?.revision}});
  });
  async function login(r:RoleOrg){
    await page.getByLabel('E-mail',{exact:true}).fill(r+'@test.invalid');
    await page.getByLabel('Mot de passe',{exact:true}).fill('mot-de-passe-de-test');
    await page.getByRole('button',{name:'Se connecter'}).click();
    await expect(page.getByRole('heading',{name:'Mon espace professionnel'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Voyages de détente'})).toBeVisible();
  }
  async function logout(){await page.getByRole('button',{name:'Déconnexion'}).click();await expect(page.getByRole('heading',{name:'Espace professionnel'})).toBeVisible();}
  await openApp(page,{gate:true,path:'./#gestion'});
  await login('agent');
  await page.getByRole('button',{name:'+ Déclarer un VD'}).click();
  await page.getByLabel('Chantier / affectation').fill('Chantier fictif');
  await page.getByLabel('Départ (commune)').fill('Paris');
  await page.getByLabel('Destination (commune)').fill('Lyon');
  await page.getByLabel('Distance totale réellement parcourue (km)').fill('100');
  await page.getByRole('button',{name:'Enregistrer le brouillon'}).click();
  await expect(page.getByText('Brouillon',{exact:true})).toBeVisible();
  const envoyer=page.getByRole('button',{name:'Confirmer et envoyer'});
  await expect(envoyer).toBeDisabled();
  await page.getByRole('checkbox').check();
  await envoyer.click();
  await expect(page.getByText('À contrôler',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Contrôler et transmettre'})).toHaveCount(0);
  expect(await page.locator('.org').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await logout();await login('chef');
  await page.getByRole('button',{name:'Contrôler et transmettre'}).click();
  await expect(page.getByText('À valider',{exact:true})).toBeVisible();
  await logout();await login('exploitation');
  await page.getByRole('button',{name:'Valider pour la paie'}).click();
  await expect(page.getByText('Validé',{exact:true})).toBeVisible();
  await logout();await login('paie');
  const dl=page.waitForEvent('download');
  await page.getByRole('button',{name:'Exporter les VD à transmettre'}).click();
  const f=await dl;expect(f.suggestedFilename()).toMatch(/^VD-\d{4}-\d{2}-a-transmettre\.csv$/);
  expect(readFileSync((await f.path())!,'utf8')).toContain('Agent fictif');
  await page.getByRole('button',{name:'Marquer transmis'}).click();
  await expect(page.locator('.org-statut').filter({hasText:'Transmis à la paie'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Exporter les VD à transmettre'})).toBeDisabled();
  page.once('dialog',d=>void d.accept());
  await page.getByRole('button',{name:'Marquer payé'}).click();
  await expect(page.getByText('Payé',{exact:true})).toBeVisible();
  expect(calls).toEqual(['creer','soumettre','controler','valider','transmettre','payer']);
  await logout();
  expect(await page.evaluate(()=>localStorage.getItem('asp-organisation-auth'))).toBeNull();
});
