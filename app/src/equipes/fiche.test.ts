import { describe, expect, it } from 'vitest';
import { couleurFond, couleurTexte, heure, lireDate, lireFiche, type Rgb, type Texte } from './fiche';
import { correspond, decouper, trouver } from './noms';

const JAUNE: Rgb = [248, 248, 8];
const BLANC: Rgb = [248, 248, 248];
const NOIR: Rgb = [8, 8, 8];
const ROUGE: Rgb = [248, 8, 8];
const GRIS: Rgb = [232, 232, 232];
const SOMBRE: Rgb = [24, 104, 136];
const CASE: Rgb = [200, 216, 216];
const ANGE: Rgb = [200, 216, 232];
const ORANGE: Rgb = [232, 104, 40];

const t = (s: string, x: number, y: number, c: Rgb, f: Rgb, l = s.length * 5): Texte => ({ s, x, y, l, h: 10, c, f });

/** Une fiche fictive mise en page comme la vraie : légende, titre, bandeau, RDV/PK, colonnes. */
function fiche(): Texte[] {
  return [
    t('ACTIVITE', 20, 69, BLANC, NOIR),
    t('ASP', 38, 93, JAUNE, SOMBRE),
    t('EQUIPES D’ANNONCE', 246, 68, NOIR, BLANC),
    t('ANNONCE', 15, 118, NOIR, CASE),
    t('CHANTIER RVB EXEMPLE', 324, 107, NOIR, BLANC),
    t('DOUBLON', 11, 144, ROUGE, GRIS),
    t('NUIT DU 12/03 AU 13/03/2031', 313, 144, BLANC, ORANGE),
    t('RDV : 21 H 30', 130, 183, NOIR, BLANC),
    t('RDV : 21H45', 416, 183, NOIR, BLANC),
    t('RDV : 22H00', 607, 183, NOIR, BLANC),
    t('PERCHAGE EN PRIORITE', 94, 198, ROUGE, BLANC, 150),
    t('12+400', 618, 198, ROUGE, BLANC, 32),
    // Rangée d'en-têtes
    t('ZONE NORD', 20, 222.4, BLANC, NOIR, 60),
    t('ZONE SUD', 150, 221.7, BLANC, NOIR, 50),
    t('CAT2/10+590', 260, 221.7, BLANC, NOIR, 50),
    t('RCT 11+530', 262, 233.3, BLANC, NOIR, 46),
    t('DISPATCH NORD', 400, 222.9, BLANC, NOIR, 70),
    t('DAPR NORD', 607, 222.9, BLANC, NOIR, 40),
    // ASP (jaune sur foncé) et téléphones
    t('ALPHA . Y', 25, 251, JAUNE, SOMBRE),
    t('06 00 00 00 01', 20, 266, JAUNE, SOMBRE),
    t('BRAVO . S', 152, 251, JAUNE, SOMBRE),
    t('CHARLIE . R', 255, 251, JAUNE, SOMBRE),
    t('DELTA . D', 360, 250.5, GRIS, SOMBRE),
    t('(VL)', 414, 250.5, ROUGE, SOMBRE, 18),
    t('ECHO . AM', 480, 250.5, BLANC, SOMBRE),
    t('LE FOX.K', 600, 250.5, JAUNE, SOMBRE),
    t('GOLF . M', 609, 265, JAUNE, SOMBRE),
    t('06 00 00 00 02', 606, 295, JAUNE, SOMBRE),
    // Annonceurs (noir sur clair), doublon (rouge)
    t('HOTEL . O', 11, 287, NOIR, CASE),
    t('INDIA . M', 152, 287, NOIR, CASE),
    t('JULIET . A', 255, 287, NOIR, CASE),
    t('KILO-LIMA', 335, 286, NOIR, CASE),
    t('MIKE . M', 460, 287, NOIR, CASE),
    t('NOVEMBER . R', 460, 338, NOIR, CASE),
    t('(VL)', 522, 338, ROUGE, CASE, 18),
    t('OSCAR . M', 588, 316, NOIR, CASE),
    t('PAPA . F', 588, 367, ROUGE, CASE),
    // Équipe sans ASP, sous DAPR NORD
    t('ANGES NORD', 607, 415, BLANC, NOIR, 44),
    t('QUEBEC . M', 605, 442, NOIR, ANGE),
    t('ROMEO (VL)', 616, 467, NOIR, ANGE),
  ];
}

