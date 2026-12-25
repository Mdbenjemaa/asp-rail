/**
 * Espace administrateur, documents. Onglet « Chantiers » › « Fiches chantier » : une fiche par chantier : formations nécessaires
 * et documents (ISF, CSF, PPSPS, accueil sécurité…), que les agents de l'entreprise (ou les inscrits seulement) ouvrent
 * dans l'appli ; ses responsables la mettent aussi à jour depuis leur téléphone. Qui a lu ou signé quoi et quand, feuille
 * d'émargement en PDF ; nouvelle version, retrait, chantier rangé. Dans la fiche d'un agent : son dossier personnel
 * (habilitations, accès aux emprises), rempli par lui, par l'admin ou par un responsable de ses chantiers.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import {
  CATEGORIES_CHANTIER,
  CATEGORIES_PERSO,
  FORMATIONS_PROPOSEES,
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
import { partagerFichier } from '../asp/partage';
import { fmtLine } from '../lib/format';
import { sb } from './client';
import type { Teinte } from './commun';
import {
  agentsConcernes,
  agentsDuChantier,
  changerResponsable,
  chantierVisible,
  chargerLectures,
  chargerSignatures,
  deposerAdmin,
  desinscrire,
  inscrire,
  lecteurs,
  poserFormationAdmin,
  retirerAdmin,
  retirerFormationAdmin,
  signataires,
  supprimerChantierDocs,
  telechargerAdmin,
  texteLecteurs,
  texteSignataires,
  typeFichier,
  type DocChantierAdmin,
  type DocumentAdmin,
  type FormationAdmin,
  type LectureAdmin,
  type MembreAdmin,
  type SignatureAdmin,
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
    par_responsable: !!d.par_code,
    a_signer: !!d.a_signer,
    signe_le: null,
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
  onValider: (x: { categorie: CategorieChantier | CategoriePerso; titre: string; reference: string; valide_au: string; a_signer: boolean; fichier: File }) => Promise<void>;
}) {
  const cats = p.perso ? CATEGORIES_PERSO : CATEGORIES_CHANTIER;
  const [categorie, setCategorie] = useState<CategorieChantier | CategoriePerso>(p.ancien?.categorie ?? cats[0].id);
  const [titre, setTitre] = useState(p.ancien?.titre ?? '');
  const [reference, setReference] = useState('');
  const [fin, setFin] = useState('');
  const [aSigner, setASigner] = useState(!!p.ancien?.a_signer);
  const [fichier, setFichier] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const photo = categorie === 'photo';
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
          if (photo && typeFichier(fichier) === 'application/pdf') return setErr('Choisis une photo (JPEG ou PNG), pas un PDF.');
          setBusy(true);
          setErr(null);
          p.onValider({ categorie, titre, reference, valide_au: fin, a_signer: aSigner && !photo, fichier })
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
        <label className="adm-coche">
          <input type="checkbox" checked={aSigner && !photo} disabled={photo} onChange={(e) => setASigner(e.target.checked)} /> À faire signer
        </label>
        <small className="muted">
          {photo
            ? 'Une photo se regarde en haut de la fiche : rien à lire ni à signer.'
            : aSigner
            ? p.perso
              ? 'L’agent le lit sur son téléphone puis signe au doigt.'
              : 'Chaque agent du chantier le lit puis signe au doigt (accueil sécurité…).'
            : 'Les agents confirment seulement « J’ai lu ».'}
        </small>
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

/* ---------- Onglet : les fiches des chantiers ---------- */

