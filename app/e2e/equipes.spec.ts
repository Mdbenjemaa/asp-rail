import { choisirMission, expect, fakeShare, openApp, shot, test, validerApercu } from './helpers';
import { fauxEquipes } from './fauxEquipes';

const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAABICAYAAADIzHiKAAADfUlEQVR42u2dwW3DMAxFY6FTZJdM312yhnsKUASOI8kU+Sm9dynaQ21FfCZFy8627/sNAHJS+AgAEBgAEBgAEBgAgQEAgQEAgQEAgQEQGAAQGAAQGACBAQCB83O/P/az3wEQWFzeTz8BEDhpJgZA4MTCIjQgsKgIteeExLC0wEdrSlUpns/fjfAABD6RWUHeo3N4yXskMVlYt+mIwEFlatQE9B4XiXXvGCDw4h3d96ybuZSeNbg/jUelqluihH4Xw/uDPyuda/6uHiizZqiacawkcVEShXu8ZCirWFolG5dIUaKzcMtFJUsWnjVDtTYbV7lYl9Vuz1hXBEoB0nIumQK7Zs6ez99txWy8jfpmhtZyx0PyT5PYcjzFJUHNeZ0FsGqjrne+Mo6VrZROFYFiKV2bobLvjjvLsqtm4yEZuCdLjc7ClpnTIpNHZajWvkT2Zc7s2biw1znnNsvei8i3LJahmmidq6zZuObcikqZ6t2RviphZCl9pbxULqlH9heyLCFeF5XaczItoa9OwIgyemRQRJTSI8ajUGZ6NgcVy+recypKZap1FlbP4ipBHp2dvDv7Ktm4NdsOzcBWk2CZhb0Cw+M4UceIyIaeF0aVMfce20Tg0ZsjLC4E6veXlYLcK6hV7ql7jLc2y7Ye74eus01JNuqYEUF+Np77/bGr9yZ6S+qjc3r9zSqJWF8kSoYO74j1tceYR6zhvYJ85DpRdTeb1Zhr17Wtdw7MS2jPDm/t/40MDstSWinILUtMVXmvjtkj25oK7HELpVVihR1SFgGa7RHMmnNT2b1mPWbLhlS4wKO7oj0CqzRFMlQQ1o+HZsu61ksGjzF2CRzZ4c0QJL3nMmN5mV3e6BL5Zt3Eouts39D61PRQDfTaZs8s8tY0nCwaUi4ZOGJSvmXhTGvG2g57lkBvuXjO8izulVtLoRk4iyjqtyQsH0q4JXmeeqYH6ZXmqGQMkixvWjwrpWcrL/mWC3GBswRchmCZSd5vWQl5BdbA6m+gyPpup1mD3Gq7JQwsoZkgm89qxs+R2BASWHHT+SxBQ6DDUIGzvL0vgwjvLyFHXggpoaMDL3PgIy+4CazeKUUGgIou9H+RkQUgWQlNpgNY8LuRAICtlACAwAAIDAAIDAAIDAAIDIDAAIDAAIDAAAgMAAgMAAgMAAgMgMAAgMAAgMAACAwAKfkDlVJ6+Gz/gIEAAAAASUVORK5CYII=';

