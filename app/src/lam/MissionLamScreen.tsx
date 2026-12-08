/**
 * Mission AP LAM ou AP S9 : le début et la fin de la mission notés d'un toucher (les seules heures), pendant le travail
 * les situations du LAM ou les trains travaux comptés, le carnet de dépêches et le journal.
 */
import { vibrer } from '../lib/vibrer';
import { useState } from 'react';
import { Icon } from '../components/parts';
import { fmtLine, fmtPk } from '../lib/format';
import type { Ctx } from '../asp/contexte';
import { Feuille } from '../asp/Fiche';
import { FeuilleHeure } from '../asp/FeuilleHeure';
import { Ecran, Ligne, Section } from '../asp/kit';
import { LigneCloturer } from '../archive/Cloture';
import { LignePhotos } from '../archive/Photos';
import { FeuilleExportPdf } from '../asp/ExportPdf';
import { messageEnvoi, partagerTexte } from '../asp/partage';
import { duree, heureDans } from '../lib/temps';
import { loadLine } from '../lib/data';
import { useHorloge } from '../pn/horloge';
import { FeuilleDepeche } from './Depeche';
import {
  ajouterEvenement,
  compterTtx,
  enregistrerMissionLam,
  etatMissionLam,
  evenementsLam,
  heure,
  journalTexteLam,
  missionLamParId,
  noterDepeche,
  noterHeureLam,
  numerosUtilises,
  OUTIL_S9,
  supprimerMissionLam,
  titreMissionLam,
  ttxPossible,
  TYPE_MISSION,
  useMissionsLam,
  type Interlocuteur,
  type MissionLam,
} from './mission';

/** Situations du LAM pendant le déplacement et le travail : la règle, et une ligne au journal. */
const SITUATIONS: { id: string; titre: string; icon: 'flag' | 'arrow' | 'tracks' | 'people'; regle: string; journal: string }[] = [
  {
    id: 'sam',
    titre: 'Un SAM à franchir',
    icon: 'flag',
    regle: 'Arrête le LAM et appelle le CCh pour le faire retirer. Jamais de ta propre initiative. SAM de repérage d’une autre activité : après entente avec l’agent d’activité ou l’agent PN, si c’est autorisé.',
    journal: 'SAM à franchir : LAM arrêté, CCh appelé',
  },
  {
    id: 'aiguille',
    titre: 'Un appareil de voie',
    icon: 'arrow',
    regle: 'Mets-toi en tête. Vérifie la position et le collage des aiguilles (et le cœur à pointe mobile). Doute : arrêt et appel au CCh. À manœuvrer : demande verbale au CCh, attends son autorisation. Talonnage interdit.',
    journal: 'Appareil de voie vérifié avant franchissement',
  },
  {
    id: 'pn',
    titre: 'Un PN à traverser',
    icon: 'tracks',
    regle: 'Applique les mesures de la consigne LAM ou de la fiche de travail : suis l’agent PN dédié, ou interviens si la consigne t’y autorise, sinon appelle le CCh. Jamais de fermeture par la zone courte avec un LAM.',
    journal: 'Traversée d’un PN selon la consigne LAM',
  },
  {
    id: 'personnel',
    titre: 'Du personnel doit traverser',
    icon: 'people',
    regle: 'Demande et obtiens l’arrêt du LAM avant toute traversée de sa zone d’évolution. Casque obligatoire dans la zone d’évolution.',
    journal: 'Arrêt du LAM pour la traversée du personnel',
  },
];

type FeuilleOuverte = null | 'plus' | 'note' | 'pdf' | 'debut' | 'fin' | { k: 'depeche' } | { k: 'situation'; id: string };

