/**
 * Fiches CADA dans l'appli : l'ASP remplit la fiche d'après le calcul du chantier et l'envoie aux annonceurs (une
 * fiche chacun) : ceux de son équipe d'annonce, ou des agents de l'entreprise qu'il choisit ; l'annonceur la lit et la
 * signe sur son téléphone, ou sur celui de l'ASP s'il n'a pas de code d'accès ; chacun retrouve ses fiches en PDF.
 */
import { useEffect, useMemo, useState } from 'react';
import { entreprisePdf } from '../access/entreprise';
import { calculChantier, type Chantier } from '../asp/chantier';
import { chantierDuJour } from '../asp/etat';
import { PadSignature } from '../asp/ExportPdf';
import { partagerFichier } from '../asp/partage';
import type { Resultat } from '../asp/rules';
import { useActif, useChantiers } from '../asp/store';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { loadManifest } from '../lib/data';
import { jeSuisAsp, jourIso, NOM_ROLE, presents, type MonEquipe } from '../equipes/equipes';
import { equipeDuMoment, useMonEquipe } from '../equipes/monEquipe';
import { vibrer } from '../lib/vibrer';
import {
  agentsCada,
  aSignerCada,
  colonnesCada,
  dateCourte,
  erreurColonne,
  ligneDeA,
  remplirCada,
  signerCada,
  texteFichesFaites,
  useCada,
  type AgentCada,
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

/** Un annonceur sans code d'accès, qui signe sur le téléphone de l'ASP. */
interface SurPlace {
  cle: number;
  nom: string;
  sig: string | null;
}

/** L'équipe d'annonce dont je suis l'ASP aujourd'hui (ou la nuit d'hier), s'il y en a une. */
function monEquipeDuJour(equipes: MonEquipe[]): MonEquipe | null {
  const e = equipeDuMoment(equipes);
  return e && jeSuisAsp(e) && e.date <= jourIso(new Date()) ? e : null;
}

/**
 * ASP : remplir la fiche d'après le calcul du chantier et l'envoyer aux annonceurs : ceux de l'équipe d'annonce (s'il
 * y en a une), des agents de l'entreprise choisis par leur nom, et ceux sans code d'accès, qui signent sur ce téléphone.
 */
export function EnvoyerCada(p: { equipe: MonEquipe | null; chantier: Chantier | null; resultat: Resultat | null; onClose: () => void; onToast: (t: string) => void }) {
  const calcul = useMemo(() => (p.chantier && p.resultat ? colonnesCada(p.chantier, p.resultat) : []), [p.chantier, p.resultat]);
  const ligne = ligneDeA(p.chantier?.ligneNom ?? null);
  const code = p.chantier?.ligne ?? null;
  const sansNom = !p.chantier?.ligneNom;
  const [chantier, setChantier] = useState(p.chantier?.nom || p.equipe?.chantier || '');
  const [heure, setHeure] = useState(heureMaintenant);
  const [de, setDe] = useState(ligne.de);
  const [a, setA] = useState(ligne.a);
  const [colonnes, setColonnes] = useState<ColonneCada[]>(calcul);
  const [gardees, setGardees] = useState<Set<number>>(() => new Set(calcul.slice(0, 3).map((_, i) => i)));
  const membres = p.equipe ? presents(p.equipe).filter((m) => !m.moi) : [];
  const destinataires = membres.filter((m) => m.code);
  const sansCode = membres.filter((m) => !m.code);
  const [choisis, setChoisis] = useState<Set<string>>(() => new Set(destinataires.filter((m) => m.role === 'annonceur' || m.role === 'doublon').map((m) => m.id)));
  const [agents, setAgents] = useState<AgentCada[]>([]);
  const [choixAgent, setChoixAgent] = useState(false);
  const [surPlace, setSurPlace] = useState<SurPlace[]>([]);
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
  const total = choisis.size + agents.length + surPlace.length;
  const nomManque = surPlace.some((x) => !x.nom.trim());
  const sansSig = surPlace.find((x) => x.nom.trim() && !x.sig);
  const manque = !chantier.trim()
    ? 'Indique le nom du chantier.'
    : !retenues.length
      ? 'Choisis au moins une colonne.'
      : retenues.length > 3
        ? 'Trois colonnes au plus, comme sur la fiche.'
        : (erreurs[0] ??
          (!total
            ? 'Choisis au moins un annonceur.'
            : total > 30
              ? 'Trente annonceurs au plus par envoi.'
              : !sig
                ? 'Signe la fiche.'
                : nomManque
                  ? 'Écris le nom de chaque annonceur qui signe sur ton téléphone.'
                  : sansSig
                    ? `Fais signer ${sansSig.nom.trim()} sur ton téléphone.`
                    : null));
  const ajouterSurPlace = (nom = '') => setSurPlace((l) => [...l, { cle: Date.now() + l.length, nom, sig: null }]);
  const changerSurPlace = (cle: number, x: Partial<SurPlace>) => setSurPlace((l) => l.map((y) => (y.cle === cle ? { ...y, ...x } : y)));
  const pris = new Set([...membres.map((m) => m.nom), ...agents.map((a) => a.nom)]);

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
    const r = await remplirCada(
      p.equipe?.id ?? null,
      { chantier: chantier.trim(), heure, ligne_de: de.trim(), ligne_a: a.trim(), colonnes: retenues, asp_signature: sig },
      {
        membres: destinataires.filter((m) => choisis.has(m.id)).map((m) => m.id),
        agents: agents.map((x) => x.id),
        surPlace: surPlace.map((x) => ({ nom: x.nom.trim(), signature: x.sig! })),
      },
    );
    setBusy(false);
    if ('erreur' in r) {
      setMsg(r.erreur);
      return;
    }
    vibrer();
    p.onToast(texteFichesFaites(r.fiches));
    p.onClose();
  };

  return (
    <Modal title="Fiche CADA à faire signer" onClose={p.onClose}>
      <p className="ds-hint">
        {p.equipe
          ? 'Une fiche par annonceur, envoyée sur son téléphone : il la lit et la signe. Tu vois qui a signé, et ton chef aussi.'
          : 'Pas d’équipe d’annonce importée : choisis les annonceurs parmi les agents de l’entreprise. Celui qui n’a pas de code d’accès signe sur ton téléphone.'}
      </p>
      {!calcul.length ? (
        <p className="ds-alert attention">
          {p.chantier
            ? 'Le calcul du chantier n’est pas fini : règle les voies, les vitesses et le délai de dégagement d’abord.'
            : 'Prépare d’abord ton chantier du jour (ligne, voies, vitesses, délai de dégagement) : la fiche reprend son calcul.'}
        </p>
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
          {destinataires.length > 0 && (
            <fieldset className="mat-utilise" aria-label="Annonceurs qui reçoivent la fiche">
              {destinataires.map((m) => (
                <label key={m.id} className="mat-coche">
                  <input type="checkbox" checked={choisis.has(m.id)} onChange={() => setChoisis(basculer(choisis, m.id))} />
                  {m.nom} · {NOM_ROLE[m.role]}
                </label>
              ))}
            </fieldset>
          )}
          {agents.length > 0 && (
            <ul className="cada-pour" aria-label="Agents de l’entreprise qui reçoivent la fiche">
              {agents.map((x) => (
                <li key={x.id}>
                  <span>
                    <b>{x.nom}</b>
                    <small>Signe sur son téléphone</small>
                  </span>
                  <button className="ds-btn text" onClick={() => setAgents(agents.filter((y) => y.id !== x.id))} aria-label={`Enlever ${x.nom}`}>
                    Enlever
                  </button>
                </li>
              ))}
            </ul>
          )}
          {surPlace.map((x, i) => (
            <fieldset key={x.cle} className="cada-sur-place" aria-label={`Annonceur qui signe sur ton téléphone ${i + 1}`}>
              <div className="cada-sur-place-tete">
                <b>Signe sur ton téléphone</b>
                <button className="ds-btn text" onClick={() => setSurPlace(surPlace.filter((y) => y.cle !== x.cle))} aria-label={`Enlever l’annonceur ${i + 1}`}>
                  Enlever
                </button>
              </div>
              <label className="cada-field">
                <span>Nom, prénom de l’annonceur</span>
                <input className="asp-input" value={x.nom} onChange={(e) => changerSurPlace(x.cle, { nom: e.target.value })} maxLength={120} aria-label={`Nom de l’annonceur ${i + 1}`} />
              </label>
              <p className="ds-hint">Tends-lui ton téléphone : il lit la fiche ci-dessus et signe ici.</p>
              <PadSignature onChange={(v) => changerSurPlace(x.cle, { sig: v })} label={`Signature de l’annonceur ${i + 1}`} />
            </fieldset>
          ))}
          {sansCode.filter((m) => !surPlace.some((x) => x.nom.trim() === m.nom)).length > 0 && (
            <div className="cada-sans-code" aria-label="Membres de l’équipe sans code d’accès">
              {sansCode
                .filter((m) => !surPlace.some((x) => x.nom.trim() === m.nom))
                .map((m) => (
                  <button key={m.id} className="ds-btn wide" onClick={() => ajouterSurPlace(m.nom)}>
                    <Icon name="edit" size={18} /> {m.nom} : pas de code, signe sur ton téléphone
                  </button>
                ))}
            </div>
          )}
          <div className="cada-ajouts">
            <button className="ds-btn wide" onClick={() => setChoixAgent(true)}>
              <Icon name="plus" size={20} /> Agent de l’entreprise
            </button>
            <button className="ds-btn wide" onClick={() => ajouterSurPlace()}>
              <Icon name="edit" size={20} /> Annonceur sans code d’accès
            </button>
          </div>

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
            <Icon name="share" size={20} />{' '}
            {total && total === surPlace.length
              ? total > 1
                ? `Enregistrer les ${total} fiches signées`
                : 'Enregistrer la fiche signée'
              : `Envoyer à ${total} annonceur${total > 1 ? 's' : ''}`}
          </button>
        </>
      )}
      {choixAgent && (
        <ChoixAgent
          pris={pris}
          onClose={() => setChoixAgent(false)}
          onChoix={(x) => {
            setAgents((l) => [...l, x]);
            setChoixAgent(false);
          }}
        />
      )}
    </Modal>
  );
}

