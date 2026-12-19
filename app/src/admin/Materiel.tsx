/**
 * Onglet Matériel de l'espace administrateur : ce qui est remis à chaque agent (véhicules, équipements), les
 * confirmations signées, les retours, et les échéances de contrôle ou de péremption.
 */
import { useMemo, useState } from 'react';
import { PadSignature } from '../asp/ExportPdf';
import { partagerFichier } from '../asp/partage';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { loadPref, savePref } from '../lib/me';
import { aSigner, echeanceDe, fmtDate, libelle, maintenant, NOM_ETAT, NOM_METIER, retourEnRetard, texteEcheance, type Genre, type Materiel, type Metier } from '../materiel/materiel';
import { sb } from './client';
import { codeActif, COLONNES_MATERIEL, type Code, type DonneesAdmin, type MaterielAdmin } from './donnees';

type Filtre = 'chez' | 'voir' | 'rendus' | 'tous';
const NOM_ADMIN = 'asp-admin-nom';
const METIERS: Metier[] = ['tous', 'asp', 'chaine', 'pn', 'lam', 'rso'];
const COURT_METIER: Record<Metier, string> = { tous: 'Tous', asp: 'Annonce', chaine: 'Chaîne', pn: 'Agent PN', lam: 'LAM / S9', rso: 'RSO' };
const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ERREURS: Record<string, string> = {
  deja_signe: 'L’agent a déjà signé : ce qui a été signé ne peut plus changer. Supprime et attribue à nouveau si besoin.',
};
const erreur = (e: { message?: string } | null) => (e?.message && ERREURS[e.message]) || e?.message || 'Le serveur a refusé.';

/** Ce qui demande l'attention de l'administrateur sur un matériel. */
function aVoir(m: MaterielAdmin, now: number): string | null {
  const e = echeanceDe(m, now);
  if (e && e.niveau !== 'ok') return texteEcheance(m, now);
  if (retourEnRetard(m, now)) return `Retour attendu le ${fmtDate(m.retour_prevu)}`;
  return null;
}
const statut = (m: MaterielAdmin) =>
  m.rendu_le ? (m.retour_confirme_le ? `Rendu le ${fmtDate(m.rendu_le)}` : `Rendu le ${fmtDate(m.rendu_le)} · retour à confirmer par l’agent`) : m.recu_le ? `Reçu le ${new Date(m.recu_le).toLocaleDateString('fr-FR')}` : 'À confirmer par l’agent';

interface Props {
  entreprise: { id: string; nom: string };
  d: DonneesAdmin;
  now: number;
  onMsg: (m: string) => void;
  majMateriel: (f: (l: MaterielAdmin[]) => MaterielAdmin[]) => void;
  fiche: string | null;
  setFiche: (id: string | null) => void;
  /** Attribuer : ouvert, et pour quel agent (id du code) s'il est déjà choisi. */
  creer: string | true | null;
  setCreer: (v: string | true | null) => void;
}

