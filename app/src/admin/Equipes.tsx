/**
 * Onglet Agents → « Équipes » : l'admin importe la fiche « Équipes d'annonce » (PDF, une page par chantier et par
 * nuit) et le planning ETF de la semaine. L'appli lit la fiche, retrouve le nom complet, le téléphone et le code
 * d'accès de chacun ; l'admin vérifie, corrige un code si besoin, et enregistre. Il voit les équipes de chaque jour
 * et les ajouts ou retraits faits par les ASP.
 */
import { useEffect, useState } from 'react';
import { partagerFichier } from '../asp/partage';
import type { FicheCada } from '../cada/cada';
import { Icon } from '../components/parts';
import { Modal } from '../components/Sheets';
import { lireFiche } from '../equipes/fiche';
import {
  codesEnDouble,
  decaler,
  deIso,
  envoiFiche,
  lundiDe,
  NOM_MOTIF,
  NOM_ROLE,
  preparerFiche,
  souvenirsDeNoms,
  relierPlanning,
  titreDate,
  type AgentPlanning,
  type FichePrep,
  type Motif,
} from '../equipes/equipes';
import type { Role } from '../equipes/fiche';
import { sb } from './client';
import { codeActif, texteJournal, type Code, type DonneesAdmin } from './donnees';

interface MembreAdmin {
  id: string;
  code_id: string | null;
  nom: string;
  nom_fiche: string | null;
  tel: string | null;
  role: Role;
  vl: boolean;
  groupe: string | null;
  ordre: number;
  source: 'fiche' | 'ajout';
  ajoute_par: string | null;
  retire_le: string | null;
  retire_motif: Motif | null;
  retire_commentaire: string | null;
  retire_par: string | null;
}
interface EquipeAdmin {
  id: string;
  nom: string;
  rdv: string | null;
  pk: string | null;
  ordre: number;
  consignes: string[];
  membres: MembreAdmin[];
}
interface FicheAdmin {
  id: string;
  date: string;
  nuit: boolean;
  chantier: string;
  fichier: string | null;
  importe_le: string;
  importe_par: string | null;
  equipes: EquipeAdmin[];
}

const COLONNES =
  'id, date, nuit, chantier, fichier, importe_le, importe_par, equipes:asp_equipes(id, nom, rdv, pk, ordre, consignes, membres:asp_equipe_membres(id, code_id, nom, nom_fiche, tel, role, vl, groupe, ordre, source, ajoute_par, retire_le, retire_motif, retire_commentaire, retire_par))';

