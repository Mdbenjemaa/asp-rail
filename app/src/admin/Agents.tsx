/**
 * Onglet « Agents » : une fiche par code d'accès (une personne ou une équipe). La liste dit qui est en poste,
 * sur quel chantier, qui est en ligne ; la fiche donne le code à partager, la case « chef d'équipe », les téléphones,
 * l'historique des chantiers et prises de poste, et, à part, couper ou supprimer le code.
 */
import { useMemo, useState } from 'react';
import { dureeTexte, formatCode } from '../access/gate';
import { Interrupteur } from '../asp/ui';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { initiales, jourHeure, partagerCode, quand, type Teinte } from './commun';
import { Pastille } from './Pastille';
import { codeActif, depuis, enLigne, statutAgent, termine, type Code, type DonneesAdmin, type Statut } from './donnees';
import { sb } from './client';
import { effacerDossierAgent, type DocumentAdmin } from './docs';
import { DossierAgent } from './Documents';
import { ExportHeures } from './Export';

const DUREES: [number | null, string][] = [
  [1, '1 heure'],
  [24, '1 jour'],
  [168, '7 jours'],
  [720, '30 jours'],
  [null, 'Sans limite'],
];
const HORS_LIGNE: [number, string][] = [
  [0, 'Réseau obligatoire'],
  [24, '24 heures'],
  [168, '7 jours'],
  [720, '30 jours'],
];
const TEINTE: Record<Statut['k'], Teinte> = { 'en-poste': 'vert', mission: 'orange', chantier: 'bleu', 'en-ligne': 'bleu', vu: 'gris', jamais: 'gris', coupe: 'rouge', fini: 'rouge' };

interface Props {
  entreprise: { id: string; nom: string };
  d: DonneesAdmin;
  now: number;
  onMsg: (m: string) => void;
  /** Change les codes affichés tout de suite (avant la prochaine lecture). */
  majCodes: (f: (codes: Code[]) => Code[]) => void;
  recharger: () => void;
  /** Fiche ouverte, création ouverte : tenues par l'écran (« Aujourd'hui » peut les ouvrir). */
  fiche: string | null;
  setFiche: (id: string | null) => void;
  creer: boolean;
  setCreer: (v: boolean) => void;
  /** Ouvre le matériel : une fiche, ou l'attribution à un agent. */
  onMateriel: (o: { id?: string; agent?: string }) => void;
  /** Dossier personnel : qui dépose (adresse de l'admin), et mise à jour des documents affichés. */
  par: string;
  majDocuments: (f: (x: DocumentAdmin[]) => DocumentAdmin[]) => void;
}

