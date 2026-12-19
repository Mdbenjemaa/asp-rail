/**
 * Mission RSO : les vérifications d'avant travaux, puis pour chaque phase les attestations reçues (AVIC, AMHT, AAN)
 * et les ARF délivrées à chaque RCE avec les PK les plus restrictifs, leur restitution, la remise des attestations en
 * fin de travaux, le carnet de dépêches et le journal.
 */
import { useState } from 'react';
import { vibrer } from '../lib/vibrer';
import { Icon } from '../components/parts';
import { fmtLine } from '../lib/format';
import type { Ctx } from '../asp/contexte';
import { Feuille } from '../asp/Fiche';
import { FeuilleHeure } from '../asp/FeuilleHeure';
import { Ecran, Ligne, Section } from '../asp/kit';
import { Champ, PkInput } from '../asp/ui';
import { LigneCloturer } from '../archive/Cloture';
import { LignePhotos } from '../archive/Photos';
import { FeuilleExportPdf } from '../asp/ExportPdf';
import { messageEnvoi, partagerTexte } from '../asp/partage';
import { duree, heureDans } from '../lib/temps';
import { loadLine } from '../lib/data';
import { useHorloge } from '../pn/horloge';
import { FeuilleDepeche } from '../lam/Depeche';
import {
  ajouterEvenement,
  APRES,
  arfsEnCours,
  attestationDe,
  AVANT,
  casPhase,
  cocher,
  DE_QUI,
  delivrerArf,
  ecarts,
  enregistrerMissionRso,
  etatMissionRso,
  evenementsRso,
  heure,
  INTERLOCUTEURS,
  isfTexte,
  journalTexteRso,
  limitesArf,
  limiteVide,
  MESURE,
  mesuresPour,
  missionRsoParId,
  nomPhase,
  nomRce,
  noterDepeche,
  noterHeureRso,
  numerosUtilises,
  peutRendre,
  pkTexte,
  pretPour,
  prochaine,
  recevoirAttestation,
  RENDRE,
  rendreAttestation,
  restituerArf,
  supprimerMissionRso,
  titreMissionRso,
  useMissionsRso,
  type Interlocuteur,
  type MesureIsf,
  type MissionRso,
  type Phase,
  type Rce,
} from './mission';

type FeuilleOuverte =
  | null
  | 'plus'
  | 'note'
  | 'pdf'
  | 'debut'
  | 'fin'
  | 'depeche'
  | { k: 'attestation'; mesure: string }
  | { k: 'arf'; phase: string; rce: string }
  | { k: 'arf-en-cours'; id: string };

