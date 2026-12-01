/**
 * Fiche de remise ou de retour d'un matériel, en PDF : ce qui est remis (numéro, immatriculation, kilomètres,
 * état, échéance), signée par celui qui remet et par l'agent. Faite sur le téléphone de l'agent comme sur celui de
 * l'administrateur. Chargée seulement au moment de l'export.
 */
import { creerPdf, nomPdf, type InfoExport } from '../lib/pdfKit';
import { dateHeure } from '../lib/temps';
import { fmtDate, libelle, NOM_ETAT, NOM_METIER, type Materiel } from './materiel';

const km = (n: number | null) => (n === null ? '' : `${n.toLocaleString('fr-FR')} km`);

export function fichePdf(m: Materiel, etape: 'remise' | 'retour', info: InfoExport): File {
  const vehicule = m.genre === 'vehicule';
  const retour = etape === 'retour';
  const k = creerPdf({
    titre: retour ? 'Fiche de retour de matériel' : 'Fiche de remise de matériel',
    sousTitre: libelle(m),
    ligne3: `${vehicule ? 'Véhicule' : 'Équipement'} · ${NOM_METIER[m.metier]}`,
    info,
    pied: 'Fiche établie avec ASP Rail. Les registres de l’entreprise font foi.',
  });
  k.titre(vehicule ? 'Véhicule' : 'Équipement');
  const lignes: [string, string][] = [
    ['Agent', info.agent || '—'],
    [vehicule ? 'Véhicule' : 'Matériel', m.nom],
    [vehicule ? 'Immatriculation' : 'Numéro', m.numero || '—'],
  ];
  if (vehicule) {
    if (m.modele) lignes.push(['Modèle', m.modele]);
    if (m.carte_carburant) lignes.push(['Carte carburant', m.carte_carburant]);
  }
  lignes.push(['Métier', NOM_METIER[m.metier]]);
  if (m.note) lignes.push(['Note', m.note]);
  k.kv(lignes);

  k.titre('Remise');
  const remise: [string, string][] = [
    ['Remis le', fmtDate(m.remis_le)],
    ['État à la remise', NOM_ETAT[m.etat_remise] ?? m.etat_remise],
  ];
  if (vehicule && m.km_remise !== null) remise.push(['Kilomètres à la remise', km(m.km_remise)]);
  if (m.retour_prevu) remise.push(['Retour prévu le', fmtDate(m.retour_prevu)]);
  if (m.echeance) remise.push([m.echeance_quoi || 'Échéance', fmtDate(m.echeance)]);
  remise.push(['Reçu par l’agent', m.recu_le ? `Confirmé sur son téléphone le ${dateHeure(Date.parse(m.recu_le))}` : 'Pas encore confirmé']);
  k.kv(remise);

  if (retour) {
    k.titre('Retour');
    const r: [string, string][] = [
      ['Rendu le', fmtDate(m.rendu_le)],
      ['État au retour', m.etat_retour ? (NOM_ETAT[m.etat_retour] ?? m.etat_retour) : '—'],
    ];
    if (vehicule && m.km_retour !== null) {
      r.push(['Kilomètres au retour', km(m.km_retour)]);
      if (m.km_remise !== null && m.km_retour >= m.km_remise) r.push(['Kilomètres parcourus', km(m.km_retour - m.km_remise)]);
    }
    r.push(['Retour confirmé par l’agent', m.retour_confirme_le ? `Sur son téléphone le ${dateHeure(Date.parse(m.retour_confirme_le))}` : 'Pas encore confirmé']);
    k.kv(r);
  }

  k.titre('Signatures', 56);
  k.signatures(
    retour
      ? [
          { titre: 'Reçu en retour par', nom: m.retour_par, png: m.retour_sign_admin, quand: null },
          { titre: 'L’agent', nom: info.agent, png: m.retour_sign_agent, quand: m.retour_confirme_le ? dateHeure(Date.parse(m.retour_confirme_le)) : null },
        ]
      : [
          { titre: 'Remis par', nom: m.remise_par, png: m.remise_sign_admin, quand: null },
          { titre: 'L’agent', nom: info.agent, png: m.remise_sign_agent, quand: m.recu_le ? dateHeure(Date.parse(m.recu_le)) : null },
        ],
  );
  return k.fichier(nomPdf(retour ? 'Retour-materiel' : 'Remise-materiel', libelle(m), info.cree));
}