export function Agents(p: Props) {
  const [filtre, setFiltre] = useState<'actifs' | 'arretes' | 'tous'>('actifs');
  const [cherche, setCherche] = useState('');
  const { d, fiche, setFiche, creer, setCreer } = p;
  const codes = d.codes;
  const liste = useMemo(() => {
    const q = cherche.trim().toLowerCase();
    return codes
      .filter((c) => (filtre === 'tous' ? true : filtre === 'actifs' ? codeActif(c, p.now) : !codeActif(c, p.now)))
      .filter((c) => !q || c.nom.toLowerCase().includes(q) || c.code.toLowerCase().includes(q.replace(/[^a-z0-9]/g, '')));
  }, [codes, filtre, cherche, p.now]);
  const maj = (c: Code) => p.majCodes((cur) => cur.map((x) => (x.id === c.id ? c : x)));
  const ouverte = codes.find((c) => c.id === fiche) ?? null;

  return (
    <div className="adm-page">
      <button className="ds-btn primary wide adm-ajouter" onClick={() => setCreer(true)}>
        <Icon name="plus" size={20} /> Nouvel agent
      </button>
      <ExportHeures entreprise={p.entreprise} codes={codes} now={p.now} onMsg={p.onMsg} />
      <div className="adm-filtres">
        <div className="ds-chips" role="radiogroup" aria-label="Agents affichés">
          {(
            [
              ['actifs', 'Actifs'],
              ['arretes', 'Arrêtés'],
              ['tous', 'Tous'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={filtre === v} className="ds-chip" onClick={() => setFiltre(v)}>
              {l}
            </button>
          ))}
        </div>
        {codes.length > 6 && (
          <input className="asp-input adm-cherche" type="search" placeholder="Chercher un nom" aria-label="Chercher un agent" value={cherche} onChange={(e) => setCherche(e.target.value)} />
        )}
      </div>
      {!liste.length ? (
        <p className="adm-vide">{codes.length ? 'Aucun agent ici.' : 'Aucun agent pour le moment : crée un code pour chaque personne (ou équipe).'}</p>
      ) : (
        <div className="ds-list adm-agents" role="list" aria-label="Agents">
          {liste.map((c) => {
            const s = statutAgent(c, d, p.now);
            return (
              <button key={c.id} role="listitem" className="ds-row" onClick={() => setFiche(c.id)} aria-label={`${c.nom} : ${s.texte}`}>
                <span className={`adm-avatar ${TEINTE[s.k]}`} aria-hidden>
                  {initiales(c.nom)}
                </span>
                <span className="ds-row-txt">
                  <b>
                    {c.nom}
                    {c.chef && <span className="adm-badge">Chef d’équipe</span>}
                    {c.demo && <span className="adm-badge">Démo</span>}
                  </b>
                  <small>
                    <span className={`adm-etat ${TEINTE[s.k]}`}>{s.texte}</span>
                    {'chantier' in s && s.chantier ? ` · ${s.chantier}` : ''}
                  </small>
                </span>
                <span className="ds-row-end">
                  <Icon name="right" size={20} />
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p className="ds-hint">Mis à jour toutes les 30 secondes. Un code par personne : tu sais qui utilise l’appli, et tu peux couper un seul accès.</p>

      {creer && (
        <NouvelAgent
          entreprise={p.entreprise}
          onClose={() => setCreer(false)}
          onMsg={p.onMsg}
          onCree={(c) => {
            p.majCodes((cur) => [c, ...cur]);
            p.recharger();
          }}
        />
      )}
      {ouverte && (
        <FicheAgent
          c={ouverte}
          d={d}
          now={p.now}
          onClose={() => setFiche(null)}
          onMsg={p.onMsg}
          onMateriel={p.onMateriel}
          dossier={<DossierAgent c={ouverte} d={d} now={p.now} par={p.par} entreprise={p.entreprise.id} onMsg={p.onMsg} majDocuments={p.majDocuments} />}
          onMaj={maj}
          onSupprime={() => {
            p.majCodes((cur) => cur.filter((x) => x.id !== ouverte.id));
            setFiche(null);
          }}
        />
      )}
    </div>
  );
}

const HINT_DEMO = 'Pour montrer l’appli : elle s’ouvre avec un chantier, des missions et une équipe fictifs, et n’envoie rien (ni présence, ni dossier).';

function NouvelAgent(p: { entreprise: { id: string }; onClose: () => void; onMsg: (m: string) => void; onCree: (c: Code) => void }) {
  const [nom, setNom] = useState('');
  const [duree, setDuree] = useState<number | null>(null);
  const [horsLigne, setHorsLigne] = useState(720);
  const [chef, setChef] = useState(false);
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cree, setCree] = useState<Code | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const creer = async () => {
    setBusy(true);
    setErr(null);
    const { data, error } = await sb().rpc('asp_creer_code', { p_nom: nom.trim(), p_duree_h: duree, p_hors_ligne_h: horsLigne, p_entreprise: p.entreprise.id });
    if (error) {
      setBusy(false);
      return setErr(error.message || 'Création impossible.');
    }
    let c = data as Code;
    if (chef || demo) {
      const patch = { ...(chef ? { chef: true } : {}), ...(demo ? { demo: true } : {}) };
      const r = await sb().from('asp_codes').update(patch).eq('id', c.id);
      if (!r.error) c = { ...c, ...patch };
    }
    setBusy(false);
    setCree(c);
    p.onCree(c);
  };

  return (
    <Modal title={cree ? 'Code créé' : 'Nouvel agent'} onClose={p.onClose}>
      {cree ? (
        <div className="adm-form">
          <p>
            Code de <b>{cree.nom}</b>
            {cree.chef ? ' (chef d’équipe)' : ''}
            {cree.demo ? ' (démo)' : ''} :
          </p>
          <p className="adm-gros-code">{formatCode(cree.code)}</p>
          <p className="ds-hint">{cree.expire_le ? `Valable jusqu’au ${quand(cree.expire_le)}.` : 'Sans limite de durée.'} Envoie-le : le lien remplit le code tout seul.</p>
          <button className="ds-btn primary wide" onClick={() => void partagerCode(cree, p.onMsg)}>
            <Icon name="share" size={20} /> Envoyer le code
          </button>
          <button className="ds-btn wide" onClick={p.onClose}>
            Terminé
          </button>
        </div>
      ) : (
        <form
          className="adm-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (nom.trim()) void creer();
          }}
        >
          <label className="adm-label" htmlFor="adm-nom">
            Nom de la personne ou de l’équipe
          </label>
          <input id="adm-nom" className="asp-input" placeholder="Ex. : Karim B." maxLength={60} value={nom} onChange={(e) => setNom(e.target.value)} autoFocus />
          <span className="adm-label">Durée du code</span>
          <div className="ds-chips" role="radiogroup" aria-label="Durée du code">
            {DUREES.map(([v, l]) => (
              <button type="button" key={l} role="radio" aria-checked={duree === v} className="ds-chip" onClick={() => setDuree(v)}>
                {l}
              </button>
            ))}
          </div>
          <label className="adm-label" htmlFor="adm-hl">
            Utilisation sans réseau
          </label>
          <select id="adm-hl" className="asp-input" value={horsLigne} onChange={(e) => setHorsLigne(Number(e.target.value))}>
            {HORS_LIGNE.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <Interrupteur checked={chef} onChange={setChef} label="Chef d’équipe" hint="Voit son équipe sur les chantiers partagés (qui est en poste) et fait l’appel." />
          <Interrupteur checked={demo} onChange={setDemo} label="Code démo" hint={HINT_DEMO} />
          {err && (
            <p className="ds-hint error" role="alert">
              {err}
            </p>
          )}
          <button className="ds-btn primary wide" disabled={busy || !nom.trim()}>
            {busy ? 'Création…' : 'Créer le code'}
          </button>
        </form>
      )}
    </Modal>
  );
}

function FicheAgent(p: {
  c: Code;
  d: DonneesAdmin;
  now: number;
  onClose: () => void;
  onMsg: (m: string) => void;
  onMateriel: Props['onMateriel'];
  dossier: React.ReactNode;
  onMaj: (c: Code) => void;
  onSupprime: () => void;
}) {
  const { c, d, now } = p;
  const s = statutAgent(c, d, now);
  const actif = codeActif(c, now);
  const tel = d.appareils.filter((a) => a.code_id === c.id);
  const nomSession = new Map(d.sessions.map((x) => [x.id, x.nom]));
  const histo = d.journal.filter((j) => j.code_id === c.id).slice(0, 30);
  const mat = d.materiel.filter((m) => m.code_id === c.id && !m.rendu_le);
  const h = c.hors_ligne_h ?? 720;

  // Affiché tout de suite ; remis comme avant si le serveur refuse.
  const changer = async (patch: Partial<Code>, ok: string) => {
    p.onMaj({ ...c, ...patch });
    const { error } = await sb().from('asp_codes').update(patch).eq('id', c.id);
    if (error) {
      p.onMaj(c);
      return p.onMsg('Modification impossible.');
    }
    p.onMsg(ok);
  };
  const couper = (coupe: boolean) => {
    // Réactiver un code arrivé à sa fin : il repart sans limite de durée.
    const patch: Partial<Code> = { coupe_le: coupe ? new Date().toISOString() : null };
    if (!coupe && termine(c, Date.now())) patch.expire_le = null;
    void changer(
      patch,
      coupe
        ? `Code de ${c.nom} coupé : l’appli se ferme dans la minute sur ses téléphones connectés${h ? ` (sans réseau : au plus tard après ${dureeTexte(h)})` : ''}.`
        : `Code de ${c.nom} réactivé${patch.expire_le === null ? ', sans limite de durée' : ''}.`,
    );
  };
  const supprimer = async () => {
    if (!window.confirm(`Supprimer le code de ${c.nom} ? Il ne pourra plus servir, et son dossier personnel sera effacé.`)) return;
    // Les fichiers du dossier d'abord (les lignes partent avec le code).
    await effacerDossierAgent(c.id);
    const { error } = await sb().from('asp_codes').delete().eq('id', c.id);
    if (error) return p.onMsg('Suppression impossible.');
    p.onMsg(`Code de ${c.nom} supprimé.`);
    p.onSupprime();
  };

  return (
    <Modal title={c.nom} onClose={p.onClose}>
      <div className="adm-fiche">
        <p className={`adm-statut ${TEINTE[s.k]}`}>
          <Pastille t={TEINTE[s.k]}>{s.texte}</Pastille>
          {'chantier' in s && s.chantier && <span>{s.chantier}</span>}
        </p>

        <section className="adm-bloc" aria-label="Code d’accès">
          <div className="adm-code-ligne">
            <code className="adm-gros-code">{formatCode(c.code)}</code>
            {actif && (
              <button className="ds-btn primary" onClick={() => void partagerCode(c, p.onMsg)}>
                <Icon name="share" size={18} /> Envoyer
              </button>
            )}
          </div>
          <small>
            {c.coupe_le ? `Coupé le ${quand(c.coupe_le)}` : termine(c, now) ? `Fini depuis le ${quand(c.expire_le!)}` : c.expire_le ? `Jusqu’au ${quand(c.expire_le)}` : 'Sans limite de durée'}
            {' · '}
            {h === 0 ? 'réseau obligatoire' : `${dureeTexte(h)} sans réseau`} · créé {depuis(c.cree_le, now)}
          </small>
        </section>

        <Interrupteur
          checked={!!c.chef}
          onChange={(v) => void changer({ chef: v }, v ? `${c.nom} est chef d’équipe : il voit son équipe et fait l’appel sur les chantiers partagés.` : `${c.nom} n’est plus chef d’équipe.`)}
          label="Chef d’équipe"
          hint="Voit son équipe sur les chantiers partagés (qui est en poste, depuis quand) et fait l’appel."
        />
        <Interrupteur
          checked={!!c.demo}
          onChange={(v) => void changer({ demo: v }, v ? `Le code de ${c.nom} ouvre maintenant la démo (à la prochaine saisie du code).` : `Le code de ${c.nom} n’ouvre plus la démo.`)}
          label="Code démo"
          hint={HINT_DEMO}
        />

        <h3 className="adm-sous-titre">Matériel ({mat.length})</h3>
        {mat.length > 0 && (
          <ul className="adm-lignes" aria-label={`Matériel de ${c.nom}`}>
            {mat.map((m) => (
              <li key={m.id}>
                <button className="adm-lien" onClick={() => p.onMateriel({ id: m.id })}>
                  {m.nom}
                  {m.numero ? ` · ${m.numero}` : ''}
                </button>
                <small>{m.recu_le ? `reçu le ${new Date(m.recu_le).toLocaleDateString('fr-FR')}` : 'à confirmer'}</small>
              </li>
            ))}
          </ul>
        )}
        <button className="ds-btn wide" onClick={() => p.onMateriel({ agent: c.id })}>
          <Icon name="tool" size={18} /> Attribuer du matériel
        </button>

        {p.dossier}

        <h3 className="adm-sous-titre">Téléphones ({tel.length})</h3>
        {!tel.length ? (
          <p className="adm-vide">Pas encore utilisé sur un téléphone.</p>
        ) : (
          <ul className="adm-lignes" aria-label={`Téléphones de ${c.nom}`}>
            {tel.map((a) => (
              <li key={a.id}>
                <span>{a.agent || 'Téléphone'}</span>
                <small>{enLigne(a.dernier, now) ? 'en ligne' : `vu ${depuis(a.dernier, now)}`}</small>
              </li>
            ))}
          </ul>
        )}

        <h3 className="adm-sous-titre">Historique (7 jours)</h3>
        {!histo.length ? (
          <p className="adm-vide">Rien sur les chantiers partagés ces 7 derniers jours.</p>
        ) : (
          <ol className="adm-journal">
            {histo.map((j) => (
              <li key={j.id}>
                <time>{jourHeure(j.t, now)}</time>
                <span>
                  {j.etat}
                  <small>{nomSession.get(j.session_id)}</small>
                </span>
              </li>
            ))}
          </ol>
        )}

        <h3 className="adm-sous-titre">Gérer le code</h3>
        <div className="adm-actions">
          <button className="ds-btn" onClick={() => couper(actif)}>
            {actif ? 'Couper le code' : 'Réactiver le code'}
          </button>
          <button className="ds-btn danger-tonal" onClick={() => void supprimer()}>
            Supprimer
          </button>
        </div>
      </div>
    </Modal>
  );
}
