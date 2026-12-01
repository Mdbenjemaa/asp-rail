/** Boutons d'export Excel de l'espace administrateur : heures du mois (paie), présences d'un chantier (client). */
import { useState } from 'react';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { telechargerClasseur } from '../lib/xlsx';
import type { Code, SessionAdmin } from './donnees';
import { bornesMois, chargerChantier, chargerPeriode, feuillesChantier, feuillesHeures, nomFichier, postesTenus } from './exports';

/** Les trois derniers mois : « 2026-12 », « 2026-11 », « 2026-10 ». */
function derniersMois(now: number): string[] {
  const d = new Date(now);
  return [0, 1, 2].map((k) => {
    const m = new Date(d.getFullYear(), d.getMonth() - k, 1);
    return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
  });
}
const nomMois = (m: string) => new Date(bornesMois(m)[0]).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

export function ExportHeures(p: { entreprise: { id: string; nom: string }; codes: Code[]; now: number; onMsg: (m: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const mois = derniersMois(p.now);
  const [choix, setChoix] = useState(mois[0]);
  const [busy, setBusy] = useState(false);
  const exporter = async () => {
    setBusy(true);
    try {
      const [a, b] = bornesMois(choix);
      const d = await chargerPeriode(p.entreprise.id, a, b);
      const feuilles = feuillesHeures(choix, postesTenus(d.journal, d.presences), p.codes, d.sessions);
      telechargerClasseur(nomFichier(`heures ${p.entreprise.nom} ${choix}`), feuilles);
      const n = feuilles[0].lignes.length - 1;
      p.onMsg(n ? `Heures de ${nomMois(choix)} : ${n} agent${n > 1 ? 's' : ''} dans le fichier Excel.` : `Aucun poste noté en ${nomMois(choix)} : le fichier est vide.`);
      setOuvert(false);
    } catch {
      p.onMsg('Export impossible : vérifie le réseau et réessaie.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="ds-btn wide" onClick={() => setOuvert(true)}>
        <Icon name="file" size={20} /> Heures du mois (Excel)
      </button>
      {ouvert && (
        <Modal title="Heures du mois" onClose={() => setOuvert(false)}>
          <div className="adm-form">
            <p className="ds-hint">
              Pour la paie : les postes tenus par chaque agent sur les chantiers partagés (début, fin, heures, heures de nuit), puis le total par agent.
            </p>
            <div className="ds-chips" role="radiogroup" aria-label="Mois">
              {mois.map((m) => (
                <button key={m} role="radio" aria-checked={choix === m} className="ds-chip" onClick={() => setChoix(m)}>
                  {nomMois(m)}
                </button>
              ))}
            </div>
            <button className="ds-btn primary wide" disabled={busy} onClick={() => void exporter()}>
              {busy ? 'Préparation…' : 'Télécharger le fichier Excel'}
            </button>
            <p className="ds-hint">Seuls les agents qui ont rejoint un chantier partagé sont comptés. Les feuilles d’heures et les règles de l’entreprise font foi.</p>
          </div>
        </Modal>
      )}
    </>
  );
}

export function ExportChantier(p: { s: SessionAdmin; codes: Code[]; onMsg: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const exporter = async () => {
    setBusy(true);
    try {
      const d = await chargerChantier(p.s.id);
      const feuilles = feuillesChantier(p.s, postesTenus(d.journal, d.presences), d.journal, d.appels, p.codes);
      telechargerClasseur(nomFichier(`presences ${p.s.nom}`), feuilles);
      p.onMsg(`Présences de « ${p.s.nom} » dans le fichier Excel.`);
    } catch {
      p.onMsg('Export impossible : vérifie le réseau et réessaie.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="ds-btn" disabled={busy} onClick={() => void exporter()}>
      <Icon name="file" size={18} /> {busy ? 'Préparation…' : 'Présences (Excel)'}
    </button>
  );
}
