import { describe, expect, it } from 'vitest';
import { codesEnDouble, envoiFiche, lundiDe, memePersonne, nbAnnonceurs, preparerFiche, relierPlanning, texteRefus, titreDate, type MonEquipe } from './equipes';
import type { FicheLue } from './fiche';
import { equipeDuMoment, periode } from './monEquipe';
import { texteJournal } from '../admin/donnees';

const lue: FicheLue = {
  chantier: 'RVB EXEMPLE',
  date: '2031-03-12',
  nuit: true,
  equipes: [
    {
      nom: 'ZONE NORD',
      rdv: '21h30',
      pk: null,
      consignes: ['PERCHAGE EN PRIORITE'],
      membres: [
        { nom: 'MARTIN . P', role: 'asp', vl: false, tel: '06 00 00 00 01' },
        { nom: 'DURAND . A', role: 'annonceur', vl: false, tel: null },
        { nom: 'BOUDIN . I', role: 'doublon', vl: true, tel: null },
        { nom: 'INCONNU . X', role: 'annonceur', vl: false, tel: null },
      ],
    },
    { nom: 'ANGES', rdv: null, pk: '12+400', consignes: [], membres: [{ nom: 'LE GOFF', role: 'annonceur', vl: false, tel: null }] },
  ],
};
const planning = [
  { nom: 'MARTIN Paul', tel: '06 11 11 11 11', code_id: null },
  { nom: 'DURAND Anne', tel: '06 22 22 22 22', code_id: 'c-anne' },
  { nom: 'BOUDIN Inès', tel: '06 33 33 33 33', code_id: null },
  { nom: 'BOUDIN Marc', tel: '06 44 44 44 44', code_id: null },
  { nom: 'LE GOFF Yann', tel: null, code_id: null },
];
const codes = [
  { id: 'c-paul', nom: 'Paul Martin' },
  { id: 'c-anne', nom: 'Anne D.' },
  { id: 'c-ines', nom: 'Inès BOUDIN' },
  { id: 'c-yann', nom: 'Yann Le Goff' },
];

describe('préparer une fiche importée', () => {
  it('même personne dans n’importe quel ordre, deux mots au moins', () => {
    expect(memePersonne('MARTIN Paul', 'Paul Martin')).toBe(true);
    expect(memePersonne('LE GOFF Yann', 'Yann Le Goff')).toBe(true);
    expect(memePersonne('MARTIN', 'MARTIN Paul')).toBe(false);
    expect(memePersonne('MARTIN Paul', 'MARTIN Léa')).toBe(false);
  });

  it('nom complet et téléphone du planning, code d’accès retrouvé', () => {
    const f = preparerFiche(lue, planning, codes);
    expect(f).toMatchObject({ chantier: 'RVB EXEMPLE', date: '2031-03-12', nuit: true });
    expect(f.equipes[0].membres.map((m) => [m.nom, m.tel, m.code_id])).toEqual([
      ['MARTIN Paul', '06 00 00 00 01', 'c-paul'], // téléphone de la fiche gardé ; code par le nom
      ['DURAND Anne', '06 22 22 22 22', 'c-anne'], // code déjà relié au planning
      ['BOUDIN Inès', '06 33 33 33 33', 'c-ines'], // initiale : pas BOUDIN Marc
      ['INCONNU . X', null, null], // ni au planning ni en code
    ]);
    expect(f.equipes[1].membres[0]).toMatchObject({ nom: 'LE GOFF Yann', code_id: 'c-yann' });
    expect(codesEnDouble(f).size).toBe(0);
    f.equipes[1].membres[0].code_id = 'c-paul';
    expect([...codesEnDouble(f)]).toEqual(['c-paul']);
  });

  it('envoi au serveur : consignes de toute la fiche et de chaque équipe', () => {
    const e = envoiFiche(preparerFiche(lue, planning, codes), 'fiche.pdf');
    expect(e).toMatchObject({ date: '2031-03-12', chantier: 'RVB EXEMPLE', fichier: 'fiche.pdf', consignes: ['PERCHAGE EN PRIORITE'] });
    expect(e.equipes[0].membres[2]).toEqual({ nom: 'BOUDIN Inès', nom_fiche: 'BOUDIN . I', tel: '06 33 33 33 33', role: 'doublon', vl: true, groupe: null, code_id: 'c-ines' });
    expect(e.equipes[1]).toMatchObject({ nom: 'ANGES', pk: '12+400', consignes: [] });
  });

  it('planning ETF relié aux codes', () => {
    const r = relierPlanning([{ nom: 'MARTIN Paul', numero: '06 11 11 11 11', jours: [['RH']] }, { nom: 'BOUDIN Marc', numero: '', jours: [] }], codes);
    expect(r).toEqual([
      { nom: 'MARTIN Paul', tel: '06 11 11 11 11', code_id: 'c-paul', jours: [['RH']] },
      { nom: 'BOUDIN Marc', tel: null, code_id: null, jours: [] },
    ]);
  });
});

