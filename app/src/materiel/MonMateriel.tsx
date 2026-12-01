/**
 * « Mon matériel » dans chaque mission : la voiture et les équipements remis à l'agent pour ce métier, ce qu'il doit
 * confirmer en signant, et les dates de contrôle ou de péremption qui approchent.
 */
import { useState } from 'react';
import { entreprisePdf } from '../access/entreprise';
import { loadAccess } from '../access/gate';
import { PadSignature } from '../asp/ExportPdf';
import { Ligne } from '../asp/kit';
import { partagerFichier } from '../asp/partage';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { nomAgent } from '../lib/signature';
import { vibrer } from '../lib/vibrer';
import {
  aSigner,
  chezLAgent,
  confirmerMateriel,
  echeanceDe,
  fmtDate,
  libelle,
  maintenant,
  NOM_ETAT,
  NOM_METIER,
  pourMetier,
  retourEnRetard,
  texteEcheance,
  useMateriel,
  type Materiel,
  type Metier,
} from './materiel';

/** Ce qui demande l'attention de l'agent : à signer, échéance proche ou dépassée, retour en retard. */
function attention(m: Materiel, now: number): string | null {
  const s = aSigner(m);
  if (s === 'remise') return 'À confirmer : signe la réception';
  if (s === 'retour') return 'Retour à confirmer';
  const e = echeanceDe(m, now);
  if (e && e.niveau !== 'ok') return texteEcheance(m, now);
  if (retourEnRetard(m, now)) return `Retour prévu le ${fmtDate(m.retour_prevu)}`;
  return null;
}

const nomPourPdf = () => nomAgent() || loadAccess()?.nom || '';

async function partagerFiche(m: Materiel, etape: 'remise' | 'retour'): Promise<string | null> {
  try {
    const { fichePdf } = await import('./pdf');
    const f = fichePdf(m, etape, { agent: nomPourPdf(), signature: null, signeA: null, cree: new Date(), entreprise: entreprisePdf() });
    const e = await partagerFichier(f, f.name);
    return e === 'annule' ? null : 'Fiche PDF prête.';
  } catch {
    return 'Le PDF n’a pas pu être créé.';
  }
}