test('ASP (démo) : son équipe d’annonce, ajout refusé si l’agent est déjà ailleurs, ajout, retrait avec motif', async ({ page }) => {
  await page.route('**/rest/v1/rpc/asp_verifier_code', (r) =>
    r.fulfill({ json: { ok: true, nom: 'Démo agence', hors_ligne_h: 720, expire_le: null, chef: false, demo: true, entreprise: { id: 'e1', nom: 'ETF', modules: {}, logo_v: 0 } } }),
  );
  await openApp(page, { gate: true, path: './#code=DEMO-ABCD' });
  await choisirMission(page, 'asp');

  const section = page.getByRole('region', { name: 'Mon équipe d’annonce' });
  await expect(section).toContainText('Zone nord · CAT 2');
  // L'activité de l'équipe (la case bleu clair de la fiche) est écrite comme telle.
  await expect(section.locator('.eq-activite').first()).toHaveText('ActivitéZone nord · CAT 2');
  await expect(section).toContainText('RGI Démo');
  await expect(section).toContainText('PERCHAGE EN PRIORITÉ');
  await expect(section.getByRole('status')).toContainText('ASP · 4 annonceurs · toi : ASP');
  const liste = section.getByRole('list', { name: 'Équipe Zone nord · CAT 2' });
  await expect(liste.getByRole('listitem', { name: 'Doublon Nora Haddad' })).toContainText('VL');
  await expect(liste.getByRole('listitem', { name: 'Annonceur Inès Morel' })).toContainText('pas encore de code d’accès');
  await expect(liste.getByRole('link', { name: 'Appeler Sam Diallo' })).toHaveAttribute('href', 'tel:0639980002');
  await section.scrollIntoViewIfNeeded();
  await shot(page, '90-mon-equipe');

  // Ajouter : un agent déjà dans une autre équipe ne peut pas être pris.
  await section.getByRole('button', { name: 'Ajouter un agent' }).click();
  const ajout = page.getByRole('dialog', { name: 'Ajouter un agent' });
  const agents = ajout.getByRole('list', { name: 'Agents' });
  await expect(agents.getByRole('button', { name: /^Julie Roche : déjà dans l’équipe Zone sud/ })).toBeDisabled();
  await expect(agents.getByRole('button', { name: 'Karim Benali' })).toContainText('Au planning');
  await shot(page, '91-equipe-ajouter');
  await agents.getByRole('button', { name: 'Karim Benali' }).click();
  await expect(ajout).toBeHidden();
  await expect(page.locator('.ds-snack')).toContainText('Karim Benali ajouté à l’équipe Zone nord · CAT 2. Ton chef est prévenu.');
  await expect(liste.getByRole('listitem', { name: 'Annonceur Karim Benali' })).toContainText('ajouté par Agent démo');
  await expect(section.getByRole('status')).toContainText('5 annonceurs');

  // Retirer : un motif est obligatoire (et écrit pour « Autre »).
  await liste.getByRole('button', { name: 'Retirer Léa Bernard' }).click();
  const retrait = page.getByRole('dialog', { name: 'Retirer Léa Bernard' });
  const ok = retrait.getByRole('button', { name: 'Retirer de l’équipe' });
  await expect(ok).toBeDisabled();
  await retrait.getByRole('radio', { name: 'Autre' }).click();
  await expect(ok).toBeDisabled();
  await retrait.getByRole('radio', { name: 'Absent' }).click();
  await shot(page, '92-equipe-retirer');
  await ok.click();
  await expect(page.locator('.ds-snack')).toContainText('Léa Bernard retiré de l’équipe (absent). Ton chef est prévenu.');
  await expect(liste.getByRole('listitem', { name: 'Annonceur Léa Bernard' })).toHaveCount(0);
  await expect(section).toContainText('Retirés (1)');
  await expect(section).toContainText('Léa Bernard · Absent · par Agent démo');
  await expect(section.getByRole('status')).toContainText('4 annonceurs');

  // Les autres jours de la semaine.
  await expect(section.getByRole('radiogroup', { name: 'Jour' }).getByRole('radio')).toHaveCount(3);
});

