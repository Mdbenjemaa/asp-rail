/**
 * Écrans « Documents » de l'agent : les fiches des chantiers en cours (les siens, puis les autres de l'entreprise, qu'il
 * consulte) et son dossier personnel ; la fiche d'un chantier : formations nécessaires, puis documents par catégorie ;
 * son dossier, où il ajoute ses habilitations et son autorisation d'accès aux emprises. Les documents « à signer » se
 * signent au doigt. Le responsable d'un chantier met sa fiche à jour (formations, documents), voit qui a lu et signé, et envoie à un agent du chantier son habilitation ou son accès aux
 * emprises. Sur l'accueil, une ligne qui dit ce qui demande l'attention.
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
  aSigner,
  CATEGORIES_CHANTIER,
  CATEGORIES_PERSO,
  etatChantier,
  FORMATIONS_PROPOSEES,
  parCategorie,
  texteAlertes,
  texteLu,
  textePeriode,
  texteSigne,
  texteSuivi,
  texteTaille,
  trierChantiers,
  validite,
  type Categorie,
  type CategoriePerso,
  type ChantierDocs,
  type DocAgent,
  type Formation,
  type MembreChantier,
} from './documents';
import { Lecteur } from './Lecteur';
import { PhotosChantier } from './Photos';
import {
  deposer,
  partager,
  poserFormation,
  rafraichirDocuments,
  retirerFormation,
  retirerPartage,
  retirerPerso,
  suit,
  suivre,
  useAlerteDocuments,
  useDocuments,
  useDocumentsVivants,
  useSuivis,
} from './stock';

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Ligne d'un document : titre, référence, validité, et ce qui est à faire. `pour` : le document d'un autre agent
 * (vu par le responsable), dont on dit s'il l'a lu ou signé. */
function LigneDoc({ d, onOpen, garde, pour }: { d: DocAgent; onOpen: () => void; garde: boolean; pour?: string }) {
  const v = validite(d.valide_au, aujourdhui());
  const suivi = texteSuivi(d);
  // « À lire » ou « À signer » est dans la pastille ; la ligne dit s'il s'agit d'une nouvelle version, ou quand il a
  // été lu ou signé ; pour le responsable, combien d'agents l'ont lu ou signé.
  const etat = d.signe_le ? texteSigne(d.signe_le) : d.a_signer ? (pour ? `Pas encore signé par ${pour}` : null) : d.chantier_id && d.lu_le ? texteLu(d.lu_le) : null;
  const sous = [d.reference, v?.texte, suivi?.texte, etat ?? (d.remplace ? 'Nouvelle version' : null), garde ? 'Sur le téléphone' : null].filter(Boolean).join(' · ');
  const aFaire = !pour && aSigner(d) ? 'À signer' : !pour && aLire(d) ? 'À lire' : null;
  const alerte = v?.niveau === 'perime' ? 'mat-ico-alerte' : v?.niveau === 'bientot' || aFaire ? 'mat-ico-proche' : '';
  return (
    <Ligne
      icon={d.type === 'application/pdf' ? 'file' : 'camera'}
      badgeClass={alerte}
      title={d.titre}
      sub={sous || texteTaille(d.taille)}
      end={aFaire ? <b className="doc-pastille">{aFaire}</b> : v?.niveau === 'perime' ? <b className="doc-pastille rouge">Périmé</b> : undefined}
      onClick={onOpen}
      label={`${d.titre}${sous ? ` : ${sous}` : ''}${aFaire ? ` · ${aFaire.toLowerCase()}` : ''}`}
    />
  );
}

/** Où en est la liste : dernière mise à jour, réseau, erreur. */
function EtatListe() {
  const e = useDocuments();
  const t = e.lu ? new Date(e.lu).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ') : null;
  return (
    <div className="ds-hint doc-etat ux-doc-etat">
      <span role="status" aria-live="polite">{e.chargement ? 'Mise à jour…' : e.erreur ? e.erreur : t ? `Liste à jour du ${t}.` : 'Liste pas encore lue : il faut du réseau une première fois.'}</span>
      <button className="ds-btn text" onClick={() => void rafraichirDocuments()} disabled={e.chargement}>
        <Icon name="history" size={18} /> Mettre à jour
      </button>
    </div>
  );
}

