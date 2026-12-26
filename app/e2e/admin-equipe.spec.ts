import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { expect, openApp, shot, test } from './helpers';

const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();

/** Serveur simulé : une entreprise, ses agents, un chantier ouvert avec trois agents. */
async function fakeAdmin(page: Page) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const email = 'admin@exemple.fr';
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email, role: 'authenticated', aud: 'authenticated', exp: now + 3600 })}.sig`;
  const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: iso(0) };
  await page.route('**/auth/v1/token?grant_type=password', (r) => r.fulfill({ json: { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user } }));
  await page.route('**/auth/v1/user**', (r) => r.fulfill({ json: user }));
  await page.route('**/rest/v1/rpc/asp_mon_role', (r) => r.fulfill({ json: { email, super: false, entreprises: [{ id: 'e1', nom: 'Exemple Rail' }] } }));
  const codes = [
    { id: 'c0', code: 'KM7PQ2XZ', nom: 'Karim B.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(1), expire_le: null, hors_ligne_h: 720, chef: true },
    { id: 'c1', code: 'NB4RT7WA', nom: 'Sofiane M.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(14), expire_le: null, hors_ligne_h: 720, chef: false },
    { id: 'c2', code: 'PX9KD3HU', nom: 'Nadia R.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(1), expire_le: new Date(Date.now() + 5 * 3600_000).toISOString(), hors_ligne_h: 720, chef: false },
  ];
  await page.route('**/rest/v1/asp_codes**', (r) => r.fulfill({ json: codes }));
  await page.route('**/rest/v1/asp_appareils**', (r) => r.fulfill({ json: [] }));
  const session = { id: 's1', code: 'K7P3QX', nom: 'Traverses nuit du 29', cree_le: iso(300), expire_le: new Date(Date.now() + 20 * 3600_000).toISOString(), coupe_le: null as string | null };
  await page.route('**/rest/v1/asp_sessions**', async (r) => {
    if (r.request().method() === 'PATCH') {
      Object.assign(session, r.request().postDataJSON());
      return r.fulfill({ status: 204, body: '' });
    }
    await r.fulfill({ json: [session] });
  });
  await page.route('**/rest/v1/asp_presences**', (r) =>
    r.fulfill({
      json: [
        { id: 'q1', session_id: 's1', code_id: 'c0', appareil: 'tel-karim', nom: 'Karim B.', tel: '06 11 22 33 44', entreprise: 'Exemple Rail', activite: 'chaine', titre: 'Annonceur A1', etat: 'En poste au PK 28+300', niveau: 'en-place', details: ['Annonceur A1 · PK 28+300'], rejoint_le: iso(80), en_poste_depuis: iso(55), maj: iso(1) },
        { id: 'q2', session_id: 's1', code_id: 'c1', appareil: 'tel-sofiane', nom: 'Sofiane M.', tel: '06 22 33 44 55', entreprise: 'Exemple Rail', activite: 'pn', titre: 'PN 26', etat: 'Prise de poste en cours (2/5)', niveau: 'attente', details: [], rejoint_le: iso(40), en_poste_depuis: null, maj: iso(14) },
        { id: 'q3', session_id: 's1', code_id: 'c2', appareil: 'tel-nadia', nom: 'Nadia R.', tel: '', entreprise: 'Autre Société', activite: null, titre: '', etat: 'Pas de mission en cours', niveau: 'aucune', details: [], rejoint_le: iso(10), en_poste_depuis: null, maj: iso(1) },
      ],
    }),
  );
  await page.route('**/rest/v1/asp_presence_journal**', (r) =>
    r.fulfill({
      json: [
        { id: 3, session_id: 's1', code_id: 'c2', nom: 'Nadia R.', niveau: 'rejoint', etat: 'A rejoint le chantier', t: iso(10) },
        { id: 2, session_id: 's1', code_id: 'c0', nom: 'Karim B.', niveau: 'en-place', etat: 'Annonceur A1 · En poste au PK 28+300', t: iso(55) },
      ],
    }),
  );
  // L'appel des présents est retiré : l'espace administrateur ne lit plus ses tables.
  const lus: string[] = [];
  await page.route('**/rest/v1/asp_appel**', (r) => (lus.push(r.request().url()), r.fulfill({ json: [] })));
  await page.route('**/rest/v1/asp_partages**', (r) => r.fulfill({ json: [] }));
  return { session, lus };
}

test('administrateur : tableau du jour (en poste, à surveiller), agents, chantier (présences, appeler), arrêter le chantier', async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  const srv = await fakeAdmin(page);
  await openApp(page, { gate: true, path: './#admin' });
  await page.getByRole('textbox', { name: 'E-mail' }).fill('admin@exemple.fr');
  await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();

  // Aujourd'hui : chiffres, alertes, qui est sur le terrain, l'historique.
  const chiffres = page.getByRole('list', { name: 'En ce moment' });
  await expect(chiffres.getByRole('listitem').filter({ hasText: 'En poste' })).toContainText('1');
  await expect(chiffres.getByRole('listitem').filter({ hasText: 'Sur les chantiers' })).toContainText('3');
  await expect(page.locator('.adm-alertes')).toContainText('Sofiane M. : pas de nouvelles depuis 14 min (Traverses nuit du 29)');
  await expect(page.locator('.adm-alertes')).not.toContainText('Appel');
  await expect(page.locator('.adm-alertes')).toContainText('Le code de Nadia R. finit dans 5 h');
  await expect(page.locator('.adm-journal')).toContainText('Karim B. · Annonceur A1 · En poste au PK 28+300');
  await shot(page, '60-admin-aujourdhui');

  // Agents : état de chacun.
  await page.getByRole('tab', { name: 'Agents' }).click();
  const agents = page.getByRole('list', { name: 'Agents' });
  await expect(agents.getByRole('listitem', { name: /^Karim B\. : En poste depuis \d\d:\d\d$/ })).toContainText('Chef d’équipe');
  await expect(agents.getByRole('listitem', { name: 'Sofiane M. : Mission ouverte' })).toBeVisible();
  await shot(page, '61-admin-agents');

  // Heures du mois pour la paie.
  await page.getByRole('button', { name: 'Heures du mois (Excel)' }).click();
  const heures = page.getByRole('dialog', { name: 'Heures du mois' });
  await expect(heures.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
  await shot(page, '61b-admin-heures');
  const dlh = page.waitForEvent('download');
  await heures.getByRole('button', { name: 'Télécharger le fichier Excel' }).click();
  const fh = await dlh;
  expect(fh.suggestedFilename()).toMatch(/^heures-exemple-rail-\d{4}-\d{2}\.xlsx$/);
  const zh = unzipSync(new Uint8Array(readFileSync(await fh.path())));
  expect(strFromU8(zh['xl/worksheets/sheet1.xml'])).toContain('Karim B.');
  await expect(heures).toBeHidden();

  // Une alerte mène au chantier : présences, appeler un agent.
  await page.getByRole('tab', { name: 'Aujourd’hui' }).click();
  await page.locator('.adm-alertes').getByRole('button', { name: /Sofiane M\. : pas de nouvelles/ }).click();
  const fiche = page.getByRole('dialog', { name: 'Traverses nuit du 29' });
  await expect(fiche).toContainText('K7P-3QX');
  await expect(fiche.getByRole('region', { name: 'Dernier appel' })).toHaveCount(0);
  await expect(fiche).toContainText('Sur place (3) · 1 en poste');
  const liste = fiche.getByRole('list', { name: 'Agents sur Traverses nuit du 29' });
  await expect(liste).toContainText('Nadia R. (Autre Société)');
  await expect(liste).toContainText('Pas de nouvelles depuis 14 min');
  await expect(liste.getByRole('link', { name: 'Appeler Sofiane M.' })).toHaveAttribute('href', 'tel:0622334455');
  await shot(page, '62-admin-chantier');

  // Présences du chantier pour le client : un vrai fichier Excel.
  const dl = page.waitForEvent('download');
  await fiche.getByRole('button', { name: 'Présences (Excel)' }).click();
  const fichier = await dl;
  expect(fichier.suggestedFilename()).toBe('presences-traverses-nuit-du-29.xlsx');
  const z = unzipSync(new Uint8Array(readFileSync(await fichier.path())));
  const presences = strFromU8(z['xl/worksheets/sheet1.xml']);
  expect(presences).toContain('Karim B.');
  expect(presences).toContain('Annonceur A1 · En poste au PK 28+300');
  expect(presences).toContain('A rejoint le chantier, sans prendre de poste');
  expect(strFromU8(z['xl/workbook.xml'])).not.toContain('name="Appels"');
  expect(srv.lus).toEqual([]);

  await fiche.getByRole('button', { name: 'Arrêter le chantier' }).click();
  await expect(page.locator('.admin-msg')).toContainText('Chantier « Traverses nuit du 29 » arrêté');
  expect(srv.session.coupe_le).toBeTruthy();
});

for (const viewport of [{width:834,height:1112},{width:1440,height:900}]) {
  test(`administration SaaS : navigation latérale et tableau de bord à ${viewport.width} px`, async ({page})=>{
    await page.setViewportSize(viewport);
    await fakeAdmin(page);
    await openApp(page,{gate:true,path:'./#admin'});
    await page.getByRole('textbox',{name:'E-mail'}).fill('admin@exemple.fr');
    await page.getByLabel('Mot de passe',{exact:true}).fill('mot-de-passe');
    await page.getByRole('button',{name:'Se connecter'}).click();
    await expect(page.getByRole('heading',{name:'Vue d’ensemble'})).toBeVisible();
    await expect(page.getByRole('group',{name:'Répartition des présences'})).toBeVisible();
    await shot(page,`saas-admin-${viewport.width}`);
    const nav=page.getByRole('tablist',{name:'Administration'});
    const n=await nav.boundingBox(), m=await page.locator('.adm-corps').boundingBox();
    expect(n).not.toBeNull();expect(m).not.toBeNull();expect(n!.x+n!.width).toBeLessThanOrEqual(m!.x+1);
    expect(await page.locator('.adm-corps').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await expect(page.getByRole('link',{name:'Organisation et frais VD'})).toBeVisible();
    await page.getByRole('tab',{name:'Agents'}).click();
    await expect(page.getByRole('list',{name:'Agents'})).toBeVisible();
    await page.getByRole('tab',{name:'Chantiers'}).click();
    await expect(page.getByRole('radio',{name:'Chantiers partagés'})).toBeVisible();
  });
}

test('administration SaaS : un chargement ancien ne traverse pas le changement d’entreprise',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await fakeAdmin(page);
  await page.route('**/rest/v1/rpc/asp_mon_role',r=>r.fulfill({json:{email:'admin@exemple.fr',super:false,entreprises:[{id:'e1',nom:'Entreprise A'},{id:'e2',nom:'Entreprise B'}]}}));
  let release!:()=>void;
  const attente=new Promise<void>(r=>{release=r;});
  let ancien=false;
  await page.route('**/rest/v1/asp_codes**',async r=>{
    const a=new URL(r.request().url()).searchParams.get('entreprise_id')==='eq.e1';
    if(a){ancien=true;await attente;}
    const now=new Date().toISOString();
    await r.fulfill({json:[{id:a?'c-a':'c-b',code:a?'AAAA2222':'BBBB2222',nom:a?'Agent entreprise A':'Agent entreprise B',cree_le:now,coupe_le:null,derniere_utilisation:now,expire_le:null,hors_ligne_h:720}]});
  });
  await openApp(page,{gate:true,path:'./#admin'});
  await page.getByRole('textbox',{name:'E-mail'}).fill('admin@exemple.fr');
  await page.getByLabel('Mot de passe',{exact:true}).fill('mot-de-passe');
  await page.getByRole('button',{name:'Se connecter'}).click();
  await expect.poll(()=>ancien).toBe(true);
  await page.getByLabel('Entreprise active').selectOption('e2');
  await page.getByRole('tab',{name:'Agents'}).click();
  await expect(page.getByRole('list',{name:'Agents'})).toContainText('Agent entreprise B');
  const ancienRecu=page.waitForResponse(r=>r.url().includes('/asp_codes')&&new URL(r.url()).searchParams.get('entreprise_id')==='eq.e1');
  release();await ancienRecu;
  await expect(page.getByRole('list',{name:'Agents'})).not.toContainText('Agent entreprise A');
  await expect(page.getByRole('list',{name:'Agents'})).toContainText('Agent entreprise B');
});