describe('fiche « Équipes d’annonce »', () => {
  it('couleurs du texte et des cases', () => {
    expect(couleurTexte(JAUNE)).toBe('jaune');
    expect(couleurTexte(ROUGE)).toBe('rouge');
    expect(couleurTexte(GRIS)).toBe('blanc');
    expect(couleurTexte(NOIR)).toBe('noir');
    expect(couleurFond(SOMBRE)).toBe('sombre');
    expect(couleurFond(NOIR)).toBe('etiquette');
    expect(couleurFond([15, 158, 213])).toBe('etiquette');
    expect(couleurFond(CASE)).toBe('case');
    expect(couleurFond(ANGE)).toBe('case');
    expect(couleurFond(BLANC)).toBe('page');
  });

  it('date de la nuit ou du jour', () => {
    expect(lireDate('NUIT DU 25/11 AU 26/11/2026')).toEqual({ date: '2026-11-25', nuit: true });
    expect(lireDate('NUIT DU 31/12 AU 01/01/2027')).toEqual({ date: '2026-12-31', nuit: true });
    expect(lireDate('JOURNÉE DU 3/12/2026')).toEqual({ date: '2026-12-03', nuit: false });
    expect(lireDate('EQUIPES D’ANNONCE')).toBeNull();
    expect(heure('16 H 00')).toBe('16h00');
    expect(heure('6h')).toBe('6h00');
  });

  it('lit chantier, nuit, colonnes, ASP, annonceurs, doublon, VL, dispatch ; anges rattachés à l’équipe au-dessus', () => {
    const f = lireFiche(fiche());
    expect(f.chantier).toBe('RVB EXEMPLE');
    expect(f.date).toBe('2031-03-12');
    expect(f.nuit).toBe(true);
    const resume = f.equipes.map((e) => [e.nom, e.rdv, e.pk, e.consignes.join(), e.membres.map((m) => `${m.role}:${m.nom}${m.vl ? '+VL' : ''}${m.tel ? `/${m.tel}` : ''}`)]);
    expect(resume).toEqual([
      ['ZONE NORD', '21h30', null, 'PERCHAGE EN PRIORITE', ['asp:ALPHA . Y/06 00 00 00 01', 'annonceur:HOTEL . O']],
      ['ZONE SUD', '21h30', null, 'PERCHAGE EN PRIORITE', ['asp:BRAVO . S', 'annonceur:INDIA . M']],
      ['CAT2/10+590 · RCT 11+530', '21h30', null, 'PERCHAGE EN PRIORITE', ['asp:CHARLIE . R', 'annonceur:JULIET . A']],
      ['DISPATCH NORD', '21h45', null, '', ['dispatch:DELTA . D+VL', 'dispatch:ECHO . AM', 'annonceur:KILO-LIMA', 'annonceur:MIKE . M', 'annonceur:NOVEMBER . R+VL']],
      // Deux ASP dans une case, un téléphone : le leur à tous les deux. Les anges en dessous : dans l'équipe.
      [
        'DAPR NORD',
        '22h00',
        '12+400',
        '',
        ['asp:LE FOX.K/06 00 00 00 02', 'asp:GOLF . M/06 00 00 00 02', 'annonceur:OSCAR . M', 'doublon:PAPA . F', 'annonceur:QUEBEC . M', 'annonceur:ROMEO+VL'],
      ],
    ]);
    expect(f.equipes[4].membres.map((m) => m.groupe ?? null)).toEqual([null, null, null, null, 'ANGES NORD', 'ANGES NORD']);
    // La légende (ASP, ANNONCE, DOUBLON) n'est pas une équipe.
    expect(f.equipes.flatMap((e) => e.membres.map((m) => m.nom))).not.toContain('ASP');
  });

  it('vraie mise en page (PowerPoint) : en-têtes sur étiquette, colonnes voisines, ASP à plusieurs, anges', async () => {
    const { ficheReelle } = await import('./ficheReelle.fixture');
    const f = lireFiche(ficheReelle);
    expect([f.chantier, f.date, f.nuit]).toEqual(['RVB EXEMPLE', '2031-03-12', true]);
    const resume = f.equipes.map((e) => [
      e.nom,
      e.rdv,
      e.pk,
      e.consignes.join(),
      e.membres.map((m) => `${m.role}:${m.nom}${m.vl ? '+VL' : ''}${m.tel ? `/${m.tel.slice(-2)}` : ''}${m.groupe ? `@${m.groupe}` : ''}`),
    ]);
    expect(resume).toEqual([
      ['CAT 5 ET 1 PN70', '16h00', null, 'PERCHAGE EN PRIORITE', ['asp:ALBERT . Y/01', 'annonceur:NOEL . T', 'annonceur:SIMON . R']],
      ['RCT /CAT 4/107 + 220', '16h00', null, 'PERCHAGE EN PRIORITE', ['asp:BERNARD . S/02', 'annonceur:OLIVIER . E', 'annonceur:THOMAS . AD']],
      ['CAT3/102+590 · RCT 104+530', '16h00', null, 'PERCHAGE EN PRIORITE', ['asp:CHEVALIER . R/03', 'annonceur:PERRIN . M', 'annonceur:URBAIN . A']],
      [
        'DISPATCH P 95/DEG',
        '16h00',
        null,
        '',
        [
          'dispatch:DUPONT . D+VL',
          'dispatch:ESNAULT . AM',
          'annonceur:QUENTIN . N',
          'annonceur:ROUSSEL . H',
          'annonceur:VIDAL . M',
          'annonceur:WEBER . S',
          'annonceur:ZELLER . I',
          'annonceur:AUBRY . M+VL',
          'annonceur:ETIENNE . A',
          'annonceur:DENIS . M+VL',
        ],
      ],
      [
        'DAPR P 95',
        '16h00',
        '105+820',
        '',
        [
          'asp:FAURE . K/04',
          'asp:HUBERT . O/04',
          'asp:LAMBERT . A/04',
          'annonceur:XAVIER . F',
          'annonceur:BLANC . A',
          'doublon:FONTAINE . M',
          'annonceur:GIRARD . S@ANGES P95',
          'annonceur:IMBERT . A@ANGES P95',
          'annonceur:LEROY . R@ANGES P95',
        ],
      ],
      [
        'DAPR DEG',
        '16h00',
        '112+280',
        '',
        [
          'asp:GARNIER . W/05',
          'asp:JOLY . M/05',
          'asp:MOREAU . M/05',
          'annonceur:YVON . N',
          'annonceur:COLIN . Z',
          'annonceur:HENRY . O@ANGES DEG',
          'annonceur:JACOB . W@ANGES DEG',
          'annonceur:MARCHAND . N@ANGES DEG',
        ],
      ],
    ]);
    // 36 personnes, chacune une seule fois ; les anges dans l'équipe DAPR de leur colonne.
    const tous = f.equipes.flatMap((e) => e.membres);
    expect(tous).toHaveLength(36);
    expect(new Set(tous.map((m) => m.nom)).size).toBe(36);
  });

  it('sans en-tête de colonne : aucune équipe', () => {
    expect(lireFiche([t('CHANTIER X', 0, 0, NOIR, BLANC), t('NUIT DU 1/2 AU 2/2/2030', 0, 10, BLANC, ORANGE)]).equipes).toEqual([]);
  });
});

