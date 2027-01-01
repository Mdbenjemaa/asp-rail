import { expect, ongletDocuments, openApp, test } from './helpers';

const entreprise = 'aaaaaaaa-0000-0000-0000-000000000001/';
const a = entreprise + 'aaaaaaaa-0000-0000-0000-000000000002';
const b = entreprise + 'bbbbbbbb-0000-0000-0000-000000000002';

// Chaque essai a son propre profil Playwright. On lui donne la même copie fictive
// du stockage hors ligne de A, avec en plus un dossier antérieur à la migration.
for (const [code, proprietaire] of [['TESTBBBB', b], ['TESTAAAA', a]]) {
  test('Reprise des dossiers après redémarrage avec ' + code, async ({ page }) => {
    const recus: Record<string, string>[] = [];
    await page.route('**/functions/v1/asp-archive', async (route) => {
      recus.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true, entreprise: 'Exemple Rail' } });
    });
    await page.goto('./icon.svg');
    await page.evaluate(async (auteur) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('asp-archives', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('dossiers', { keyPath: 'id' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('dossiers', 'readwrite');
          for (const id of ['dossier-de-a', 'historique']) {
            const pdf = new TextEncoder().encode('%PDF-1.4 ' + id).buffer;
            tx.objectStore('dossiers').add({
              id, type: 'pn', titre: id, date: '2026-12-19', agent: 'Homonyme', cloture: Date.now(),
              nomFichier: 'dossier.pdf', taille: pdf.byteLength, envoi: 'attente', pdf,
              proprietaire: id === 'historique' ? undefined : auteur,
            });
          }
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
        };
      });
    }, a);
    await openApp(page, { home: true, general: true, storage: { 'asp-acces': { code, proprietaire, nom: 'Homonyme', verifie: Date.now() } } });
    await page.reload();
    const docs = await ongletDocuments(page);
    await docs.getByRole('button', { name: /^Dossiers de fin de mission/ }).click();
    const archives = page.getByRole('dialog', { name: 'Dossiers de fin de mission' });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    });
    if (proprietaire === a) {
      await expect(archives).toContainText('Envoyé');
      expect(recus).toMatchObject([{ code, proprietaire: a, ref: 'dossier-de-a', pdf: btoa('%PDF-1.4 dossier-de-a') }]);
    } else {
      await expect(archives).toContainText('Aucune mission clôturée');
      await expect(archives).not.toContainText('dossier-de-a');
    }
    await expect(archives).not.toContainText('historique');
    const etats = await page.evaluate(() => new Promise<unknown[]>((resolve) => {
      const r = indexedDB.open('asp-archives');
      r.onsuccess = () => {
        const lire = r.result.transaction('dossiers').objectStore('dossiers').getAll();
        lire.onsuccess = () => { resolve(lire.result.map((d) => [d.id, d.envoi])); r.result.close(); };
      };
    }));
    expect(etats).toEqual([['dossier-de-a', proprietaire === a ? 'envoye' : 'attente'], ['historique', 'attente']]);
    expect(recus).toHaveLength(proprietaire === a ? 1 : 0);
  });
}
