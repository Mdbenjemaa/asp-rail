/**
 * Mode démo (code « démo » créé par l'administrateur) : l'appli s'ouvre avec un chantier, une mission PN, une
 * mission LAM et une équipe fictifs, déjà sur un chantier partagé, pour la montrer à un chef d'agence ou à un
 * client. Rien n'est envoyé : le chantier partagé passe par un faux serveur sur le téléphone, les dossiers de
 * clôture restent sur le téléphone. « Quitter la démo » retire ces données et le code.
 */
import { clearAccess, loadAccess } from '../access/gate';
import { oublierEntreprise } from '../access/entreprise';
import { newId, nouveauChantier, nouvelleVoie, type Chantier } from '../asp/chantier';
import { enregistrer, supprimer } from '../asp/store';
import { nouvelleMissionLam, enregistrerMissionLam, supprimerMissionLam } from '../lam/mission';
import { loadPref, savePref } from '../lib/me';
import { enregistrerMission, nouvelleMission, supprimerMission } from '../pn/mission';
import { quitter, rejoindre } from '../partage/session';
import { SESSION_DEMO } from './serveur';
import { oublierMateriel } from '../materiel/materiel';
import { oublierCada } from '../cada/cada';
import { oublierEquipe } from '../equipes/monEquipe';
import { oublierDocuments } from '../documents/stock';
import { remettreDocsDemo } from './documents';

const INSTALLEE = 'asp-demo-installee';
export const ID_DEMO = { chantier: 'demo-chantier', pn: 'demo-pn', lam: 'demo-lam' } as const;

/** Chantier fictif : remplacement de traverses sur la ligne 830 000, chaîne d'annonce posée depuis une heure. */
export function chantierDemo(now = Date.now()): Chantier {
  const v1 = { ...nouvelleVoie('V1', 'croissant', 'travail', 160), id: 'demo-v1' };
  const v2 = { ...nouvelleVoie('V2', 'decroissant', 'contigue', 160), id: 'demo-v2' };
  const min = (m: number) => now - m * 60_000;
  return nouveauChantier({
    id: ID_DEMO.chantier,
    nom: 'Remplacement de traverses (démo)',
    horaire: 'nuit',
    ligne: '830000',
    pkDebut: 28.718,
    pkFin: 28.768,
    entreprise: 'Entreprise démo',
    asp: 'Alex Martin',
    responsable: 'Chef de chantier démo',
    effectif: 6,
    outillage: 'cat1',
    voies: [v1, v2],
    agents: [
      { id: newId(), role: 'asp', nom: 'Alex Martin', entreprise: 'Entreprise démo', pk: 28.74, surveille: [] },
      { id: newId(), role: 'annonceur', nom: 'Sam Diallo', entreprise: 'Entreprise démo', pk: 28.268, surveille: [`${v1.id}:croissant`] },
      { id: newId(), role: 'annonceur', nom: 'Léa Bernard', entreprise: 'Entreprise démo', pk: 29.218, surveille: [`${v2.id}:decroissant`] },
    ],
    deroule: {
      jalons: { arrivee: min(80), enPlace: min(70), debut: min(62) },
      trains: [min(55), min(41), min(28), min(12)].map((t, i) => ({ t, cle: i % 2 ? `${v2.id}:decroissant` : `${v1.id}:croissant` })),
      evenements: [],
    },
  });
}

/** Une seule fois par téléphone : les données fictives et le chantier partagé de la démo. */
export async function installerDemo(): Promise<void> {
  if (loadPref(INSTALLEE, false)) return;
  savePref(INSTALLEE, true);
  const now = Date.now();
  enregistrer(chantierDemo(now));
  enregistrerMission(
    nouvelleMission({
      id: ID_DEMO.pn,
      pn: { numero: '12', ligne: '830000', ligneNom: null, pk: 29.95, lieu: 'PN 12 (démo)', type: 'SAL2', commande: 'boitier', bal: true, voies: 'double' },
      contrat: 'DEMO-001',
      cch: 'CCh démo',
      rptx: 'RPTx démo',
      faits: { briefing: now - 50 * 60_000 },
    }),
  );
  enregistrerMissionLam(
    nouvelleMissionLam({
      id: ID_DEMO.lam,
      lieu: { ligne: '830000', ligneNom: null, pk: 28.5, voie: 'V1', lieu: 'Point de mise en voie (démo)' },
      cch: 'CCh démo',
      rptx: 'RPTx démo',
      consigne: 'LAM-DEMO-1',
      engins: 'Lorry démo',
    }),
  );
  await rejoindre(SESSION_DEMO.code).catch(() => null);
}

/** Retire les données de la démo et le code, puis revient à l'écran du code. */
export async function quitterDemo(): Promise<void> {
  supprimer(ID_DEMO.chantier);
  supprimerMission(ID_DEMO.pn);
  supprimerMissionLam(ID_DEMO.lam);
  await quitter().catch(() => undefined);
  oublierMateriel();
  oublierCada();
  oublierEquipe();
  oublierDocuments();
  remettreDocsDemo();
  try {
    localStorage.removeItem(INSTALLEE);
  } catch {
    /* stockage indisponible */
  }
  clearAccess();
  oublierEntreprise();
  location.reload();
}

/** Nom affiché en démo, si le code n'en a pas. */
export const nomDemo = () => loadAccess()?.nom || 'Démo';
