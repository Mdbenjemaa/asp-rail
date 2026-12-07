/**
 * Écrans « Documents » de l'agent : la liste des chantiers en cours de son entreprise (leur sac à documents) et son
 * dossier personnel ; le sac d'un chantier, rangé par catégorie ; son dossier, où il ajoute ses habilitations et son
 * autorisation d'accès aux emprises. Sur l'accueil, une ligne qui dit ce qui demande l'attention.
 */
import { useEffect, useRef, useState } from 'react';
import type { Ctx } from '../asp/contexte';
import { Ecran, Ligne, Section } from '../asp/kit';
import { Interrupteur } from '../asp/ui';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { fmtLine } from '../lib/format';
import { useModules } from '../access/entreprise';
import { useDossiers } from '../archive/dossiers';
import { MesFichesCada } from '../cada/Cada';
import { aSignerCada, useCada } from '../cada/cada';
import { ListeMateriel } from '../materiel/MonMateriel';
import { useMateriel } from '../materiel/materiel';
import { useSemaines } from '../planning/store';
import {
  alertes,
  aLire,
  CATEGORIES_PERSO,
  parCategorie,
  texteAlertes,
  texteLu,
  textePeriode,
  texteTaille,
  trierChantiers,
  validite,
  type CategoriePerso,
  type ChantierDocs,
  type DocAgent,
} from './documents';
import { Lecteur } from './Lecteur';
import { deposer, rafraichirDocuments, retirerPerso, suit, suivre, useAlerteDocuments, useDocuments, useDocumentsVivants, useSuivis } from './stock';

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Ligne d'un document : titre, référence, validité, et ce qui est à faire. */
function LigneDoc({ d, onOpen, garde }: { d: DocAgent; onOpen: () => void; garde: boolean }) {
  const v = validite(d.valide_au, aujourdhui());
  // « À lire » est dans la pastille ; la ligne dit seulement s'il s'agit d'une nouvelle version, ou quand il a été lu.
  const sous = [d.reference, v?.texte, d.chantier_id ? (d.lu_le ? texteLu(d.lu_le) : d.remplace ? 'Nouvelle version' : null) : null, garde ? 'Sur le téléphone' : null]
    .filter(Boolean)
    .join(' · ');
  const alerte = v?.niveau === 'perime' ? 'mat-ico-alerte' : v?.niveau === 'bientot' || aLire(d) ? 'mat-ico-proche' : '';
  return (
    <Ligne
      icon={d.type === 'application/pdf' ? 'file' : 'camera'}
      badgeClass={alerte}
      title={d.titre}
      sub={sous || texteTaille(d.taille)}
      end={aLire(d) ? <b className="doc-pastille">À lire</b> : v?.niveau === 'perime' ? <b className="doc-pastille rouge">Périmé</b> : undefined}
      onClick={onOpen}
      label={`${d.titre}${sous ? ` : ${sous}` : ''}${aLire(d) ? ' · à lire' : ''}`}
    />
  );
}

/** Où en est la liste : dernière mise à jour, réseau, erreur. */
function EtatListe() {
  const e = useDocuments();
  const t = e.lu ? new Date(e.lu).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ') : null;
  return (
    <p className="ds-hint doc-etat">
      {e.chargement ? 'Mise à jour…' : e.erreur ? e.erreur : t ? `Liste à jour du ${t}.` : 'Liste pas encore lue : il faut du réseau une première fois.'}{' '}
      {!e.chargement && (
        <button className="ds-btn text" onClick={() => void rafraichirDocuments()}>
          Mettre à jour
        </button>
      )}
    </p>
  );
}

/** Onglet « Documents » : les sacs des chantiers, mon dossier, et ce que mes missions ont produit (dossiers de fin de
 * mission, fiches CADA, fiches de matériel, mon planning). */