/** Choisir un agent de l'entreprise par son nom. */
function ChoixAgent(p: { pris: Set<string>; onClose: () => void; onChoix: (a: AgentCada) => void }) {
  const [liste, setListe] = useState<AgentCada[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let fini = false;
    void agentsCada().then((r) => {
      if (fini) return;
      if ('erreur' in r) setErr(r.erreur);
      else setListe(r.agents);
    });
    return () => {
      fini = true;
    };
  }, []);
  const cherche = q.trim().toLowerCase();
  const visibles = (liste ?? []).filter((c) => !p.pris.has(c.nom) && (!cherche || c.nom.toLowerCase().includes(cherche)));
  return (
    <Modal title="Agent de l’entreprise" onClose={p.onClose}>
      <p className="ds-hint">Il reçoit la fiche sur son téléphone et la signe. Ceux du planning d’aujourd’hui sont en premier.</p>
      <input className="asp-input" type="search" placeholder="Nom de l’agent" aria-label="Chercher un agent" value={q} onChange={(ev) => setQ(ev.target.value)} />
      {err && (
        <p className="ds-hint eqa-err" role="alert">
          {err}
        </p>
      )}
      {liste === null && !err ? (
        <p className="ds-hint">Chargement…</p>
      ) : (
        <ul className="eqa-candidats" aria-label="Agents">
          {visibles.map((c) => (
            <li key={c.id}>
              <button className="ds-row" onClick={() => p.onChoix(c)} aria-label={c.nom}>
                <span className="ds-row-txt">
                  <b>{c.nom}</b>
                  <small>{c.planning ? `Au planning : ${c.planning}` : 'Pas au planning aujourd’hui'}</small>
                </span>
                <Icon name="plus" size={20} />
              </button>
            </li>
          ))}
          {liste && !visibles.length && <li className="ds-hint">Personne ne correspond. Un annonceur sans code d’accès signe sur ton téléphone.</li>}
        </ul>
      )}
    </Modal>
  );
}

