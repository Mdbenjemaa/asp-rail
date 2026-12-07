/**
 * Espace administrateur, documents. Onglet « Chantiers » › « Documents » : un sac à documents par chantier (ISF, CSF,
 * PPSPS, plan de prévention, livret des accès…) que tous les agents de l'entreprise ouvrent dans l'appli, avec qui a
 * lu quoi et quand ; nouvelle version, retrait, chantier rangé. Dans la fiche d'un agent : son dossier personnel
 * (habilitations, accès aux emprises), rempli par lui ou par l'admin.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import {
  CATEGORIES_CHANTIER,
  CATEGORIES_PERSO,
  dateCourte,
  jourLocal,
  parCategorie,
  texteLu,
  textePeriode,
  texteTaille,
  validite,
  type CategorieChantier,
  type CategoriePerso,
  type DocAgent,
} from '../documents/documents';
import { Lecteur } from '../documents/Lecteur';
import { fmtLine } from '../lib/format';
import { sb } from './client';
import type { Teinte } from './commun';
import {
  agentsConcernes,
  chantierVisible,
  chargerLectures,
  deposerAdmin,
  lecteurs,
  retirerAdmin,
  supprimerChantierDocs,
  telechargerAdmin,
  texteLecteurs,
  typeFichier,
  type DocChantierAdmin,
  type DocumentAdmin,
  type LectureAdmin,
} from './docs';
import type { Code, DonneesAdmin } from './donnees';
import { Pastille } from './Pastille';

type Maj<T> = (f: (x: T[]) => T[]) => void;
const pluriel = (n: number, mot: string) => (n ? `${n} ${mot}${n > 1 ? 's' : ''}` : `aucun ${mot}`);
const ajouteLe = (iso: string) => dateCourte(jourLocal(Date.parse(iso)));

/** Un document de l'admin dans la forme que lit le lecteur de l'appli (avec son chemin de stockage). */
function versLecteur(d: DocumentAdmin): DocAgent & { chemin: string } {
  return {
    id: d.id,
    chantier_id: d.chantier_id,
    categorie: d.categorie,
    titre: d.titre,
    reference: d.reference,
    valide_du: d.valide_du,
    valide_au: d.valide_au,
    nom_fichier: d.nom_fichier,
    type: d.type,
    taille: d.taille,
    remplace: !!d.remplace_id,
    ajoute_par: d.ajoute_par,
    par_agent: d.par_agent,
    cree_le: d.cree_le,
    lu_le: null,
    chemin: d.chemin,
  };
}
const fichierAdmin = (d: DocAgent) => telechargerAdmin((d as DocAgent & { chemin: string }).chemin, d.nom_fichier, d.type);

/** Le lecteur plein écran, posé à la racine de la page (au-dessus des fenêtres). */
function LecteurAdmin({ d, onClose, onMsg, onRetirer }: { d: DocumentAdmin; onClose: () => void; onMsg: (m: string) => void; onRetirer?: () => void }) {
  const doc = useMemo(() => versLecteur(d), [d]);
  return createPortal(<Lecteur doc={doc} onClose={onClose} onToast={onMsg} charger={fichierAdmin} onRetirer={onRetirer} texteRetirer="Retirer ce document" />, document.body);
}

/* ---------- Formulaire d'un document (ajout ou nouvelle version) ---------- */

