/** Nouvelle mission RSO, pas à pas : lieu (GPS ou saisie), ISF, RCE des entreprises, phases et mesures prévues à l'ISF. */
import { useRef, useState } from 'react';
import { Icon } from '../components/parts';
import { useRetour } from '../lib/back';
import { fmtLine, fmtPk } from '../lib/format';
import type { Ctx, EtapeRso } from '../asp/contexte';
import { Bascule, Ecran, Pastilles, Tuiles } from '../asp/kit';
import { Champ, Interrupteur, PkInput } from '../asp/ui';
import { newId } from '../lib/collection';
import {
  enregistrerMissionRso,
  GENRES,
  MESURE,
  nouvelleMesure,
  nouvellePhase,
  supprimerMissionRso,
  useMissionsRso,
  type LieuRso,
  type MesureIsf,
  type MissionRso,
  type Phase,
  type Rce,
} from './mission';

const ETAPES: { id: EtapeRso; titre: string; court: string }[] = [
  { id: 'lieu', titre: 'Où ?', court: 'Lieu' },
  { id: 'isf', titre: 'L’ISF', court: 'ISF' },
  { id: 'rce', titre: 'Les RCE des entreprises', court: 'RCE' },
  { id: 'phases', titre: 'Les phases et leurs mesures', court: 'Phases' },
];

export function NouvelleMissionRso(p: { id: string; etape?: EtapeRso; seule?: boolean; hidden?: boolean; ctx: Ctx }) {
  const m = useMissionsRso().find((x) => x.id === p.id) ?? null;
  const [i, setI] = useState(() => Math.max(0, ETAPES.findIndex((e) => e.id === (p.etape ?? 'lieu'))));
  const touche = useRef(!!p.seule);
  const fermer = () => {
    if (!touche.current) supprimerMissionRso(p.id);
    p.ctx.back();
  };
  const precedent = () => (p.seule || i === 0 ? fermer() : setI(i - 1));
  useRetour(!p.hidden, precedent);
  if (!m) return null;
  const set = (patch: Partial<MissionRso>) => {
    touche.current = true;
    enregistrerMissionRso({ ...m, ...patch, brouillon: false });
  };
  const etape = ETAPES[i];
  const derniere = i === ETAPES.length - 1;
  return (
    <Ecran
      label={p.seule ? `Modifier : ${etape.court}` : 'Nouvelle mission RSO'}
      hidden={p.hidden}
      retourGere
      onBack={precedent}
      backIcon={p.seule || i === 0 ? 'close' : 'back'}
      backLabel={p.seule || i === 0 ? 'Fermer' : 'Étape précédente'}
      center={
        p.seule ? (
          <h1>Modifier · {etape.court}</h1>
        ) : (
          <div className="ds-progress" role="progressbar" aria-label={`Étape ${i + 1} sur ${ETAPES.length}`} aria-valuemin={1} aria-valuemax={ETAPES.length} aria-valuenow={i + 1}>
            {ETAPES.map((e, k) => (
              <i key={e.id} className={k <= i ? 'done' : ''} />
            ))}
          </div>
        )
      }
      right={
        !p.seule && i > 0 ? (
          <button className="ds-iconbtn" onClick={fermer} aria-label="Fermer">
            <Icon name="close" size={22} />
          </button>
        ) : undefined
      }
      actionsCol
      actions={
        p.seule ? (
          <button className="ds-btn primary big" onClick={p.ctx.back}>
            Enregistrer
          </button>
        ) : (
          <button
            className="ds-btn primary big"
            onClick={() => {
              touche.current = true;
              if (m.brouillon) enregistrerMissionRso({ ...m, brouillon: false });
              if (derniere) p.ctx.replace({ k: 'rso-mission', id: m.id });
              else setI(i + 1);
            }}
          >
            {derniere ? 'Ouvrir la mission' : 'Continuer'}
          </button>
        )
      }
    >
      {!p.seule && (
        <p className="ds-tag">
          Étape {i + 1} sur {ETAPES.length} · {etape.court}
        </p>
      )}
      <h2 className="ds-q">{etape.titre}</h2>
      {etape.id === 'lieu' && <EtapeLieu m={m} setLieu={(patch) => set({ lieu: { ...m.lieu, ...patch } })} ctx={p.ctx} />}
      {etape.id === 'isf' && (
        <>
          <div className="ds-fields">
            <Champ label="N° de l’ISF (reporté sur les ARF)" value={m.isf} placeholder="12 indice B" onChange={(isf) => set({ isf })} />
            <Champ label="Période de validité" value={m.isfValidite} placeholder="Du 11/05 au 15/05, nuits" onChange={(isfValidite) => set({ isfValidite })} />
            <Champ label="Représentant de la MOE travaux" value={m.moe} placeholder="Nom, téléphone" onChange={(moe) => set({ moe })} />
          </div>
          {!m.isf.trim() && <p className="ds-hint error">En aucun cas l’intervention ne peut débuter sans ISF.</p>}
          <div className="ds-list ds-toggles" style={{ marginTop: 14 }}>
            <Interrupteur label="Présence en continu sur le chantier" hint="Sauf mention contraire de l’ISF (1re partie)." checked={m.permanent} onChange={(permanent) => set({ permanent })} />
          </div>
          <div className="ds-fields" style={{ marginTop: 14 }}>
            <Champ label="Cumul (facultatif)" value={m.cumul} placeholder="ASP, surveillant travaux, agent d’activité…" onChange={(cumul) => set({ cumul })} />
          </div>
          <Bascule
            label="Horaire"
            value={m.horaire}
            options={[
              ['jour', 'De jour', 'sun'],
              ['nuit', 'De nuit', 'moon'],
            ]}
            onChange={(horaire) => set({ horaire })}
          />
          <div className="ds-fields" style={{ marginTop: 14 }}>
            <Champ label="Date" type="date" value={m.date} onChange={(date) => set({ date })} />
          </div>
        </>
      )}
      {etape.id === 'rce' && <EtapeRce m={m} set={set} />}
      {etape.id === 'phases' && <EtapePhases m={m} set={set} />}
    </Ecran>
  );
}

