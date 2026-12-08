/**
 * Mission PN : le début et la fin de la mission notés d'un toucher (les seules heures), les passages de mobiles
 * travaux et de LAM comptés pendant la mission, les dérangements et les notes, et le journal à partager.
 */
import { vibrer } from '../lib/vibrer';
import { useState } from 'react';
import { Icon } from '../components/parts';
import { useHorloge } from './horloge';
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
import {
  ajouterNote,
  compterPassage,
  enregistrerMission,
  etatMission,
  evenementsJournal,
  heure,
  journalTexte,
  missionParId,
  noterHeure,
  ROLE_PN,
  supprimerMission,
  titreMission,
  TYPE_PN,
  useMissions,
  type Mission,
  type Passage,
} from './mission';

/** Un compteur de passages : le nombre, « − » pour corriger, « +1 ». */
function Compteur(p: { n: number; libelle: string; quoi: string; onChange: (delta: 1 | -1) => void }) {
  return (
    <div className="cr-trains pn-compteur" role="group" aria-label={p.libelle}>
      <span className="cr-compte">
        {p.libelle} : <b>{p.n}</b>
      </span>
      <button className="ds-btn" disabled={!p.n} onClick={() => p.onChange(-1)} aria-label={`Retirer un ${p.quoi}`}>
        −
      </button>
      <button className="ds-btn" onClick={() => (vibrer(), p.onChange(1))} aria-label={`Un ${p.quoi} de plus`}>
        +1
      </button>
    </div>
  );
}