test('administrateur : changement d’un ASP en alerte, import de la fiche équipes (PDF), codes retrouvés', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const email = 'admin@exemple.fr';
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email, role: 'authenticated', aud: 'authenticated', exp: now + 3600 })}.sig`;
  const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: iso(0) };
  await page.route('**/auth/v1/token?grant_type=password', (r) => r.fulfill({ json: { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user } }));
  await page.route('**/auth/v1/user**', (r) => r.fulfill({ json: user }));
  await page.route('**/rest/v1/rpc/asp_mon_role', (r) => r.fulfill({ json: { email, super: false, entreprises: [{ id: 'e1', nom: 'Exemple Rail' }] } }));
  const code = (id: string, nom: string) => ({ id, code: 'KM7PQ2XZ', nom, cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(1), expire_le: null, hors_ligne_h: 720, chef: false });
  const codes = [code('c-paul', 'Paul Martin'), code('c-anne', 'Anne D.'), code('c-ines', 'Inès BOUDIN'), code('c-hugo', 'Hugo Petit'), code('c-julie', 'Julie Roche'), code('c-lucas', 'Lucas Faure')];
  await page.route('**/rest/v1/asp_codes**', (r) => r.fulfill({ json: codes }));
  for (const t of ['asp_appareils', 'asp_sessions', 'asp_materiel']) await page.route(`**/rest/v1/${t}**`, (r) => r.fulfill({ json: [] }));
  // Codes gardés aux imports précédents : aucun ici.
  await page.route('**/rest/v1/asp_equipe_membres**', (r) => r.fulfill({ json: [] }));
  // Fiches CADA de la nuit : une signée, une en attente (équipe ZONE NORD).
  await fakeShare(page);
  const cada = (numero: number, annonceur: string, signe: boolean) => ({
    id: `cada-${numero}`, numero, equipe_id: 'e0', membre_id: null, date: '2031-03-12', heure: '21:40', chantier: 'RVB EXEMPLE',
    ligne_de: 'Paris-Lyon', ligne_a: 'Marseille-St-Charles', asp_nom: 'Lucas Faure', annonceur_nom: annonceur,
    colonnes: [{ cote_sens: 'Marseille', voies: 'V2B', degagement: 5, marge: 5, delai: 10, vitesse: 160, distance: 450 }],
    asp_signature: SIG, annonceur_signature: signe ? SIG : null, signe_le: signe ? iso(5) : null, cree_le: iso(20),
  });
  // …et une faite sans équipe, signée sur le téléphone de l'ASP (annonceur sans code d'accès).
  const fichesCada = [cada(41228, 'Paul Martin', true), cada(41229, 'Anne D.', false), { ...cada(41230, 'Tom Girard', true), equipe_id: null, chantier: 'Traverses', sur_place: true }];
  await page.route('**/rest/v1/asp_fiches_cada**', (r) => {
    const url = r.request().url();
    const un = fichesCada.find((f) => url.includes(`id=eq.${f.id}`));
    if (un) return r.fulfill({ json: un });
    return r.fulfill({ json: url.includes('2031-03-12') ? fichesCada : [] });
  });
  const journal = [
    { id: 'j1', equipe_id: 'x', date: '2031-03-05', chantier: 'RVB EXEMPLE', equipe: 'ZONE SUD', action: 'retrait', membre: 'Julie ROCHE', motif: 'malade', commentaire: null, par: 'Hugo PETIT', le: iso(30), vu_le: null as string | null },
  ];
  const patchs: unknown[] = [];
  await page.route('**/rest/v1/asp_equipe_journal**', async (r) => {
    if (r.request().method() === 'PATCH') {
      patchs.push(r.request().postDataJSON());
      journal[0].vu_le = iso(0);
      return r.fulfill({ json: [] });
    }
    return r.fulfill({ json: journal });
  });
  await page.route('**/rest/v1/asp_planning_agents**', (r) =>
    r.fulfill({ json: [{ nom: 'MARTIN Paul', tel: '06 39 98 00 51', code_id: null }, { nom: 'DURAND Anne', tel: '06 39 98 00 52', code_id: 'c-anne' }, { nom: 'BOUDIN Inès', tel: null, code_id: null }] }),
  );
  let enregistree: { equipes: { nom: string; rdv: string | null; pk: string | null; consignes: string[]; membres: Record<string, unknown>[] }[] } & Record<string, unknown> = { equipes: [] };
  await page.route('**/rest/v1/rpc/asp_importer_fiche', (r) => {
    enregistree = r.request().postDataJSON().p_fiche;
    return r.fulfill({ json: { ok: true, id: 'f1' } });
  });
  await page.route('**/rest/v1/asp_eq_fiches**', (r) => {
    const url = r.request().url();
    if (url.includes('select=date')) return r.fulfill({ json: enregistree.equipes.length ? [{ date: '2031-03-12' }] : [] });
    if (!enregistree.equipes.length || !url.includes('2031-03-12')) return r.fulfill({ json: [] });
    return r.fulfill({
      json: [
        {
          id: 'f1', date: '2031-03-12', nuit: true, chantier: enregistree.chantier, fichier: 'equipes.pdf', importe_le: iso(0), importe_par: email,
          equipes: enregistree.equipes.map((e, i) => ({
            id: `e${i}`, nom: e.nom, rdv: e.rdv, pk: e.pk, ordre: i, consignes: e.consignes,
            membres: e.membres.map((m, k) => ({ id: `m${i}-${k}`, ordre: k, source: 'fiche', ajoute_par: null, retire_le: null, retire_motif: null, retire_commentaire: null, retire_par: null, ...m })),
          })),
        },
      ],
    });
  });

  await openApp(page, { gate: true, path: './#admin' });
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();

  // Aujourd'hui : le retrait fait par un ASP remonte ; il mène au jour de l'équipe.
  const alerte = page.locator('.adm-alertes').getByRole('button', { name: /Équipe ZONE SUD \(RVB EXEMPLE, mer\. 05\/03\) : Hugo PETIT a retiré Julie ROCHE \(malade\)/ });
  await expect(alerte).toBeVisible();
  await alerte.click();
  await expect(page.getByRole('radiogroup', { name: 'Agents ou équipes' }).getByRole('radio', { name: /Équipes d’annonce/ })).toHaveAttribute('aria-checked', 'true');
  const modifs = page.getByRole('region', { name: 'Changements faits par les ASP' });
  await expect(modifs).toContainText('Hugo PETIT a retiré Julie ROCHE (malade)');
  await modifs.getByRole('button', { name: 'Marquer comme vu' }).click();
  await expect.poll(() => patchs.length).toBe(1);
  expect(patchs[0]).toMatchObject({ vu_le: expect.any(String) });

  // Import de la fiche (PDF fictif).
  await page.getByRole('button', { name: 'Importer une fiche équipes' }).click();
  const imp = page.getByRole('dialog', { name: 'Importer une fiche équipes' });
  await imp.locator('input[type=file]').setInputFiles({ name: 'equipes.pdf', mimeType: 'application/pdf', buffer: fauxEquipes() });
  await expect(imp.getByLabel('Chantier')).toHaveValue('RVB EXEMPLE');
  await expect(imp.getByLabel('Nuit du')).toHaveValue('2031-03-12');
  const nord = imp.getByRole('group', { name: 'Équipe ZONE NORD' });
  await expect(nord).toContainText('RDV 21h30 · PERCHAGE EN PRIORITE');
  await expect(nord.getByLabel('Code d’accès de MARTIN . P')).toHaveValue('c-paul');
  await expect(nord.getByLabel('Code d’accès de DURAND . A')).toHaveValue('c-anne');
  await expect(nord.getByLabel('Code d’accès de BOUDIN . I')).toHaveValue('c-ines');
  await expect(nord.getByLabel('Code d’accès de LEROY . T')).toHaveValue('');
  await expect(nord).toContainText('MARTIN Paul');
  await expect(nord).toContainText('BOUDIN Inès · VL');
  await expect(imp.getByRole('group', { name: 'Équipe DISPATCH NORD' }).getByLabel('Rôle de GIRARD . T')).toHaveValue('dispatch');
  // Les anges sous DAPR NORD font partie de son équipe ; le téléphone de la case est celui des deux ASP.
  const dapr = imp.getByRole('group', { name: 'Équipe DAPR NORD' });
  await expect(dapr.locator('.eq-activite')).toHaveText('ActivitéDAPR NORD');
  await expect(dapr).toContainText('LAMBERT . E');
  await expect(dapr).toContainText('Activité ANGES NORD');
  await expect(imp.getByRole('group', { name: 'Équipe ANGES NORD' })).toHaveCount(0);
  await shot(page, '93-admin-import-equipes');
  // Un même code choisi deux fois : enregistrement bloqué.
  await nord.getByLabel('Code d’accès de LEROY . T').selectOption('c-paul');
  await expect(imp.getByRole('button', { name: 'Enregistrer la fiche' })).toBeDisabled();
  await nord.getByLabel('Code d’accès de LEROY . T').selectOption('');
  await imp.getByRole('button', { name: 'Enregistrer la fiche' }).click();
  await expect(imp).toBeHidden();
  await expect(page.locator('.adm-msg')).toContainText('Fiche « RVB EXEMPLE » enregistrée : 4 équipes.');

  expect(enregistree).toMatchObject({ date: '2031-03-12', nuit: true, chantier: 'RVB EXEMPLE', consignes: ['PERCHAGE EN PRIORITE'] });
  const resume = enregistree.equipes.map((e) => [e.nom, e.rdv, e.pk, e.membres.map((m) => `${m.role}:${m.nom}${m.vl ? '+VL' : ''}${m.code_id ? `@${m.code_id}` : ''}`)]);
  expect(resume).toEqual([
    ['ZONE NORD', '21h30', null, ['asp:MARTIN Paul@c-paul', 'annonceur:DURAND Anne@c-anne', 'doublon:BOUDIN Inès+VL@c-ines', 'annonceur:LEROY . T']],
    ['ZONE SUD', '21h30', null, ['asp:PETIT . H@c-hugo', 'annonceur:ROCHE . J@c-julie']],
    ['DISPATCH NORD', '22h00', null, ['dispatch:GIRARD . T', 'annonceur:MOREL . N']],
    ['DAPR NORD', '22h00', '28+400', ['asp:FAURE . L@c-lucas', 'asp:BLANC . C', 'annonceur:MERCIER . O', 'annonceur:LAMBERT . E']],
  ]);
  expect(enregistree.equipes[3].membres.map((m) => [m.tel, m.groupe])).toEqual([
    ['06 39 98 00 43', null],
    ['06 39 98 00 43', null],
    [null, null],
    [null, 'ANGES NORD'],
  ]);
  expect(enregistree.equipes[0].membres[0]).toMatchObject({ tel: '06 39 98 00 41', nom_fiche: 'MARTIN . P' });

  // La nuit importée s'affiche, avec ceux qui n'ont pas de code.
  const fiche = page.getByRole('region', { name: 'Chantier RVB EXEMPLE' });
  await expect(fiche).toContainText('Nuit du mer. 12/03');
  await expect(fiche.locator('.eq-alerte')).toContainText('6 sans code d’accès');
  await expect(fiche.getByRole('group', { name: 'Équipe ZONE NORD' })).toContainText('1 ASP · 3 annonceurs · RDV 21h30');
  // Les fiches CADA envoyées par l'ASP de l'équipe : signées ou en attente, et le PDF.
  const cadaNord = fiche.getByRole('group', { name: 'Équipe ZONE NORD' }).locator('.cada-suivi');
  await expect(cadaNord).toContainText('Fiches CADA · 1 signée(s) sur 2');
  await expect(cadaNord).toContainText('n° 41229 · Anne D.En attente de sa signature · par Lucas Faure');
  const libres = page.getByRole('region', { name: 'Fiches CADA sans équipe' });
  await expect(libres).toContainText('1 signée(s) sur 1');
  await expect(libres.getByRole('listitem')).toHaveCount(1);
  await expect(libres).toContainText('n° 41230 · Tom Girard');
  await expect(libres).toContainText(/Signée sur le téléphone de l’ASP à \d\d:\d\d · Traverses · par Lucas Faure/);
  await shot(page, '94-admin-equipes');
  await cadaNord.scrollIntoViewIfNeeded();
  await shot(page, '98-admin-cada');
  await cadaNord.getByRole('button', { name: 'PDF de la fiche CADA 41228' }).click();
  await validerApercu(page);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __partages: ShareData[] }).__partages.flatMap((d) => (d.files ?? []).map((f) => f.name))))
    .toContain('Fiche-CADA-41228-Paul-Martin.pdf');
});
