import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calculChantier, nouveauChantier } from '../asp/chantier';
import { compteRenduPdf, dossierChantierPdf, fichePdf } from '../asp/pdf';
import { compteRenduPostePdf } from '../chaine/pdf';
import { ajouterEvenementPoste, ajouterTrainPoste, nouveauPoste } from '../chaine/poste';
import { ajouterEvenementCr, ajouterTrain, noterJalon } from '../asp/deroule';
import { unAnnonceurParSens } from '../asp/pourTests';
import { journalLamPdf } from '../lam/pdf';
import { noterDepeche, noterHeureLam, nouvelleMissionLam } from '../lam/mission';
import { journalPnPdf } from '../pn/pdf';
import { ajouterNote, noterHeure, nouvelleMission } from '../pn/mission';
import type { LineDoc } from './data';
import { nomPdf, pdfText, type InfoExport } from './pdfKit';
import { planSituation, rayonPour } from './plan';

const doc = JSON.parse(readFileSync(new URL('../../public/data/lines/830000.json', import.meta.url), 'utf8')) as LineDoc;
/** Signature de test : PNG 1 × 1. */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
/** Photos de test : JPEG 64 × 48 (paysage) et 36 × 48 (portrait). */
const JPEG_PAYSAGE =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAwAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDm6KK9NrbOM4/s3k9zm5r9bbW8n3ObBYL61ze9a1ul9zzKivTaK8L/AFv/AOnH/k3/ANqd/wDYv/Tz8P8AgnmVFem0Uf63/wDTj/yb/wC1D+xf+nn4f8E8yor02vPNT/5Ct3/13f8A9CNezlGd/wBpTlD2fLZX3v8AojixmB+rRT5r38v+CVa9NrzKvTa8bi//AJcf9vf+2nbkv/Lz5fqFFFFfCn0AUUUUAFeean/yFbv/AK7v/wChGvQ6881P/kK3f/Xd/wD0I19nwj/Hq+i/M8POf4cfUq1u/wDCXah/zxtv++W/xrCor7bE4LD4q3toKVtr+Z4VKvUpX5Ha5u/8JdqH/PG2/wC+W/xo/wCEu1D/AJ423/fLf41hUVyf2Ll//PpG317E/wA7N3/hLtQ/5423/fLf40f8JdqH/PG2/wC+W/xrCoo/sXL/APn0g+vYn+dm7/wl2of88bb/AL5b/GsaeZri4kncANI5cgdMk5qOiunDYDDYVt0YKLfYyq4irVVpyuf/2Q==';
const JPEG_PORTRAIT =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAwACQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDm6KK9NrbOM4/s3k9zm5r9bbW8n3ObBYL61ze9a1ul9zzKivTawvF3/IKi/wCu4/8AQWrzcFxP9axEKPsrcztfmv8AodVfKvZU3Pnvby/4Jx9FFFfXHihXpteZV6bXw3F//Lj/ALe/9tPfyX/l58v1CsLxd/yCov8AruP/AEFq3awvF3/IKi/67j/0Fq+byX/kYUvU9THf7tP0OPooor9dPjArd/4S7UP+eNt/3y3+NYVFcuJwWHxVvbQUrbX8zalXqUr8jtc3f+Eu1D/njbf98t/jVTUddutTt1gnjiVVfeCgIOcEdz71m0VhSyrBUpqpTppNbM0ni684uMpNphRRRXonKf/Z';
const info: InfoExport = { agent: 'Moo Test', signature: PNG, signeA: new Date(2026, 10, 25, 10, 20).getTime(), cree: new Date(2026, 10, 25, 10, 25) };

