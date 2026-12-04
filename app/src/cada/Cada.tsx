/**
 * Fiches CADA dans l'appli : l'ASP remplit la fiche d'après le calcul du chantier et l'envoie aux annonceurs de son
 * équipe (une fiche chacun) ; l'annonceur la lit et la signe sur son téléphone ; chacun retrouve ses fiches en PDF.
 */
import { useEffect, useMemo, useState } from 'react';
import { entreprisePdf } from '../access/entreprise';
import type { Chantier } from '../asp/chantier';
import { PadSignature } from '../asp/ExportPdf';
import { partagerFichier } from '../asp/partage';
import type { Resultat } from '../asp/rules';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { loadManifest } from '../lib/data';
import { NOM_ROLE, presents, type MonEquipe } from '../equipes/equipes';
import { vibrer } from '../lib/vibrer';
import {
  aSignerCada,
  colonnesCada,
  dateCourte,
  envoyerCada,
  erreurColonne,
  ligneDeA,
  signerCada,
  useCada,
  type ColonneCada,
  type FicheCada,
} from './cada';

const heureMaintenant = () => new Date().toTimeString().slice(0, 5);
const heureDe = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

async function partagerCada(f: FicheCada): Promise<string | null> {
  try {
    const { ficheCadaPdf } = await import('./pdf');
    const fichier = ficheCadaPdf(f, entreprisePdf());
    const e = await partagerFichier(fichier, fichier.name);
    return e === 'annule' ? null : `Fiche CADA n° ${f.numero} en PDF prête.`;
  } catch {
    return 'Le PDF n’a pas pu être créé.';
  }
}

/** Le contenu de la fiche, comme sur le papier (pour la lire avant de signer). */
function ContenuFiche({ f }: { f: Pick<FicheCada, 'numero' | 'date' | 'heure' | 'chantier' | 'ligne_de' | 'ligne_a' | 'colonnes' | 'asp_nom'> }) {
  return (
    <div className="cada-fiche">
      <dl className="mat-kv">
        <div>
          <dt>Fiche n°</dt>
          <dd>{f.numero || '—'}</dd>
        </div>
        <div>
          <dt>ASP</dt>
          <dd>{f.asp_nom}</dd>
        </div>
        <div>
          <dt>Date, heure</dt>
          <dd>
            {dateCourte(f.date)}
            {f.heure ? ` à ${f.heure}` : ''}
          </dd>
        </div>
        <div>
          <dt>Chantier</dt>
          <dd>{f.chantier}</dd>
        </div>
        <div>
          <dt>Ligne</dt>
          <dd>{[f.ligne_de, f.ligne_a].filter(Boolean).join(' à ') || '—'}</dd>
        </div>
      </dl>
      <TableCada colonnes={f.colonnes} />
    </div>
  );
}