export function MaterielOnglet(p: Props) {
  const [filtre, setFiltre] = useState<Filtre>('chez');
  const [cherche, setCherche] = useState('');
  const { d, now } = p;
  const nomCode = useMemo(() => new Map(d.codes.map((c) => [c.id, c.nom])), [d.codes]);
  const liste = useMemo(() => {
    const q = cherche.trim().toLowerCase();
    return d.materiel
      .filter((m) => (filtre === 'tous' ? true : filtre === 'rendus' ? !!m.rendu_le : filtre === 'voir' ? !!aVoir(m, now) || !!aSigner(m) : !m.rendu_le))
      .filter((m) => !q || [m.nom, m.numero, m.modele, nomCode.get(m.code_id) ?? ''].some((x) => x.toLowerCase().includes(q)))
      .sort((a, b) => Number(!!aVoir(b, now)) - Number(!!aVoir(a, now)) || (nomCode.get(a.code_id) ?? '').localeCompare(nomCode.get(b.code_id) ?? '', 'fr'));
  }, [d.materiel, filtre, cherche, now, nomCode]);
  const ouvert = d.materiel.find((m) => m.id === p.fiche) ?? null;
  return (
    <div className="adm-page">
      <button className="ds-btn primary wide adm-ajouter" onClick={() => p.setCreer(true)}>
        <Icon name="plus" size={20} /> Attribuer du matériel
      </button>
      <div className="adm-filtres">
        <div className="ds-chips" role="radiogroup" aria-label="Matériel affiché">
          {(
            [
              ['chez', 'Chez les agents'],
              ['voir', 'À voir'],
              ['rendus', 'Rendus'],
              ['tous', 'Tout'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={filtre === v} className="ds-chip" onClick={() => setFiltre(v)}>
              {l}
            </button>
          ))}
        </div>
        <input className="asp-input adm-cherche" type="search" placeholder="Immatriculation, numéro, agent…" aria-label="Chercher du matériel" value={cherche} onChange={(e) => setCherche(e.target.value)} />
      </div>
      {!liste.length ? (
        <p className="adm-vide">{d.materiel.length ? 'Rien ici.' : 'Aucun matériel attribué pour le moment : une voiture, une radio, des pétards…'}</p>
      ) : (
        <div className="ds-list" role="list" aria-label="Matériel">
          {liste.map((m) => {
            const v = aVoir(m, now);
            const rouge = !!v && (echeanceDe(m, now)?.niveau === 'depassee' || retourEnRetard(m, now));
            return (
              <button key={m.id} role="listitem" className="ds-row" onClick={() => p.setFiche(m.id)} aria-label={`${m.nom} ${m.numero} : ${nomCode.get(m.code_id) ?? ''}`}>
                <span className={`ds-row-ico ${v ? (rouge ? 'mat-ico-alerte' : 'mat-ico-proche') : ''}`}>
                  <Icon name={m.genre === 'vehicule' ? 'car' : 'tool'} size={22} />
                </span>
                <span className="ds-row-txt">
                  <b>
                    {m.nom}
                    {m.numero ? ` · ${m.numero}` : ''}
                  </b>
                  <small>
                    {nomCode.get(m.code_id) ?? 'Agent supprimé'} · {statut(m)}
                    {v && <span className={`mat-alerte ${rouge ? 'rouge' : ''}`}>{v}</span>}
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
      <p className="ds-hint">L’agent voit son matériel dans l’appli, confirme en signant, et reçoit un rappel 30 jours avant une date de contrôle ou de péremption.</p>
      {p.creer && (
        <Attribuer
          entreprise={p.entreprise}
          codes={d.codes.filter((c) => codeActif(c, now))}
          agent={typeof p.creer === 'string' ? p.creer : null}
          noms={[...new Set(d.materiel.map((m) => m.nom))]}
          onClose={() => p.setCreer(null)}
          onMsg={p.onMsg}
          onCree={(m) => p.majMateriel((l) => [m, ...l])}
        />
      )}
      {ouvert && (
        <FicheAdmin
          m={ouvert}
          entreprise={p.entreprise}
          agent={nomCode.get(ouvert.code_id) ?? ''}
          onClose={() => p.setFiche(null)}
          onMsg={p.onMsg}
          onMaj={(m) => p.majMateriel((l) => l.map((x) => (x.id === m.id ? m : x)))}
          onSupprime={() => {
            p.majMateriel((l) => l.filter((x) => x.id !== ouvert.id));
            p.setFiche(null);
          }}
        />
      )}
    </div>
  );
}

function Choix<T extends string>(p: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <>
      <span className="adm-label">{p.label}</span>
      <div className="ds-chips" role="radiogroup" aria-label={p.label}>
        {p.options.map(([v, l]) => (
          <button type="button" key={v} role="radio" aria-checked={p.value === v} className="ds-chip" onClick={() => p.onChange(v)}>
            {l}
          </button>
        ))}
      </div>
    </>
  );
}

function Champ(p: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; liste?: string; max?: number }) {
  return (
    <>
      <label className="adm-label" htmlFor={p.id}>
        {p.label}
      </label>
      <input id={p.id} className="asp-input" type={p.type ?? 'text'} placeholder={p.placeholder} list={p.liste} maxLength={p.max ?? 80} value={p.value} onChange={(e) => p.onChange(e.target.value)} />
    </>
  );
}

function Attribuer(p: {
  entreprise: { id: string };
  codes: Code[];
  agent: string | null;
  noms: string[];
  onClose: () => void;
  onMsg: (m: string) => void;
  onCree: (m: MaterielAdmin) => void;
}) {
  const [agent, setAgent] = useState(p.agent ?? '');
  const [genre, setGenre] = useState<Genre>('equipement');
  const [nom, setNom] = useState('');
  const [numero, setNumero] = useState('');
  const [modele, setModele] = useState('');
  const [km, setKm] = useState('');
  const [carte, setCarte] = useState('');
  const [metier, setMetier] = useState<Metier>('tous');
  const [etat, setEtat] = useState<'neuf' | 'bon' | 'abime'>('bon');
  const [remis, setRemis] = useState(aujourdhui);
  const [retour, setRetour] = useState('');
  const [echQuoi, setEchQuoi] = useState('');
  const [ech, setEch] = useState('');
  const [note, setNote] = useState('');
  const [par, setPar] = useState(() => loadPref(NOM_ADMIN, ''));
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const vehicule = genre === 'vehicule';
  const pret = !!agent && !!nom.trim() && !!remis;

  const envoyer = async () => {
    setBusy(true);
    setErr(null);
    savePref(NOM_ADMIN, par.trim());
    const ligne = {
      entreprise_id: p.entreprise.id,
      code_id: agent,
      genre,
      nom: nom.trim(),
      numero: numero.trim().toUpperCase(),
      metier,
      modele: vehicule ? modele.trim() : '',
      km_remise: vehicule && km.trim() ? Math.round(Number(km.replace(/\s/g, ''))) : null,
      carte_carburant: vehicule ? carte.trim() : '',
      etat_remise: etat,
      remis_le: remis,
      retour_prevu: retour || null,
      echeance: ech || null,
      echeance_quoi: ech ? echQuoi.trim() : '',
      note: note.trim(),
      remise_par: par.trim(),
      remise_sign_admin: sig,
    };
    const { data, error } = await sb().from('asp_materiel').insert(ligne).select(COLONNES_MATERIEL).single();
    setBusy(false);
    if (error || !data) return setErr(erreur(error));
    p.onCree(data as unknown as MaterielAdmin);
    p.onMsg(`${ligne.nom} : remise à ${p.codes.find((c) => c.id === agent)?.nom ?? 'l’agent'} enregistrée. Il la verra dans son appli et confirmera en signant.`);
    p.onClose();
  };

  return (
    <Modal title="Attribuer du matériel" onClose={p.onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (pret) void envoyer();
        }}
      >
        <label className="adm-label" htmlFor="mat-agent">
          Agent
        </label>
        <select id="mat-agent" className="asp-input" value={agent} onChange={(e) => setAgent(e.target.value)}>
          <option value="">Choisir un agent…</option>
          {[...p.codes]
            .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
        </select>
        <Choix
          label="Genre"
          value={genre}
          options={[
            ['equipement', 'Équipement'],
            ['vehicule', 'Véhicule'],
          ]}
          onChange={setGenre}
        />
        <Champ id="mat-nom" label={vehicule ? 'Véhicule' : 'Matériel'} placeholder={vehicule ? 'Ex. : Voiture de service' : 'Ex. : Radio, pétards, trompe…'} value={nom} onChange={setNom} liste="mat-noms" />
        <datalist id="mat-noms">
          {p.noms.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <Champ id="mat-numero" label={vehicule ? 'Immatriculation' : 'Numéro (série ou inventaire)'} placeholder={vehicule ? 'AB-123-CD' : 'Ex. : RP-0482'} value={numero} onChange={setNumero} max={60} />
        {vehicule && (
          <>
            <Champ id="mat-modele" label="Modèle" placeholder="Ex. : Renault Kangoo" value={modele} onChange={setModele} />
            <Champ id="mat-km" label="Kilomètres à la remise" type="text" placeholder="Ex. : 48 210" value={km} onChange={(v) => setKm(v.replace(/[^\d\s]/g, ''))} max={12} />
            <Champ id="mat-carte" label="Carte carburant (facultatif)" placeholder="Ex. : n° 7789" value={carte} onChange={setCarte} max={40} />
          </>
        )}
        <Choix label="Pour quel métier" value={metier} options={METIERS.map((m) => [m, COURT_METIER[m]])} onChange={setMetier} />
        <Choix
          label="État à la remise"
          value={etat}
          options={[
            ['neuf', 'Neuf'],
            ['bon', 'Bon état'],
            ['abime', 'Abîmé'],
          ]}
          onChange={setEtat}
        />
        <Champ id="mat-remis" label="Remis le" type="date" value={remis} onChange={setRemis} />
        <Champ id="mat-retour" label="Retour prévu le (facultatif)" type="date" value={retour} onChange={setRetour} />
        <Champ id="mat-ech-quoi" label="Contrôle ou péremption (facultatif)" placeholder="Ex. : Péremption, contrôle technique" value={echQuoi} onChange={setEchQuoi} liste="mat-echeances" max={40} />
        <datalist id="mat-echeances">
          {['Péremption', 'Contrôle', 'Contrôle technique', 'Révision', 'Étalonnage'].map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <Champ id="mat-ech" label="Date de l’échéance" type="date" value={ech} onChange={setEch} />
        <Champ id="mat-note" label="Note (facultatif)" placeholder="Ex. : rayure portière avant droite" value={note} onChange={setNote} max={300} />
        <Champ id="mat-par" label="Remis par (ton nom)" placeholder="Prénom NOM" value={par} onChange={setPar} max={60} />
        <span className="adm-label">Ta signature (facultatif)</span>
        <PadSignature onChange={setSig} />
        {err && (
          <p className="ds-hint error" role="alert">
            {err}
          </p>
        )}
        <button className="ds-btn primary wide" disabled={busy || !pret}>
          {busy ? 'Enregistrement…' : 'Attribuer'}
        </button>
      </form>
    </Modal>
  );
}

/** Fiche d'un matériel côté administrateur : détail, signatures, retour, fiches PDF, échéance. */
function FicheAdmin(p: {
  m: MaterielAdmin;
  entreprise: { id: string; nom: string };
  agent: string;
  onClose: () => void;
  onMsg: (m: string) => void;
  onMaj: (m: MaterielAdmin) => void;
  onSupprime: () => void;
}) {
  const { m } = p;
  const [retour, setRetour] = useState(false);
  const vehicule = m.genre === 'vehicule';
  const ech = texteEcheance(m, maintenant());
  const [echQuoi, setEchQuoi] = useState(m.echeance_quoi);
  const [echDate, setEchDate] = useState(m.echeance ?? '');
  const [retourPrevu, setRetourPrevu] = useState(m.retour_prevu ?? '');

  const pdf = async (etape: 'remise' | 'retour') => {
    const { data, error } = await sb().from('asp_materiel').select('*').eq('id', m.id).single();
    if (error || !data) return p.onMsg('Fiche illisible : vérifie le réseau.');
    const { fichePdf } = await import('../materiel/pdf');
    const f = fichePdf(data as Materiel, etape, { agent: p.agent, signature: null, signeA: null, cree: new Date(), entreprise: { nom: p.entreprise.nom, logo: null } });
    await partagerFichier(f, f.name);
  };
  const enregistrerDates = async () => {
    const patch = { echeance: echDate || null, echeance_quoi: echDate ? echQuoi.trim() : '', retour_prevu: retourPrevu || null };
    const { data, error } = await sb().from('asp_materiel').update(patch).eq('id', m.id).select(COLONNES_MATERIEL).single();
    if (error || !data) return p.onMsg(erreur(error));
    p.onMaj(data as unknown as MaterielAdmin);
    p.onMsg('Dates enregistrées.');
  };
  const supprimer = async () => {
    if (!window.confirm(`Supprimer « ${libelle(m)} » ? Les signatures et la fiche disparaissent aussi.`)) return;
    const { error } = await sb().from('asp_materiel').delete().eq('id', m.id);
    if (error) return p.onMsg(erreur(error));
    p.onMsg('Matériel supprimé.');
    p.onSupprime();
  };

  const lignes: [string, string][] = [
    ['Agent', p.agent || '—'],
    [vehicule ? 'Immatriculation' : 'Numéro', m.numero || '—'],
    ...(vehicule && m.modele ? ([['Modèle', m.modele]] as [string, string][]) : []),
    ...(vehicule && m.km_remise !== null ? ([['Kilomètres à la remise', `${m.km_remise.toLocaleString('fr-FR')} km`]] as [string, string][]) : []),
    ...(vehicule && m.carte_carburant ? ([['Carte carburant', m.carte_carburant]] as [string, string][]) : []),
    ['Pour', NOM_METIER[m.metier]],
    ['Remis le', `${fmtDate(m.remis_le)}${m.remise_par ? ` par ${m.remise_par}` : ''} · ${NOM_ETAT[m.etat_remise]}`],
    ['Réception', m.recu_le ? `Signée par l’agent le ${new Date(m.recu_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Pas encore confirmée par l’agent'],
    ...(ech ? ([[m.echeance_quoi || 'Échéance', `${fmtDate(m.echeance)} · ${ech.split(' : ')[1]}`]] as [string, string][]) : []),
    ...(m.rendu_le
      ? ([
          ['Rendu le', `${fmtDate(m.rendu_le)}${m.etat_retour ? ` · ${NOM_ETAT[m.etat_retour]}` : ''}${vehicule && m.km_retour !== null ? ` · ${m.km_retour.toLocaleString('fr-FR')} km` : ''}`],
          ['Retour', m.retour_confirme_le ? `Signé par l’agent le ${new Date(m.retour_confirme_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Pas encore confirmé par l’agent'],
        ] as [string, string][])
      : []),
    ...(m.note ? ([['Note', m.note]] as [string, string][]) : []),
  ];
  return (
    <Modal title={libelle(m)} onClose={p.onClose}>
      <div className="adm-form">
        <dl className="mat-kv">
          {lignes.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mat-actions">
          <button className="ds-btn" onClick={() => void pdf('remise')}>
            <Icon name="file" size={18} /> Fiche de remise (PDF)
          </button>
          {m.rendu_le ? (
            <button className="ds-btn" onClick={() => void pdf('retour')}>
              <Icon name="file" size={18} /> Fiche de retour (PDF)
            </button>
          ) : (
            <button className="ds-btn primary" onClick={() => setRetour(true)}>
              <Icon name="check" size={18} /> Enregistrer le retour
            </button>
          )}
        </div>
        {!m.rendu_le && (
          <>
            <h3 className="adm-sous-titre">Dates</h3>
            <Champ id="fm-ech-quoi" label="Contrôle ou péremption" placeholder="Ex. : Péremption" value={echQuoi} onChange={setEchQuoi} max={40} />
            <Champ id="fm-ech" label="Date de l’échéance" type="date" value={echDate} onChange={setEchDate} />
            <Champ id="fm-retour" label="Retour prévu le" type="date" value={retourPrevu} onChange={setRetourPrevu} />
            <button className="ds-btn wide" onClick={() => void enregistrerDates()}>
              Enregistrer les dates
            </button>
          </>
        )}
        <h3 className="adm-sous-titre">Gérer</h3>
        <button className="ds-btn wide danger" onClick={() => void supprimer()}>
          <Icon name="trash" size={18} /> Supprimer ce matériel
        </button>
      </div>
      {retour && <Retour m={m} onClose={() => setRetour(false)} onMsg={p.onMsg} onMaj={p.onMaj} />}
    </Modal>
  );
}

function Retour(p: { m: MaterielAdmin; onClose: () => void; onMsg: (m: string) => void; onMaj: (m: MaterielAdmin) => void }) {
  const vehicule = p.m.genre === 'vehicule';
  const [le, setLe] = useState(aujourdhui);
  const [etat, setEtat] = useState<'bon' | 'abime' | 'perdu'>('bon');
  const [km, setKm] = useState('');
  const [par, setPar] = useState(() => loadPref(NOM_ADMIN, ''));
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const envoyer = async () => {
    setBusy(true);
    savePref(NOM_ADMIN, par.trim());
    const patch = { rendu_le: le, etat_retour: etat, km_retour: vehicule && km.trim() ? Math.round(Number(km.replace(/\s/g, ''))) : null, retour_par: par.trim(), retour_sign_admin: sig };
    const { data, error } = await sb().from('asp_materiel').update(patch).eq('id', p.m.id).select(COLONNES_MATERIEL).single();
    setBusy(false);
    if (error || !data) return p.onMsg(erreur(error));
    p.onMaj(data as unknown as MaterielAdmin);
    p.onMsg(`Retour enregistré : l’agent le confirmera en signant dans son appli.`);
    p.onClose();
  };
  return (
    <Modal title="Retour du matériel" onClose={p.onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer();
        }}
      >
        <Champ id="rt-le" label="Rendu le" type="date" value={le} onChange={setLe} />
        <Choix
          label="État au retour"
          value={etat}
          options={[
            ['bon', 'Bon état'],
            ['abime', 'Abîmé'],
            ['perdu', 'Perdu'],
          ]}
          onChange={setEtat}
        />
        {vehicule && <Champ id="rt-km" label="Kilomètres au retour" placeholder="Ex. : 49 980" value={km} onChange={(v) => setKm(v.replace(/[^\d\s]/g, ''))} max={12} />}
        <Champ id="rt-par" label="Reçu en retour par (ton nom)" placeholder="Prénom NOM" value={par} onChange={setPar} max={60} />
        <span className="adm-label">Ta signature (facultatif)</span>
        <PadSignature onChange={setSig} />
        <button className="ds-btn primary wide" disabled={busy || !le}>
          {busy ? 'Enregistrement…' : 'Enregistrer le retour'}
        </button>
      </form>
    </Modal>
  );
}