export function MissionScreen(p: { id: string; hidden?: boolean; ctx: Ctx }) {
  const m = useMissions().find((x) => x.id === p.id) ?? null;
  const [feuille, setFeuille] = useState<null | 'plus' | 'note' | 'pdf' | 'debut' | 'fin'>(null);
  const [texteNote, setTexteNote] = useState('');
  const now = useHorloge();
  if (!m) {
    return (
      <Ecran label="Mission PN" title="Mission introuvable" onBack={p.ctx.back} hidden={p.hidden}>
        <p className="ds-hint">Cette mission a été supprimée.</p>
      </Ecran>
    );
  }
  const save = (next: Mission) => enregistrerMission(next);
  const h = (t: number) => heureDans(t, m.date);
  const passer = (type: Passage) => (delta: 1 | -1) => save(compterPassage(m, type, delta));
  const partager = () =>
    void partagerTexte(`Journal · ${titreMission(m)}`, journalTexte(m)).then((r) =>
      p.ctx.onToast(r === 'partage' ? 'Journal envoyé.' : r === 'copie' ? 'Journal copié : colle-le dans un message.' : 'Envoi annulé.'),
    );
  const evts = evenementsJournal(m);

  return (
    <Ecran
      label={`Mission PN · ${titreMission(m)}`}
      hidden={p.hidden}
      onBack={p.ctx.back}
      title={
        <>
          {titreMission(m)}
          <small>
            {ROLE_PN[m.role]}
            {m.pn.lieu ? ` · ${m.pn.lieu}` : ''}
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
          <button className="ds-btn danger-tonal" onClick={() => p.ctx.open({ k: 'pn-diagnostic', id: m.id })}>
            <Icon name="alert" size={20} />
            Dérangement
          </button>
        </>
      }
    >
      <section className="ds-hero" aria-label="Où en est la mission">
        <div className="ds-hero-top">
          <span className="ds-tag">
            {etatMission(m, now)}
            {m.pn.type ? ` · ${TYPE_PN[m.pn.type]}` : ''}
          </span>
          <span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>
        </div>
        {!m.debut ? (
          <div className="ds-next">
            <h2 className="ds-next-texte">Prêt à commencer ?</h2>
            <p className="ds-next-aide">Touche au début de ta mission : l’heure est notée. Tu noteras la fin de la même façon.</p>
            <button className="ds-btn primary big wide" style={{ marginTop: 14 }} onClick={() => (vibrer(), save(noterHeure(m, 'debut', Date.now())))}>
              <Icon name="clock" size={22} />
              Début de mission
            </button>
          </div>
        ) : !m.fin ? (
          <>
            {m.role === 'travaux' && (
              <div className="ds-pendant">
                <p className="ds-pendant-titre">Pendant la mission</p>
                <Compteur n={m.passages} libelle="Mobiles travaux passés" quoi="mobile travaux" onChange={passer('mobile')} />
                <Compteur n={m.lam} libelle="LAM mis en voie" quoi="LAM mis en voie" onChange={passer('lam')} />
              </div>
            )}
            <div className="ds-next quiet">
              <p className="ds-next-aide" style={{ marginTop: 0 }}>
                En mission depuis {h(m.debut)}. Quand tout est remis en situation normale et rendu au CCh : note la fin.
              </p>
              <button className="ds-btn dark big wide" style={{ marginTop: 14 }} onClick={() => (vibrer(), save(noterHeure(m, 'fin', Date.now())))}>
                <Icon name="check" size={22} />
                Fin de mission
              </button>
            </div>
          </>
        ) : (
          <div className="ds-next">
            <h2 className="ds-next-texte">Mission terminée</h2>
            <p className="ds-next-aide">Partage le journal ou recopie-le dans le carnet du PN.</p>
          </div>
        )}
      </section>
      <div className="ds-list cl-fin">
        <LignePhotos ctx={p.ctx} type="pn" id={m.id} />
        {m.fin && <LigneCloturer ctx={p.ctx} type="pn" id={m.id} />}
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
              <small>Dérangements et notes s’inscrivent ici.</small>
            </span>
          </div>
        )}
      </Section>
      <Section title="Le PN et le chantier">
        <Ligne
          icon="tracks"
          title={titreMission(m)}
          sub={[m.pn.pk !== null ? `PK ${fmtPk(m.pn.pk)}` : null, m.pn.ligne ? `ligne ${fmtLine(m.pn.ligne)}` : null, m.pn.lieu || null].filter(Boolean).join(' · ') || 'À indiquer'}
          onClick={() => p.ctx.open({ k: 'pn-nouvelle', id: m.id, etape: 'pn', seule: true })}
        />
        <Ligne
          icon="sliders"
          title="Équipement"
          sub={[m.pn.type ? TYPE_PN[m.pn.type] : null, m.pn.commande === 'boitier' ? 'boîtier de commutateurs' : 'Marche-Arrêt', m.pn.bal ? 'BAL' : null, m.pn.voies === 'double' ? 'double voie' : 'voie unique'].filter(Boolean).join(' · ')}
          onClick={() => p.ctx.open({ k: 'pn-nouvelle', id: m.id, etape: 'equipement', seule: true })}
        />
        <Ligne
          icon="people"
          title="Chantier"
          sub={[m.contrat && `contrat ${m.contrat}`, m.indice && `indice ${m.indice}`, m.cch && `CCh ${m.cch}`, m.rptx && `RPTx ${m.rptx}`].filter(Boolean).join(' · ') || 'Contrat, indice, CCh, RPTx'}
          onClick={() => p.ctx.open({ k: 'pn-nouvelle', id: m.id, etape: 'chantier', seule: true })}
        />
        <Ligne icon="clock" title="Rôle" sub={ROLE_PN[m.role]} onClick={() => p.ctx.open({ k: 'pn-nouvelle', id: m.id, etape: 'role', seule: true })} />
      </Section>
      <p className="ds-foot">Aide à la mission, d’après le support TES F : la fiche de travail, la consigne PN et le livret de service priment. Le carnet du PN et les dépêches font foi.</p>

      {feuille === 'pdf' && (
        <FeuilleExportPdf
          metier="pn"
          titre={`Journal · ${titreMission(m)}`}
          docId={m.id}
          preparer={async () => {
            const [{ journalPnPdf }, ligne] = await Promise.all([import('./pdf'), m.pn.ligne ? loadLine(m.pn.ligne).catch(() => null) : Promise.resolve(null)]);
            return (info) => journalPnPdf(missionParId(m.id) ?? m, info, ligne);
          }}
          onClose={() => setFeuille(null)}
          onFini={(e) => {
            setFeuille(null);
            p.ctx.onToast(messageEnvoi(e));
          }}
        />
      )}
      {feuille === 'note' && (
        <Feuille title="Ajouter une note au journal" onClose={() => setFeuille(null)}>
          <div className="asp-field">
            <label htmlFor="pn-note">Note</label>
            <textarea id="pn-note" className="sig-comment" rows={3} value={texteNote} placeholder="Ex. : usager arrêté, appel du CCh…" onChange={(e) => setTexteNote(e.target.value)} />
          </div>
          <button
            className="ds-btn primary wide"
            disabled={!texteNote.trim()}
            onClick={() => {
              save(ajouterNote(m, texteNote.trim()));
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
            save(noterHeure(m, feuille, t));
            setFeuille(null);
          }}
        />
      )}
      {feuille === 'plus' && (
        <Feuille title={titreMission(m)} onClose={() => setFeuille(null)}>
          {m.pn.ligne && m.pn.pk !== null && (
            <Ligne
              icon="map"
              title="Voir le PN sur la carte"
              chevron={false}
              onClick={() => {
                setFeuille(null);
                p.ctx.onGoPk(m.pn.ligne!, m.pn.pk!);
              }}
            />
          )}
          <LigneCloturer ctx={p.ctx} type="pn" id={m.id} />
          <Ligne
            icon="file"
            title="Journal en PDF"
            chevron={false}
            onClick={() => setFeuille('pdf')}
          />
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
              if (!window.confirm('Supprimer cette mission et son journal du téléphone ?')) return;
              setFeuille(null);
              supprimerMission(m.id);
              p.ctx.back();
            }}
          />
        </Feuille>
      )}
    </Ecran>
  );
}

/** Toutes les missions PN gardées sur le téléphone. */
export function MissionsScreen(p: { hidden?: boolean; ctx: Ctx; onNew: () => void }) {
  const list = useMissions();
  return (
    <Ecran
      label="Mes missions PN"
      hidden={p.hidden}
      onBack={p.ctx.back}
      title="Mes missions PN"
      actions={
        <button className="ds-btn primary big" onClick={p.onNew}>
          <Icon name="plus" size={22} />
          Nouvelle mission PN
        </button>
      }
    >
      {list.length ? <ListeMissions list={list} ctx={p.ctx} /> : <p className="ds-hint">Aucune mission pour le moment.</p>}
    </Ecran>
  );
}

export function ListeMissions({ list, ctx }: { list: Mission[]; ctx: Ctx }) {
  return (
    <div className="ds-list pn-missions">
      {list.map((m) => (
        <Ligne
          key={m.id}
          icon="tracks"
          badgeClass="brand"
          title={titreMission(m)}
          sub={`${m.date.split('-').reverse().join('/')} · ${ROLE_PN[m.role]}`}
          end={<span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>}
          onClick={() => ctx.open({ k: 'pn-mission', id: m.id })}
          label={`Ouvrir ${titreMission(m)}`}
        />
      ))}
    </div>
  );
}
