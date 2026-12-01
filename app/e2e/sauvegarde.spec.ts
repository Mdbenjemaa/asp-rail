import { expect, openApp, shot, test } from './helpers';

const jour = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('sauvegarde : la mission en cours part sur le serveur, et se récupère sur un nouveau téléphone', async ({ page }) => {
  const envois: { p_type: string; p_ref: string; p_titre: string }[] = [];
  const chantier = { id: 'c-sauve', created: Date.now(), updated: Date.now(), nom: 'Traverses sauvegardées', date: jour(), ligne: '830000', pkDebut: 28.718, pkFin: 28.768 };
  await page.route('**/rest/v1/rpc/asp_sauvegarder', async (route) => {
    envois.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/rest/v1/rpc/asp_mes_sauvegardes', (route) =>
    route.fulfill({ json: { ok: true, sauvegardes: [{ type: 'asp', ref: chantier.id, titre: chantier.nom, appareil: 'ancien', maj: new Date().toISOString(), donnees: chantier }] } }),
  );
  // Nouveau téléphone : rien dessus, la sauvegarde est proposée sur l'accueil.
  await openApp(page, { home: true, general: true });
  const accueil = page.getByRole('main', { name: 'Accueil', exact: true });
  const note = accueil.getByRole('note', { name: 'Missions sauvegardées' });
  await expect(note).toContainText('1 mission en cours pour ton code n’est pas sur ce téléphone : Traverses sauvegardées.');
  await shot(page, '63-recuperer-missions');
  await note.getByRole('button', { name: 'Récupérer' }).click();
  await expect(note).toBeHidden();
  await expect(accueil.locator('.ac-mission').first()).toContainText('Traverses sauvegardées');

  // Récupérée, donc modifiée sur ce téléphone : elle repart au serveur quelques secondes après.
  await expect.poll(() => envois.map((e) => `${e.p_type}:${e.p_ref}`), { timeout: 25_000 }).toContain('asp:c-sauve');
  expect(envois[0].p_titre).toBe('Traverses sauvegardées');
});