export function MissionRsoScreen(p: { id: string; hidden?: boolean; ctx: Ctx }) {
  const m = useMissionsRso().find((x) => x.id === p.id) ?? null;
  const [feuille, setFeuille] = useState<FeuilleOuverte>(null);
  const [texteNote, setTexteNote] = useState('');
  const now = useHorloge();
  if (!m) {
    return (
      <Ecran label="Mission RSO" title="Mission introuvable" onBack={p.ctx.back} hidden={p.hidden}>
        <p className="ds-hint">Cette mission a été supprimée.</p>
      </Ecran>
    );
  }
  const save = (next: MissionRso) => enregistrerMissionRso(next);
  const h = (t: number) => heureDans(t, m.date);
  const fermer = () => setFeuille(null);
  const partager = () =>
    void partagerTexte(`Journal · ${titreMissionRso(m)}`, journalTexteRso(m)).then((r) =>
      p.ctx.onToast(r === 'partage' ? 'Journal envoyé.' : r === 'copie' ? 'Journal copié : colle-le dans un message.' : 'Envoi annulé.'),
    );
  const suite = prochaine(m);
  const enCours = arfsEnCours(m);
  const aRendre = m.attestations.filter((a) => a.rendue === null);
  const evts = evenementsRso(m);
  const edit = (etape: 'lieu' | 'isf' | 'rce' | 'phases') => p.ctx.open({ k: 'rso-nouvelle', id: m.id, etape, seule: true });

  const mesureOuverte = feuille && typeof feuille === 'object' && feuille.k === 'attestation' ? trouverMesure(m, feuille.mesure) : null;
  const arfAFaire =
    feuille && typeof feuille === 'object' && feuille.k === 'arf'
      ? { phase: m.phases.find((x) => x.id === feuille.phase), rce: m.rces.find((x) => x.id === feuille.rce) }
      : null;
  const arfOuverte = feuille && typeof feuille === 'object' && feuille.k === 'arf-en-cours' ? m.arfs.find((a) => a.id === feuille.id) : null;

  return (
    <Ecran
      label={`Mission · ${titreMissionRso(m)}`}
      hidden={p.hidden}
      onBack={p.ctx.back}
      title={
        <>
          {titreMissionRso(m)}
          <small>
            Représentant de la sécurité opérationnelle
            {m.lieu.pkDebut !== null || m.lieu.pkFin !== null ? ` · ${pkTexte(m.lieu.pkDebut, m.lieu.pkFin)}` : ''}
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
          <button className="ds-btn danger-tonal" onClick={() => p.ctx.open({ k: 'rso-aleas', id: m.id })}>
            <Icon name="alert" size={20} />
            Aléa
          </button>
        </>
      }
    >
      <section className="ds-hero" aria-label="Où en est la mission">
        <div className="ds-hero-top">
          <span className="ds-tag">{etatMissionRso(m, now)}</span>
          <span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>
        </div>
        <div className="ds-next">
          <span className="ds-tag">{m.fin ? 'Fin de mission' : 'À faire maintenant'}</span>
          <h2 className="ds-next-texte">{suite.titre}</h2>
          <p className="ds-next-aide">{suite.aide}</p>
          {!m.debut && (
            <button
              className="ds-btn primary big wide"
              style={{ marginTop: 14 }}
              disabled={!m.isf.trim()}
              onClick={() => (vibrer(), save(noterHeureRso(m, 'debut', Date.now())))}
            >
              <Icon name="clock" size={22} />
              Début de mission
            </button>
          )}
          {!m.isf.trim() && (
            <button className="ds-btn text" onClick={() => edit('isf')}>
              Renseigner l’ISF
            </button>
          )}
          {m.debut && !m.fin && !enCours.length && !aRendre.length && (
            <button className="ds-btn dark big wide" style={{ marginTop: 14 }} onClick={() => (vibrer(), save(noterHeureRso(m, 'fin', Date.now())))}>
              <Icon name="check" size={22} />
              Fin de mission
            </button>
          )}
        </div>
        {!m.fin && (
          <div className="ds-pendant-btns">
            <button className="ds-btn big" onClick={() => setFeuille('depeche')}>
              <Icon name="message" size={22} />
              Noter une dépêche
            </button>
          </div>
        )}
      </section>
      <div className="ds-list cl-fin">
        <LignePhotos ctx={p.ctx} type="rso" id={m.id} />
        {m.fin && <LigneCloturer ctx={p.ctx} type="rso" id={m.id} />}
      </div>

      <Section title="Avant les travaux">
        {AVANT.map((x) => (
          <Ligne
            key={x.id}
            icon={m.faits[x.id] ? 'check' : 'clock'}
            badgeClass={m.faits[x.id] ? 'brand' : ''}
            title={x.titre}
            sub={x.aide}
            end={m.faits[x.id] ? h(m.faits[x.id]) : '—'}
            endClass={m.faits[x.id] ? 'ok' : ''}
            chevron={false}
            onClick={() => save(cocher(m, x.id, !m.faits[x.id]))}
            label={`${x.titre} : ${m.faits[x.id] ? `fait à ${h(m.faits[x.id])}, annuler` : 'marquer fait'}`}
          />
        ))}
      </Section>

      {m.phases.map((ph, k) => {
        const cas = casPhase(ph);
        return (
          <Section key={ph.id} title={`${nomPhase(ph, k)}${cas === 'annonce' ? ' · annonce seule' : ''}`}>
            {cas === 'annonce' && (
              <div className="ds-row">
                <span className="ds-row-txt">
                  <small>Annonce seule : l’AAN vaut autorisation, l’ASP la remet directement au RCE. Tu n’interviens pas dans cet échange.</small>
                </span>
              </div>
            )}
            {cas === 'vide' && (
              <Ligne icon="edit" title="Aucune mesure renseignée" sub="Recopie les mesures de l’ISF pour cette phase." onClick={() => edit('phases')} />
            )}
            {ph.mesures.map((x) => {
              const a = attestationDe(m, x.id);
              const e = a ? ecarts(x, a) : [];
              return (
                <Ligne
                  key={x.id}
                  icon={a ? (e.length ? 'warn' : 'check') : 'file'}
                  badgeClass={a ? (e.length ? 'warn' : 'brand') : ''}
                  title={`${x.genre} · voie ${x.voie || '?'}`}
                  sub={a ? [`${pkTexte(a.pkDebut, a.pkFin)}`, a.de && `de ${a.de}`, ...e].filter(Boolean).join(' · ') : `${MESURE[x.genre]} · ISF ${pkTexte(x.pkDebut, x.pkFin)}`}
                  end={a ? `reçue ${h(a.t)}` : 'à obtenir'}
                  endClass={a ? 'ok' : ''}
                  onClick={m.fin ? undefined : () => setFeuille({ k: 'attestation', mesure: x.id })}
                  label={`${x.genre} voie ${x.voie} : ${a ? `reçue à ${h(a.t)}` : 'noter l’attestation reçue'}`}
                />
              );
            })}
            {cas === 'arf' &&
              (m.rces.length ? m.rces : [undefined]).map((r) => {
                if (!r)
                  return <Ligne key="sans-rce" icon="people" title="Aucun RCE" sub="Ajoute les RCE de l’ISF pour leur délivrer l’ARF." onClick={() => edit('rce')} />;
                const arfs = m.arfs.filter((a) => a.phase === ph.id && a.rce === r.id);
                const actuelle = arfs.find((a) => a.restituee === null);
                const derniere = arfs.at(-1);
                const pret = pretPour(m, ph, r);
                if (actuelle)
                  return (
                    <Ligne
                      key={r.id}
                      icon="check"
                      badgeClass="brand"
                      title={`ARF${actuelle.numero ? ` n° ${actuelle.numero}` : ''} · ${nomRce(r)}`}
                      sub={actuelle.limites.map((l) => `V${l.voie} ${pkTexte(l.pkDebut, l.pkFin)}`).join(' · ')}
                      end={`délivrée ${h(actuelle.t)}`}
                      endClass="ok"
                      onClick={() => setFeuille({ k: 'arf-en-cours', id: actuelle.id })}
                    />
                  );
                return (
                  <Ligne
                    key={r.id}
                    icon={pret ? 'go' : 'clock'}
                    badgeClass={pret ? 'brand' : ''}
                    title={`${derniere ? 'Nouvelle ARF' : 'Délivrer l’ARF'} · ${nomRce(r)}`}
                    sub={
                      derniere?.restituee
                        ? `ARF restituée à ${h(derniere.restituee)}`
                        : pret
                          ? 'Toutes les attestations sont reçues'
                          : `Manque : ${mesuresPour(ph, r)
                              .filter((x) => !attestationDe(m, x.id))
                              .map((x) => `${x.genre} V${x.voie}`)
                              .join(', ')}`
                    }
                    end={pret && !m.fin ? 'prête' : '—'}
                    endClass={pret ? 'ok' : ''}
                    onClick={pret && !m.fin ? () => setFeuille({ k: 'arf', phase: ph.id, rce: r.id }) : undefined}
                  />
                );
              })}
          </Section>
        );
      })}

      {m.debut && (
        <Section title="Fin des travaux">
          {!peutRendre(m) && (
            <div className="ds-row">
              <span className="ds-row-txt">
                <small>
                  {enCours.length} ARF en cours : fais-les restituer par écrit (cadre C) avant de rendre les attestations.
                </small>
              </span>
            </div>
          )}
          {aRendre.map((a) => (
            <Ligne
              key={a.id}
              icon="history"
              title={`Rendre l’${a.genre} · voie ${a.voie || '?'}`}
              sub={RENDRE[a.genre]}
              end={peutRendre(m) ? 'rendre' : '—'}
              onClick={
                peutRendre(m)
                  ? () => {
                      save(rendreAttestation(m, a.id));
                      p.ctx.onToast(`${a.genre} rendue à ${heure(now)}.`);
                    }
                  : undefined
              }
            />
          ))}
          {m.attestations
            .filter((a) => a.rendue !== null)
            .map((a) => (
              <Ligne key={a.id} icon="check" badgeClass="brand" title={`${a.genre} rendue · voie ${a.voie || '?'}`} end={h(a.rendue!)} endClass="ok" chevron={false} />
            ))}
          {APRES.map((x) => (
            <Ligne
              key={x.id}
              icon={m.faits[x.id] ? 'check' : 'clock'}
              badgeClass={m.faits[x.id] ? 'brand' : ''}
              title={x.titre}
              sub={x.aide}
              end={m.faits[x.id] ? h(m.faits[x.id]) : '—'}
              endClass={m.faits[x.id] ? 'ok' : ''}
              chevron={false}
              onClick={() => save(cocher(m, x.id, !m.faits[x.id]))}
            />
          ))}
        </Section>
      )}

      <Section title="Heures de la mission">
        <Ligne
          icon={m.debut ? 'check' : 'clock'}
          badgeClass={m.debut ? 'brand' : ''}
          title="Début de mission"
          end={m.debut ? h(m.debut) : '—'}
          endClass={m.debut ? 'ok' : ''}
          onClick={() => setFeuille('debut')}
        />
        <Ligne
          icon={m.fin ? 'check' : 'clock'}
          badgeClass={m.fin ? 'brand' : ''}
          title="Fin de mission"
          sub={m.debut && m.fin && m.fin >= m.debut ? `Durée : ${duree(m.fin - m.debut)}` : undefined}
          end={m.fin ? h(m.fin) : '—'}
          endClass={m.fin ? 'ok' : ''}
          onClick={() => setFeuille('fin')}
        />
      </Section>

      <Section
        title={`Carnet de dépêches · ${m.depeches.length}`}
        action={
          <button className="ds-btn text" onClick={() => setFeuille('depeche')}>
            <Icon name="plus" size={18} />
            Dépêche
          </button>
        }
      >
        {m.depeches.length ? (
          [...m.depeches]
            .sort((a, b) => b.t - a.t)
            .map((d) => (
              <div key={d.id} className="ds-row ds-journal ds-depeche">
                <span className="ds-journal-h">{h(d.t)}</span>
                <span className="ds-row-txt">
                  <b>{d.objet}</b>
                  <small>{d.avec}</small>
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
              <small>AVIC par dépêche, cessation de la voie au CCh… : chaque dépêche s’inscrit ici avec son heure et ses numéros.</small>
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
              <small>Attestations, ARF, restitutions, dépêches, aléas et notes s’inscrivent ici.</small>
            </span>
          </div>
        )}
      </Section>

      <Section title="La mission">
        <Ligne
          icon="pin"
          title={m.lieu.ligne ? `Ligne ${fmtLine(m.lieu.ligne)}` : m.lieu.lieu || 'Lieu'}
          sub={[m.lieu.pkDebut !== null || m.lieu.pkFin !== null ? pkTexte(m.lieu.pkDebut, m.lieu.pkFin) : null, m.lieu.ligne ? m.lieu.lieu || null : null].filter(Boolean).join(' · ') || 'À indiquer'}
          onClick={() => edit('lieu')}
        />
        <Ligne
          icon="file"
          title={isfTexte(m) || 'ISF à renseigner'}
          sub={[m.isfValidite && `validité ${m.isfValidite}`, m.moe && `MOE ${m.moe}`, m.permanent ? 'présence continue' : 'présence non continue'].filter(Boolean).join(' · ')}
          onClick={() => edit('isf')}
        />
        <Ligne icon="people" title={`${m.rces.length} RCE`} sub={m.rces.map(nomRce).join(' · ') || 'Les RCE des entreprises'} onClick={() => edit('rce')} />
        <Ligne icon="list" title={`${m.phases.length} phase${m.phases.length > 1 ? 's' : ''}`} sub={m.phases.map((x, k) => nomPhase(x, k)).join(' · ')} onClick={() => edit('phases')} />
      </Section>
      <p className="ds-foot">Aide à la mission, d’après le programme de formation RSO : l’ISF, la CSF et les attestations écrites font foi.</p>

      {feuille === 'depeche' && (
        <FeuilleDepeche<Interlocuteur>
          objet=""
          avec={m.depeches.at(-1)?.avec ?? 'CCh'}
          interlocuteurs={INTERLOCUTEURS}
          utilises={numerosUtilises(m)}
          onClose={fermer}
          onSave={(d) => {
            save(noterDepeche(m, { avec: d.avec, objet: d.objet, recu: d.recu, donne: d.donne }));
            fermer();
            p.ctx.onToast(`Dépêche notée${d.donne ? ` : tu as donné le ${d.donne}` : ''}.`);
          }}
        />
      )}
      {mesureOuverte && (
        <FeuilleAttestation
          m={m}
          mesure={mesureOuverte}
          onClose={fermer}
          onSave={(a) => {
            save(recevoirAttestation(m, mesureOuverte, a));
            fermer();
            p.ctx.onToast(`${mesureOuverte.genre} notée à ${heure(now)}.`);
          }}
        />
      )}
      {arfAFaire?.phase && arfAFaire.rce && (
        <FeuilleArf
          m={m}
          phase={arfAFaire.phase}
          rce={arfAFaire.rce}
          onClose={fermer}
          onSave={(numero) => {
            const precedentes = m.arfs.filter((a) => a.rce === arfAFaire.rce!.id && a.restituee === null && a.phase !== arfAFaire.phase!.id);
            save(delivrerArf(m, arfAFaire.phase!, arfAFaire.rce!, numero));
            fermer();
            p.ctx.onToast(precedentes.length ? 'ARF délivrée. Obtiens maintenant la cessation de l’ARF précédente.' : 'ARF délivrée.');
          }}
        />
      )}
      {arfOuverte && (
        <Feuille title={`ARF${arfOuverte.numero ? ` n° ${arfOuverte.numero}` : ''}`} onClose={fermer}>
          <p className="ds-next-aide" style={{ marginTop: 0 }}>
            {nomRce(m.rces.find((r) => r.id === arfOuverte.rce))} · délivrée à {h(arfOuverte.t)}
          </p>
          <Limites limites={arfOuverte.limites} />
          <button
            className="ds-btn primary wide"
            style={{ marginTop: 14 }}
            onClick={() => {
              save(restituerArf(m, arfOuverte.id));
              fermer();
              p.ctx.onToast('ARF restituée, cadre C complété.');
            }}
          >
            ARF restituée par écrit (cadre C) à {heure(now)}
          </button>
        </Feuille>
      )}
      {feuille === 'pdf' && (
        <FeuilleExportPdf
          metier="rso"
          titre={`Journal · ${titreMissionRso(m)}`}
          docId={m.id}
          preparer={async () => {
            const [{ journalRsoPdf }, ligne] = await Promise.all([import('./pdf'), m.lieu.ligne ? loadLine(m.lieu.ligne).catch(() => null) : Promise.resolve(null)]);
            return (info) => journalRsoPdf(missionRsoParId(m.id) ?? m, info, ligne);
          }}
          onClose={fermer}
          onFini={(e) => {
            fermer();
            p.ctx.onToast(messageEnvoi(e));
          }}
        />
      )}
      {feuille === 'note' && (
        <Feuille title="Ajouter une note au journal" onClose={fermer}>
          <div className="asp-field">
            <label htmlFor="rso-note">Note</label>
            <textarea id="rso-note" className="sig-comment" rows={3} value={texteNote} placeholder="Ex. : appel de la MOE, accès modifié…" onChange={(e) => setTexteNote(e.target.value)} />
          </div>
          <button
            className="ds-btn primary wide"
            disabled={!texteNote.trim()}
            onClick={() => {
              save(ajouterEvenement(m, texteNote.trim()));
              setTexteNote('');
              fermer();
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
          onClose={fermer}
          onSave={(t) => {
            save(noterHeureRso(m, feuille, t));
            fermer();
          }}
        />
      )}
      {feuille === 'plus' && (
        <Feuille title={titreMissionRso(m)} onClose={fermer}>
          {m.lieu.ligne && m.lieu.pkDebut !== null && (
            <Ligne
              icon="map"
              title="Voir sur la carte"
              chevron={false}
              onClick={() => {
                fermer();
                p.ctx.onGoPk(m.lieu.ligne!, m.lieu.pkDebut!);
              }}
            />
          )}
          <LigneCloturer ctx={p.ctx} type="rso" id={m.id} />
          <Ligne icon="file" title="Journal en PDF" chevron={false} onClick={() => setFeuille('pdf')} />
          <Ligne
            icon="message"
            title="Journal en texte, par message"
            chevron={false}
            onClick={() => {
              fermer();
              partager();
            }}
          />
          <Ligne
            icon="trash"
            title="Supprimer la mission"
            chevron={false}
            onClick={() => {
              if (!window.confirm('Supprimer cette mission, ses attestations, ses ARF et son journal du téléphone ?')) return;
              fermer();
              supprimerMissionRso(m.id);
              p.ctx.back();
            }}
          />
        </Feuille>
      )}
    </Ecran>
  );
}

function trouverMesure(m: MissionRso, id: string): MesureIsf | null {
  for (const p of m.phases) for (const x of p.mesures) if (x.id === id) return x;
  return null;
}

function Limites({ limites }: { limites: ReturnType<typeof limitesArf> }) {
  return (
    <div className="ds-list">
      {limites.map((l) => (
        <div key={l.voie} className={`ds-row ${limiteVide(l) ? 'rso-vide' : ''}`}>
          <span className="ds-row-txt">
            <b>
              Voie {l.voie} · {pkTexte(l.pkDebut, l.pkFin)}
            </b>
            <small>{limiteVide(l) ? 'Limites incohérentes : le début est après la fin. Vérifie les attestations.' : l.genres.map((g) => MESURE[g]).join(' · ')}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Noter une attestation reçue : de qui, son numéro, la voie et les PK portés dessus (préremplis d'après l'ISF). */
function FeuilleAttestation(p: {
  m: MissionRso;
  mesure: MesureIsf;
  onClose: () => void;
  onSave: (a: { voie: string; pkDebut: number | null; pkFin: number | null; de: string; numero: string }) => void;
}) {
  const deja = attestationDe(p.m, p.mesure.id);
  const [voie, setVoie] = useState(deja?.voie ?? p.mesure.voie);
  const [pkDebut, setPkDebut] = useState<number | null>(deja?.pkDebut ?? p.mesure.pkDebut);
  const [pkFin, setPkFin] = useState<number | null>(deja?.pkFin ?? p.mesure.pkFin);
  const [de, setDe] = useState(deja?.de ?? '');
  const [numero, setNumero] = useState(deja?.numero ?? '');
  const now = useHorloge();
  const e = ecarts(p.mesure, { voie, pkDebut, pkFin });
  return (
    <Feuille title={`${p.mesure.genre} reçue`} onClose={p.onClose}>
      <p className="ds-hint" style={{ marginTop: 0 }}>
        {MESURE[p.mesure.genre]} · remise par {DE_QUI[p.mesure.genre].charAt(0).toLowerCase() + DE_QUI[p.mesure.genre].slice(1)}. ISF : voie {p.mesure.voie || '?'}, {pkTexte(p.mesure.pkDebut, p.mesure.pkFin)}.
      </p>
      <div className="ds-fields">
        <Champ label="Remise par" value={de} placeholder={DE_QUI[p.mesure.genre]} onChange={setDe} />
        <Champ label={p.mesure.genre === 'AVIC' ? 'N° de dépêche ou de l’AVIC' : `N° de l’${p.mesure.genre}`} value={numero} onChange={setNumero} />
        <Champ label="Voie portée sur l’attestation" value={voie} onChange={setVoie} />
        <PkInput label="PK de début portés" value={pkDebut} onChange={setPkDebut} />
        <PkInput label="PK de fin portés" value={pkFin} onChange={setPkFin} />
      </div>
      {e.map((x) => (
        <p key={x} className="ds-hint error">
          {x}
        </p>
      ))}
      <button className="ds-btn primary big wide" onClick={() => p.onSave({ voie: voie.trim(), pkDebut, pkFin, de: de.trim(), numero: numero.trim() })}>
        <Icon name="check" size={22} />
        {deja ? 'Corriger' : 'Reçue'} à {heure(now)}
      </button>
    </Feuille>
  );
}

/** Délivrer l'ARF à un RCE : les limites calculées (PK les plus restrictifs), le n° de l'ISF à reporter, le n° de l'ARF. */
function FeuilleArf(p: { m: MissionRso; phase: Phase; rce: Rce; onClose: () => void; onSave: (numero: string) => void }) {
  const [numero, setNumero] = useState('');
  const now = useHorloge();
  const limites = limitesArf(p.m, p.phase, p.rce);
  const vide = limites.some(limiteVide);
  const precedente = p.m.arfs.find((a) => a.rce === p.rce.id && a.restituee === null && a.phase !== p.phase.id);
  return (
    <Feuille title={`ARF · ${nomRce(p.rce)}`} onClose={p.onClose}>
      <p className="ds-hint" style={{ marginTop: 0 }}>
        {nomPhase(p.phase, p.m.phases.indexOf(p.phase))} · {isfTexte(p.m) || 'ISF ?'} à reporter sur l’ARF.
        {p.rce.catenaire ? ' Entreprise spécialisée caténaire : l’ARF ne porte pas la mise hors tension.' : ''}
      </p>
      <span className="ds-label">Limites à porter (PK les plus restrictifs)</span>
      <Limites limites={limites} />
      {precedente && <p className="ds-hint">Une ARF est encore en cours pour ce RCE : délivre la nouvelle, puis obtiens la cessation de la précédente.</p>}
      <div className="ds-fields" style={{ marginTop: 14 }}>
        <Champ label="N° de l’ARF" value={numero} onChange={setNumero} />
      </div>
      <button className="ds-btn primary big wide" disabled={vide} onClick={() => p.onSave(numero)}>
        <Icon name="check" size={22} />
        Délivrée par écrit à {heure(now)}
      </button>
    </Feuille>
  );
}

/** Toutes les missions RSO gardées sur le téléphone. */
export function MissionsRsoScreen(p: { hidden?: boolean; ctx: Ctx; onNew: () => void }) {
  const list = useMissionsRso();
  return (
    <Ecran
      label="Mes missions RSO"
      hidden={p.hidden}
      onBack={p.ctx.back}
      title="Mes missions RSO"
      actions={
        <button className="ds-btn primary big" onClick={p.onNew}>
          <Icon name="plus" size={22} />
          Nouvelle mission
        </button>
      }
    >
      {list.length ? <ListeMissionsRso list={list} ctx={p.ctx} /> : <p className="ds-hint">Aucune mission pour le moment.</p>}
    </Ecran>
  );
}

export function ListeMissionsRso({ list, ctx }: { list: MissionRso[]; ctx: Ctx }) {
  return (
    <div className="ds-list">
      {list.map((m) => (
        <Ligne
          key={m.id}
          icon="people"
          badgeClass="brand"
          title={titreMissionRso(m)}
          sub={`${m.date.split('-').reverse().join('/')} · ${m.phases.length} phase${m.phases.length > 1 ? 's' : ''} · ${m.rces.length} RCE`}
          end={<span className={`ds-status ${m.fin ? 'ok' : 'todo'}`}>{m.fin ? 'Terminée' : m.debut ? 'En cours' : 'À commencer'}</span>}
          onClick={() => ctx.open({ k: 'rso-mission', id: m.id })}
          label={`Ouvrir ${titreMissionRso(m)}`}
        />
      ))}
    </div>
  );
}

