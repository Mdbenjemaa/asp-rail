import { choisirMission, expect, openApp, shot, test } from './helpers';

test('RSO : ISF, phase, attestations aux PK les plus restrictifs, ARF délivrée puis restituée, attestations rendues', async ({ page }) => {
  await openApp(page, { home: true, general: true });
  await choisirMission(page, 'rso');
  await expect(page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Aléas' })).toBeVisible();
  await shot(page, '60-accueil-rso');

  // Nouvelle mission : lieu, ISF, RCE, phases.
  await page.getByRole('region', { name: 'Première mission RSO' }).getByRole('button', { name: 'Nouvelle mission RSO' }).click();
  const ecran = page.getByRole('dialog', { name: 'Nouvelle mission RSO' });
  await ecran.getByLabel('Lieu, point de rendez-vous').fill('Accès PN 26');
  await ecran.getByRole('button', { name: 'Continuer' }).click();
  await ecran.getByLabel('N° de l’ISF (reporté sur les ARF)').fill('ISF 12');
  await ecran.getByRole('button', { name: 'Continuer' }).click();
  await ecran.getByRole('button', { name: 'Ajouter un RCE' }).click();
  await ecran.getByLabel('Nom', { exact: true }).fill('Dupont');
  await ecran.getByLabel('Entreprise', { exact: true }).fill('TP Rail');
  await ecran.getByRole('button', { name: 'Continuer' }).click();
  await shot(page, '61-phases-rso');
  await ecran.getByRole('button', { name: 'Ouvrir la mission' }).click();

  const mission = page.getByRole('dialog', { name: /^Mission · RSO · ISF 12/ });
  await expect(mission).toBeVisible();
  await expect(mission.getByRole('heading', { name: 'ISF en main, bonne version' })).toBeVisible();
  await mission.getByRole('button', { name: 'Début de mission', exact: true }).click();

  // Une réception discordante reste consignée, sans ouvrir l’ARF avant correction.
  await mission.getByRole('button', { name: /^AVIC voie 1 : noter/ }).click();
  const att = page.getByRole('dialog', { name: 'AVIC reçue' });
  await att.getByLabel('Voie portée sur l’attestation').fill('2');
  await att.getByLabel('Remise par').fill('CCh Martin');
  await att.getByRole('button', { name: /^Reçue à/ }).click();
  await expect(mission.getByRole('heading', { name: /Vérifier les attestations/ })).toBeVisible();
  await expect(mission.getByRole('button', { name: /Délivrer l’ARF/ })).toHaveCount(0);
  await expect(mission.getByText('À valider', { exact: true })).toHaveCount(0);
  await mission.getByRole('button', { name: /^AVIC voie 1 : reçue/ }).click();
  await att.getByLabel('Voie portée sur l’attestation').fill('1');
  await att.getByRole('button', { name: /^Corriger à/ }).click();
  await expect(mission.getByText('À valider', { exact: true })).toBeVisible();
  await mission.getByRole('button', { name: /Délivrer l’ARF · Dupont · TP Rail/ }).click();
  const arf = page.getByRole('dialog', { name: 'ARF · Dupont · TP Rail' });
  await expect(arf).toContainText('ISF 12 à reporter');
  await arf.getByLabel('N° de l’ARF').fill('7');
  await arf.getByRole('button', { name: /^Délivrée par écrit à/ }).click();
  await expect(mission.getByRole('button', { name: /ARF n° 7 · Dupont/ })).toBeVisible();
  await shot(page, '62-mission-rso');

  // Fin : l'AVIC ne se rend qu'après restitution de l'ARF.
  await expect(mission.getByText(/1 ARF en cours : fais-les restituer/)).toBeVisible();
  await mission.getByRole('button', { name: /ARF n° 7 · Dupont/ }).click();
  await page.getByRole('button', { name: /^ARF restituée par écrit/ }).click();
  await mission.getByRole('button', { name: /^Rendre l’AVIC/ }).click();
  await expect(mission.getByText('AVIC rendue · voie 1')).toBeVisible();
  await expect(mission.getByText('ARF délivrée à Dupont · TP Rail · Phase 1')).toBeVisible();
});