async function contenu(f: File) {
  const buf = Buffer.from(await f.arrayBuffer());
  if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}/${f.name}`, buf);
  return buf.toString('latin1');
}

describe('plan de situation', () => {
  it('centré sur le PK, voie tournée pour que les PK croissent vers la droite', () => {
    const p = planSituation(doc, 47.403, { marques: [{ pk: 47.403, label: 'PN 26', genre: 'ici' }] })!;
    expect(p).not.toBeNull();
    expect(p.marques[0].u).toBeCloseTo(0, 0);
    expect(Math.abs(p.marques[0].v)).toBeLessThan(1);
    expect(p.points.some((x) => x.nom === 'PN 26' && x.genre === 'pn')).toBe(true);
    const r = p.reperes.map((x) => x.pk);
    expect(r).toContain(47.5);
    // Un PK plus grand est plus à droite.
    const a = p.reperes.find((x) => x.pk === 47)!;
    const b = p.reperes.find((x) => x.pk === 48)!;
    expect(b.u).toBeGreaterThan(a.u);
    expect(Math.hypot(...p.nord)).toBeCloseTo(1, 5);
    expect(planSituation(doc, 9999)).toBeNull();
  });

  it('rayon adapté à la zone, entre 600 m et 5 km', () => {
    expect(rayonPour(10, [10.1])).toBe(600);
    expect(rayonPour(10, [9, 11.5])).toBe(1900);
    expect(rayonPour(10, [30])).toBe(5000);
  });
});

describe('PDF', () => {
  it('nom de fichier daté de la création', () => {
    expect(nomPdf('Journal-PN', 'PN 26', info.cree)).toBe('Journal-PN-PN-26-2026-11-25-1025.pdf');
    expect(pdfText('Rouge → fermé, ≥ 3')).toBe('Rouge -> fermé, >= 3');
  });

  it('journal de mission PN : créé le, agent, plan, début et fin, notes, signatures ; pas d’étapes', async () => {
    let m = nouvelleMission({ date: '2026-11-25', cch: 'M. Durand' });
    m = { ...m, pn: { ...m.pn, numero: '26', ligne: '830000', ligneNom: 'Paris-Lyon à Marseille', pk: 47.403, lieu: 'VC · La Rochette' } };
    m = noterHeure(noterHeure(m, 'debut', new Date(2026, 10, 25, 21, 40).getTime()), 'fin', new Date(2026, 10, 26, 5, 5).getTime());
    m = ajouterNote(m, 'Barriere lente cote route');
    const f = journalPnPdf(m, info, doc);
    expect(f.name).toBe('Journal-PN-PN26-2026-11-25-1025.pdf');
    expect(f.type).toBe('application/pdf');
    const t = await contenu(f);
    expect(t.startsWith('%PDF-')).toBe(true);
    for (const x of ['Journal de mission PN', 'Plan de situation', 'but de mission', 'Fin de mission', '21:40', '05:05', '7 h 25', 'Barriere lente', 'Signatures', 'Moo Test', '25/11/2026', 'M. Durand', 'Ouvrir dans une carte', '/Subtype /Image'])
      expect(t, x).toContain(x);
    expect(t).not.toContain('(Les ');
  });

  it('journal AP S9 : début et fin, carnet de dépêches avec les numéros ; pas d’étapes', async () => {
    let m = nouvelleMissionLam({ type: 's9', bouclage: 'A3', outils: ['dsh', 'sam'], date: '2026-11-25', lieu: { ligne: '830000', ligneNom: null, pk: 47.05, voie: '1', lieu: '' } });
    m = noterHeureLam(m, 'debut', new Date(2026, 10, 25, 21, 40).getTime());
    m = noterDepeche(m, { avec: 'RPTx', objet: 'Ordre de pose A3', recu: '93', donne: '24' });
    const f = journalLamPdf(m, { ...info, signature: null, signeA: null }, doc);
    expect(f.name).toBe('Journal-AP-S9-A3-2026-11-25-1025.pdf');
    const t = await contenu(f);
    for (const x of ['Journal de mission AP S9', 'but de mission', '21:40', 'Non not', 'Carnet de d', 'Ordre de pose A3', '(93)', '(24)', 'Plan de situation']) expect(t, x).toContain(x);
    expect(t).not.toContain('(Les ');
    expect(t).not.toContain('/Subtype /Image');
  });

  it('nom en arabe ou en polonais : écrit avec la police Unicode, seulement quand il le faut', async () => {
    const police = readFileSync(new URL('../assets/fonts/DejaVuSans.ttf', import.meta.url)).toString('base64');
    const m = nouvelleMissionLam({ type: 'lam', date: '2026-11-25', cch: 'Łukasz Żółć', lieu: { ligne: null, ligneNom: null, pk: null, voie: '', lieu: 'PN 26' } });
    const avec = await contenu(journalLamPdf(m, { ...info, agent: 'محمد', police }, null));
    expect(avec).toContain('/FontName /');
    expect(avec).toMatch(/DejaVu/);
    // Sans caractère spécial, la police n'est pas ajoutée (PDF léger).
    const sans = journalLamPdf({ ...m, cch: 'M. Durand' }, { ...info, police }, null);
    expect(await contenu(sans)).not.toMatch(/DejaVu/);
    // Sans police disponible : les caractères inconnus sont retirés, le PDF se fait quand même.
    expect(pdfText('Łukasz → محمد')).toBe('ukasz -> ');
    expect(pdfText('Łukasz → محمد', true)).toBe('Łukasz -> محمد');
  });

  it('journal AP LAM sans ligne : pas de plan, le reste est là', async () => {
    const m = nouvelleMissionLam({ type: 'lam', date: '2026-11-25', lieu: { ligne: null, ligneNom: null, pk: null, voie: '', lieu: 'PN 26' } });
    const t = await contenu(journalLamPdf(m, info, null));
    expect(t).toContain('Journal de mission AP LAM');
    expect(t).not.toContain('Plan de situation');
  });

  it('fiche CADA : plan avec la zone de travail', async () => {
    const c = { ...nouveauChantier(), nom: 'Remplacement traverses', ligne: '830000', ligneNom: 'Paris-Lyon', pkDebut: 47.1, pkFin: 47.3, date: '2026-11-25', asp: 'Moo' };
    const f = fichePdf(c, calculChantier(c), info, doc);
    expect(f.name).toMatch(/^CADA-Remplacement-traverses-2026-11-25-1025\.pdf$/);
    const t = await contenu(f);
    for (const x of ['Fiche CADA', 'Plan de situation', 'Signatures', 'Responsable du chantier']) expect(t, x).toContain(x);
  });

  it('compte rendu d’intervention : début et fin de mission, trains, incidents, deux signatures', async () => {
    const c0 = { ...nouveauChantier(), nom: 'Remplacement traverses', ligne: '830000', pkDebut: 47.1, pkFin: 47.3, date: '2026-11-25', horaire: 'nuit' as const, asp: 'Moo' };
    c0.voies = c0.voies.map((v) => ({ ...v, vitesse: 160 }));
    const c1 = unAnnonceurParSens(c0, calculChantier(c0));
    const r = calculChantier(c1);
    const t = (h: number, m: number, j = 25) => new Date(2026, 10, j, h, m).getTime();
    let d = c1.deroule;
    d = noterJalon(d, 'arrivee', t(21, 40));
    d = ajouterTrain(d, `${r.voies[0].voieId}:${r.voies[0].sens}`, t(22, 31));
    d = ajouterTrain(d, `${r.voies[1].voieId}:${r.voies[1].sens}`, t(23, 2));
    d = ajouterEvenementCr(d, 'incident', 'Annonce mal perçue sur V2, travaux arrêtés 5 min', t(23, 15));
    d = noterJalon(d, 'leve', t(5, 5, 26));
    const f = compteRenduPdf({ ...c1, deroule: d }, r, { ...info, second: { nom: 'M. Durand', signature: PNG, signeA: t(5, 10, 26) } }, doc);
    expect(f.name).toBe('Compte-rendu-Remplacement-traverses-2026-11-25-1025.pdf');
    const txt = await contenu(f);
    for (const x of [
      'Compte rendu d',
      'but de mission',
      'Fin de mission',
      '21:40',
      '05:05 \\(26/11\\)', // parenthèses échappées dans le PDF
      '7 h 25',
      'Trains annonc',
      '22:31',
      'Annonce mal per',
      'Plan de situation',
      'M. Durand',
      'Responsable du chantier',
    ])
      expect(txt, x).toContain(x);
    for (const x of ['Fin des travaux', 'Sous annonce', 'Arriv']) expect(txt, x).not.toContain(x);
    // Deux signatures au doigt : deux images.
    expect(txt.match(/\/Subtype \/Image/g)?.length).toBe(2);
  });

  it('compte rendu de poste (annonceur) : poste, horaires, trains, incidents, deux signatures', async () => {
    const t = (h: number, m: number, j = 25) => new Date(2026, 10, j, h, m).getTime();
    let p = nouveauPoste({ role: 'annonceur', code: 'A1', chantier: 'Remplacement traverses', ligne: '830000', pk: 47.1, date: '2026-11-25', horaire: 'nuit', surveille: 'V1 ▲', pas: [{ titre: 'PA V1 ▲', pk: 46.65 }], asp: 'Moo', prise: t(22, 5), fin: t(5, 10, 26) });
    p = ajouterTrainPoste(ajouterTrainPoste(p, null, t(22, 31)), null, t(23, 2));
    p = ajouterEvenementPoste(p, 'incident', 'Perdu la vue de S1 pendant 2 min', t(23, 15));
    const f = compteRenduPostePdf(p, { ...info, second: { nom: 'Moo', signature: PNG, signeA: t(5, 12, 26) } });
    expect(f.name).toMatch(/^Compte-rendu-poste-Annonceur-A1-Remplacement-traverses-2026-11-25-1025\.pdf$/);
    const txt = await contenu(f);
    for (const x of ['Compte rendu de poste', 'Annonceur A1', '22:05', '7 h 05', 'Trains annonc', '23:02', 'Perdu la vue de S1', '450 m', 'ASP']) expect(txt, x).toContain(x);
    expect(txt.match(/\/Subtype \/Image/g)?.length).toBe(2);
  });

  it('entreprise de l’agent : son nom en tête et au pied, son logo dans le bandeau', async () => {
    const p = nouveauPoste({ role: 'sentinelle', code: 'S1', chantier: 'Essai', date: '2026-11-25', horaire: 'jour' });
    const sans = await contenu(compteRenduPostePdf(p, { ...info, signature: null }));
    expect(sans.match(/\/Subtype \/Image/g)).toBeNull();
    const avec = await contenu(compteRenduPostePdf(p, { ...info, signature: null, entreprise: { nom: 'Exemple Rail', logo: PNG } }));
    expect(avec).toContain('Exemple Rail');
    expect(avec).toContain('(Exemple Rail)');
    // Le logo (avec sa transparence, d'où 2 objets image).
    expect(avec.match(/\/Subtype \/Image/g)?.length).toBe(2);
    // Logo d'un format que le PDF ne sait pas lire : ignoré, le reste du document est là.
    const webp = await contenu(compteRenduPostePdf(p, { ...info, signature: null, entreprise: { nom: 'Exemple Rail', logo: 'data:image/webp;base64,AAAA' } }));
    expect(webp).toContain('Exemple Rail');
    expect(webp.match(/\/Subtype \/Image/g)).toBeNull();
  });

  it('dossier de fin de mission (ASP) : compte rendu et fiche CADA dans un seul PDF, avec la clôture', async () => {
    const t = (h: number, m: number) => new Date(2026, 10, 25, h, m).getTime();
    let c = { ...nouveauChantier(), nom: 'Traverses', date: '2026-11-25', ligne: '830000', pkDebut: 47.4, pkFin: 47.5, responsable: 'M. Durand' };
    c = { ...c, deroule: ajouterTrain(noterJalon(noterJalon(c.deroule, 'arrivee', t(21, 40)), 'leve', t(5, 5)), null, t(22, 31)) };
    const f = dossierChantierPdf(c, calculChantier(c), { ...info, cloture: t(5, 20) }, doc);
    expect(f.name).toMatch(/^Dossier-Traverses-2026-11-25-1025\.pdf$/);
    const txt = await contenu(f);
    for (const x of ['Dossier de fin de mission', 'Dossier de fin de mission', 'cl', 'Horaires', 'Trains annonc', 'Plateforme', 'Check-lists', 'Plan de situation', 'Responsable du chantier', 'Dossier de cl']) expect(txt, x).toContain(x);
    expect(txt).toContain('25/11/2026 ');
  });

  it('dossier de fin de mission avec photos : une partie Photos avant les signatures, légende et commentaire sous chacune', async () => {
    const t = (h: number, m: number) => new Date(2026, 10, 25, h, m).getTime();
    const c = { ...nouveauChantier(), nom: 'Traverses', date: '2026-11-25', ligne: '830000', pkDebut: 47.4, pkFin: 47.5, responsable: 'M. Durand' };
    const photos = [
      { jpeg: new Uint8Array(Buffer.from(JPEG_PAYSAGE, 'base64')), w: 64, h: 48, titre: 'Photo 1 · 22:15 · Ligne 830 000 · PK 47+450', commentaire: 'Traverses posees voie 1' },
      { jpeg: new Uint8Array(Buffer.from(JPEG_PORTRAIT, 'base64')), w: 36, h: 48, titre: 'Photo 2 · 23:02', commentaire: '' },
    ];
    const sans = await contenu(dossierChantierPdf(c, calculChantier(c), { ...info, cloture: t(5, 20) }, doc));
    expect(sans).not.toContain('(Photos \\(');
    const avec = await contenu(dossierChantierPdf(c, calculChantier(c), { ...info, cloture: t(5, 20), photos }, doc));
    const images = (x: string) => x.match(/\/Subtype \/Image/g)?.length ?? 0;
    expect(images(avec)).toBe(images(sans) + 2);
    expect(avec.match(/\/DCTDecode/g)?.length).toBe(2); // les photos gardées en JPEG, sans être recompressées
    for (const x of ['Photos \\(2\\)', 'Photo 1', 'PK 47+450', 'Traverses posees voie 1', 'Photo 2', '23:02']) expect(avec, x).toContain(x);
    expect(avec.indexOf('Photos \\(2\\)')).toBeLessThan(avec.lastIndexOf('Responsable du chantier'));
  });

  it('journal PN en dossier de clôture : bandeau « clôturé le »', async () => {
    const m = nouvelleMission({ date: '2026-11-25' });
    const sans = await contenu(journalPnPdf(m, info, null));
    expect(sans).not.toContain('Dossier de fin de mission');
    const avec = await contenu(journalPnPdf(m, { ...info, cloture: new Date(2026, 10, 25, 6, 10).getTime() }, null));
    expect(avec).toContain('Dossier de fin de mission');
    expect(avec).toContain('25/11/2026 ');
    expect(avec).toContain('06:10');
  });
});