/** Les fiches envoyées pour une équipe (ou, sans équipe, celles de ce jour) : signée ou en attente, et le PDF. */
export function SuiviCada({ equipe, jour, onToast }: { equipe: string | null; jour?: string; onToast: (t: string) => void }) {
  const { envoyees } = useCada();
  const ici = envoyees.filter((f) => (equipe ? f.equipe_id === equipe : !f.equipe_id && f.date === jour));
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
              <small className={f.signe_le ? 'cada-ok' : 'cada-attente'}>
                {f.signe_le ? `Signée ${f.sur_place ? 'sur ton téléphone ' : ''}à ${heureDe(f.signe_le)}` : 'En attente de sa signature'}
              </small>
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

/**
 * Sur l'accueil (annonce, côté ASP), quand je ne suis l'ASP d'aucune équipe d'annonce aujourd'hui : remplir une fiche
 * CADA quand même, et suivre celles du jour. (Avec une équipe, le bouton est dans « Mon équipe d'annonce ».)
 */
export function CadaAccueil({ cada, onToast }: { cada: { c: Chantier; r: Resultat } | null; onToast: (t: string) => void }) {
  const { equipes } = useMonEquipe();
  const [ouverte, setOuverte] = useState(false);
  const [jour] = useState(() => jourIso(new Date()));
  if (monEquipeDuJour(equipes)) return null;
  return (
    <section className="cada-accueil" aria-label="Fiche CADA">
      <h2 className="ds-section-title">
        <span>Fiche CADA</span>
      </h2>
      <div className="ds-card">
        <p className="ds-hint">D’après le calcul de ton chantier. Chaque annonceur la signe sur son téléphone, ou sur le tien s’il n’a pas de code d’accès.</p>
        <button className="ds-btn primary wide" onClick={() => setOuverte(true)}>
          <Icon name="file" size={20} /> Fiche CADA à faire signer
        </button>
        <SuiviCada equipe={null} jour={jour} onToast={onToast} />
      </div>
      {ouverte && <EnvoyerCada equipe={null} chantier={cada?.c ?? null} resultat={cada?.r ?? null} onClose={() => setOuverte(false)} onToast={onToast} />}
    </section>
  );
}

/** Nouvelle fiche depuis le menu : avec mon équipe du jour si j'en suis l'ASP, sinon sans équipe ; chantier du jour. */
function NouvelleFiche({ onClose, onToast }: { onClose: () => void; onToast: (t: string) => void }) {
  const list = useChantiers();
  const actif = useActif();
  const { equipes } = useMonEquipe();
  const c = chantierDuJour(list, actif);
  const r = useMemo(() => (c ? calculChantier(c) : null), [c]);
  return <EnvoyerCada equipe={monEquipeDuJour(equipes)} chantier={c} resultat={r} onClose={onClose} onToast={onToast} />;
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
  const [nouvelle, setNouvelle] = useState(false);
  const ligne = (f: FicheCada, recue: boolean) => (
      <button key={f.id} className="ds-row" onClick={() => (recue ? setOuverte(f) : void partagerCada(f).then((t) => t && onToast(t)))}>
        <span className="ds-row-txt">
          <b>
            n° {f.numero} · {recue ? `de ${f.asp_nom}` : f.annonceur_nom}
          </b>
          <small>
            {f.chantier} · {dateCourte(f.date)} ·{' '}
            {f.signe_le ? `signée ${f.sur_place ? 'sur ton téléphone ' : ''}à ${heureDe(f.signe_le)}` : recue ? 'à signer' : 'en attente de signature'}
          </small>
        </span>
        <Icon name="right" size={18} />
      </button>
  );
  return (
    <Modal title="Fiches CADA" onClose={onClose}>
      <button className="ds-btn primary wide" onClick={() => setNouvelle(true)}>
        <Icon name="file" size={20} /> Nouvelle fiche CADA
      </button>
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
      {nouvelle && <NouvelleFiche onClose={() => setNouvelle(false)} onToast={onToast} />}
    </Modal>
  );
}
