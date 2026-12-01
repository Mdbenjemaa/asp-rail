import { describe, expect, it } from 'vitest';
import { compteRenduPostePdf } from '../chaine/pdf';
import { nouveauPoste } from '../chaine/poste';
import type { InfoExport } from '../lib/pdfKit';
import type { Materiel } from './materiel';
import { fichePdf } from './pdf';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const info: InfoExport = { agent: 'Karim B.', signature: null, signeA: null, cree: new Date(2026, 11, 1, 22, 30) };
const txt = async (f: File) => Buffer.from(await f.arrayBuffer()).toString('latin1');

const voiture = {
  id: 'm1', genre: 'vehicule', nom: 'Voiture de service', numero: 'FX-217-KL', metier: 'tous', modele: 'Renault Kangoo', km_remise: 48210,
  carte_carburant: 'Carte n° 7789', etat_remise: 'bon', remis_le: '2026-11-10', retour_prevu: '2026-12-20', echeance: '2027-01-15', echeance_quoi: 'Contrôle technique',
  note: '', remise_par: 'Responsable d’agence', remise_sign_admin: PNG, recu_le: '2026-11-10T08:12:00Z', remise_sign_agent: PNG,
  rendu_le: '2026-12-01', etat_retour: 'abime', km_retour: 49980, retour_par: 'Responsable d’agence', retour_sign_admin: PNG, retour_confirme_le: null, retour_sign_agent: null,
  cree_le: '', maj: '',
} as Materiel;

describe('fiches de matériel en PDF', () => {
  it('remise : véhicule, immatriculation, kilomètres, échéance, deux signatures', async () => {
    const f = fichePdf(voiture, 'remise', info);
    expect(f.name).toMatch(/^Remise-materiel-Voiture-de-service-FX-217-KL-.*-2026-12-01-2230\.pdf$/);
    const t = await txt(f);
    for (const x of ['Fiche de remise de mat', 'FX-217-KL', 'Renault Kangoo', '48', 'Contr', 'Remis par', 'Karim B.']) expect(t, x).toContain(x);
    expect(t.match(/\/Subtype \/Image/g)?.length).toBe(2);
  });
  it('retour : état, kilomètres parcourus, retour pas encore confirmé par l’agent', async () => {
    const t = await txt(fichePdf(voiture, 'retour', info));
    for (const x of ['Fiche de retour de mat', 'Kilom', '49', '770 km', 'Pas encore confirm', 'en retour par']) expect(t, x).toContain(x);
  });
  it('compte rendu de mission : le matériel utilisé avant les signatures', async () => {
    const p = nouveauPoste({ role: 'annonceur', code: 'A1', chantier: 'Essai', date: '2026-12-01', horaire: 'nuit' });
    const t = await txt(compteRenduPostePdf(p, { ...info, materiel: [{ nom: 'Voiture de service', numero: 'FX-217-KL', precision: 'Renault Kangoo' }, { nom: 'Trompe', numero: 'TR-117', precision: '' }] }));
    expect(t).toContain('riel utilis');
    expect(t).toContain('TR-117');
    expect(t.indexOf('TR-117')).toBeLessThan(t.lastIndexOf('Signatures'));
  });
});