export function DocumentsOnglet({ ctx }: { ctx: Ctx }) {
  const e = useDocumentsVivants();
  const suivis = useSuivis();
  const modules = useModules();
  const dossiers = useDossiers() ?? [];
  const cada = useCada();
  const materiel = useMateriel();
  const semaines = useSemaines();
  const [fichesCada, setFichesCada] = useState(false);
  const a = alertes(e.chantiers, e.perso, suivis, aujourdhui());
  const alerte = texteAlertes(a);
  const vPerso = e.perso.map((d) => validite(d.valide_au, aujourdhui())?.niveau);
  const pasEnvoyes = dossiers.filter((x) => x.envoi !== 'envoye').length;
  const nCada = cada.recues.length + cada.envoyees.length;
  const cadaASigner = aSignerCada(cada).length;
  const derniere = [...semaines].sort((x, y) => y.lundi.localeCompare(x.lundi))[0];
  return (
    <main className="ds-page doc-onglet" aria-label="Documents">
      <header className="ds-page-head">
        <div>
          <h1>Documents</h1>
          <p>Chantiers, mon dossier et ce que mes missions ont produit</p>
        </div>
      </header>
      <EtatListe />
      {alerte && (
        <p className="doc-alerte" role="status">
          <Icon name="alert" size={20} /> {alerte}
        </p>
      )}
      <Section title={`Chantiers en cours (${e.chantiers.length})`}>
        {!e.chantiers.length ? (
          <p className="ds-hint doc-vide">Aucun chantier en cours pour l’instant. L’administrateur de ton entreprise y dépose les ISF, CSF, PPSPS, plans de prévention…</p>
        ) : (
          trierChantiers(e.chantiers, suivis).map((c) => {
            const n = c.documents.filter(aLire).length;
            const suivi = suivis.includes(c.id);
            return (
              <Ligne
                key={c.id}
                icon="file"
                badgeClass={suivi ? 'brand' : ''}
                title={c.nom}
                sub={[c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, textePeriode(c), pluriel(c.documents.length, 'document'), suivi ? 'Gardé sur le téléphone' : null]
                  .filter(Boolean)
                  .join(' · ')}
                end={n ? <b className="doc-pastille">{n} à lire</b> : undefined}
                onClick={() => ctx.open({ k: 'doc-chantier', id: c.id })}
              />
            );
          })
        )}
      </Section>
      <Section title="Mon dossier">
        <Ligne
          icon="people"
          badgeClass={a.perimesPerso ? 'mat-ico-alerte' : a.bientotPerso ? 'mat-ico-proche' : 'navy'}
          title="Habilitations et accès aux emprises"
          sub={
            e.perso.length
              ? [pluriel(e.perso.length, 'document'), vPerso.includes('perime') ? 'un périmé' : null, vPerso.includes('bientot') ? 'à renouveler bientôt' : null].filter(Boolean).join(' · ')
              : 'Ajoute ta carte d’habilitation, ton autorisation d’accès…'
          }
          onClick={() => ctx.open({ k: 'mon-dossier' })}
        />
      </Section>
      <Section title="Produit par mes missions">
        <Ligne
          icon="history"
          title="Dossiers de fin de mission"
          sub={
            dossiers.length
              ? `${pluriel(dossiers.length, 'dossier')} PDF${pasEnvoyes ? ` · ${pasEnvoyes} pas encore envoyé${pasEnvoyes > 1 ? 's' : ''}` : ''}`
              : 'Aucun pour l’instant : le PDF signé arrive ici à la clôture d’une mission'
          }
          end={pasEnvoyes ? <b className="doc-pastille">{pasEnvoyes} à envoyer</b> : undefined}
          onClick={() => ctx.open({ k: 'archives' })}
        />
        <Ligne
          icon="file"
          title="Fiches CADA"
          sub={nCada ? `${pluriel(nCada, 'fiche')} ces 14 derniers jours, reçues et envoyées` : 'Aucune ces 14 derniers jours · en créer une'}
          end={cadaASigner ? <b className="doc-pastille">{cadaASigner} à signer</b> : undefined}
          onClick={() => setFichesCada(true)}
        />
        <Ligne
          icon="tool"
          title="Fiches de matériel"
          sub={materiel.liste.length ? `Remise et retour en PDF · ${pluriel(materiel.liste.length, 'matériel')}` : 'Aucun matériel remis pour l’instant'}
          onClick={() => ctx.open({ k: 'doc-materiel' })}
        />
        {modules.planning && (
          <Ligne
            icon="calendar"
            title="Mon planning"
            sub={
              derniere
                ? `${pluriel(semaines.length, 'semaine')} · dernière : semaine ${derniere.semaine}${derniere.statut === 'definitif' ? ' (définitif)' : derniere.statut === 'provisoire' ? ' (provisoire)' : ''}`
                : 'Importe le PDF du planning : seule ta ligne est gardée'
            }
            onClick={() => ctx.open({ k: 'planning' })}
          />
        )}
      </Section>
      <p className="ds-foot">Les documents de chantier sont déposés par l’administrateur de ton entreprise. Ils ne remplacent pas les originaux remis au briefing.</p>
      {fichesCada && <MesFichesCada onClose={() => setFichesCada(false)} onToast={ctx.onToast} />}
    </main>
  );
}