/** Détail d'un matériel : ce que c'est, son état, et la signature de l'agent si elle est attendue. */
export function FicheMateriel({ m, onClose, onToast }: { m: Materiel; onClose: () => void; onToast: (t: string) => void }) {
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = maintenant();
  const etape = aSigner(m);
  const vehicule = m.genre === 'vehicule';
  const ech = texteEcheance(m, now);
  const lignes: [string, string][] = [
    [vehicule ? 'Immatriculation' : 'Numéro', m.numero || '—'],
    ...(vehicule && m.modele ? ([['Modèle', m.modele]] as [string, string][]) : []),
    ...(vehicule && m.km_remise !== null ? ([['Kilomètres à la remise', `${m.km_remise.toLocaleString('fr-FR')} km`]] as [string, string][]) : []),
    ...(vehicule && m.carte_carburant ? ([['Carte carburant', m.carte_carburant]] as [string, string][]) : []),
    ['Pour', NOM_METIER[m.metier]],
    ['Remis le', `${fmtDate(m.remis_le)}${m.remise_par ? ` par ${m.remise_par}` : ''} · ${NOM_ETAT[m.etat_remise]}`],
    ...(m.retour_prevu && !m.rendu_le ? ([['Retour prévu le', fmtDate(m.retour_prevu)]] as [string, string][]) : []),
    ...(ech ? ([[m.echeance_quoi || 'Échéance', `${fmtDate(m.echeance)} · ${ech.split(' : ')[1]}`]] as [string, string][]) : []),
    ...(m.rendu_le ? ([['Rendu le', `${fmtDate(m.rendu_le)}${m.etat_retour ? ` · ${NOM_ETAT[m.etat_retour]}` : ''}`]] as [string, string][]) : []),
    ...(m.note ? ([['Note', m.note]] as [string, string][]) : []),
  ];
  const confirmer = async () => {
    if (!etape || !sig) return;
    setBusy(true);
    const err = await confirmerMateriel(m.id, etape, sig);
    setBusy(false);
    if (err) return onToast(err);
    vibrer();
    onToast(etape === 'remise' ? `${m.nom} : réception confirmée.` : `${m.nom} : retour confirmé.`);
    onClose();
  };
  return (
    <Modal title={libelle(m)} onClose={onClose}>
      <div className="mat-fiche">
        <dl className="mat-kv">
          {lignes.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {etape ? (
          <section className="mat-signer" aria-label={etape === 'remise' ? 'Confirmer la réception' : 'Confirmer le retour'}>
            <h3>{etape === 'remise' ? 'As-tu bien reçu ce matériel ?' : 'As-tu bien rendu ce matériel ?'}</h3>
            <p className="ds-hint">
              {etape === 'remise'
                ? 'Vérifie le numéro et l’état, puis signe : la fiche de remise est alors complète pour toi et ton entreprise.'
                : 'Ton entreprise a noté le retour. Vérifie, puis signe la fiche de retour.'}
            </p>
            <PadSignature onChange={setSig} />
            <button className="ds-btn primary wide" disabled={!sig || busy} onClick={() => void confirmer()}>
              <Icon name="check" size={20} />
              {busy ? 'Envoi…' : etape === 'remise' ? 'Je confirme avoir reçu ce matériel' : 'Je confirme avoir rendu ce matériel'}
            </button>
          </section>
        ) : (
          <p className="ds-hint">
            {m.retour_confirme_le
              ? `Retour confirmé le ${new Date(m.retour_confirme_le).toLocaleDateString('fr-FR')}.`
              : m.recu_le
                ? `Réception confirmée le ${new Date(m.recu_le).toLocaleDateString('fr-FR')}.`
                : ''}
          </p>
        )}
        <div className="mat-actions">
          <button className="ds-btn" onClick={() => void partagerFiche(m, 'remise').then((t) => t && onToast(t))}>
            <Icon name="file" size={18} /> Fiche de remise (PDF)
          </button>
          {m.rendu_le && (
            <button className="ds-btn" onClick={() => void partagerFiche(m, 'retour').then((t) => t && onToast(t))}>
              <Icon name="file" size={18} /> Fiche de retour (PDF)
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Liste de matériel (lignes) ; un toucher ouvre la fiche. */
export function ListeMateriel({ liste, onToast }: { liste: Materiel[]; onToast: (t: string) => void }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const now = maintenant();
  const m = liste.find((x) => x.id === ouvert) ?? null;
  return (
    <>
      <div className="ds-list">
        {liste.map((x) => {
          const a = attention(x, now);
          const rouge = !!a && (aSigner(x) !== null || echeanceDe(x, now)?.niveau === 'depassee' || retourEnRetard(x, now));
          return (
            <Ligne
              key={x.id}
              icon={x.genre === 'vehicule' ? 'car' : 'tool'}
              badgeClass={a ? (rouge ? 'mat-ico-alerte' : 'mat-ico-proche') : ''}
              title={x.nom}
              sub={
                <>
                  {[x.numero, x.genre === 'vehicule' ? x.modele : ''].filter(Boolean).join(' · ') || 'Sans numéro'}
                  {x.rendu_le ? ` · rendu le ${fmtDate(x.rendu_le)}` : ''}
                  {a && <span className={`mat-alerte ${rouge ? 'rouge' : ''}`}>{a}</span>}
                </>
              }
              onClick={() => setOuvert(x.id)}
              label={`${x.nom}${x.numero ? ` ${x.numero}` : ''}${a ? ` : ${a}` : ''}`}
            />
          );
        })}
      </div>
      {m && <FicheMateriel m={m} onClose={() => setOuvert(null)} onToast={onToast} />}
    </>
  );
}

/** Section « Mon matériel » de l'accueil d'une mission : rien si l'agent n'a rien reçu pour ce métier. */
export function MonMateriel({ metier, onToast }: { metier: Metier; onToast: (t: string) => void }) {
  const { liste, erreur } = useMateriel();
  const ici = pourMetier(liste, metier).filter((m) => chezLAgent(m) || aSigner(m));
  if (!ici.length) return null;
  const now = maintenant();
  const n = ici.filter((m) => attention(m, now)).length;
  return (
    <section className="mat" id="mon-materiel" aria-label="Mon matériel">
      <h2 className="ds-section-title">
        <span>Mon matériel</span>
        {n > 0 && <span className="mat-compte">{n} à voir</span>}
      </h2>
      <ListeMateriel liste={ici} onToast={onToast} />
      {erreur && <p className="ds-hint">{erreur}</p>}
    </section>
  );
}

/** Menu : tout le matériel de l'agent, tous métiers, y compris ce qu'il a rendu récemment. */
export function ToutMonMateriel({ onClose, onToast }: { onClose: () => void; onToast: (t: string) => void }) {
  const { liste, lu, erreur } = useMateriel();
  return (
    <Modal title="Mon matériel" onClose={onClose}>
      {liste.length ? (
        <ListeMateriel liste={liste} onToast={onToast} />
      ) : (
        <p className="ds-hint">Aucun matériel remis pour l’instant. Ton entreprise l’ajoute depuis son espace administrateur.</p>
      )}
      <p className="ds-hint">{erreur ?? (lu ? `Mis à jour à ${new Date(lu).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : '')}</p>
    </Modal>
  );
}

/** En haut de l'accueil d'une mission, quand le matériel demande quelque chose : un rappel qui mène à la liste. */
export function RappelMateriel({ metier }: { metier: Metier }) {
  const { liste } = useMateriel();
  const now = maintenant();
  const ici = pourMetier(liste, metier).filter((m) => attention(m, now));
  if (!ici.length) return null;
  const signer = ici.filter((m) => aSigner(m)).length;
  const autres = ici.length - signer;
  const txt = [signer ? `${signer} à confirmer` : '', autres ? `${autres} échéance${autres > 1 ? 's' : ''} ou retour à voir` : ''].filter(Boolean).join(', ');
  return (
    <button type="button" className="ds-alert attention mat-rappel" onClick={() => document.getElementById('mon-materiel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
      <Icon name="tool" size={22} />
      <span>
        <b>Mon matériel</b>
        {txt}
      </span>
      <Icon name="down" size={20} />
    </button>
  );
}