interface Props {
  entreprise: { id: string; nom: string };
  d: DonneesAdmin;
  now: number;
  /** Qui dépose (adresse de l'admin). */
  par: string;
  onMsg: (m: string) => void;
  majChantiers: Maj<DocChantierAdmin>;
  majDocuments: Maj<DocumentAdmin>;
  majMembres: Maj<MembreAdmin>;
  majFormations: Maj<FormationAdmin>;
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
        <Icon name="plus" size={20} /> Nouvelle fiche chantier
      </button>
      <div className="adm-filtres">
        <div className="ds-chips" role="radiogroup" aria-label="Fiches affichées">
          {(
            [
              ['cours', 'En cours'],
              ['ranges', 'Rangées'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={filtre === v} className="ds-chip" onClick={() => setFiltre(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {!liste.length ? (
        <p className="adm-vide">{filtre === 'cours' ? 'Aucune fiche chantier en cours.' : 'Aucune fiche rangée.'}</p>
      ) : (
        <div className="ds-list" role="list" aria-label="Fiches des chantiers">
          {liste.map((c) => {
            const docs = d.documents.filter((x) => x.chantier_id === c.id && x.categorie !== 'photo');
            const inscrits = d.docMembres.filter((m) => m.chantier_id === c.id);
            const resp = inscrits.filter((m) => m.responsable).length;
            const formations = d.docFormations.filter((x) => x.chantier_id === c.id).length;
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
                      formations ? pluriel(formations, 'formation') : null,
                      pluriel(docs.length, 'document'),
                      inscrits.length ? `${inscrits.length} agent${inscrits.length > 1 ? 's' : ''}${resp ? ` dont ${resp} responsable${resp > 1 ? 's' : ''}` : ''}` : 'aucun agent inscrit',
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
        Tous les agents de l’entreprise consultent les fiches dans l’appli (Documents), sauf celles que tu réserves aux inscrits. Les responsables d’un chantier
        mettent sa fiche à jour depuis leur téléphone (formations, documents), et envoient aux agents du chantier leur habilitation ou leur accès aux emprises. Quand
        un agent inscrit lit ou signe, son nom et l’heure s’affichent ici. Une fiche disparaît des téléphones 7 jours après la fin du chantier, ou quand tu la ranges.
      </p>
      {creer && (
        <FormChantier
          entreprise={p.entreprise.id}
          par={p.par}
          onClose={() => setCreer(false)}
          onFait={(c) => {
            p.majChantiers((l) => [c, ...l]);
            p.onMsg(`Fiche « ${c.nom} » créée : ajoute ses formations et ses documents.`);
            p.setFiche(c.id);
          }}
        />
      )}
      {ouvert && (
        <FicheChantier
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
          majMembres={p.majMembres}
          majFormations={p.majFormations}
        />
      )}
    </div>
  );
}

function FormChantier(p: { entreprise: string; par: string; initial?: DocChantierAdmin; onClose: () => void; onFait: (c: DocChantierAdmin) => void }) {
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
    <Modal title={i ? 'Modifier le chantier' : 'Nouvelle fiche chantier'} onClose={p.onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (nom.trim()) void envoyer();
        }}
      >
        <label className="adm-label" htmlFor="adm-chantier-nom">
          Nom du chantier
        </label>
        <input id="adm-chantier-nom" className="asp-input" value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} placeholder="Ex. : RVB Lieusaint – Melun" autoFocus />
        <label className="adm-label" htmlFor="adm-chantier-ligne">
          Ligne (facultatif)
        </label>
        <input id="adm-chantier-ligne" className="asp-input" inputMode="numeric" value={ligne} maxLength={12} onChange={(e) => setLigne(e.target.value)} placeholder="Ex. : 830000" />
        <label className="adm-label" htmlFor="adm-chantier-lieu">
          Lieu (facultatif)
        </label>
        <input id="adm-chantier-lieu" className="asp-input" value={lieu} maxLength={120} onChange={(e) => setLieu(e.target.value)} placeholder="Ex. : entre Lieusaint et Melun" />
        <div className="adm-deux">
          <span>
            <label className="adm-label" htmlFor="adm-chantier-du">
              Début
            </label>
            <input id="adm-chantier-du" className="asp-input" type="date" value={du} onChange={(e) => setDu(e.target.value)} />
          </span>
          <span>
            <label className="adm-label" htmlFor="adm-chantier-au">
              Fin
            </label>
            <input id="adm-chantier-au" className="asp-input" type="date" value={au} onChange={(e) => setAu(e.target.value)} />
          </span>
        </div>
        {err && (
          <p className="ds-hint error" role="alert">
            {err}
          </p>
        )}
        <button className="ds-btn primary wide" disabled={busy || !nom.trim()}>
          {busy ? 'Enregistrement…' : i ? 'Enregistrer' : 'Créer la fiche'}
        </button>
      </form>
    </Modal>
  );
}

function FicheChantier(p: {
  c: DocChantierAdmin;
  d: DonneesAdmin;
  now: number;
  par: string;
  entreprise: string;
  onClose: () => void;
  onMsg: (m: string) => void;
  majChantiers: Maj<DocChantierAdmin>;
  majDocuments: Maj<DocumentAdmin>;
  majMembres: Maj<MembreAdmin>;
  majFormations: Maj<FormationAdmin>;
}) {
  const { c, d, now } = p;
  const jour = jourLocal(now);
  const docs = d.documents.filter((x) => x.chantier_id === c.id);
  const ids = docs.map((x) => x.id).join(',');
  const agents = agentsDuChantier(c.id, d.docMembres, d.codes, now);
  const [lectures, setLectures] = useState<LectureAdmin[] | null>(null);
  const [signatures, setSignatures] = useState<SignatureAdmin[] | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [ajout, setAjout] = useState<DocumentAdmin | true | null>(null);
  const [lire, setLire] = useState<DocumentAdmin | null>(null);
  const [modifier, setModifier] = useState(false);
  const visible = chantierVisible(c, jour);
  const reservee = c.consultation === 'inscrits';

  // Les « J'ai lu » et les signatures : relus à l'ouverture, quand les documents changent, puis toutes les 30 secondes.
  useEffect(() => {
    let fini = false;
    const relire = () => {
      const l = ids ? ids.split(',') : [];
      void chargerLectures(l)
        .then((x) => !fini && setLectures(x))
        .catch(() => !fini && setLectures([]));
      void chargerSignatures(l)
        .then((x) => !fini && setSignatures(x))
        .catch(() => !fini && setSignatures([]));
    };
    void relire();
    const t = setInterval(() => document.visibilityState === 'visible' && void relire(), 30_000);
    return () => {
      fini = true;
      clearInterval(t);
    };
  }, [ids]);

  const deposer = async (x: { categorie: CategorieChantier | CategoriePerso; titre: string; reference: string; valide_au: string; a_signer: boolean; fichier: File }, ancien?: DocumentAdmin) => {
    const doc = await deposerAdmin({ ...x, entreprise: p.entreprise, chantier_id: c.id, remplace: ancien, par: p.par });
    p.majDocuments((l) => [doc, ...l.filter((y) => y.id !== ancien?.id)]);
    setDetail(doc.id);
    p.onMsg(ancien ? `Nouvelle version de « ${doc.titre} » déposée : les agents la voient à lire.` : `« ${doc.titre} » déposé dans la fiche.`);
  };
  const retirer = async (x: DocumentAdmin) => {
    if (!window.confirm(`Retirer « ${x.titre} » de la fiche ? Les agents ne le verront plus et le fichier sera effacé.`)) return;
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
    p.onMsg(oui ? `Fiche « ${c.nom} » rangée : elle disparaît des téléphones à leur prochaine mise à jour.` : `Fiche « ${c.nom} » remise en cours.`);
  };
  const reserver = async (oui: boolean) => {
    const consultation = oui ? 'inscrits' : 'tous';
    // La case change tout de suite ; elle revient si le serveur refuse.
    const poser = (v: DocChantierAdmin['consultation']) => p.majChantiers((l) => l.map((y) => (y.id === c.id ? { ...y, consultation: v } : y)));
    poser(consultation);
    const { error } = await sb().from('asp_doc_chantiers').update({ consultation }).eq('id', c.id);
    if (error) {
      poser(c.consultation);
      return p.onMsg('Modification impossible.');
    }
    p.onMsg(oui ? 'Fiche réservée aux agents inscrits.' : 'Fiche ouverte à tous les agents de l’entreprise.');
  };
  const supprimer = async () => {
    if (!window.confirm(`Supprimer la fiche « ${c.nom} », ses formations, ses ${docs.length} documents et les lectures ? C’est définitif.`)) return;
    try {
      await supprimerChantierDocs(c);
      p.majDocuments((l) => l.filter((y) => y.chantier_id !== c.id));
      p.majChantiers((l) => l.filter((y) => y.id !== c.id));
      p.onMsg(`Fiche « ${c.nom} » supprimée.`);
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
            {[textePeriode(c), c.range_le ? `rangée le ${ajouteLe(c.range_le)}` : visible ? (reservee ? 'montrée aux agents inscrits seulement' : 'montrée à tous les agents de l’entreprise') : 'fini : plus montré aux agents'].filter(Boolean).join(' · ')}
          </small>
        </section>

        <label className="adm-coche">
          <input type="checkbox" checked={reservee} onChange={(e) => void reserver(e.target.checked)} /> Réserver la fiche aux agents inscrits
        </label>

        <FormationsChantier c={c} d={d} par={p.par} entreprise={p.entreprise} onMsg={p.onMsg} majFormations={p.majFormations} />

        <AgentsChantier c={c} d={d} now={now} entreprise={p.entreprise} onMsg={p.onMsg} majMembres={p.majMembres} />

        <button className="ds-btn primary wide" onClick={() => setAjout(true)}>
          <Icon name="plus" size={20} /> Ajouter un document
        </button>

        {!docs.length && <p className="adm-vide">Aucun document : dépose l’ISF, la CSF, le PPSPS, le plan de prévention, le livret des accès…</p>}
        {parCategorie(docs).map((g) => (
          <section key={g.categorie} aria-label={g.nom}>
            <h3 className="adm-sous-titre">{g.nom}</h3>
            <ul className="adm-docs">
              {g.docs.map((x) => {
                const v = validite(x.valide_au, jour);
                const l = lectures ? lecteurs(x.id, lectures, agents) : null;
                const sg = x.a_signer && signatures ? signataires(x.id, signatures, agents) : null;
                const fait = sg ? { n: sg.signe.length, reste: sg.pasSigne.length } : l ? { n: l.lu.length, reste: l.pasLu.length } : null;
                const teinte: Teinte = !fait ? 'gris' : !fait.reste ? 'vert' : fait.n ? 'orange' : 'rouge';
                const ouvert = detail === x.id;
                const qui = x.par_code ? d.codes.find((y) => y.id === x.par_code)?.nom : null;
                return (
                  <li key={x.id} className={`adm-doc ${ouvert ? 'ouvert' : ''}`}>
                    <button className="adm-doc-tete" aria-expanded={ouvert} onClick={() => setDetail(ouvert ? null : x.id)}>
                      <span className="adm-doc-txt">
                        <b>{x.titre}</b>
                        <small className={v?.niveau === 'perime' ? 'adm-rouge' : v?.niveau === 'bientot' ? 'adm-orange' : ''}>
                          {[
                            x.reference,
                            v?.texte,
                            x.a_signer ? 'à signer' : null,
                            x.remplace_id ? 'nouvelle version' : null,
                            `déposé le ${ajouteLe(x.cree_le)}${x.par_code ? ` par ${qui ?? 'un responsable'}` : ''}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                      {x.categorie !== 'photo' && <Pastille t={teinte}>{x.a_signer ? (sg ? texteSignataires(sg) : '…') : l ? texteLecteurs(l) : '…'}</Pastille>}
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
                        {x.a_signer && (
                          <button className="ds-btn wide" onClick={() => void emargement(x, c.nom, agents, p.par, p.onMsg)}>
                            <Icon name="file" size={18} /> Feuille d’émargement (PDF)
                          </button>
                        )}
                        {sg && (
                          <>
                            <h4>Ont signé ({sg.signe.length})</h4>
                            {sg.signe.length ? (
                              <ul className="adm-lignes" aria-label={`Ont signé « ${x.titre} »`}>
                                {sg.signe.map((y) => (
                                  <li key={y.code_id}>
                                    <span>{y.nom}</span>
                                    <small>{texteLu(y.signe_le).replace(/^Lu /, '')}</small>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="adm-vide">Personne pour l’instant.</p>
                            )}
                            <h4>Pas encore signé ({sg.pasSigne.length})</h4>
                            {sg.pasSigne.length ? <p className="adm-pas-lu">{sg.pasSigne.map((y) => y.nom).join(', ')}</p> : <p className="adm-vide">Tout le monde l’a signé.</p>}
                          </>
                        )}
                        {l && !sg && x.categorie !== 'photo' && (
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
                          <Icon name="trash" size={18} /> Retirer de la fiche
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <h3 className="adm-sous-titre">Gérer la fiche</h3>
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
            Supprimer la fiche et ses documents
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
        <FormChantier entreprise={p.entreprise} par={p.par} initial={c} onClose={() => setModifier(false)} onFait={(y) => p.majChantiers((l) => l.map((z) => (z.id === y.id ? y : z)))} />
      )}
      {lire && <LecteurAdmin d={lire} onClose={() => setLire(null)} onMsg={p.onMsg} onRetirer={() => void retirer(lire)} />}
    </Modal>
  );
}

/* ---------- Formations nécessaires d'un chantier ---------- */

function FormationsChantier(p: { c: DocChantierAdmin; d: DonneesAdmin; par: string; entreprise: string; onMsg: (m: string) => void; majFormations: Maj<FormationAdmin> }) {
  const { c } = p;
  const liste = p.d.docFormations.filter((x) => x.chantier_id === c.id);
  const [edite, setEdite] = useState<FormationAdmin | 'nouvelle' | null>(null);
  const retirer = async (f: FormationAdmin) => {
    if (!window.confirm(`Retirer la formation « ${f.nom} » de la fiche ?`)) return;
    try {
      await retirerFormationAdmin(f.id);
      p.majFormations((l) => l.filter((y) => y.id !== f.id));
      p.onMsg(`Formation « ${f.nom} » retirée.`);
    } catch (e) {
      p.onMsg(e instanceof Error ? e.message : 'Retrait impossible.');
    }
  };
  return (
    <section aria-label="Formations nécessaires">
      <h3 className="adm-sous-titre">Formations nécessaires ({liste.length})</h3>
      {!liste.length ? (
        <p className="adm-vide">Aucune formation indiquée : SECUFER, TES, accueil sécurité…</p>
      ) : (
        <ul className="adm-lignes" aria-label={`Formations de ${c.nom}`}>
          {liste.map((f) => (
            <li key={f.id}>
              <span className="adm-doc-txt">
                <button className="adm-lien" onClick={() => setEdite(f)}>
                  {f.nom}
                </button>
                {f.detail && <small className="adm-formation-detail">{f.detail}</small>}
              </span>
              <button className="ds-btn text danger" onClick={() => void retirer(f)} aria-label={`Retirer la formation ${f.nom}`}>
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="ds-btn wide adm-formation-plus" onClick={() => setEdite('nouvelle')}>
        <Icon name="plus" size={18} /> Ajouter une formation
      </button>
      {edite && (
        <FormFormationAdmin
          f={edite === 'nouvelle' ? undefined : edite}
          onClose={() => setEdite(null)}
          onValider={async (x) => {
            const ancien = edite === 'nouvelle' ? undefined : edite;
            const f = await poserFormationAdmin({ ...x, id: ancien?.id, entreprise: p.entreprise, chantier: c.id, par: p.par });
            p.majFormations((l) => (ancien ? l.map((y) => (y.id === f.id ? f : y)) : [...l, f]));
            p.onMsg(ancien ? `Formation « ${f.nom} » modifiée.` : `Formation « ${f.nom} » ajoutée.`);
          }}
        />
      )}
    </section>
  );
}

function FormFormationAdmin(p: { f?: FormationAdmin; onClose: () => void; onValider: (x: { nom: string; detail: string }) => Promise<void> }) {
  const [nom, setNom] = useState(p.f?.nom ?? '');
  const [detail, setDetail] = useState(p.f?.detail ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title={p.f ? 'Modifier la formation' : 'Ajouter une formation'} onClose={p.onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nom.trim()) return;
          setBusy(true);
          setErr(null);
          p.onValider({ nom, detail })
            .then(p.onClose)
            .catch((x: unknown) => setErr(x instanceof Error ? x.message : 'Formation non enregistrée.'))
            .finally(() => setBusy(false));
        }}
      >
        <label className="adm-label" htmlFor="adm-form-nom">
          Formation
        </label>
        <input id="adm-form-nom" className="asp-input" list="adm-form-noms" value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} placeholder="Ex. : SECUFER" />
        <datalist id="adm-form-noms">
          {FORMATIONS_PROPOSEES.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <label className="adm-label" htmlFor="adm-form-detail">
          Précision (facultatif)
        </label>
        <input id="adm-form-detail" className="asp-input" value={detail} maxLength={300} onChange={(e) => setDetail(e.target.value)} placeholder="Ex. : tous les agents, avant le premier poste" />
        {err && (
          <p className="ds-hint error" role="alert">
            {err}
          </p>
        )}
        <button className="ds-btn primary wide" disabled={busy || !nom.trim()}>
          {busy ? 'Enregistrement…' : p.f ? 'Enregistrer' : 'Ajouter à la fiche'}
        </button>
      </form>
    </Modal>
  );
}

/* ---------- Agents et responsables d'un chantier ---------- */

function AgentsChantier(p: { c: DocChantierAdmin; d: DonneesAdmin; now: number; entreprise: string; onMsg: (m: string) => void; majMembres: Maj<MembreAdmin> }) {
  const { c, d, now } = p;
  const membres = d.docMembres.filter((m) => m.chantier_id === c.id);
  const actifs = agentsConcernes(d.codes, now);
  const nom = new Map(d.codes.map((x) => [x.id, x.nom]));
  const inscrits = new Set(membres.map((m) => m.code_id));
  const libres = actifs.filter((x) => !inscrits.has(x.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const [choix, setChoix] = useState('');
  const [busy, setBusy] = useState(false);
  const tries = [...membres].sort((a, b) => Number(b.responsable) - Number(a.responsable) || (nom.get(a.code_id) ?? '').localeCompare(nom.get(b.code_id) ?? '', 'fr'));
  const ajouter = async (codes: string[]) => {
    setBusy(true);
    try {
      const l = await inscrire(p.entreprise, c.id, codes);
      p.majMembres((x) => [...x, ...l.filter((m) => !x.some((y) => y.chantier_id === m.chantier_id && y.code_id === m.code_id))]);
      setChoix('');
      p.onMsg(codes.length > 1 ? `${l.length} agents inscrits au chantier.` : `${nom.get(codes[0]) ?? 'Agent'} inscrit au chantier.`);
    } catch (e) {
      p.onMsg(e instanceof Error ? e.message : 'Inscription impossible.');
    } finally {
      setBusy(false);
    }
  };
  const responsable = async (m: MembreAdmin, oui: boolean) => {
    // La case change tout de suite ; elle revient si le serveur refuse.
    const poser = (v: boolean) => p.majMembres((x) => x.map((y) => (y.chantier_id === m.chantier_id && y.code_id === m.code_id ? { ...y, responsable: v } : y)));
    poser(oui);
    try {
      await changerResponsable(m, oui);
      p.onMsg(oui ? `${nom.get(m.code_id)} est maintenant responsable du chantier.` : `${nom.get(m.code_id)} n’est plus responsable du chantier.`);
    } catch (e) {
      poser(!oui);
      p.onMsg(e instanceof Error ? e.message : 'Modification impossible.');
    }
  };
  const retirer = async (m: MembreAdmin) => {
    if (!window.confirm(`Retirer ${nom.get(m.code_id) ?? 'cet agent'} du chantier ? ${c.consultation === 'inscrits' ? 'La fiche ne lui sera plus montrée' : 'Il pourra encore consulter la fiche, sans rien signer'} (ses lectures et signatures restent).`)) return;
    try {
      await desinscrire(m);
      p.majMembres((x) => x.filter((y) => !(y.chantier_id === m.chantier_id && y.code_id === m.code_id)));
    } catch (e) {
      p.onMsg(e instanceof Error ? e.message : 'Retrait impossible.');
    }
  };
  return (
    <section aria-label="Agents du chantier">
      <h3 className="adm-sous-titre">Agents du chantier ({membres.length})</h3>
      {!membres.length ? (
        <p className="adm-vide">Aucun agent inscrit. Inscris les agents du chantier, et choisis un ou plusieurs responsables.</p>
      ) : (
        <ul className="adm-lignes" aria-label={`Agents de ${c.nom}`}>
          {tries.map((m) => (
            <li key={m.code_id}>
              <span>{nom.get(m.code_id) ?? 'Code supprimé'}</span>
              <span className="adm-actions">
                <label className="adm-coche">
                  <input type="checkbox" checked={m.responsable} onChange={(e) => void responsable(m, e.target.checked)} /> Responsable
                </label>
                <button className="ds-btn text danger" onClick={() => void retirer(m)} aria-label={`Retirer ${nom.get(m.code_id) ?? 'cet agent'} du chantier`}>
                  <Icon name="trash" size={16} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {libres.length > 0 && (
        <div className="adm-actions">
          <select className="asp-input" value={choix} onChange={(e) => setChoix(e.target.value)} aria-label="Agent à inscrire">
            <option value="">Inscrire un agent…</option>
            {libres.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nom}
              </option>
            ))}
          </select>
          <button className="ds-btn" disabled={!choix || busy} onClick={() => void ajouter([choix])}>
            Inscrire
          </button>
          <button className="ds-btn text" disabled={busy} onClick={() => void ajouter(libres.map((x) => x.id))}>
            Inscrire tous ({libres.length})
          </button>
        </div>
      )}
      <small className="muted">Un responsable met la fiche à jour depuis son téléphone (formations, documents), voit qui a lu et signé, et envoie aux agents du chantier leur habilitation ou leur accès aux emprises.</small>
    </section>
  );
}

/** Feuille d'émargement d'un document à signer : chaque agent du chantier, la date et sa signature. */
async function emargement(x: DocumentAdmin, chantier: string, agents: { id: string; nom: string }[], par: string, onMsg: (m: string) => void) {
  try {
    const [sig, { feuilleEmargement }] = await Promise.all([chargerSignatures([x.id], true), import('./emargement')]);
    const f = feuilleEmargement({ document: x, chantier, signatures: sig, agents, par });
    await partagerFichier(f, f.name);
  } catch {
    onMsg('Feuille d’émargement impossible : vérifie le réseau.');
  }
}

/* ---------- Fiche d'un agent : son dossier personnel ---------- */

export function DossierAgent(p: { c: Code; d: DonneesAdmin; now: number; par: string; entreprise: string; onMsg: (m: string) => void; majDocuments: Maj<DocumentAdmin> }) {
  const { c, d, now } = p;
  const jour = jourLocal(now);
  const docs = d.documents.filter((x) => x.code_id === c.id);
  const [ajout, setAjout] = useState(false);
  const [lire, setLire] = useState<DocumentAdmin | null>(null);
  const [signatures, setSignatures] = useState<SignatureAdmin[]>([]);
  const aSignerIds = docs
    .filter((x) => x.a_signer)
    .map((x) => x.id)
    .join(',');
  useEffect(() => {
    let fini = false;
    if (aSignerIds)
      void chargerSignatures(aSignerIds.split(','))
        .then((x) => !fini && setSignatures(x))
        .catch(() => undefined);
    return () => {
      fini = true;
    };
  }, [aSignerIds]);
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
              const sig = x.a_signer ? signatures.find((y) => y.document_id === x.id) : null;
              const qui = x.par_code ? d.codes.find((y) => y.id === x.par_code)?.nom : null;
              return (
                <li key={x.id}>
                  <button className="adm-lien" onClick={() => setLire(x)}>
                    {x.titre}
                    {x.reference ? ` · ${x.reference}` : ''}
                  </button>
                  <small className={v?.niveau === 'perime' ? 'adm-rouge' : v?.niveau === 'bientot' ? 'adm-orange' : ''}>
                    {v ? v.texte.replace(/ \(le .*\)$/, '') : g.nom}
                    {x.par_agent ? ' · ajouté par l’agent' : x.par_code ? ` · envoyé par ${qui ?? 'un responsable'}` : ''}
                    {x.a_signer ? (sig ? ` · ${texteLu(sig.signe_le).replace(/^Lu/, 'signé')}` : ' · pas encore signé') : ''}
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