export function MissionLamScreen(p: { id: string; hidden?: boolean; ctx: Ctx }) {
  const m = useMissionsLam().find((x) => x.id === p.id) ?? null;
  const [feuille, setFeuille] = useState<FeuilleOuverte>(null);
  const [texteNote, setTexteNote] = useState('');
  const now = useHorloge();
  if (!m) {
    return (
      <Ecran label="Mission LAM / S9" title="Mission introuvable" onBack={p.ctx.back} hidden={p.hidden}>
        <p className="ds-hint">Cette mission a été supprimée.</p>
      </Ecran>
    );
  }
  const save = (next: MissionLam) => enregistrerMissionLam(next);
  const avecDefaut: Interlocuteur = m.depeches.at(-1)?.avec ?? (m.type === 's9' ? 'RPTx' : 'CCh');
  const h = (t: number) => heureDans(t, m.date);
  const partager = () =>
    void partagerTexte(`Journal · ${titreMissionLam(m)}`, journalTexteLam(m)).then((r) =>
      p.ctx.onToast(r === 'partage' ? 'Journal envoyé.' : r === 'copie' ? 'Journal copié : colle-le dans un message.' : 'Envoi annulé.'),
    );
  const evts = evenementsLam(m);
  const situation = feuille && typeof feuille === 'object' && feuille.k === 'situation' ? SITUATIONS.find((s) => s.id === feuille.id) : null;

  return (
    <Ecran
      label={`Mission · ${titreMissionLam(m)}`}
      hidden={p.hidden}
      onBack={p.ctx.back}
      title={
        <>
          {titreMissionLam(m)}
          <small>
            {TYPE_MISSION[m.type]}
            {m.lieu.pk !== null ? ` · PK ${fmtPk(m.lieu.pk)}` : ''}
            {m.lieu.voie ? ` · voie ${m.lieu.voie}` : ''}
          </small>
        </>
      }
      right={
        <button className="ds-iconbtn" onClick={() => setFeuille('plus')} aria-label="Plus d’actions">
          <Icon name="dots" size={22} />
        </button>
      }
      actions={
        <>
          <button className="ds-btn" onClick={() => setFeuille('pdf')}>
            <Icon name="share" size={20} />
            Journal
          </button>
          <button className="ds-btn danger-tonal" onClick={() => p.ctx.open({ k: 'lam-urgences', id: m.id })}>
            <Icon name="alert" size={20} />
            Urgence
          </button>
        </>
      }
    >
      <section className="ds-hero" aria-label="Où en est la mission">
        <div className="ds-hero-top">
          <span className="ds-tag">{etatMissionLam(m, now)}</span>
          <span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>
        </div>
        {!m.debut ? (
          <div className="ds-next">
            <h2 className="ds-next-texte">Prêt à commencer ?</h2>
            <p className="ds-next-aide">Touche au début de ta mission : l’heure est notée. Tu noteras la fin de la même façon.</p>
            <button className="ds-btn primary big wide" style={{ marginTop: 14 }} onClick={() => (vibrer(), save(noterHeureLam(m, 'debut', Date.now())))}>
              <Icon name="clock" size={22} />
              Début de mission
            </button>
          </div>
        ) : !m.fin ? (
          <>
            <div className="ds-pendant">
              <p className="ds-pendant-titre">Pendant la mission</p>
              {m.type === 'lam' ? (
                <>
                  <p className="ds-hint" style={{ margin: '0 0 8px' }}>
                    Mode chantier : 30 km/h au plus, klaxon à chaque démarrage, 100 m avec le mobile qui précède. Aucun SAM franchi.
                  </p>
                  <div className="ds-situations">
                    {SITUATIONS.map((s) => (
                      <button key={s.id} className="ds-situation" onClick={() => setFeuille({ k: 'situation', id: s.id })}>
                        <Icon name={s.icon} size={20} />
                        {s.titre}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                ttxPossible(m) && (
                  <div className="cr-trains pn-compteur" role="group" aria-label="Trains travaux passés">
                    <span className="cr-compte">
                      Trains travaux passés : <b>{m.ttx}</b>
                    </span>
                    <button className="ds-btn" disabled={!m.ttx} onClick={() => save(compterTtx(m, -1))} aria-label="Retirer un train travaux">
                      −
                    </button>
                    <button className="ds-btn" onClick={() => (vibrer(), save(compterTtx(m, 1)))} aria-label="Un train travaux de plus">
                      +1
                    </button>
                  </div>
                )
              )}
              <div className="ds-pendant-btns">
                <button className="ds-btn big" onClick={() => setFeuille({ k: 'depeche' })}>
                  <Icon name="message" size={22} />
                  Noter une dépêche
                </button>
              </div>
              {m.type === 's9' && m.outils.includes('dsh') && (
                <button className="ds-btn text" style={{ whiteSpace: 'normal', textAlign: 'left' }} onClick={() => p.ctx.open({ k: 'lam-dsh' })}>
                  Contrôler la pose du DSh au GPS
                </button>
              )}
            </div>
            <div className="ds-next quiet">
              <p className="ds-next-aide" style={{ marginTop: 0 }}>
                En mission depuis {h(m.debut)}. {m.type === 'lam' ? 'LAM hors voie et stationné, consigne restituée' : 'Bouclage retiré et retrait confirmé'} : note la fin.
              </p>
              <button className="ds-btn dark big wide" style={{ marginTop: 14 }} onClick={() => (vibrer(), save(noterHeureLam(m, 'fin', Date.now())))}>
                <Icon name="check" size={22} />
                Fin de mission
              </button>
            </div>
          </>
        ) : (
          <div className="ds-next">
            <h2 className="ds-next-texte">Mission terminée</h2>
            <p className="ds-next-aide">Partage le journal et le carnet de dépêches.</p>
          </div>
        )}
      </section>
      <div className="ds-list cl-fin">
        <LignePhotos ctx={p.ctx} type="lam" id={m.id} />
        {m.fin && <LigneCloturer ctx={p.ctx} type="lam" id={m.id} />}
      </div>

      <Section title="Heures de la mission">
        <Ligne
          icon={m.debut ? 'check' : 'clock'}
          badgeClass={m.debut ? 'brand' : ''}
          title="Début de mission"
          end={m.debut ? h(m.debut) : '—'}
          endClass={m.debut ? 'ok' : ''}
          onClick={() => setFeuille('debut')}
          label={`Début de mission : ${m.debut ? `noté à ${h(m.debut)}, modifier` : 'noter une heure'}`}
        />
        <Ligne
          icon={m.fin ? 'check' : 'clock'}
          badgeClass={m.fin ? 'brand' : ''}
          title="Fin de mission"
          sub={m.debut && m.fin && m.fin >= m.debut ? `Durée : ${duree(m.fin - m.debut)}` : undefined}
          end={m.fin ? h(m.fin) : '—'}
          endClass={m.fin ? 'ok' : ''}
          onClick={() => setFeuille('fin')}
          label={`Fin de mission : ${m.fin ? `notée à ${h(m.fin)}, modifier` : 'noter une heure'}`}
        />
      </Section>

      <Section
        title={`Carnet de dépêches · ${m.depeches.length}`}
        action={
          <button className="ds-btn text" onClick={() => setFeuille({ k: 'depeche' })}>
            <Icon name="plus" size={18} />
            Dépêche
          </button>
        }
      >
        {m.depeches.length ? (
          [...m.depeches]
            .sort((a, b) => b.t - a.t)
            .map((d) => (
              <div key={d.id} className={`ds-row ds-journal ds-depeche ${d.annulee ? 'annule' : ''}`}>
                <span className="ds-journal-h">{h(d.t)}</span>
                <span className="ds-row-txt">
                  <b>{d.objet}</b>
                  <small>
                    {d.avec}
                    {d.annulee ? ` · annulée à ${h(d.annulee)}` : ''}
                  </small>
                </span>
                <span className="ds-nums">
                  {d.recu && (
                    <span>
                      <small>reçu</small>
                      {d.recu}
                    </span>
                  )}
                  {d.donne && (
                    <span>
                      <small>donné</small>
                      {d.donne}
                    </span>
                  )}
                </span>
              </div>
            ))
        ) : (
          <div className="ds-row">
            <span className="ds-row-txt">
              <small>Chaque dépêche s’inscrit ici avec son heure, le numéro reçu et le numéro donné.</small>
            </span>
          </div>
        )}
      </Section>

      <Section
        title={`Journal · ${evts.length}`}
        action={
          <button className="ds-btn text" onClick={() => setFeuille('note')}>
            <Icon name="plus" size={18} />
            Note
          </button>
        }
      >
        {evts.length ? (
          [...evts].reverse().map((e) => (
            <div key={e.id} className="ds-row ds-journal">
              <span className="ds-journal-h">{h(e.t)}</span>
              <span className="ds-row-txt">
                <b>{e.texte}</b>
                {e.note && <small>{e.note}</small>}
              </span>
            </div>
          ))
        ) : (
          <div className="ds-row">
            <span className="ds-row-txt">
              <small>Dépêches, notes, situations et urgences s’inscrivent ici.</small>
            </span>
          </div>
        )}
      </Section>

      <Section title="La mission">
        <Ligne
          icon="pin"
          title={m.lieu.ligne ? `Ligne ${fmtLine(m.lieu.ligne)}` : m.lieu.lieu || 'Lieu'}
          sub={[m.lieu.pk !== null ? `PK ${fmtPk(m.lieu.pk)}` : null, m.lieu.voie ? `voie ${m.lieu.voie}` : null, m.lieu.ligne ? m.lieu.lieu || null : null].filter(Boolean).join(' · ') || 'À indiquer'}
          onClick={() => p.ctx.open({ k: 'lam-nouvelle', id: m.id, etape: 'lieu', seule: true })}
        />
        <Ligne
          icon={m.type === 'lam' ? 'train' : 'tool'}
          title={m.type === 'lam' ? `${m.nbLam} LAM` : `Bouclage${m.bouclage.trim() ? ` ${m.bouclage.trim()}` : ''}`}
          sub={m.type === 'lam' ? [m.engins || null, m.pn ? 'mise en voie ou traversée de PN' : null].filter(Boolean).join(' · ') || 'Engins, n° d’agrément' : m.outils.map((o) => OUTIL_S9[o]).join(' · ')}
          onClick={() => p.ctx.open({ k: 'lam-nouvelle', id: m.id, etape: 'detail', seule: true })}
        />
        <Ligne
          icon="people"
          title="Chantier"
          sub={[m.consigne && `${m.type === 'lam' ? 'consigne' : 'fiche'} ${m.consigne}`, m.cch && `CCh ${m.cch}`, m.rptx && `RPTx ${m.rptx}`].filter(Boolean).join(' · ') || 'Consigne, CCh, RPTx'}
          onClick={() => p.ctx.open({ k: 'lam-nouvelle', id: m.id, etape: 'chantier', seule: true })}
        />
      </Section>
      <p className="ds-foot">Aide à la mission, d’après le livret technique AP-LAM / AP-S9 : la consigne LAM, la fiche de travail et la situation géographique priment.</p>

      {feuille && typeof feuille === 'object' && feuille.k === 'depeche' && (
        <FeuilleDepeche
          objet=''
          avec={avecDefaut}
          utilises={numerosUtilises(m)}
          onClose={() => setFeuille(null)}
          onSave={(d) => {
            save(noterDepeche(m, d));
            setFeuille(null);
            p.ctx.onToast(`Dépêche notée${d.donne ? ` : tu as donné le ${d.donne}` : ''}.`);
          }}
        />
      )}
      {feuille === 'pdf' && (
        <FeuilleExportPdf
          metier="lam"
          titre={`Journal · ${titreMissionLam(m)}`}
          docId={m.id}
          preparer={async () => {
            const [{ journalLamPdf }, ligne] = await Promise.all([import('./pdf'), m.lieu.ligne ? loadLine(m.lieu.ligne).catch(() => null) : Promise.resolve(null)]);
            return (info) => journalLamPdf(missionLamParId(m.id) ?? m, info, ligne);
          }}
          onClose={() => setFeuille(null)}
          onFini={(e) => {
            setFeuille(null);
            p.ctx.onToast(messageEnvoi(e));
          }}
        />
      )}
      {situation && (
        <Feuille title={situation.titre} onClose={() => setFeuille(null)}>
          <p className="ds-next-aide" style={{ marginTop: 0 }}>
            {situation.regle}
          </p>
          <button
            className="ds-btn primary wide"
            style={{ marginTop: 14 }}
            onClick={() => {
              save(ajouterEvenement(m, situation.journal, 'situation'));
              setFeuille(null);
              p.ctx.onToast('Noté au journal.');
            }}
          >
            Noter au journal à {heure(now)}
          </button>
        </Feuille>
      )}
      {feuille === 'note' && (
        <Feuille title="Ajouter une note au journal" onClose={() => setFeuille(null)}>
          <div className="asp-field">
            <label htmlFor="lam-note">Note</label>
            <textarea id="lam-note" className="sig-comment" rows={3} value={texteNote} placeholder="Ex. : appel du CCh, changement de point de mise en voie…" onChange={(e) => setTexteNote(e.target.value)} />
          </div>
          <button
            className="ds-btn primary wide"
            disabled={!texteNote.trim()}
            onClick={() => {
              save(ajouterEvenement(m, texteNote.trim()));
              setTexteNote('');
              setFeuille(null);
            }}
          >
            Ajouter à {heure(now)}
          </button>
        </Feuille>
      )}
      {(feuille === 'debut' || feuille === 'fin') && (
        <FeuilleHeure
          titre={feuille === 'debut' ? 'Début de mission' : 'Fin de mission'}
          t={feuille === 'debut' ? m.debut : m.fin}
          reference={feuille === 'debut' ? m.fin : m.debut}
          onClose={() => setFeuille(null)}
          onSave={(t) => {
            save(noterHeureLam(m, feuille, t));
            setFeuille(null);
          }}
        />
      )}
      {feuille === 'plus' && (
        <Feuille title={titreMissionLam(m)} onClose={() => setFeuille(null)}>
          {m.lieu.ligne && m.lieu.pk !== null && (
            <Ligne
              icon="map"
              title="Voir sur la carte"
              chevron={false}
              onClick={() => {
                setFeuille(null);
                p.ctx.onGoPk(m.lieu.ligne!, m.lieu.pk!);
              }}
            />
          )}
          <LigneCloturer ctx={p.ctx} type="lam" id={m.id} />
          <Ligne icon="file" title="Journal en PDF" chevron={false} onClick={() => setFeuille('pdf')} />
          <Ligne
            icon="message"
            title="Journal en texte, par message"
            chevron={false}
            onClick={() => {
              setFeuille(null);
              partager();
            }}
          />
          <Ligne
            icon="trash"
            title="Supprimer la mission"
            chevron={false}
            onClick={() => {
              if (!window.confirm('Supprimer cette mission, son carnet de dépêches et son journal du téléphone ?')) return;
              setFeuille(null);
              supprimerMissionLam(m.id);
              p.ctx.back();
            }}
          />
        </Feuille>
      )}
    </Ecran>
  );
}

/** Toutes les missions LAM / S9 gardées sur le téléphone. */
export function MissionsLamScreen(p: { hidden?: boolean; ctx: Ctx; onNew: () => void }) {
  const list = useMissionsLam();
  return (
    <Ecran
      label="Mes missions LAM / S9"
      hidden={p.hidden}
      onBack={p.ctx.back}
      title="Mes missions LAM / S9"
      actions={
        <button className="ds-btn primary big" onClick={p.onNew}>
          <Icon name="plus" size={22} />
          Nouvelle mission
        </button>
      }
    >
      {list.length ? <ListeMissionsLam list={list} ctx={p.ctx} /> : <p className="ds-hint">Aucune mission pour le moment.</p>}
    </Ecran>
  );
}

export function ListeMissionsLam({ list, ctx }: { list: MissionLam[]; ctx: Ctx }) {
  return (
    <div className="ds-list">
      {list.map((m) => (
        <Ligne
          key={m.id}
          icon={m.type === 'lam' ? 'train' : 'tool'}
          badgeClass="brand"
          title={titreMissionLam(m)}
          sub={`${m.date.split('-').reverse().join('/')} · ${TYPE_MISSION[m.type]}`}
          end={<span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>}
          onClick={() => ctx.open({ k: 'lam-mission', id: m.id })}
          label={`Ouvrir ${titreMissionLam(m)}`}
        />
      ))}
    </div>
  );
}