/** Fiches de matériel : chaque matériel remis, sa fiche de remise et de retour en PDF. */
export function FichesMaterielEcran({ ctx, hidden }: { ctx: Ctx; hidden?: boolean }) {
  const { liste, erreur } = useMateriel();
  return (
    <Ecran label="Fiches de matériel" title="Fiches de matériel" onBack={ctx.back} hidden={hidden}>
      <p className="ds-hint doc-intro">Touche un matériel pour sa fiche de remise ou de retour en PDF.</p>
      {liste.length ? <ListeMateriel liste={liste} onToast={ctx.onToast} /> : <p className="ds-hint">Aucun matériel remis pour l’instant. Ton entreprise l’ajoute depuis son espace administrateur.</p>}
      {erreur && <p className="ds-hint">{erreur}</p>}
    </Ecran>
  );
}

/** Le sac à documents d'un chantier. */
export function ChantierDocsEcran({ ctx, id, hidden }: { ctx: Ctx; id: string; hidden?: boolean }) {
  const e = useDocumentsVivants();
  const suivis = useSuivis();
  const [ouvert, setOuvert] = useState<DocAgent | null>(null);
  const c: ChantierDocs | undefined = e.chantiers.find((x) => x.id === id);
  // Ouvrir un chantier le suit d'office (ses documents restent lisibles sans réseau) ; l'agent peut ensuite l'arrêter.
  const present = !!c;
  useEffect(() => {
    if (present && !suit(id)) suivre(id, true);
  }, [present, id]);
  if (!c) {
    return (
      <Ecran label="Chantier" title="Chantier" onBack={ctx.back} hidden={hidden}>
        <p className="ds-hint">Ce chantier n’est plus dans la liste (fini ou rangé par l’administrateur).</p>
      </Ecran>
    );
  }
  const suivi = suivis.includes(c.id);
  const garde = new Set(e.gardes);
  const aLireN = c.documents.filter(aLire).length;
  return (
    <Ecran label={`Documents · ${c.nom}`} title={c.nom} onBack={ctx.back} hidden={hidden}>
      <p className="ds-hint doc-intro">
        {[c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, c.lieu, textePeriode(c)].filter(Boolean).join(' · ') || 'Sac à documents du chantier'}
        {aLireN ? ` · ${pluriel(aLireN, 'document')} à lire` : ' · tout est lu'}
      </p>
      <div className="ds-list doc-suivre">
        <Interrupteur
          checked={suivi}
          onChange={(v) => suivre(c.id, v)}
          label="Garder sur ce téléphone et me prévenir"
          hint={suivi ? `${garde.size ? `${c.documents.filter((d) => garde.has(d.id)).length} sur ${c.documents.length} lisibles sans réseau` : 'Téléchargement quand il y a du réseau'}` : 'Les documents s’ouvrent seulement avec du réseau'}
        />
      </div>
      {!c.documents.length && <p className="ds-hint">Aucun document pour l’instant.</p>}
      {parCategorie(c.documents).map((g) => (
        <Section key={g.categorie} title={g.nom}>
          {g.docs.map((d) => (
            <LigneDoc key={d.id} d={d} garde={garde.has(d.id)} onOpen={() => setOuvert(d)} />
          ))}
        </Section>
      ))}
      {ouvert && <Lecteur doc={ouvert} onClose={() => setOuvert(null)} onToast={ctx.onToast} />}
    </Ecran>
  );
}