/** Ligne d'un chantier : sa période, ce que contient sa fiche, et ce qui reste à lire ou à signer. */
function LigneChantier({ c, suivi, onOpen }: { c: ChantierDocs; suivi: boolean; onOpen: () => void }) {
  const n = c.documents.filter(aLire).length;
  const ns = c.documents.filter(aSigner).length;
  return (
    <Ligne
      icon="file"
      badgeClass={suivi ? 'brand' : ''}
      title={c.nom}
      sub={[
        c.responsable ? 'Tu es responsable' : null,
        c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null,
        textePeriode(c),
        c.formations.length ? pluriel(c.formations.length, 'formation') : null,
        pluriel(c.documents.length, 'document'),
        suivi ? 'Gardé sur le téléphone' : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      end={ns ? <b className="doc-pastille">{ns} à signer</b> : n ? <b className="doc-pastille">{n} à lire</b> : undefined}
      onClick={onOpen}
    />
  );
}

/** Onglet « Documents » : les fiches des chantiers, mon dossier, et ce que mes missions ont produit (dossiers de fin de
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
  const miens = trierChantiers(e.chantiers.filter((c) => c.inscrit), suivis);
  const autres = trierChantiers(e.chantiers.filter((c) => !c.inscrit), suivis);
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
      {(alerte || cadaASigner > 0 || pasEnvoyes > 0) && (
        <section className="ux-doc-traiter" aria-label="Documents à traiter">
          <h2 className="ux-tab-titre"><Icon name="alert" size={20} /> À traiter</h2>
          {alerte && <p className="doc-alerte" role="status">{alerte}</p>}
          {cadaASigner > 0 && <p>{cadaASigner} fiche{cadaASigner > 1 ? 's' : ''} CADA à signer</p>}
          {pasEnvoyes > 0 && <p>{pasEnvoyes} dossier{pasEnvoyes > 1 ? 's' : ''} à envoyer</p>}
        </section>
      )}
      <nav className="ux-doc-sommaire" aria-label="Accès rapide aux documents">
        {([['doc-chantiers', 'Chantiers', 'file'], ['doc-perso', 'Dossier perso', 'people'], ['doc-missions', 'Mes missions', 'history']] as const).map(([id, label, icon]) => (
          <button key={id} type="button" className="ds-btn" onClick={() => { const el = document.getElementById(id); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'start' }); }}><Icon name={icon} size={20} /> <span>{label}</span></button>
        ))}
      </nav>
      <Section id="doc-chantiers" title={`Mes chantiers en cours (${miens.length})`}>
        {!miens.length ? (
          <p className="ds-hint doc-vide">
            Aucun chantier pour toi pour l’instant. Quand ton entreprise t’inscrit à un chantier, sa fiche (formations nécessaires, ISF, CSF, PPSPS, accueil sécurité…) arrive ici.
          </p>
        ) : (
          miens.map((c) => <LigneChantier key={c.id} c={c} suivi={suivis.includes(c.id)} onOpen={() => ctx.open({ k: 'doc-chantier', id: c.id })} />)
        )}
      </Section>
      {autres.length > 0 && (
        <Section title={`Autres chantiers de l’entreprise (${autres.length})`}>
          {autres.map((c) => (
            <LigneChantier key={c.id} c={c} suivi={suivis.includes(c.id)} onOpen={() => ctx.open({ k: 'doc-chantier', id: c.id })} />
          ))}
        </Section>
      )}
      <Section id="doc-perso" title="Mon dossier">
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
      <Section id="doc-missions" title="Produit par mes missions">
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
      <p className="ds-foot">
        Les documents de chantier sont déposés par ton entreprise ou par le responsable du chantier. Ils ne remplacent pas les originaux remis au briefing.
      </p>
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

/** La fiche d'un chantier : formations nécessaires et documents. */
export function ChantierDocsEcran({ ctx, id: premier, hidden }: { ctx: Ctx; id: string; hidden?: boolean }) {
  // « Précédent » et « Suivant » changent de fiche sans empiler les écrans.
  const [id, setId] = useState(premier);
  const e = useDocumentsVivants();
  const suivis = useSuivis();
  const [ouvert, setOuvert] = useState<DocAgent | null>(null);
  const [partage, setPartage] = useState<{ remplace?: DocAgent } | null>(null);
  const [membre, setMembre] = useState<string | null>(null);
  const [formation, setFormation] = useState<Formation | 'nouvelle' | null>(null);
  const c: ChantierDocs | undefined = e.chantiers.find((x) => x.id === id);
  // Ouvrir un de ses chantiers le suit d'office (ses documents restent lisibles sans réseau) ; l'agent peut ensuite
  // l'arrêter. Une fiche seulement consultée ne se garde que s'il le demande.
  const present = !!c?.inscrit;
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
  const aSignerN = c.documents.filter(aSigner).length;
  const retirer = async (d: DocAgent) => {
    if (!window.confirm(`Retirer « ${d.titre} » ? Les agents ne le verront plus et le fichier sera effacé.`)) return;
    try {
      await retirerPartage(d);
      setOuvert(null);
      ctx.onToast(`« ${d.titre} » retiré.`);
    } catch (x) {
      ctx.onToast(x instanceof Error ? x.message : 'Retrait impossible.');
    }
  };
  const membreOuvert = c.membres.find((m) => m.id === membre) ?? null;
  const ordre = [...e.chantiers.filter((x) => x.inscrit), ...e.chantiers.filter((x) => !x.inscrit)];
  const rang = ordre.findIndex((x) => x.id === c.id);
  const etat = etatChantier(c, aujourdhui());
  // En bas de l'écran : ce qu'il y a à faire en premier.
  const prochain = c.documents.find(aSigner) ?? c.documents.find(aLire);
  return (
    <Ecran
      key={c.id}
      label={`Documents · ${c.nom}`}
      title="Fiche chantier"
      onBack={ctx.back}
      hidden={hidden}
      actions={
        c.responsable ? (
          <button className="ds-btn primary wide" onClick={() => setPartage({})}>
            <Icon name="plus" size={20} /> Partager un document
          </button>
        ) : prochain ? (
          <button className="ds-btn primary wide" onClick={() => setOuvert(prochain)}>
            {prochain.a_signer ? `Lire et signer (${aSignerN})` : `Lire les documents (${aLireN})`}
          </button>
        ) : undefined
      }
    >
      <PhotosChantier c={c} onOuvrir={setOuvert} onToast={ctx.onToast} />
      <h2 className="fc-titre">{c.nom}</h2>
      <ul className="fc-infos">
        {textePeriode(c) && (
          <li>
            <Icon name="calendar" size={20} /> {textePeriode(c)}
          </li>
        )}
        {(c.ligne || c.lieu) && (
          <li>
            <Icon name="map" size={20} /> {[c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, c.lieu].filter(Boolean).join(' · ')}
          </li>
        )}
        {c.responsables.length > 0 && (
          <li>
            <Icon name="people" size={20} /> {c.responsables.length > 1 ? 'Responsables' : 'Responsable'} : {c.responsables.join(', ')}
          </li>
        )}
      </ul>
      {ordre.length > 1 && (
        <nav className="fc-nav" aria-label="Autres fiches">
          <button className="ds-btn text" disabled={rang <= 0} onClick={() => setId(ordre[rang - 1].id)}>
            <Icon name="back" size={18} /> Précédent
          </button>
          <button className="ds-btn text" disabled={rang >= ordre.length - 1} onClick={() => setId(ordre[rang + 1].id)}>
            Suivant <Icon name="right" size={18} />
          </button>
        </nav>
      )}
      <section className="fc-carte" aria-label="État du chantier">
        {etat && (
          <div className={`fc-carte-tete ${etat.pastille === 'Dernière semaine' || etat.pastille === 'Terminé' ? 'fin' : ''}`}>
            <span>
              {etat.avant}
              <b>{etat.valeur}</b>
            </span>
            <span>
              {etat.quand}
              <b>{etat.jour}</b>
            </span>
          </div>
        )}
        <div className="fc-carte-corps">
          <span>
            <b>{c.formations.length}</b> {c.formations.length > 1 ? 'formations' : 'formation'}
          </span>
          <span>
            <b>{c.documents.length}</b> {c.documents.length > 1 ? 'documents' : 'document'}
          </span>
          {etat && <i>{etat.pastille}</i>}
        </div>
        {c.inscrit && c.documents.length > 0 && (
          <p>
            {[aSignerN ? `${pluriel(aSignerN, 'document')} à signer` : null, aLireN ? `${pluriel(aLireN, 'document')} à lire` : null].filter(Boolean).join(' · ') || 'Tout est lu et signé.'}
          </p>
        )}
      </section>
      <p className="ds-hint">
        {c.responsable
          ? 'Tu es responsable : tu mets cette fiche à jour.'
          : `${c.inscrit ? '' : 'Tu consultes cette fiche sans être inscrit au chantier. '}${
              c.responsables.length ? `Mise à jour par ${c.responsables.join(', ')}.` : 'Mise à jour par ton entreprise.'
            }`}
      </p>
      <Section title={`Formations nécessaires (${c.formations.length})`}>
        {c.formations.map((f) => (
          <Ligne key={f.id} icon="book" title={f.nom} sub={f.detail ?? undefined} chevron={c.responsable} onClick={c.responsable ? () => setFormation(f) : undefined} />
        ))}
        {!c.formations.length && <p className="ds-hint doc-vide">Aucune formation indiquée pour l’instant.</p>}
      </Section>
      {c.responsable && (
        <button className="ds-btn wide doc-formation-plus" onClick={() => setFormation('nouvelle')}>
          <Icon name="plus" size={20} /> Ajouter une formation
        </button>
      )}
      <h2 className="ds-section-title">
        <span>Documents ({c.documents.length})</span>
      </h2>
      <div className="ds-list doc-suivre">
        <Interrupteur
          checked={suivi}
          onChange={(v) => suivre(c.id, v)}
          label={c.inscrit ? 'Garder sur ce téléphone et me prévenir' : 'Garder sur ce téléphone'}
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
      {c.responsable && (
        <Section title={`Agents du chantier (${c.membres.length})`}>
          {c.membres.map((m) => {
            const ns = c.documents.filter((d) => d.a_signer && !d.suivi?.find((x) => x.code_id === m.id)?.signe_le).length;
            const nl = c.documents.filter((d) => !d.a_signer && !d.suivi?.find((x) => x.code_id === m.id)?.lu_le).length;
            return (
              <Ligne
                key={m.id}
                icon="people"
                badgeClass={ns || nl ? 'mat-ico-proche' : 'navy'}
                title={m.nom}
                sub={[
                  m.responsable ? 'Responsable' : null,
                  ns ? `${ns} à signer` : null,
                  nl ? `${nl} à lire` : null,
                  !ns && !nl ? 'À jour' : null,
                  m.documents.length ? `${pluriel(m.documents.length, 'document')} envoyé${m.documents.length > 1 ? 's' : ''}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() => setMembre(m.id)}
              />
            );
          })}
          <p className="ds-hint">Ton entreprise inscrit les agents au chantier. Touche un agent pour lui envoyer son habilitation ou son accès aux emprises.</p>
        </Section>
      )}
      {ouvert && (
        <Lecteur
          doc={ouvert}
          onClose={() => setOuvert(null)}
          onToast={ctx.onToast}
          pied={
            c.responsable && ouvert.categorie !== 'photo' ? (
              <SuiviResponsable
                d={ouvert}
                membres={c.membres}
                onVersion={() => {
                  setPartage({ remplace: ouvert });
                  setOuvert(null);
                }}
              />
            ) : undefined
          }
          onRetirer={c.responsable ? () => void retirer(ouvert) : undefined}
          texteRetirer="Retirer du chantier"
        />
      )}
      {partage && (
        <FormPartage
          titre={partage.remplace ? 'Nouvelle version' : 'Partager un document'}
          chantier={c}
          remplace={partage.remplace}
          onClose={() => setPartage(null)}
          onToast={ctx.onToast}
        />
      )}
      {formation && <FormFormation chantier={c} f={formation === 'nouvelle' ? undefined : formation} onClose={() => setFormation(null)} onToast={ctx.onToast} />}
      {membreOuvert && <MembreFiche c={c} m={membreOuvert} onClose={() => setMembre(null)} onToast={ctx.onToast} />}
    </Ecran>
  );
}

/** Le responsable ajoute une formation nécessaire, la corrige ou la retire. */
function FormFormation({ chantier, f, onClose, onToast }: { chantier: ChantierDocs; f?: Formation; onClose: () => void; onToast: (t: string) => void }) {
  const [nom, setNom] = useState(f?.nom ?? '');
  const [detail, setDetail] = useState(f?.detail ?? '');
  const [busy, setBusy] = useState(false);
  const faire = async (action: () => Promise<void>, fait: string) => {
    setBusy(true);
    try {
      await action();
      onToast(fait);
      onClose();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Modification impossible.');
      setBusy(false);
    }
  };
  return (
    <Modal title={f ? 'Modifier la formation' : 'Ajouter une formation'} onClose={onClose}>
      <p className="ds-hint">Nécessaire pour travailler sur « {chantier.nom} ».</p>
      <label className="field-label" htmlFor="form-nom">
        Formation
      </label>
      <input id="form-nom" className="asp-input" list="form-noms" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. : SECUFER" maxLength={120} />
      <datalist id="form-noms">
        {FORMATIONS_PROPOSEES.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <label className="field-label" htmlFor="form-detail">
        Précision (facultatif)
      </label>
      <input id="form-detail" className="asp-input" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Ex. : tous les agents, avant le premier poste" maxLength={300} />
      <button
        className="ds-btn primary wide doc-formation-plus"
        disabled={busy || !nom.trim()}
        onClick={() => void faire(() => poserFormation(chantier.id, { id: f?.id, nom, detail }), f ? 'Formation modifiée.' : `« ${nom.trim()} » ajoutée à la fiche.`)}
      >
        {busy ? 'Enregistrement…' : f ? 'Enregistrer' : 'Ajouter à la fiche'}
      </button>
      {f && (
        <button className="ds-btn text danger" disabled={busy} onClick={() => void faire(() => retirerFormation(f), `« ${f.nom} » retirée de la fiche.`)}>
          <Icon name="trash" size={18} /> Retirer de la fiche
        </button>
      )}
    </Modal>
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
      <p className="ds-hint doc-intro">
        Tes habilitations, ton autorisation d’accès aux emprises… Visibles par toi et ton entreprise, et gardées sur ce téléphone. Le responsable d’un de tes chantiers peut
        aussi t’en envoyer, à signer.
      </p>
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

/** Pour le responsable, dans le lecteur : qui a lu ou signé, qui pas encore ; nouvelle version. */
function SuiviResponsable({ d, membres, onVersion }: { d: DocAgent; membres: MembreChantier[]; onVersion?: () => void }) {
  const s = texteSuivi(d);
  const nom = new Map(membres.map((m) => [m.id, m.nom]));
  const faits = (d.suivi ?? []).filter((x) => (d.a_signer ? x.signe_le : x.lu_le));
  const pas = (d.suivi ?? []).filter((x) => !(d.a_signer ? x.signe_le : x.lu_le));
  return (
    <div className="lect-suivi">
      {s && <b>{s.texte}</b>}
      {faits.length > 0 && (
        <small>
          {faits.map((x) => `${nom.get(x.code_id) ?? 'Agent'} (${(d.a_signer ? texteSigne(x.signe_le!) : texteLu(x.lu_le!)).replace(/^(Lu|Signé) le /, '')})`).join(', ')}
        </small>
      )}
      {pas.length > 0 && <small>Pas encore {d.a_signer ? 'signé' : 'lu'} : {pas.map((x) => nom.get(x.code_id) ?? 'Agent').join(', ')}</small>}
      {onVersion && (
        <button className="ds-btn" onClick={onVersion}>
          Déposer une nouvelle version
        </button>
      )}
    </div>
  );
}

/** Le responsable partage un document dans le chantier, ou l'envoie dans le dossier d'un agent du chantier. */
function FormPartage(p: { titre: string; chantier: ChantierDocs; agent?: MembreChantier; remplace?: DocAgent; onClose: () => void; onToast: (t: string) => void }) {
  const perso = !!p.agent;
  // Les photos s'ajoutent en haut de la fiche.
  const cats = perso ? CATEGORIES_PERSO : CATEGORIES_CHANTIER.filter((c) => c.id !== 'photo');
  const [categorie, setCategorie] = useState<Categorie>(p.remplace?.categorie ?? (perso ? 'habilitation' : 'autre'));
  const [titre, setTitre] = useState(p.remplace?.titre ?? '');
  const [reference, setReference] = useState('');
  const [fin, setFin] = useState('');
  const [signer, setSigner] = useState(p.remplace?.a_signer ?? true);
  const [fichier, setFichier] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const autre = useRef<HTMLInputElement>(null);
  const valider = async () => {
    if (!fichier) return;
    setBusy(true);
    try {
      await partager({
        chantier: p.chantier.id,
        agent: p.agent?.id,
        remplace: p.remplace?.id,
        categorie,
        titre: titre.trim() || (cats.find((c) => c.id === categorie)?.nom ?? 'Document'),
        reference,
        valide_au: fin,
        a_signer: signer,
        fichier,
      });
      p.onToast(p.agent ? `Document envoyé à ${p.agent.nom}.` : p.remplace ? 'Nouvelle version partagée : les agents la voient.' : 'Document partagé avec les agents du chantier.');
      p.onClose();
    } catch (e) {
      p.onToast(e instanceof Error ? e.message : 'Document non partagé.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={p.titre} onClose={p.onClose}>
      <p className="ds-hint">
        {p.agent ? `Dans le dossier de ${p.agent.nom}.` : `Pour les agents du chantier « ${p.chantier.nom} ».`}
        {p.remplace ? ` Remplace « ${p.remplace.titre} », qui est retiré.` : ''}
      </p>
      {!p.remplace && (
        <>
          <label className="field-label" htmlFor="part-cat">
            Sorte de document
          </label>
          <select id="part-cat" className="asp-input" value={categorie} onChange={(e) => setCategorie(e.target.value as Categorie)}>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </>
      )}
      <label className="field-label" htmlFor="part-titre">
        Nom du document
      </label>
      <input
        id="part-titre"
        className="asp-input"
        value={titre}
        onChange={(e) => setTitre(e.target.value)}
        placeholder={perso ? 'Ex. : autorisation d’accès 2027' : 'Ex. : accueil sécurité du chantier'}
        maxLength={160}
      />
      <label className="field-label" htmlFor="part-ref">
        Référence ou indice (facultatif)
      </label>
      <input id="part-ref" className="asp-input" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
      <label className="field-label" htmlFor="part-fin">
        Fin de validité (facultatif)
      </label>
      <input id="part-fin" className="asp-input" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
      <div className="ds-list">
        <Interrupteur
          checked={signer}
          onChange={setSigner}
          label="À faire signer"
          hint={signer ? (p.agent ? `${p.agent.nom} le lit puis signe au doigt.` : 'Chaque agent le lit puis signe au doigt.') : 'Les agents confirment seulement « J’ai lu ».'}
        />
      </div>
      <div className="doc-fichier">
        {fichier ? (
          <p className="doc-choisi">
            <Icon name={fichier.type === 'application/pdf' ? 'file' : 'camera'} size={20} /> {fichier.name || 'Photo'} · {texteTaille(fichier.size)}
          </p>
        ) : (
          <p className="muted small">Le PDF du document, ou une photo nette.</p>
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
        {busy ? 'Envoi…' : p.agent ? `Envoyer à ${p.agent.nom}` : p.remplace ? 'Partager la nouvelle version' : 'Partager avec le chantier'}
      </button>
    </Modal>
  );
}

/** Pour le responsable : un agent du chantier, où il en est, et ce qui lui a été envoyé. */
function MembreFiche({ c, m, onClose, onToast }: { c: ChantierDocs; m: MembreChantier; onClose: () => void; onToast: (t: string) => void }) {
  const [envoi, setEnvoi] = useState<{ remplace?: DocAgent } | null>(null);
  const [ouvert, setOuvert] = useState<DocAgent | null>(null);
  const reste = c.documents.filter((d) => !d.suivi?.find((x) => x.code_id === m.id)?.[d.a_signer ? 'signe_le' : 'lu_le']);
  const retirer = async (d: DocAgent) => {
    if (!window.confirm(`Retirer « ${d.titre} » du dossier de ${m.nom} ? Le fichier sera effacé.`)) return;
    try {
      await retirerPartage(d);
      setOuvert(null);
      onToast(`« ${d.titre} » retiré du dossier de ${m.nom}.`);
    } catch (x) {
      onToast(x instanceof Error ? x.message : 'Retrait impossible.');
    }
  };
  return (
    <Modal title={m.nom} onClose={onClose}>
      <h3 className="doc-sous-titre">Documents du chantier</h3>
      <p className="ds-hint">
        {reste.length
          ? `Pas encore fait : ${reste.map((d) => `${d.titre} (${d.a_signer ? 'à signer' : 'à lire'})`).join(', ')}.`
          : 'Tout est lu et signé.'}
      </p>
      <h3 className="doc-sous-titre">Envoyés dans son dossier</h3>
      {!m.documents.length ? (
        <p className="ds-hint">Rien pour l’instant.</p>
      ) : (
        <div className="ds-list">
          {m.documents.map((d) => (
            <LigneDoc key={d.id} d={d} garde={false} pour={m.nom} onOpen={() => setOuvert(d)} />
          ))}
        </div>
      )}
      <button className="ds-btn primary wide" onClick={() => setEnvoi({})}>
        <Icon name="plus" size={20} /> Envoyer une habilitation ou un accès
      </button>
      <p className="muted small">Le document va dans son dossier personnel. Il le voit sur son téléphone, et le signe si tu le demandes.</p>
      {envoi && (
        <FormPartage
          titre={envoi.remplace ? 'Nouvelle version' : `Envoyer à ${m.nom}`}
          chantier={c}
          agent={m}
          remplace={envoi.remplace}
          onClose={() => setEnvoi(null)}
          onToast={onToast}
        />
      )}
      {ouvert && (
        <Lecteur
          doc={ouvert}
          consultation
          onClose={() => setOuvert(null)}
          onToast={onToast}
          pied={
            <div className="lect-suivi">
              <b>{ouvert.a_signer ? (ouvert.signe_le ? `${texteSigne(ouvert.signe_le)} par ${m.nom}` : `Pas encore signé par ${m.nom}`) : `Dans le dossier de ${m.nom}`}</b>
              <button
                className="ds-btn"
                onClick={() => {
                  setEnvoi({ remplace: ouvert });
                  setOuvert(null);
                }}
              >
                Déposer une nouvelle version
              </button>
            </div>
          }
          onRetirer={() => void retirer(ouvert)}
          texteRetirer="Retirer de son dossier"
        />
      )}
    </Modal>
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