function FormDocument(p: {
  titre: string;
  perso: boolean;
  /** Nouvelle version : catégorie et nom repris de l'ancien document. */
  ancien?: DocumentAdmin;
  onClose: () => void;
  onValider: (x: { categorie: CategorieChantier | CategoriePerso; titre: string; reference: string; valide_au: string; fichier: File }) => Promise<void>;
}) {
  const cats = p.perso ? CATEGORIES_PERSO : CATEGORIES_CHANTIER;
  const [categorie, setCategorie] = useState<CategorieChantier | CategoriePerso>(p.ancien?.categorie ?? cats[0].id);
  const [titre, setTitre] = useState(p.ancien?.titre ?? '');
  const [reference, setReference] = useState('');
  const [fin, setFin] = useState('');
  const [fichier, setFichier] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const aide = cats.find((c) => c.id === categorie)?.aide;
  const choisir = (f: File | null) => {
    setErr(f && !typeFichier(f) ? 'Seuls les PDF et les photos (JPEG, PNG) sont acceptés.' : null);
    setFichier(f && typeFichier(f) ? f : null);
    // Le nom du fichier sert de nom au document si rien n'est écrit.
    if (f && !titre.trim()) setTitre(f.name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').slice(0, 160));
  };
  return (
    <Modal title={p.titre} onClose={p.onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!fichier || !titre.trim()) return;
          setBusy(true);
          setErr(null);
          p.onValider({ categorie, titre, reference, valide_au: fin, fichier })
            .then(p.onClose)
            .catch((x: unknown) => setErr(x instanceof Error ? x.message : 'Document non enregistré.'))
            .finally(() => setBusy(false));
        }}
      >
        {p.ancien && (
          <p className="ds-hint">
            Remplace « {p.ancien.titre} »{p.ancien.reference ? ` (${p.ancien.reference})` : ''}. L’ancienne version est retirée ; les agents voient la nouvelle « à lire ».
          </p>
        )}
        <label className="adm-label" htmlFor="adm-doc-cat">
          Sorte de document
        </label>
        <select id="adm-doc-cat" className="asp-input" value={categorie} onChange={(e) => setCategorie(e.target.value as CategorieChantier)} disabled={!!p.ancien}>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
        </select>
        {aide && <small className="muted">{aide}</small>}
        <label className="adm-label" htmlFor="adm-doc-titre">
          Nom du document
        </label>
        <input
          id="adm-doc-titre"
          className="asp-input"
          value={titre}
          maxLength={160}
          onChange={(e) => setTitre(e.target.value)}
          placeholder={p.perso ? 'Ex. : carte TES annonceur' : 'Ex. : ISF n° 3 · Activité voie'}
        />
        <label className="adm-label" htmlFor="adm-doc-ref">
          Référence ou indice (facultatif)
        </label>
        <input id="adm-doc-ref" className="asp-input" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} placeholder="Ex. : Indice 2" />
        <label className="adm-label" htmlFor="adm-doc-fin">
          Fin de validité (facultatif)
        </label>
        <input id="adm-doc-fin" className="asp-input" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
        <small className="muted">{p.perso ? 'Un mois avant, l’agent et toi êtes prévenus.' : 'Une fois la date passée, le document est signalé périmé.'}</small>
        <label className="adm-label" htmlFor="adm-doc-fichier">
          Fichier (PDF ou photo, 20 Mo au plus)
        </label>
        <input id="adm-doc-fichier" className="asp-input" type="file" accept="application/pdf,image/*" onChange={(e) => choisir(e.target.files?.[0] ?? null)} />
        {fichier && (
          <small>
            {fichier.name} · {texteTaille(fichier.size)}
          </small>
        )}
        {err && (
          <p className="ds-hint error" role="alert">
            {err}
          </p>
        )}
        <button className="ds-btn primary wide" disabled={busy || !fichier || !titre.trim()}>
          {busy ? 'Envoi…' : p.ancien ? 'Déposer la nouvelle version' : 'Déposer le document'}
        </button>
      </form>
    </Modal>
  );
}

/* ---------- Onglet : les sacs à documents des chantiers ---------- */

interface Props {
  entreprise: { id: string; nom: string };
  d: DonneesAdmin;
  now: number;
  /** Qui dépose (adresse de l'admin). */
  par: string;
  onMsg: (m: string) => void;
  majChantiers: Maj<DocChantierAdmin>;
  majDocuments: Maj<DocumentAdmin>;
  fiche: string | null;
  setFiche: (id: string | null) => void;
}