const equipe = (date: string, nuit = true): MonEquipe => ({
  id: date,
  date,
  nom: 'ZONE',
  rdv: null,
  pk: null,
  chantier: 'X',
  nuit,
  consignes: [],
  mon_role: 'asp',
  membres: [
    { id: 'a', nom: 'A', tel: null, role: 'asp', vl: false, source: 'fiche', ajoute_par: null, moi: true, code: true, retire_le: null, retire_motif: null, retire_commentaire: null, retire_par: null },
    { id: 'b', nom: 'B', tel: null, role: 'annonceur', vl: false, source: 'fiche', ajoute_par: null, moi: false, code: true, retire_le: null, retire_motif: null, retire_commentaire: null, retire_par: null },
    { id: 'c', nom: 'C', tel: null, role: 'doublon', vl: false, source: 'fiche', ajoute_par: null, moi: false, code: true, retire_le: '2031-03-12T21:00:00Z', retire_motif: 'absent', retire_commentaire: null, retire_par: 'A' },
  ],
});

describe('mon équipe', () => {
  it('le service du moment : la nuit d’hier tant qu’il est tôt, sinon aujourd’hui ou la prochaine', () => {
    const liste = [equipe('2031-03-11'), equipe('2031-03-12'), equipe('2031-03-14')];
    expect(equipeDuMoment(liste, new Date(2031, 2, 12, 3, 0).getTime())?.date).toBe('2031-03-11');
    expect(equipeDuMoment(liste, new Date(2031, 2, 12, 15, 0).getTime())?.date).toBe('2031-03-12');
    expect(equipeDuMoment(liste, new Date(2031, 2, 13, 15, 0).getTime())?.date).toBe('2031-03-14');
    expect(equipeDuMoment(liste, new Date(2031, 2, 20, 15, 0).getTime())).toBeNull();
  });

  it('compte les annonceurs présents ; semaine en cours et suivante', () => {
    expect(nbAnnonceurs(equipe('2031-03-12'))).toBe(1);
    expect(lundiDe('2031-03-12')).toBe('2031-03-10');
    expect(periode(new Date(2031, 2, 12, 10).getTime())).toEqual({ du: '2031-03-10', au: '2031-03-23' });
    expect(titreDate('2031-03-12', true)).toBe('Nuit du mer. 12/03');
  });

  it('messages de refus et journal pour le chef', () => {
    expect(texteRefus({ raison: 'deja', equipe: 'ZONE SUD', asp: 'Paul MARTIN' })).toBe('Déjà dans l’équipe « ZONE SUD » de Paul MARTIN ce jour-là : elle doit d’abord le retirer.');
    expect(texteRefus({ raison: 'motif' })).toMatch(/motif/);
    expect(
      texteJournal({ id: '1', equipe_id: 'e', date: '2031-03-12', chantier: 'RVB', equipe: 'ZONE NORD', action: 'retrait', membre: 'Anne DURAND', motif: 'autre', commentaire: 'pas venue', par: 'Paul MARTIN', le: '', vu_le: null }),
    ).toBe('Équipe ZONE NORD (RVB, mer. 12/03) : Paul MARTIN a retiré Anne DURAND (autre : pas venue)');
  });
});

describe('codes gardés aux imports précédents', () => {
  it('l’appli propose le code que l’admin a gardé pour ce nom, avant le rapprochement par le nom', async () => {
    const { preparerFiche, souvenirsDeNoms } = await import('./equipes');
    const codes = [
      { id: 'c1', nom: 'Paul Martin' },
      { id: 'c2', nom: 'Pierre Martin' },
    ];
    const lue = { chantier: 'X', date: '2031-03-12', nuit: true, equipes: [{ nom: 'A', rdv: null, pk: null, consignes: [], membres: [{ nom: 'MARTIN . P', role: 'annonceur' as const, vl: false, tel: null, groupe: 'ANGES A' }] }] };
    // Deux « Martin P. » : sans souvenir, pas de code proposé.
    expect(preparerFiche(lue, [], codes).equipes[0].membres[0].code_id).toBeNull();
    // L'admin a choisi Pierre la dernière fois (le plus récent d'abord) : proposé.
    const souvenirs = souvenirsDeNoms([
      { nom_fiche: 'MARTIN . P', code_id: 'c2' },
      { nom_fiche: 'MARTIN . P', code_id: 'c1' },
    ]);
    const m = preparerFiche(lue, [], codes, souvenirs).equipes[0].membres[0];
    expect(m).toMatchObject({ code_id: 'c2', groupe: 'ANGES A' });
  });
});