function TableCada({ colonnes }: { colonnes: ColonneCada[] }) {
  const rangs: [string, (c: ColonneCada) => string][] = [
    ['Côté-sens', (c) => c.cote_sens || '—'],
    ['Voie(s)', (c) => c.voies],
    ['Délai de dégagement', (c) => `${c.degagement} s`],
    ['+ Marge de sécurité', (c) => `${c.marge} s`],
    ['= Délai d’annonce', (c) => `${c.delai} s`],
    ['Vitesse maxi', (c) => `${c.vitesse} km/h`],
    ['Distance d’annonce', (c) => `${c.distance} m`],
  ];
  return (
    <table className="cada-table" aria-label="Calcul de distance d’annonce">
      <tbody>
        {rangs.map(([lib, val]) => (
          <tr key={lib} className={lib.startsWith('Distance') ? 'cada-distance' : ''}>
            <th scope="row">{lib}</th>
            {colonnes.map((c, i) => (
              <td key={i}>{val(c)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** ASP : remplir la fiche d'après le calcul du chantier et l'envoyer aux annonceurs de l'équipe. */
export function EnvoyerCada(p: { equipe: MonEquipe; chantier: Chantier | null; resultat: Resultat | null; onClose: () => void; onToast: (t: string) => void }) {
  const calcul = useMemo(() => (p.chantier && p.resultat ? colonnesCada(p.chantier, p.resultat) : []), [p.chantier, p.resultat]);
  const ligne = ligneDeA(p.chantier?.ligneNom ?? null);
  const code = p.chantier?.ligne ?? null;
  const sansNom = !p.chantier?.ligneNom;
  const [chantier, setChantier] = useState(p.chantier?.nom || p.equipe.chantier);
  const [heure, setHeure] = useState(heureMaintenant);
  const [de, setDe] = useState(ligne.de);
  const [a, setA] = useState(ligne.a);
  const [colonnes, setColonnes] = useState<ColonneCada[]>(calcul);
  const [gardees, setGardees] = useState<Set<number>>(() => new Set(calcul.slice(0, 3).map((_, i) => i)));
  const destinataires = presents(p.equipe).filter((m) => !m.moi && m.code);
  const [choisis, setChoisis] = useState<Set<string>>(() => new Set(destinataires.filter((m) => m.role === 'annonceur' || m.role === 'doublon').map((m) => m.id)));
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Chantier sans nom de ligne gardé : celui des données de la carte (« Ligne de Paris-Lyon à Marseille-St-Charles »).
  useEffect(() => {
    if (!sansNom || !code || !p.resultat) return;
    let fini = false;
    void loadManifest()
      .then((m) => {
        const nom = m.lines[code]?.n;
        if (fini || !nom) return;
        const l = ligneDeA(nom);
        setDe((x) => x || l.de);
        setA((x) => x || l.a);
        const parNom = colonnesCada({ ligneNom: nom }, p.resultat!);
        setColonnes((cs) => cs.map((c, i) => (/^Sens (dé)?croissant$/.test(c.cote_sens) && parNom[i] ? { ...c, cote_sens: parNom[i].cote_sens } : c)));
      })
      .catch(() => undefined);
    return () => {
      fini = true;
    };
  }, [sansNom, code, p.resultat]);

  const retenues = colonnes.filter((_, i) => gardees.has(i));
  const erreurs = retenues.map(erreurColonne).filter((x): x is string => !!x);
  const manque = !chantier.trim()
    ? 'Indique le nom du chantier.'
    : !retenues.length
      ? 'Choisis au moins une colonne.'
      : retenues.length > 3
        ? 'Trois colonnes au plus, comme sur la fiche.'
        : erreurs[0] ?? (!choisis.size ? 'Choisis au moins un annonceur.' : !sig ? 'Signe la fiche.' : null);

  const changer = (i: number, champ: 'cote_sens' | 'voies', v: string) => setColonnes(colonnes.map((c, k) => (k === i ? { ...c, [champ]: v } : c)));
  const basculer = <T,>(s: Set<T>, v: T) => {
    const n = new Set(s);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };

  const envoyer = async () => {
    if (manque || !sig) return;
    setBusy(true);
    setMsg(null);
    const r = await envoyerCada(
      p.equipe.id,
      { chantier: chantier.trim(), heure, ligne_de: de.trim(), ligne_a: a.trim(), colonnes: retenues, asp_signature: sig },
      destinataires.filter((m) => choisis.has(m.id)).map((m) => m.id),
    );
    setBusy(false);
    if ('erreur' in r) {
      setMsg(r.erreur);
      return;
    }
    vibrer();
    const nums = r.fiches.map((f) => f.numero);
    p.onToast(
      `${nums.length > 1 ? `Fiches CADA n° ${nums[0]} à ${nums[nums.length - 1]} envoyées` : `Fiche CADA n° ${nums[0]} envoyée`} : chaque annonceur la signe sur son téléphone.`,
    );
    p.onClose();
  };

  return (
    <Modal title="Fiche CADA à faire signer" onClose={p.onClose}>
      <p className="ds-hint">
        Une fiche par annonceur, envoyée sur son téléphone : il la lit et la signe. Tu vois qui a signé, et ton chef aussi.
      </p>
      {!calcul.length ? (
        <p className="ds-alert attention">Le calcul du chantier n’est pas fini : règle les voies, les vitesses et le délai de dégagement d’abord.</p>
      ) : (
        <>
          <div className="cada-champs">
            <label className="cada-field">
              <span>Nom du chantier</span>
              <input className="asp-input" value={chantier} onChange={(e) => setChantier(e.target.value)} maxLength={120} />
            </label>
            <label className="cada-field">
              <span>Heure</span>
              <input className="asp-input" type="time" value={heure} onChange={(e) => setHeure(e.target.value)} />
            </label>
            <label className="cada-field">
              <span>Ligne, de</span>
              <input className="asp-input" value={de} onChange={(e) => setDe(e.target.value)} maxLength={120} />
            </label>
            <label className="cada-field">
              <span>à</span>
              <input className="asp-input" value={a} onChange={(e) => setA(e.target.value)} maxLength={120} />
            </label>
          </div>

          <h3 className="cada-titre">Colonnes de la fiche {colonnes.length > 3 ? '(trois au plus)' : ''}</h3>
          {colonnes.map((c, i) => (
            <fieldset key={i} className={`cada-colonne ${gardees.has(i) ? '' : 'off'}`}>
              <legend>
                <label className="mat-coche">
                  <input type="checkbox" checked={gardees.has(i)} onChange={() => setGardees(basculer(gardees, i))} />
                  Colonne {i + 1} · {c.distance} m
                </label>
              </legend>
              <label className="cada-field">
                <span>Côté-sens (à vérifier)</span>
                <input className="asp-input" value={c.cote_sens} onChange={(e) => changer(i, 'cote_sens', e.target.value)} maxLength={60} aria-label={`Côté-sens, colonne ${i + 1}`} />
              </label>
              <label className="cada-field">
                <span>Voie(s)</span>
                <input className="asp-input" value={c.voies} onChange={(e) => changer(i, 'voies', e.target.value)} maxLength={60} aria-label={`Voies, colonne ${i + 1}`} />
              </label>
              <p className="cada-calcul">
                {c.degagement} s + {c.marge} s = <b>{c.delai} s</b> · {c.vitesse} km/h → <b>{c.distance} m</b>
              </p>
            </fieldset>
          ))}

          <h3 className="cada-titre">Annonceurs</h3>
          {destinataires.length === 0 ? (
            <p className="ds-hint">Personne dans l’équipe n’a de code d’accès : la fiche ne peut être envoyée à personne.</p>
          ) : (
            <fieldset className="mat-utilise" aria-label="Annonceurs qui reçoivent la fiche">
              {destinataires.map((m) => (
                <label key={m.id} className="mat-coche">
                  <input type="checkbox" checked={choisis.has(m.id)} onChange={() => setChoisis(basculer(choisis, m.id))} />
                  {m.nom} · {NOM_ROLE[m.role]}
                </label>
              ))}
            </fieldset>
          )}

          <div className="mat-signer">
            <h3>Ta signature (ASP)</h3>
            <PadSignature onChange={setSig} />
          </div>
          {manque && <p className="ds-hint">{manque}</p>}
          {msg && (
            <p className="ds-alert attention" role="alert">
              {msg}
            </p>
          )}
          <button className="ds-btn primary wide" disabled={!!manque || busy} onClick={() => void envoyer()}>
            <Icon name="share" size={20} /> Envoyer à {choisis.size} annonceur{choisis.size > 1 ? 's' : ''}
          </button>
        </>
      )}
    </Modal>
  );
}

/** Les fiches envoyées pour une équipe : signée ou en attente, et le PDF. */
export function SuiviCada({ equipe, onToast }: { equipe: string; onToast: (t: string) => void }) {
  const { envoyees } = useCada();
  const ici = envoyees.filter((f) => f.equipe_id === equipe);
  if (!ici.length) return null;
  const signees = ici.filter((f) => f.signe_le).length;
  return (
    <div className="cada-suivi">
      <h3>
        Fiches CADA · {signees} signée{signees > 1 ? 's' : ''} sur {ici.length}
      </h3>
      <ul aria-label="Fiches CADA envoyées">
        {ici.map((f) => (
          <li key={f.id} aria-label={`Fiche ${f.numero} ${f.annonceur_nom} : ${f.signe_le ? 'signée' : 'en attente'}`}>
            <span>
              <b>
                n° {f.numero} · {f.annonceur_nom}
              </b>
              <small className={f.signe_le ? 'cada-ok' : 'cada-attente'}>{f.signe_le ? `Signée à ${heureDe(f.signe_le)}` : 'En attente de sa signature'}</small>
            </span>
            <button className="ds-btn text" onClick={() => void partagerCada(f).then((t) => t && onToast(t))} aria-label={`PDF de la fiche ${f.numero}`}>
              PDF
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Annonceur : lire la fiche reçue et la signer sur son téléphone. */
export function SignerCada({ f, onClose, onToast }: { f: FicheCada; onClose: () => void; onToast: (t: string) => void }) {
  const [sig, setSig] = useState<string | null>(null);
  const [lu, setLu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const signer = async () => {
    if (!sig || !lu) return;
    setBusy(true);
    const e = await signerCada(f.id, sig);
    setBusy(false);
    if (e) {
      setMsg(e);
      return;
    }
    vibrer();
    onToast(`Fiche CADA n° ${f.numero} signée : ton ASP le voit.`);
    onClose();
  };
  return (
    <Modal title={`Fiche CADA n° ${f.numero}`} onClose={onClose}>
      <ContenuFiche f={f} />
      {f.signe_le ? (
        <p className="ds-alert info">Signée le {new Date(f.signe_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.</p>
      ) : (
        <div className="mat-signer">
          <label className="mat-coche">
            <input type="checkbox" checked={lu} onChange={(e) => setLu(e.target.checked)} />
            J’ai lu la fiche : côtés, voies et distances d’annonce
          </label>
          <h3>Ta signature</h3>
          <PadSignature onChange={setSig} />
          {msg && (
            <p className="ds-alert attention" role="alert">
              {msg}
            </p>
          )}
          <button className="ds-btn primary wide" disabled={!sig || !lu || busy} onClick={() => void signer()}>
            Je signe la fiche CADA
          </button>
        </div>
      )}
      <div className="mat-actions">
        <button className="ds-btn" onClick={() => void partagerCada(f).then((t) => t && onToast(t))}>
          <Icon name="file" size={20} /> PDF
        </button>
      </div>
    </Modal>
  );
}

/** Sur l'accueil : une fiche CADA reçue attend ma signature. */
export function RappelCada({ onToast }: { onToast: (t: string) => void }) {
  const e = useCada();
  const [ouverte, setOuverte] = useState<FicheCada | null>(null);
  const attente = aSignerCada(e);
  return (
    <>
      {attente.length > 0 && (
        <button type="button" className="ds-alert attention mat-rappel" onClick={() => setOuverte(attente[0])}>
          <Icon name="file" size={22} />
          <span>
            <b>Fiche CADA à signer</b>
            {attente.length > 1 ? `${attente.length} fiches` : `n° ${attente[0].numero} de ${attente[0].asp_nom} · ${attente[0].chantier}`}
          </span>
          <Icon name="right" size={20} />
        </button>
      )}
      {ouverte && <SignerCada f={ouverte} onClose={() => setOuverte(null)} onToast={onToast} />}
    </>
  );
}

/** Menu : toutes mes fiches CADA (reçues et envoyées), avec le PDF. */
export function MesFichesCada({ onClose, onToast }: { onClose: () => void; onToast: (t: string) => void }) {
  const { recues, envoyees, erreur } = useCada();
  const [ouverte, setOuverte] = useState<FicheCada | null>(null);
  const ligne = (f: FicheCada, recue: boolean) => (
      <button key={f.id} className="ds-row" onClick={() => (recue ? setOuverte(f) : void partagerCada(f).then((t) => t && onToast(t)))}>
        <span className="ds-row-txt">
          <b>
            n° {f.numero} · {recue ? `de ${f.asp_nom}` : f.annonceur_nom}
          </b>
          <small>
            {f.chantier} · {dateCourte(f.date)} · {f.signe_le ? `signée à ${heureDe(f.signe_le)}` : recue ? 'à signer' : 'en attente de signature'}
          </small>
        </span>
        <Icon name="right" size={18} />
      </button>
  );
  return (
    <Modal title="Fiches CADA" onClose={onClose}>
      {!recues.length && !envoyees.length && <p className="ds-hint">Aucune fiche CADA ces 14 derniers jours.</p>}
      {recues.length > 0 && (
        <>
          <h3 className="cada-titre">Reçues</h3>
          <div className="ds-list" role="list" aria-label="Fiches CADA reçues">
            {recues.map((f) => ligne(f, true))}
          </div>
        </>
      )}
      {envoyees.length > 0 && (
        <>
          <h3 className="cada-titre">Envoyées</h3>
          <div className="ds-list" role="list" aria-label="Fiches CADA envoyées par moi">
            {envoyees.map((f) => ligne(f, false))}
          </div>
        </>
      )}
      {erreur && <p className="ds-hint">{erreur}</p>}
      {ouverte && <SignerCada f={ouverte} onClose={() => setOuverte(null)} onToast={onToast} />}
    </Modal>
  );
}