export function DocumentsChantiers(p: Props) {
  const { d, now } = p;
  const [filtre, setFiltre] = useState<'cours' | 'ranges'>('cours');
  const [creer, setCreer] = useState(false);
  const jour = jourLocal(now);
  const liste = d.docChantiers.filter((c) => (filtre === 'cours' ? !c.range_le : !!c.range_le));
  const ouvert = d.docChantiers.find((c) => c.id === p.fiche) ?? null;
  return (
    <div className="adm-page">
      <button className="ds-btn primary wide adm-ajouter" onClick={() => setCreer(true)}>
        <Icon name="plus" size={20} /> Nouveau sac à documents
      </button>
      <div className="adm-filtres">
        <div className="ds-chips" role="radiogroup" aria-label="Sacs affichés">
          {(
            [
              ['cours', 'En cours'],
              ['ranges', 'Rangés'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={filtre === v} className="ds-chip" onClick={() => setFiltre(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {!liste.length ? (
        <p className="adm-vide">{filtre === 'cours' ? 'Aucun sac à documents en cours.' : 'Aucun sac rangé.'}</p>
      ) : (
        <div className="ds-list" role="list" aria-label="Sacs à documents des chantiers">
          {liste.map((c) => {
            const docs = d.documents.filter((x) => x.chantier_id === c.id);
            const perimes = docs.filter((x) => validite(x.valide_au, jour)?.niveau === 'perime').length;
            const visible = chantierVisible(c, jour);
            return (
              <button key={c.id} role="listitem" className="ds-row" onClick={() => p.setFiche(c.id)}>
                <span className={`ds-row-ico ${visible ? 'navy' : ''}`}>
                  <Icon name="file" size={20} />
                </span>
                <span className="ds-row-txt">
                  <b>{c.nom}</b>
                  <small>
                    {[
                      c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null,
                      textePeriode(c),
                      pluriel(docs.length, 'document'),
                      perimes ? `${perimes} périmé${perimes > 1 ? 's' : ''}` : null,
                      !visible && !c.range_le ? 'fini : plus montré aux agents' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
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
      <p className="ds-hint">
        Tous les agents de l’entreprise voient les sacs en cours dans l’appli (Documents) et peuvent les garder sur leur téléphone pour les lire sans réseau. Quand un
        agent appuie sur « J’ai lu », son nom et l’heure s’affichent ici. Un sac disparaît des téléphones 7 jours après la fin du chantier, ou quand tu le ranges.
      </p>
      {creer && (
        <FormSac
          entreprise={p.entreprise.id}
          par={p.par}
          onClose={() => setCreer(false)}
          onFait={(c) => {
            p.majChantiers((l) => [c, ...l]);
            p.onMsg(`Sac « ${c.nom} » créé : ajoute ses documents.`);
            p.setFiche(c.id);
          }}
        />
      )}
      {ouvert && (
        <FicheSac
          key={ouvert.id}
          c={ouvert}
          d={d}
          now={now}
          par={p.par}
          entreprise={p.entreprise.id}
          onClose={() => p.setFiche(null)}
          onMsg={p.onMsg}
          majChantiers={p.majChantiers}
          majDocuments={p.majDocuments}
        />
      )}
    </div>
  );
}

function FormSac(p: { entreprise: string; par: string; initial?: DocChantierAdmin; onClose: () => void; onFait: (c: DocChantierAdmin) => void }) {
  const i = p.initial;
  const [nom, setNom] = useState(i?.nom ?? '');
  const [ligne, setLigne] = useState(i?.ligne ?? '');
  const [lieu, setLieu] = useState(i?.lieu ?? '');
  const [du, setDu] = useState(i?.du ?? '');
  const [au, setAu] = useState(i?.au ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const envoyer = async () => {
    if (du && au && au < du) return setErr('La fin du chantier est avant son début.');
    setBusy(true);
    setErr(null);
    const champs = { nom: nom.trim().slice(0, 120), ligne: ligne.replace(/\s+/g, '').slice(0, 40) || null, lieu: lieu.trim().slice(0, 120) || null, du: du || null, au: au || null };
    const s = sb().from('asp_doc_chantiers');
    const r = i
      ? await s.update(champs).eq('id', i.id).select('*').single()
      : await s
          .insert({ ...champs, entreprise_id: p.entreprise, cree_par: p.par.slice(0, 120) || null })
          .select('*')
          .single();
    setBusy(false);
    if (r.error || !r.data) return setErr(i ? 'Modification impossible.' : 'Création impossible. Vérifie le réseau.');
    p.onFait(r.data as DocChantierAdmin);
    p.onClose();
  };
  return (
    <Modal title={i ? 'Modifier le chantier' : 'Nouveau sac à documents'} onClose={p.onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (nom.trim()) void envoyer();
        }}
      >
        <label className="adm-label" htmlFor="adm-sac-nom">
          Nom du chantier
        </label>
        <input id="adm-sac-nom" className="asp-input" value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} placeholder="Ex. : RVB Lieusaint – Melun" autoFocus />
        <label className="adm-label" htmlFor="adm-sac-ligne">
          Ligne (facultatif)
        </label>
        <input id="adm-sac-ligne" className="asp-input" inputMode="numeric" value={ligne} maxLength={12} onChange={(e) => setLigne(e.target.value)} placeholder="Ex. : 830000" />
        <label className="adm-label" htmlFor="adm-sac-lieu">
          Lieu (facultatif)
        </label>
        <input id="adm-sac-lieu" className="asp-input" value={lieu} maxLength={120} onChange={(e) => setLieu(e.target.value)} placeholder="Ex. : entre Lieusaint et Melun" />
        <div className="adm-deux">
          <span>
            <label className="adm-label" htmlFor="adm-sac-du">
              Début
            </label>
            <input id="adm-sac-du" className="asp-input" type="date" value={du} onChange={(e) => setDu(e.target.value)} />
          </span>
          <span>
            <label className="adm-label" htmlFor="adm-sac-au">
              Fin
            </label>
            <input id="adm-sac-au" className="asp-input" type="date" value={au} onChange={(e) => setAu(e.target.value)} />
          </span>
        </div>
        {err && (
          <p className="ds-hint error" role="alert">
            {err}
          </p>
        )}
        <button className="ds-btn primary wide" disabled={busy || !nom.trim()}>
          {busy ? 'Enregistrement…' : i ? 'Enregistrer' : 'Créer le sac'}
        </button>
      </form>
    </Modal>
  );
}

function FicheSac(p: {
  c: DocChantierAdmin;
  d: DonneesAdmin;
  now: number;
  par: string;
  entreprise: string;
  onClose: () => void;
  onMsg: (m: string) => void;
  majChantiers: Maj<DocChantierAdmin>;
  majDocuments: Maj<DocumentAdmin>;
}) {
  const { c, d, now } = p;
  const jour = jourLocal(now);
  const docs = d.documents.filter((x) => x.chantier_id === c.id);
  const ids = docs.map((x) => x.id).join(',');
  const agents = agentsConcernes(d.codes, now);
  const [lectures, setLectures] = useState<LectureAdmin[] | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [ajout, setAjout] = useState<DocumentAdmin | true | null>(null);
  const [lire, setLire] = useState<DocumentAdmin | null>(null);
  const [modifier, setModifier] = useState(false);
  const visible = chantierVisible(c, jour);

  // Les « J'ai lu » : relus à l'ouverture, quand les documents changent, puis toutes les 30 secondes.
  useEffect(() => {
    let fini = false;
    const relire = () =>
      chargerLectures(ids ? ids.split(',') : [])
        .then((l) => !fini && setLectures(l))
        .catch(() => !fini && setLectures([]));
    void relire();
    const t = setInterval(() => document.visibilityState === 'visible' && void relire(), 30_000);
    return () => {
      fini = true;
      clearInterval(t);
    };
  }, [ids]);

  const deposer = async (x: { categorie: CategorieChantier | CategoriePerso; titre: string; reference: string; valide_au: string; fichier: File }, ancien?: DocumentAdmin) => {
    const doc = await deposerAdmin({ ...x, entreprise: p.entreprise, chantier_id: c.id, remplace: ancien, par: p.par });
    p.majDocuments((l) => [doc, ...l.filter((y) => y.id !== ancien?.id)]);
    setDetail(doc.id);
    p.onMsg(ancien ? `Nouvelle version de « ${doc.titre} » déposée : les agents la voient à lire.` : `« ${doc.titre} » déposé dans le sac.`);
  };
  const retirer = async (x: DocumentAdmin) => {
    if (!window.confirm(`Retirer « ${x.titre} » du sac ? Les agents ne le verront plus et le fichier sera effacé.`)) return;
    try {
      await retirerAdmin(x);
      p.majDocuments((l) => l.filter((y) => y.id !== x.id));
      setLire(null);
      p.onMsg(`« ${x.titre} » retiré.`);
    } catch (e) {
      p.onMsg(e instanceof Error ? e.message : 'Retrait impossible.');
    }
  };
  const ranger = async (oui: boolean) => {
    const range_le = oui ? new Date().toISOString() : null;
    const { error } = await sb().from('asp_doc_chantiers').update({ range_le }).eq('id', c.id);
    if (error) return p.onMsg('Modification impossible.');
    p.majChantiers((l) => l.map((y) => (y.id === c.id ? { ...y, range_le } : y)));
    p.onMsg(oui ? `Sac « ${c.nom} » rangé : il disparaît des téléphones à leur prochaine mise à jour.` : `Sac « ${c.nom} » remis en cours.`);
  };
  const supprimer = async () => {
    if (!window.confirm(`Supprimer le sac « ${c.nom} », ses ${docs.length} documents et les lectures ? C’est définitif.`)) return;
    try {
      await supprimerChantierDocs(c);
      p.majDocuments((l) => l.filter((y) => y.chantier_id !== c.id));
      p.majChantiers((l) => l.filter((y) => y.id !== c.id));
      p.onMsg(`Sac « ${c.nom} » supprimé.`);
      p.onClose();
    } catch (e) {
      p.onMsg(e instanceof Error ? e.message : 'Suppression impossible.');
    }
  };

  return (
    <Modal title={c.nom} onClose={p.onClose}>
      <div className="adm-fiche">
        <section className="adm-bloc" aria-label="Le chantier">
          <b>{[c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, c.lieu].filter(Boolean).join(' · ') || 'Chantier'}</b>
          <small>
            {[textePeriode(c), c.range_le ? `rangé le ${ajouteLe(c.range_le)}` : visible ? 'montré à tous les agents de l’entreprise' : 'fini : plus montré aux agents'].filter(Boolean).join(' · ')}
          </small>
        </section>

        <button className="ds-btn primary wide" onClick={() => setAjout(true)}>
          <Icon name="plus" size={20} /> Ajouter un document
        </button>

        {!docs.length && <p className="adm-vide">Le sac est vide : dépose l’ISF, la CSF, le PPSPS, le plan de prévention, le livret des accès…</p>}
        {parCategorie(docs).map((g) => (
          <section key={g.categorie} aria-label={g.nom}>
            <h3 className="adm-sous-titre">{g.nom}</h3>
            <ul className="adm-docs">
              {g.docs.map((x) => {
                const v = validite(x.valide_au, jour);
                const l = lectures ? lecteurs(x.id, lectures, agents) : null;
                const teinte: Teinte = !l ? 'gris' : !l.pasLu.length ? 'vert' : l.lu.length ? 'orange' : 'rouge';
                const ouvert = detail === x.id;
                return (
                  <li key={x.id} className={`adm-doc ${ouvert ? 'ouvert' : ''}`}>
                    <button className="adm-doc-tete" aria-expanded={ouvert} onClick={() => setDetail(ouvert ? null : x.id)}>
                      <span className="adm-doc-txt">
                        <b>{x.titre}</b>
                        <small className={v?.niveau === 'perime' ? 'adm-rouge' : v?.niveau === 'bientot' ? 'adm-orange' : ''}>
                          {[x.reference, v?.texte, x.remplace_id ? 'nouvelle version' : null, `déposé le ${ajouteLe(x.cree_le)}`].filter(Boolean).join(' · ')}
                        </small>
                      </span>
                      <Pastille t={teinte}>{l ? texteLecteurs(l) : '…'}</Pastille>
                    </button>
                    {ouvert && (
                      <div className="adm-doc-detail">
                        <div className="adm-actions">
                          <button className="ds-btn" onClick={() => setLire(x)}>
                            <Icon name="file" size={18} /> Ouvrir
                          </button>
                          <button className="ds-btn" onClick={() => setAjout(x)}>
                            Nouvelle version
                          </button>
                        </div>
                        {l && (
                          <>
                            <h4>Ont lu ({l.lu.length})</h4>
                            {l.lu.length ? (
                              <ul className="adm-lignes" aria-label={`Ont lu « ${x.titre} »`}>
                                {l.lu.map((y) => (
                                  <li key={y.code_id}>
                                    <span>{y.nom}</span>
                                    <small>{texteLu(y.lu_le).replace(/^Lu /, '')}</small>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="adm-vide">Personne pour l’instant.</p>
                            )}
                            <h4>Pas encore lu ({l.pasLu.length})</h4>
                            {l.pasLu.length ? <p className="adm-pas-lu">{l.pasLu.map((y) => y.nom).join(', ')}</p> : <p className="adm-vide">Tout le monde l’a lu.</p>}
                          </>
                        )}
                        <button className="ds-btn text danger" onClick={() => void retirer(x)}>
                          <Icon name="trash" size={18} /> Retirer du sac
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <h3 className="adm-sous-titre">Gérer le sac</h3>
        <div className="adm-actions">
          <button className="ds-btn" onClick={() => setModifier(true)}>
            Modifier
          </button>
          <button className="ds-btn" onClick={() => void ranger(!c.range_le)}>
            {c.range_le ? 'Remettre en cours' : 'Ranger'}
          </button>
        </div>
        {c.range_le && (
          <button className="ds-btn danger-tonal wide" onClick={() => void supprimer()}>
            Supprimer le sac et ses documents
          </button>
        )}
      </div>
      {ajout && (
        <FormDocument
          titre={ajout === true ? 'Ajouter un document' : 'Nouvelle version'}
          perso={false}
          ancien={ajout === true ? undefined : ajout}
          onClose={() => setAjout(null)}
          onValider={(x) => deposer(x, ajout === true ? undefined : ajout)}
        />
      )}
      {modifier && (
        <FormSac entreprise={p.entreprise} par={p.par} initial={c} onClose={() => setModifier(false)} onFait={(y) => p.majChantiers((l) => l.map((z) => (z.id === y.id ? y : z)))} />
      )}
      {lire && <LecteurAdmin d={lire} onClose={() => setLire(null)} onMsg={p.onMsg} onRetirer={() => void retirer(lire)} />}
    </Modal>
  );
}

/* ---------- Fiche d'un agent : son dossier personnel ---------- */

export function DossierAgent(p: { c: Code; d: DonneesAdmin; now: number; par: string; entreprise: string; onMsg: (m: string) => void; majDocuments: Maj<DocumentAdmin> }) {
  const { c, d, now } = p;
  const jour = jourLocal(now);
  const docs = d.documents.filter((x) => x.code_id === c.id);
  const [ajout, setAjout] = useState(false);
  const [lire, setLire] = useState<DocumentAdmin | null>(null);
  const retirer = async (x: DocumentAdmin) => {
    if (!window.confirm(`Retirer « ${x.titre} » du dossier de ${c.nom} ? Le fichier sera effacé.`)) return;
    try {
      await retirerAdmin(x);
      p.majDocuments((l) => l.filter((y) => y.id !== x.id));
      setLire(null);
      p.onMsg(`« ${x.titre} » retiré du dossier de ${c.nom}.`);
    } catch (e) {
      p.onMsg(e instanceof Error ? e.message : 'Retrait impossible.');
    }
  };
  return (
    <>
      <h3 className="adm-sous-titre">Dossier personnel ({docs.length})</h3>
      {!docs.length ? (
        <p className="adm-vide">Habilitations, autorisation d’accès aux emprises… Rien pour l’instant.</p>
      ) : (
        <ul className="adm-lignes adm-dossier" aria-label={`Dossier de ${c.nom}`}>
          {parCategorie(docs, true).flatMap((g) =>
            g.docs.map((x) => {
              const v = validite(x.valide_au, jour);
              return (
                <li key={x.id}>
                  <button className="adm-lien" onClick={() => setLire(x)}>
                    {x.titre}
                    {x.reference ? ` · ${x.reference}` : ''}
                  </button>
                  <small className={v?.niveau === 'perime' ? 'adm-rouge' : v?.niveau === 'bientot' ? 'adm-orange' : ''}>
                    {v ? v.texte.replace(/ \(le .*\)$/, '') : g.nom}
                    {x.par_agent ? ' · ajouté par l’agent' : ''}
                  </small>
                </li>
              );
            }),
          )}
        </ul>
      )}
      <button className="ds-btn wide" onClick={() => setAjout(true)}>
        <Icon name="plus" size={18} /> Ajouter à son dossier
      </button>
      {ajout && (
        <FormDocument
          titre={`Dossier de ${c.nom}`}
          perso
          onClose={() => setAjout(false)}
          onValider={async (x) => {
            const doc = await deposerAdmin({ ...x, entreprise: p.entreprise, code_id: c.id, par: p.par });
            p.majDocuments((l) => [doc, ...l]);
            p.onMsg(`« ${doc.titre} » ajouté au dossier de ${c.nom}.`);
          }}
        />
      )}
      {lire && <LecteurAdmin d={lire} onClose={() => setLire(null)} onMsg={p.onMsg} onRetirer={() => void retirer(lire)} />}
    </>
  );
}