const hm = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Fiche CADA (d'une équipe ou sans équipe), sans les signatures (lues seulement pour le PDF). */
interface CadaAdmin {
  id: string;
  numero: number;
  equipe_id: string | null;
  chantier: string;
  annonceur_nom: string;
  asp_nom: string;
  signe_le: string | null;
  sur_place: boolean;
}
const COLONNES_CADA = 'id, numero, equipe_id, chantier, annonceur_nom, asp_nom, signe_le, sur_place';

const etatCada = (x: CadaAdmin) =>
  x.signe_le ? `Signée ${x.sur_place ? 'sur le téléphone de l’ASP ' : ''}à ${hm(x.signe_le)}` : 'En attente de sa signature';

const erreurImport = (r: { raison?: string; noms?: string[] } | null, err?: { message?: string } | null) => {
  if (err) return `Enregistrement impossible : ${err.message ?? 'réseau'}`;
  if (r?.raison === 'double') return `${(r.noms ?? []).join(', ')} : choisi(s) deux fois sur la fiche. Un agent n’est que dans une équipe.`;
  if (r?.raison === 'ailleurs') return `${(r.noms ?? []).join(', ')} : déjà dans une équipe d’un autre chantier ce jour-là.`;
  if (r?.raison === 'acces') return 'Tu n’as pas les droits sur cette entreprise.';
  return 'Fiche incomplète : vérifie le chantier et la date.';
};

export function EquipesOnglet(p: {
  entreprise: { id: string; nom: string };
  d: DonneesAdmin;
  now: number;
  jour: string;
  setJour: (j: string) => void;
  onMsg: (m: string) => void;
  recharger: () => void;
}) {
  const [fiches, setFiches] = useState<FicheAdmin[] | null>(null);
  const [cada, setCada] = useState<CadaAdmin[]>([]);
  const [jours, setJours] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [importFiche, setImportFiche] = useState(false);
  const [importPlanning, setImportPlanning] = useState(false);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const lundi = lundiDe(p.jour);
  const semaine = Array.from({ length: 7 }, (_, i) => decaler(lundi, i));

  const [rev, setRev] = useState(0);
  const charger = () => setRev((r) => r + 1);
  useEffect(() => {
    let fini = false;
    void (async () => {
      const s = sb();
      const [f, j, c] = await Promise.all([
        s.from('asp_eq_fiches').select(COLONNES).eq('entreprise_id', p.entreprise.id).eq('date', p.jour).order('chantier'),
        s.from('asp_eq_fiches').select('date').eq('entreprise_id', p.entreprise.id).gte('date', lundi).lte('date', decaler(lundi, 6)),
        s.from('asp_fiches_cada').select(COLONNES_CADA).eq('entreprise_id', p.entreprise.id).eq('date', p.jour).order('numero'),
      ]);
      if (fini) return;
      setCada(c.error ? [] : ((c.data ?? []) as CadaAdmin[]));
      if (f.error) {
        setErr('Équipes illisibles pour le moment (réseau ?).');
        setFiches([]);
        return;
      }
      setErr(null);
      setFiches(
        ((f.data ?? []) as unknown as FicheAdmin[]).map((x) => ({
          ...x,
          equipes: [...(x.equipes ?? [])].sort((a, b) => a.ordre - b.ordre).map((e) => ({ ...e, membres: [...(e.membres ?? [])].sort((a, b) => a.ordre - b.ordre) })),
        })),
      );
      setJours(new Set(((j.data ?? []) as { date: string }[]).map((x) => x.date)));
    })();
    return () => {
      fini = true;
    };
  }, [p.entreprise.id, p.jour, lundi, rev]);

  const nomCode = new Map(p.d.codes.map((c) => [c.id, c.nom]));
  const pdfCada = async (x: CadaAdmin) => {
    const { data, error } = await sb().from('asp_fiches_cada').select('*').eq('id', x.id).single();
    if (error || !data) {
      p.onMsg('Fiche CADA illisible pour le moment (réseau ?).');
      return;
    }
    const { ficheCadaPdf } = await import('../cada/pdf');
    const f = ficheCadaPdf(data as FicheCada, { nom: p.entreprise.nom, logo: null });
    await partagerFichier(f, f.name);
  };
  const codesActifs = p.d.codes.filter((c) => codeActif(c, p.now) && !c.demo).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const journal = p.d.eqJournal.filter((j) => j.date === p.jour);
  const nonVus = journal.filter((j) => !j.vu_le);

  const marquerVus = async () => {
    const { error } = await sb()
      .from('asp_equipe_journal')
      .update({ vu_le: new Date().toISOString() })
      .in(
        'id',
        nonVus.map((j) => j.id),
      );
    if (error) return p.onMsg('Impossible de marquer comme vu pour le moment.');
    p.recharger();
  };

  const lier = async (m: MembreAdmin, code: string) => {
    const { error } = await sb()
      .from('asp_equipe_membres')
      .update({ code_id: code || null })
      .eq('id', m.id);
    if (error) return p.onMsg(error.code === '23505' ? 'Cet agent est déjà dans une autre équipe ce jour-là.' : 'Modification impossible pour le moment.');
    charger();
  };

  const supprimer = async (f: FicheAdmin) => {
    const { error } = await sb().from('asp_eq_fiches').delete().eq('id', f.id);
    setASupprimer(null);
    if (error) return p.onMsg('Suppression impossible pour le moment.');
    p.onMsg(`Fiche « ${f.chantier} » supprimée.`);
    charger();
  };

  return (
    <div className="adm-page">
      <div className="eq-imports">
        <button className="ds-btn primary" onClick={() => setImportFiche(true)}>
          <Icon name="people" size={20} /> Importer une fiche équipes
        </button>
        <button className="ds-btn" onClick={() => setImportPlanning(true)}>
          <Icon name="calendar" size={20} /> Importer le planning ETF
        </button>
      </div>

      <div className="eq-semaine" role="group" aria-label="Jour affiché">
        <button className="icon-btn" aria-label="Semaine précédente" onClick={() => p.setJour(decaler(p.jour, -7))}>
          <Icon name="back" size={20} />
        </button>
        {semaine.map((j) => {
          const d = deIso(j);
          return (
            <button key={j} className={`eq-jour ${j === p.jour ? 'on' : ''} ${jours.has(j) ? 'plein' : ''}`} aria-pressed={j === p.jour} onClick={() => p.setJour(j)} aria-label={`${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}${jours.has(j) ? ', équipes importées' : ''}`}>
              <small>{d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</small>
              <b>{d.getDate()}</b>
            </button>
          );
        })}
        <button className="icon-btn" aria-label="Semaine suivante" onClick={() => p.setJour(decaler(p.jour, 7))}>
          <Icon name="right" size={20} />
        </button>
      </div>

      {journal.length > 0 && (
        <section className="eq-journal" aria-label="Changements faits par les ASP">
          <div className="eq-journal-tete">
            <h2 className="adm-sous-titre">Changements des ASP ({journal.length})</h2>
            {nonVus.length > 0 && (
              <button className="ds-btn text" onClick={() => void marquerVus()}>
                Marquer comme vu
              </button>
            )}
          </div>
          <ul className="adm-lignes">
            {journal.map((j) => (
              <li key={j.id} className={`eq-modif ${j.vu_le ? '' : 'nouveau'} ${j.action}`}>
                <Icon name={j.action === 'ajout' ? 'plus' : 'close'} size={18} />
                <span>
                  {texteJournal(j)}
                  <small> · {hm(j.le)}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {err && <p className="adm-vide">{err}</p>}
      {fiches === null ? (
        <p className="adm-vide">Chargement…</p>
      ) : fiches.length === 0 ? (
        <p className="adm-vide">
          Aucune équipe le {deIso(p.jour).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}. Importe la fiche « Équipes d’annonce » de ce jour (PDF reçu
          par mail) : les ASP verront leur équipe dans l’appli.
        </p>
      ) : (
        fiches.map((f) => {
          const sansCode = f.equipes.flatMap((e) => e.membres).filter((m) => !m.code_id && !m.retire_le).length;
          return (
            <section key={f.id} className="eq-fiche" aria-label={`Chantier ${f.chantier}`}>
              <header>
                <h2>{f.chantier}</h2>
                <small>
                  {titreDate(f.date, f.nuit)} · importée à {hm(f.importe_le)}
                  {f.importe_par ? ` par ${f.importe_par}` : ''}
                </small>
                {sansCode > 0 && <p className="eq-alerte">{sansCode} sans code d’accès : ils ne verront pas leur équipe. Choisis leur code ou crée-le dans « Agents ».</p>}
              </header>
              {f.equipes.map((e) => {
                const actifs = e.membres.filter((m) => !m.retire_le);
                const nbAnn = actifs.filter((m) => m.role === 'annonceur' || m.role === 'doublon').length;
                const asp = actifs.filter((m) => m.role === 'asp');
                return (
                  <div key={e.id} className="eq-equipe" role="group" aria-label={`Équipe ${e.nom}`}>
                    <div className="eq-equipe-tete">
                      <span className="eq-activite">
                        <small>Activité</small>
                        {e.nom}
                      </span>
                      <small>
                        {asp.length ? `${asp.length} ASP` : 'Sans ASP'} · {nbAnn} annonceur{nbAnn > 1 ? 's' : ''}
                        {e.rdv ? ` · RDV ${e.rdv}` : ''}
                        {e.pk ? ` · PK ${e.pk}` : ''}
                      </small>
                      {e.consignes.length > 0 && <small className="eq-consigne">{e.consignes.join(' · ')}</small>}
                    </div>
                    <ul className="eq-membres">
                      {e.membres.map((m) => (
                        <li key={m.id} className={m.retire_le ? 'retire' : ''}>
                          <span className={`eq-role ${m.role}`}>{NOM_ROLE[m.role]}</span>
                          <span className="eq-nom">
                            <b>
                              {m.nom}
                              {m.vl ? ' · VL' : ''}
                            </b>
                            <small>
                              {m.groupe ? `Activité ${m.groupe}${m.tel ? ' · ' : ''}` : ''}
                              {m.tel ?? ''}
                              {m.source === 'ajout' ? `${m.tel ? ' · ' : ''}ajouté par ${m.ajoute_par ?? 'l’ASP'}` : ''}
                              {m.retire_le
                                ? ` Retiré par ${m.retire_par ?? 'l’ASP'} à ${hm(m.retire_le)}${m.retire_motif ? ` · ${NOM_MOTIF[m.retire_motif]}` : ''}${m.retire_commentaire ? ` : ${m.retire_commentaire}` : ''}`
                                : ''}
                            </small>
                          </span>
                          {!m.retire_le && (
                            <select
                              className={`asp-input eq-code ${m.code_id ? '' : 'manque'}`}
                              aria-label={`Code d’accès de ${m.nom}`}
                              value={m.code_id ?? ''}
                              onChange={(ev) => void lier(m, ev.target.value)}
                            >
                              <option value="">Pas de code</option>
                              {m.code_id && !codesActifs.some((c) => c.id === m.code_id) && <option value={m.code_id}>{nomCode.get(m.code_id) ?? 'Code arrêté'}</option>}
                              {codesActifs.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.nom}
                                </option>
                              ))}
                            </select>
                          )}
                        </li>
                      ))}
                    </ul>
                    {cada.some((x) => x.equipe_id === e.id) && (
                      <div className="cada-suivi" aria-label={`Fiches CADA de l’équipe ${e.nom}`}>
                        <h3>
                          Fiches CADA · {cada.filter((x) => x.equipe_id === e.id && x.signe_le).length} signée(s) sur {cada.filter((x) => x.equipe_id === e.id).length}
                        </h3>
                        <ul>
                          {cada
                            .filter((x) => x.equipe_id === e.id)
                            .map((x) => (
                              <li key={x.id}>
                                <span>
                                  <b>
                                    n° {x.numero} · {x.annonceur_nom}
                                  </b>
                                  <small className={x.signe_le ? 'cada-ok' : 'cada-attente'}>
                                    {etatCada(x)} · par {x.asp_nom}
                                  </small>
                                </span>
                                <button className="ds-btn text" onClick={() => void pdfCada(x)} aria-label={`PDF de la fiche CADA ${x.numero}`}>
                                  PDF
                                </button>
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
              {aSupprimer === f.id ? (
                <div className="adm-actions">
                  <button className="ds-btn" onClick={() => setASupprimer(null)}>
                    Garder
                  </button>
                  <button className="ds-btn danger" onClick={() => void supprimer(f)}>
                    Supprimer la fiche
                  </button>
                </div>
              ) : (
                <button className="ds-btn text danger" onClick={() => setASupprimer(f.id)}>
                  Supprimer cette fiche
                </button>
              )}
            </section>
          );
        })
      )}

      {(() => {
        // Fiches CADA faites sans équipe d'annonce importée (ou dont l'équipe a été supprimée).
        const equipesDuJour = new Set((fiches ?? []).flatMap((f) => f.equipes.map((e) => e.id)));
        const libres = cada.filter((x) => !x.equipe_id || !equipesDuJour.has(x.equipe_id));
        if (!libres.length) return null;
        return (
          <section className="eq-fiche cada-suivi" aria-label="Fiches CADA sans équipe">
            <header>
              <h2>Fiches CADA sans équipe</h2>
              <small>
                {libres.filter((x) => x.signe_le).length} signée(s) sur {libres.length} · remplies par les ASP sans équipe d’annonce importée
              </small>
            </header>
            <ul>
              {libres.map((x) => (
                <li key={x.id}>
                  <span>
                    <b>
                      n° {x.numero} · {x.annonceur_nom}
                    </b>
                    <small className={x.signe_le ? 'cada-ok' : 'cada-attente'}>
                      {etatCada(x)} · {x.chantier} · par {x.asp_nom}
                    </small>
                  </span>
                  <button className="ds-btn text" onClick={() => void pdfCada(x)} aria-label={`PDF de la fiche CADA ${x.numero}`}>
                    PDF
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })()}

      {importFiche && (
        <ImportFiche
          entreprise={p.entreprise}
          codes={codesActifs}
          onClose={() => setImportFiche(false)}
          onFait={(dates, texte) => {
            setImportFiche(false);
            p.onMsg(texte);
            if (dates[0] && dates[0] !== p.jour) p.setJour(dates[0]);
            else charger();
          }}
        />
      )}
      {importPlanning && (
        <ImportPlanning
          entreprise={p.entreprise}
          codes={codesActifs}
          onClose={() => setImportPlanning(false)}
          onFait={(texte) => {
            setImportPlanning(false);
            p.onMsg(texte);
          }}
        />
      )}
    </div>
  );
}

/** Choisir un PDF. */
function ChoixPdf(p: { label: string; aide: string; busy: boolean; onFichier: (f: File) => void }) {
  return (
    <>
      <p className="adm-vide">{p.aide}</p>
      <label className={`ds-btn primary wide ${p.busy ? 'disabled' : ''}`}>
        <Icon name="file" size={20} /> {p.busy ? 'Lecture…' : p.label}
        <input
          type="file"
          accept="application/pdf,.pdf"
          hidden
          disabled={p.busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) p.onFichier(f);
          }}
        />
      </label>
    </>
  );
}

function ImportFiche(p: { entreprise: { id: string }; codes: Code[]; onClose: () => void; onFait: (dates: string[], texte: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fichier, setFichier] = useState('');
  const [preps, setPreps] = useState<FichePrep[] | null>(null);

  const lire = async (f: File) => {
    setBusy(true);
    setErr(null);
    try {
      const { textesDuPdf } = await import('../equipes/pdf');
      const pages = (await textesDuPdf(await f.arrayBuffer())).map((t) => lireFiche(t)).filter((x) => x.equipes.length);
      if (!pages.length) throw new Error('Aucune équipe lue : est-ce bien une fiche « Équipes d’annonce » (PDF) ?');
      const plannings = new Map<string, AgentPlanning[]>();
      for (const l of pages) {
        if (!l.date) continue;
        const lu = lundiDe(l.date);
        if (plannings.has(lu)) continue;
        const { data } = await sb().from('asp_planning_agents').select('nom, tel, code_id').eq('entreprise_id', p.entreprise.id).eq('lundi', lu);
        plannings.set(lu, (data ?? []) as AgentPlanning[]);
      }
      // Les codes gardés aux imports précédents pour ces noms (l'appli s'en souvient).
      const { data: anciens } = await sb()
        .from('asp_equipe_membres')
        .select('nom_fiche, code_id')
        .eq('entreprise_id', p.entreprise.id)
        .eq('source', 'fiche')
        .not('code_id', 'is', null)
        .order('date', { ascending: false })
        .limit(3000);
      const souvenirs = souvenirsDeNoms((anciens ?? []) as { nom_fiche: string | null; code_id: string | null }[]);
      setFichier(f.name);
      setPreps(pages.map((l) => preparerFiche(l, l.date ? (plannings.get(lundiDe(l.date)) ?? []) : [], p.codes, souvenirs)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Lecture du PDF impossible.');
    } finally {
      setBusy(false);
    }
  };

  const changer = (i: number, f: (x: FichePrep) => FichePrep) => setPreps((ps) => ps && ps.map((x, k) => (k === i ? f(x) : x)));
  const doubles = preps?.map(codesEnDouble) ?? [];
  const pret = !!preps && preps.every((x, i) => x.chantier.trim() && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && doubles[i].size === 0);

  const enregistrer = async () => {
    if (!preps) return;
    setBusy(true);
    setErr(null);
    for (const f of preps) {
      const { data, error } = await sb().rpc('asp_importer_fiche', { p_entreprise: p.entreprise.id, p_fiche: envoiFiche(f, fichier) });
      const r = data as { ok?: boolean; raison?: string; noms?: string[] } | null;
      if (error || !r?.ok) {
        setBusy(false);
        return setErr(`${f.chantier} : ${erreurImport(r, error)}`);
      }
    }
    setBusy(false);
    const n = preps.reduce((s, f) => s + f.equipes.length, 0);
    p.onFait(
      preps.map((f) => f.date),
      `${preps.length > 1 ? `${preps.length} fiches enregistrées` : `Fiche « ${preps[0].chantier} » enregistrée`} : ${n} équipe${n > 1 ? 's' : ''}. Les ASP les voient dans l’appli.`,
    );
  };

  return (
    <Modal title="Importer une fiche équipes" onClose={p.onClose}>
      {!preps ? (
        <ChoixPdf
          label="Choisir le PDF"
          busy={busy}
          aide="La fiche « Équipes d’annonce » (une page par chantier et par nuit). L’appli lit les colonnes : ASP en jaune, annonceurs, doublons en rouge, VL, dispatch."
          onFichier={(f) => void lire(f)}
        />
      ) : (
        preps.map((f, i) => {
          const membres = f.equipes.flatMap((e) => e.membres);
          const sans = membres.filter((m) => !m.code_id).length;
          return (
            <div key={i} className="eq-prep">
              <label className="adm-label" htmlFor={`eq-ch-${i}`}>
                Chantier
              </label>
              <input id={`eq-ch-${i}`} className="asp-input" value={f.chantier} onChange={(e) => changer(i, (x) => ({ ...x, chantier: e.target.value }))} />
              <div className="eq-prep-date">
                <div>
                  <label className="adm-label" htmlFor={`eq-date-${i}`}>
                    {f.nuit ? 'Nuit du' : 'Jour du'}
                  </label>
                  <input id={`eq-date-${i}`} type="date" className="asp-input" value={f.date} onChange={(e) => changer(i, (x) => ({ ...x, date: e.target.value }))} />
                </div>
                <div className="ds-chips" role="radiogroup" aria-label="Jour ou nuit">
                  {(
                    [
                      [true, 'Nuit'],
                      [false, 'Jour'],
                    ] as const
                  ).map(([v, l]) => (
                    <button key={l} role="radio" aria-checked={f.nuit === v} className="ds-chip" onClick={() => changer(i, (x) => ({ ...x, nuit: v }))}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <p className="adm-vide" role="status">
                {f.equipes.length} équipe{f.equipes.length > 1 ? 's' : ''} · {membres.length} personnes · {membres.length - sans} reliée{membres.length - sans > 1 ? 's' : ''} à un code
                {sans ? ` · ${sans} sans code` : ''}
              </p>
              {f.equipes.map((e, ei) => (
                <div key={ei} className="eq-equipe" role="group" aria-label={`Équipe ${e.nom}`}>
                  <div className="eq-equipe-tete">
                    <span className="eq-activite">
                      <small>Activité</small>
                      {e.nom}
                    </span>
                    <small>
                      {[e.rdv && `RDV ${e.rdv}`, e.pk && `PK ${e.pk}`, ...e.consignes].filter(Boolean).join(' · ') || ' '}
                    </small>
                  </div>
                  <ul className="eq-membres">
                    {e.membres.map((m, mi) => (
                      <li key={mi}>
                        <select
                          className={`eq-role eq-role-choix ${m.role}`}
                          aria-label={`Rôle de ${m.nom_fiche}`}
                          value={m.role}
                          onChange={(ev) =>
                            changer(i, (x) => ({
                              ...x,
                              equipes: x.equipes.map((xe, k) => (k !== ei ? xe : { ...xe, membres: xe.membres.map((xm, j) => (j !== mi ? xm : { ...xm, role: ev.target.value as Role })) })),
                            }))
                          }
                        >
                          {(Object.keys(NOM_ROLE) as Role[]).map((r) => (
                            <option key={r} value={r}>
                              {NOM_ROLE[r]}
                            </option>
                          ))}
                        </select>
                        <span className="eq-nom">
                          <b>
                            {m.nom}
                            {m.vl ? ' · VL' : ''}
                          </b>
                          <small>{[m.groupe ? `Activité ${m.groupe}` : '', m.nom !== m.nom_fiche ? m.nom_fiche : '', m.tel ?? ''].filter(Boolean).join(' · ')}</small>
                        </span>
                        <select
                          className={`asp-input eq-code ${m.code_id ? '' : 'manque'} ${m.code_id && doubles[i].has(m.code_id) ? 'double' : ''}`}
                          aria-label={`Code d’accès de ${m.nom_fiche}`}
                          value={m.code_id ?? ''}
                          onChange={(ev) =>
                            changer(i, (x) => ({
                              ...x,
                              equipes: x.equipes.map((xe, k) => (k !== ei ? xe : { ...xe, membres: xe.membres.map((xm, j) => (j !== mi ? xm : { ...xm, code_id: ev.target.value || null })) })),
                            }))
                          }
                        >
                          <option value="">Pas de code</option>
                          {p.codes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nom}
                            </option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {doubles[i].size > 0 && <p className="eq-alerte">Un même code est choisi deux fois : un agent n’est que dans une équipe.</p>}
            </div>
          );
        })
      )}
      {err && (
        <p className="eq-alerte" role="alert">
          {err}
        </p>
      )}
      {preps && (
        <button className="ds-btn primary wide" disabled={!pret || busy} onClick={() => void enregistrer()}>
          {busy ? 'Enregistrement…' : preps.length > 1 ? `Enregistrer les ${preps.length} fiches` : 'Enregistrer la fiche'}
        </button>
      )}
    </Modal>
  );
}

function ImportPlanning(p: { entreprise: { id: string }; codes: Code[]; onClose: () => void; onFait: (texte: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lu, setLu] = useState<{ lundi: string; semaine: number; agents: ReturnType<typeof relierPlanning> } | null>(null);

  const lire = async (f: File) => {
    setBusy(true);
    setErr(null);
    try {
      const [{ morceauxDuPdf }, { lirePlanning }] = await Promise.all([import('../planning/pdf'), import('../planning/lire')]);
      const pl = lirePlanning(await morceauxDuPdf(await f.arrayBuffer()));
      if (!pl || !pl.agents.length) throw new Error('Planning illisible : est-ce bien le PDF « Planning Sécurité chantiers » ?');
      setLu({ lundi: pl.lundi, semaine: pl.semaine, agents: relierPlanning(pl.agents, p.codes) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Lecture du PDF impossible.');
    } finally {
      setBusy(false);
    }
  };

  const enregistrer = async () => {
    if (!lu) return;
    setBusy(true);
    const { data, error } = await sb().rpc('asp_importer_planning', { p_entreprise: p.entreprise.id, p_lundi: lu.lundi, p_agents: lu.agents });
    setBusy(false);
    const r = data as { ok?: boolean; agents?: number } | null;
    if (error || !r?.ok) return setErr('Enregistrement impossible pour le moment.');
    p.onFait(`Planning de la semaine ${lu.semaine} enregistré : ${r.agents ?? lu.agents.length} agents. Les fiches équipes de cette semaine auront noms complets et téléphones.`);
  };

  const sans = lu?.agents.filter((a) => !a.code_id) ?? [];
  return (
    <Modal title="Importer le planning ETF" onClose={p.onClose}>
      {!lu ? (
        <ChoixPdf
          label="Choisir le PDF"
          busy={busy}
          aide="Le planning « Sécurité chantiers » de la semaine : il donne le nom complet et le téléphone de chacun. Importe-le avant les fiches équipes de la semaine."
          onFichier={(f) => void lire(f)}
        />
      ) : (
        <>
          <p className="adm-vide" role="status">
            Semaine {lu.semaine} · {lu.agents.length} agents · {lu.agents.length - sans.length} relié{lu.agents.length - sans.length > 1 ? 's' : ''} à leur code
          </p>
          {sans.length > 0 && (
            <>
              <h3 className="adm-sous-titre">Sans code ({sans.length})</h3>
              <ul className="eq-membres">
                {lu.agents.map((a, i) =>
                  a.code_id ? null : (
                    <li key={a.nom}>
                      <span className="eq-nom">
                        <b>{a.nom}</b>
                        <small>{a.tel ?? ''}</small>
                      </span>
                      <select
                        className="asp-input eq-code manque"
                        aria-label={`Code d’accès de ${a.nom}`}
                        value=""
                        onChange={(e) => setLu((x) => x && { ...x, agents: x.agents.map((y, k) => (k === i ? { ...y, code_id: e.target.value || null } : y)) })}
                      >
                        <option value="">Pas de code</option>
                        {p.codes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nom}
                          </option>
                        ))}
                      </select>
                    </li>
                  ),
                )}
              </ul>
            </>
          )}
          <button className="ds-btn primary wide" disabled={busy} onClick={() => void enregistrer()}>
            {busy ? 'Enregistrement…' : 'Enregistrer le planning'}
          </button>
        </>
      )}
      {err && (
        <p className="eq-alerte" role="alert">
          {err}
        </p>
      )}
    </Modal>
  );
}