/** Formulaire d'ajout au dossier personnel. */
function AjoutPerso({ onClose, onToast }: { onClose: () => void; onToast: (t: string) => void }) {
  const [categorie, setCategorie] = useState<CategoriePerso>('habilitation');
  const [titre, setTitre] = useState('');
  const [reference, setReference] = useState('');
  const [fin, setFin] = useState('');
  const [fichier, setFichier] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const autre = useRef<HTMLInputElement>(null);
  const exemples: Record<CategoriePerso, string> = { habilitation: 'Ex. : carte TES annonceur', emprise: 'Ex. : autorisation d’accès 2027', autre: 'Ex. : attestation de formation' };
  const valider = async () => {
    if (!fichier) return;
    setBusy(true);
    try {
      await deposer({ categorie, titre: titre.trim() || (CATEGORIES_PERSO.find((c) => c.id === categorie)?.nom ?? 'Document'), reference, valide_au: fin, fichier });
      onToast('Document ajouté à ton dossier.');
      onClose();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Document non ajouté.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Ajouter à mon dossier" onClose={onClose}>
      <div className="field-label">Sorte de document</div>
      <div className="seg seg-3" role="radiogroup" aria-label="Sorte de document">
        {CATEGORIES_PERSO.map((c) => (
          <button key={c.id} role="radio" aria-checked={categorie === c.id} className={`seg-btn ${categorie === c.id ? 'on' : ''}`} onClick={() => setCategorie(c.id)}>
            {c.id === 'habilitation' ? 'Habilitation' : c.id === 'emprise' ? 'Accès emprises' : 'Autre'}
          </button>
        ))}
      </div>
      <label className="field-label" htmlFor="doc-titre">
        Nom du document
      </label>
      <input id="doc-titre" className="asp-input" value={titre} onChange={(e) => setTitre(e.target.value)} placeholder={exemples[categorie]} maxLength={160} />
      <label className="field-label" htmlFor="doc-ref">
        Numéro ou référence (facultatif)
      </label>
      <input id="doc-ref" className="asp-input" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
      <label className="field-label" htmlFor="doc-fin">
        Fin de validité (facultatif)
      </label>
      <input id="doc-fin" className="asp-input" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
      <p className="muted small">Un mois avant cette date, l’appli te prévient, toi et ton entreprise.</p>
      <div className="doc-fichier">
        {fichier ? (
          <p className="doc-choisi">
            <Icon name={fichier.type === 'application/pdf' ? 'file' : 'camera'} size={20} /> {fichier.name || 'Photo'} · {texteTaille(fichier.size)}
          </p>
        ) : (
          <p className="muted small">Une photo nette de la carte ou de l’attestation, ou le PDF reçu.</p>
        )}
        <div className="doc-fichier-btns">
          <button className="ds-btn" onClick={() => photo.current?.click()} disabled={busy}>
            <Icon name="camera" size={20} /> Prendre une photo
          </button>
          <button className="ds-btn" onClick={() => autre.current?.click()} disabled={busy}>
            <Icon name="file" size={20} /> Choisir un fichier
          </button>
        </div>
        <input ref={photo} type="file" accept="image/*" capture="environment" hidden aria-label="Photo du document" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
        <input ref={autre} type="file" accept="image/*,application/pdf" hidden aria-label="Fichier du document" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
      </div>
      <button className="ds-btn primary wide" onClick={() => void valider()} disabled={!fichier || busy}>
        {busy ? 'Envoi…' : 'Ajouter à mon dossier'}
      </button>
      <p className="muted small">Visible par toi et l’administrateur de ton entreprise seulement.</p>
    </Modal>
  );
}

/** Mon dossier personnel. */
export function MonDossierEcran({ ctx, hidden }: { ctx: Ctx; hidden?: boolean }) {
  const e = useDocumentsVivants();
  const [ouvert, setOuvert] = useState<DocAgent | null>(null);
  const [ajout, setAjout] = useState(false);
  const garde = new Set(e.gardes);
  const retirer = async (d: DocAgent) => {
    if (!window.confirm(`Retirer « ${d.titre} » de ton dossier ?`)) return;
    try {
      await retirerPerso(d);
      setOuvert(null);
      ctx.onToast('Document retiré de ton dossier.');
    } catch (x) {
      ctx.onToast(x instanceof Error ? x.message : 'Retrait impossible.');
    }
  };
  return (
    <Ecran label="Mon dossier" title="Mon dossier" onBack={ctx.back} hidden={hidden}>
      <p className="ds-hint doc-intro">Tes habilitations, ton autorisation d’accès aux emprises… Visibles par toi et l’administrateur de ton entreprise, et gardées sur ce téléphone.</p>
      <button className="ds-btn primary wide" onClick={() => setAjout(true)}>
        <Icon name="plus" size={20} /> Ajouter un document
      </button>
      {!e.perso.length && <p className="ds-hint doc-vide">Ton dossier est vide.</p>}
      {parCategorie(e.perso, true).map((g) => (
        <Section key={g.categorie} title={g.nom}>
          {g.docs.map((d) => (
            <LigneDoc key={d.id} d={d} garde={garde.has(d.id)} onOpen={() => setOuvert(d)} />
          ))}
        </Section>
      ))}
      {ouvert && <Lecteur doc={ouvert} onClose={() => setOuvert(null)} onToast={ctx.onToast} onRetirer={ouvert.par_agent ? () => void retirer(ouvert) : undefined} />}
      {ajout && <AjoutPerso onClose={() => setAjout(false)} onToast={ctx.onToast} />}
    </Ecran>
  );
}

/** Sur l'accueil : une ligne seulement quand un document demande l'attention ; elle mène à l'onglet Documents. */
export function LigneDocuments({ onOuvrir }: { onOuvrir: () => void }) {
  const { texte, urgent } = useAlerteDocuments();
  if (!texte) return null;
  return (
    <div className="ds-list doc-accueil">
      <Ligne icon="file" badgeClass={urgent ? 'mat-ico-alerte' : 'mat-ico-proche'} title="Documents" sub={texte} onClick={onOuvrir} />
    </div>
  );
}