function EtapeLieu({ m, setLieu, ctx }: { m: MissionRso; setLieu: (patch: Partial<LieuRso>) => void; ctx: Ctx }) {
  const here = ctx.here;
  const [cherche, setCherche] = useState(false);
  const lineName = m.lieu.ligne ? (ctx.manifest?.lines[m.lieu.ligne]?.n ?? null) : null;
  const pris = here && m.lieu.ligne === here.code && m.lieu.pkDebut === here.pk;
  return (
    <>
      <button
        className="ds-gps"
        disabled={ctx.locating}
        onClick={() => {
          setCherche(true);
          ctx.onLocate();
        }}
      >
        <span className="ds-tile-ico">
          <Icon name="locate" />
        </span>
        <span className="ds-tile-txt">
          <b>{ctx.locating ? 'Recherche de ta position…' : here && cherche ? 'Reprendre ma position' : 'Utiliser ma position GPS'}</b>
          <small>{here && cherche ? `Ligne ${fmtLine(here.code)} · PK ${fmtPk(here.pk)}` : 'Ligne et PK au mètre, d’après les données ouvertes.'}</small>
        </span>
      </button>
      {ctx.locError && !ctx.locating && cherche && <p className="ds-hint error">{ctx.locError}</p>}
      {here && cherche && !ctx.locating && (
        <Tuiles
          label="Position trouvée"
          value={pris ? 'ici' : null}
          onChange={() => setLieu({ ligne: here.code, ligneNom: here.ligneNom, pkDebut: here.pk })}
          options={[{ id: 'ici', title: `Ligne ${fmtLine(here.code)} · PK ${fmtPk(here.pk)}`, sub: here.ligneNom ?? 'Prendre cette position', icon: 'pin' }]}
        />
      )}
      <div className="ds-or">ou saisis-le</div>
      <div className="ds-fields">
        <Champ
          label="Ligne (code à 6 chiffres)"
          value={m.lieu.ligne ?? ''}
          placeholder="830000"
          inputMode="numeric"
          onChange={(v) => {
            const code = v.replace(/\D/g, '').slice(0, 6);
            setLieu({ ligne: code || null, ligneNom: (code && ctx.manifest?.lines[code]?.n) || null });
          }}
        />
        {m.lieu.ligne && m.lieu.ligne.length === 6 && <p className={`ds-hint ${lineName ? '' : 'error'}`}>{lineName ?? 'Ligne inconnue dans les données : vérifie le code.'}</p>}
        <PkInput label="PK de début du chantier" value={m.lieu.pkDebut} onChange={(pkDebut) => setLieu({ pkDebut })} />
        <PkInput label="PK de fin du chantier" value={m.lieu.pkFin} onChange={(pkFin) => setLieu({ pkFin })} />
        <Champ label="Lieu, point de rendez-vous" value={m.lieu.lieu} placeholder="Gare de…, accès PN 26…" onChange={(lieu) => setLieu({ lieu })} />
      </div>
    </>
  );
}