describe('couleurs prises sur les pixels', () => {
  it('fond le plus fréquent, texte le plus fréquent loin du fond ; morceaux d’une ligne réunis', async () => {
    const { couleursDe, fusionner } = await import('./pdf');
    const px = new Uint8ClampedArray(4 * 100);
    for (let i = 0; i < 100; i++) px.set(i < 70 ? [24, 104, 136, 255] : i < 95 ? [250, 250, 5, 255] : [120, 160, 70, 255], i * 4);
    const { c, f } = couleursDe(px);
    expect(couleurFond(f)).toBe('sombre');
    expect(couleurTexte(c)).toBe('jaune');
    const m = fusionner([t('MARTIN', 10, 50, NOIR, CASE, 30), t('.', 42, 50.5, NOIR, CASE, 3), t('P', 47, 50, NOIR, CASE, 5), t('(VL)', 60, 50, ROUGE, CASE, 15)]);
    expect(m.map((x) => x.s)).toEqual(['MARTIN . P', '(VL)']);
  });
});

describe('noms de la fiche', () => {
  it('nom et initiales', () => {
    expect(decouper('MARTIN . PA')).toEqual({ nom: 'MARTIN', initiales: 'PA' });
    expect(decouper('LE FOX.K')).toEqual({ nom: 'LE FOX', initiales: 'K' });
    expect(decouper('KILO-LIMA')).toEqual({ nom: 'KILO LIMA', initiales: '' });
    expect(decouper('MIKE. A')).toEqual({ nom: 'MIKE', initiales: 'A' });
  });

  it('rapproche « NOM . P » de « NOM Prénom » ou « Prénom NOM »', () => {
    expect(correspond('MARTIN . P', 'MARTIN Paul')).toBe(true);
    expect(correspond('MARTIN . P', 'Paul Martin')).toBe(true);
    expect(correspond('MARTIN . PA', 'MARTIN Paul')).toBe(true);
    expect(correspond('MARTIN . AM', 'MARTIN Amine')).toBe(true);
    expect(correspond('MARTIN . AM', 'MARTIN Ali Mehdi')).toBe(true);
    expect(correspond('MARTIN . L', 'MARTIN Paul')).toBe(false);
    expect(correspond('LE FOX.K', 'LE FOX Karim')).toBe(true);
    expect(correspond('KILO-LIMA', 'KILO LIMA Sara')).toBe(true);
    expect(correspond('ÉCHO . E', 'Echo Émile')).toBe(true);
    expect(correspond('MARTIN . P', 'MARTINEZ Paul')).toBe(false);
  });

  it('trouve le seul qui correspond, sinon rien', () => {
    const gens = ['MARTIN Paul', 'MARTIN Léa', 'DURAND Anne', 'BOUDIN Marc', 'BOUDIN Inès'];
    expect(trouver('MARTIN . L', gens, (g) => g)).toBe('MARTIN Léa');
    expect(trouver('BOUDIN . I', gens, (g) => g)).toBe('BOUDIN Inès');
    expect(trouver('MARTIN', gens, (g) => g)).toBeNull();
    expect(trouver('INCONNU . X', gens, (g) => g)).toBeNull();
  });
});