function EtapeRce({ m, set }: { m: MissionRso; set: (patch: Partial<MissionRso>) => void }) {
  const maj = (id: string, patch: Partial<Rce>) => set({ rces: m.rces.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  return (
    <>
      <p className="ds-q-help">Chaque entreprise intervenante désigne un RCE (passant vert) : c’est à lui que tu délivres l’ARF.</p>
      {m.rces.map((r, k) => (
        <section key={r.id} className="ds-card rso-bloc" aria-label={`RCE ${k + 1}`}>
          <div className="rso-bloc-tete">
            <b>RCE {k + 1}</b>
            <button
              className="ds-iconbtn"
              aria-label={`Retirer le RCE ${k + 1}`}
              onClick={() => set({ rces: m.rces.filter((x) => x.id !== r.id) })}
              disabled={m.arfs.some((a) => a.rce === r.id)}
            >
              <Icon name="trash" size={20} />
            </button>
          </div>
          <div className="ds-fields">
            <Champ label="Nom" value={r.nom} placeholder="Nom, téléphone" onChange={(nom) => maj(r.id, { nom })} />
            <Champ label="Entreprise" value={r.entreprise} placeholder="Entreprise de travaux" onChange={(entreprise) => maj(r.id, { entreprise })} />
          </div>
          <div className="ds-list ds-toggles">
            <Interrupteur
              label="Entreprise spécialisée caténaire"
              hint="Elle se protège elle-même : son ARF ne porte pas la mise hors tension."
              checked={r.catenaire}
              onChange={(catenaire) => maj(r.id, { catenaire })}
            />
          </div>
        </section>
      ))}
      <button className="ds-btn wide" onClick={() => set({ rces: [...m.rces, { id: newId(), nom: '', entreprise: '', catenaire: false }] })}>
        <Icon name="plus" size={20} />
        Ajouter un RCE
      </button>
    </>
  );
}

function EtapePhases({ m, set }: { m: MissionRso; set: (patch: Partial<MissionRso>) => void }) {
  const majPhase = (id: string, patch: Partial<Phase>) => set({ phases: m.phases.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const majMesure = (ph: Phase, id: string, patch: Partial<MesureIsf>) => majPhase(ph.id, { mesures: ph.mesures.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <>
      <p className="ds-q-help">Recopie la 3e partie de l’ISF : pour chaque phase, les mesures par voie et leurs PK. Annonce seule : l’AAN vaut autorisation, pas d’ARF.</p>
      {m.phases.map((ph, k) => {
        const utilisee = m.arfs.some((a) => a.phase === ph.id);
        return (
          <section key={ph.id} className="ds-card rso-bloc" aria-label={`Phase ${k + 1}`}>
            <div className="rso-bloc-tete">
              <b>Phase {k + 1}</b>
              <button className="ds-iconbtn" aria-label={`Retirer la phase ${k + 1}`} disabled={utilisee || m.phases.length === 1} onClick={() => set({ phases: m.phases.filter((x) => x.id !== ph.id) })}>
                <Icon name="trash" size={20} />
              </button>
            </div>
            <div className="ds-fields">
              <Champ label="Nom de la phase" value={ph.nom} placeholder="Travaux préparatoires, RVB…" onChange={(nom) => majPhase(ph.id, { nom })} />
            </div>
            {ph.mesures.map((x, j) => (
              <div key={x.id} className="rso-mesure">
                <div className="rso-bloc-tete">
                  <span className="ds-label">Mesure {j + 1}</span>
                  <button
                    className="ds-iconbtn"
                    aria-label={`Retirer la mesure ${j + 1} de la phase ${k + 1}`}
                    disabled={m.attestations.some((a) => a.mesure === x.id)}
                    onClick={() => majPhase(ph.id, { mesures: ph.mesures.filter((y) => y.id !== x.id) })}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
                <Pastilles label={`Mesure ${j + 1}`} value={x.genre} options={GENRES.map((g) => [g, g])} onChange={(genre) => majMesure(ph, x.id, { genre })} />
                <p className="ds-hint">{MESURE[x.genre]}</p>
                <div className="ds-fields">
                  <Champ label="Voie" value={x.voie} placeholder="1, 2, V1B…" onChange={(voie) => majMesure(ph, x.id, { voie })} />
                  <PkInput label="PK de début (ISF)" value={x.pkDebut} onChange={(pkDebut) => majMesure(ph, x.id, { pkDebut })} />
                  <PkInput label="PK de fin (ISF)" value={x.pkFin} onChange={(pkFin) => majMesure(ph, x.id, { pkFin })} />
                </div>
              </div>
            ))}
            <button className="ds-btn text" onClick={() => majPhase(ph.id, { mesures: [...ph.mesures, nouvelleMesure('AVIC', m.lieu, ph.mesures.at(-1)?.voie ?? '1')] })}>
              <Icon name="plus" size={18} />
              Mesure
            </button>
          </section>
        );
      })}
      <button className="ds-btn wide" onClick={() => set({ phases: [...m.phases, nouvellePhase(`Phase ${m.phases.length + 1}`, [nouvelleMesure('AVIC', m.lieu)])] })}>
        <Icon name="plus" size={20} />
        Ajouter une phase
      </button>
    </>
  );
}
