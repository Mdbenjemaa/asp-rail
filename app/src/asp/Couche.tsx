/**
 * Tout ce qui passe par-dessus la carte : la page de l'onglet ouvert (Accueil, Calcul, Réviser), puis les écrans
 * ouverts les uns sur les autres (le dernier au-dessus ; ceux du dessous gardent leur état).
 */
import { useModules, type Modules } from '../access/entreprise';
import type { Onglet } from '../components/BottomNav';
import { Accueil } from './Accueil';
import { Assistant } from './Assistant';
import { CalculRapide } from './CalculRapide';
import { CasScreen } from './CasScreen';
import type { Ctx, Vue } from './contexte';
import { Chantiers, Checklists, Fiche } from './Fiche';
import { Ecran } from './kit';
import { MemoScreen } from './MemoScreen';
import { QuizScreen } from './QuizScreen';
import { Reviser } from './Reviser';
import { enregistrer } from './store';
import { useActivite } from './activite';
import { MEMO_PN } from '../pn/memo';
import { ControleDsh } from '../lam/ControleDsh';
import { MEMO_LAM } from '../lam/memo';
import { MissionLamScreen, MissionsLamScreen } from '../lam/MissionLamScreen';
import { NouvelleMissionLam } from '../lam/NouvelleMissionLam';
import { EXERCICES_LAM } from '../lam/ordre';
import { Urgences } from '../lam/Urgences';
import { AleasRso } from '../rso/Aleas';
import { MEMO_RSO } from '../rso/memo';
import { MissionRsoScreen, MissionsRsoScreen } from '../rso/MissionRsoScreen';
import { NouvelleMissionRso } from '../rso/NouvelleMissionRso';
import { EXERCICES_RSO } from '../rso/ordre';
import { Diagnostic } from '../pn/Diagnostic';
import { MissionScreen, MissionsScreen } from '../pn/MissionScreen';
import { NouvelleMission } from '../pn/NouvelleMission';
import { OrdreScreen } from '../pn/OrdreScreen';
import { PlanningScreen } from '../planning/Planning';
import { GestesScreen, PosteEdit, PosteScreen } from '../chaine/PosteScreen';
import { ArchiveEcran, ArchivesScreen, FeuilleCloture } from '../archive/Cloture';
import { PhotosEcran } from '../archive/Photos';
import { ChantierDocsEcran, DocumentsOnglet, FichesMaterielEcran, MonDossierEcran } from '../documents/Ecrans';
import { useArchivees } from '../archive/missions';

/** Écrans dont le contenu dépend de ce que l'entreprise a dans l'appli. */
function permis(v: Vue, m: Modules): boolean {
  if (v.k === 'memo') return m.memo;
  if (v.k === 'quiz' || v.k === 'cas' || v.k === 'pn-ordre' || v.k === 'lam-ordre' || v.k === 'rso-ordre') return m.quiz;
  if (v.k === 'planning') return m.planning;
  return true;
}

export function Couche(p: {
  tab: Onglet;
  pile: Vue[];
  ctx: Ctx;
  onNew: () => void;
  onNewMission: () => void;
  onNewMissionLam: () => void;
  onNewMissionRso: () => void;
  onMenu: () => void;
  onWhere: () => void;
  onTab: (t: Onglet) => void;
}) {
  const { ctx } = p;
  const activite = useActivite();
  const modules = useModules();
  const archivees = useArchivees();
  const top = p.pile.length - 1;
  return (
    <>
      {p.tab === 'accueil' && (
        <Accueil ctx={ctx} couvert={p.pile.length > 0} onNew={p.onNew} onNewMission={p.onNewMission} onNewMissionLam={p.onNewMissionLam} onNewMissionRso={p.onNewMissionRso} onMenu={p.onMenu} onWhere={p.onWhere} onTab={p.onTab} />
      )}
      {p.tab === 'calcul' && (activite === 'pn' ? <Diagnostic ctx={ctx} onglet /> : activite === 'lam' ? <Urgences ctx={ctx} onglet /> : activite === 'rso' ? <AleasRso ctx={ctx} onglet /> : <CalculRapide />)}
      {p.tab === 'documents' && <DocumentsOnglet ctx={ctx} />}
      {p.tab === 'reviser' && <Reviser ctx={ctx} />}
      {p.pile.map((v, k) => {
        const hidden = k < top;
        const key = `${k}-${v.k}-${'id' in v ? v.id : ''}`;
        // Mission clôturée : son archive (lecture seule) s'ouvre à la place de l'écran de saisie.
        const idVue = v.k !== 'cloture' && v.k !== 'archive' && v.k !== 'doc-chantier' && 'id' in v && typeof v.id === 'string' ? v.id : null;
        const archivee = idVue ? archivees.get(idVue) : undefined;
        if (idVue && archivee) return <ArchiveEcran key={key} type={archivee} id={idVue} ctx={ctx} hidden={hidden} />;
        if (!permis(v, modules))
          return (
            <Ecran key={key} label="Contenu non inclus" title="Non inclus" onBack={ctx.back} hidden={hidden}>
              <p className="ds-hint">Ce contenu n’est pas inclus dans l’espace de ton entreprise. Demande à ton administrateur.</p>
            </Ecran>
          );
        switch (v.k) {
          case 'assistant':
            return <Assistant key={key} id={v.id} etape={v.etape} seule={v.seule} hidden={hidden} ctx={ctx} />;
          case 'fiche':
            return <Fiche key={key} id={v.id} hidden={hidden} ctx={ctx} ouvrir={v.ouvrir} />;
          case 'checklists':
            return <Checklists key={key} id={v.id} hidden={hidden} ctx={ctx} />;
          case 'chantiers':
            return <Chantiers key={key} hidden={hidden} ctx={ctx} onNew={p.onNew} />;
          case 'memo':
            return v.banque === 'pn' ? (
              <MemoScreen key={key} onBack={ctx.back} section={v.section} sections={MEMO_PN} titre="Mémo PN" banque="pn" />
            ) : v.banque === 'lam' ? (
              <MemoScreen key={key} onBack={ctx.back} section={v.section} sections={MEMO_LAM} titre="Mémo LAM / S9" banque="lam" />
            ) : v.banque === 'rso' ? (
              <MemoScreen key={key} onBack={ctx.back} section={v.section} sections={MEMO_RSO} titre="Mémo RSO" banque="rso" />
            ) : (
              <MemoScreen key={key} onBack={ctx.back} section={v.section} />
            );
          case 'quiz':
            return <QuizScreen key={key} onBack={ctx.back} banque={v.banque ?? 'asp'} seance={v.seance} />;
          case 'pn-nouvelle':
            return <NouvelleMission key={key} id={v.id} etape={v.etape} seule={v.seule} hidden={hidden} ctx={ctx} />;
          case 'pn-mission':
            return <MissionScreen key={key} id={v.id} hidden={hidden} ctx={ctx} />;
          case 'pn-diagnostic':
            return <Diagnostic key={key} ctx={ctx} missionId={v.id} hidden={hidden} />;
          case 'pn-ordre':
            return <OrdreScreen key={key} ctx={ctx} hidden={hidden} />;
          case 'pn-missions':
            return <MissionsScreen key={key} hidden={hidden} ctx={ctx} onNew={p.onNewMission} />;
          case 'lam-nouvelle':
            return <NouvelleMissionLam key={key} id={v.id} etape={v.etape} seule={v.seule} hidden={hidden} ctx={ctx} />;
          case 'lam-mission':
            return <MissionLamScreen key={key} id={v.id} hidden={hidden} ctx={ctx} />;
          case 'lam-urgences':
            return <Urgences key={key} ctx={ctx} missionId={v.id} hidden={hidden} />;
          case 'lam-ordre':
            return <OrdreScreen key={key} ctx={ctx} hidden={hidden} exercices={EXERCICES_LAM} titre="Cas pratiques LAM / S9" source="le livret technique AP-LAM / AP-S9" banque="lam" />;
          case 'lam-missions':
            return <MissionsLamScreen key={key} hidden={hidden} ctx={ctx} onNew={p.onNewMissionLam} />;
          case 'lam-dsh':
            return <ControleDsh key={key} ctx={ctx} hidden={hidden} />;
          case 'rso-nouvelle':
            return <NouvelleMissionRso key={key} id={v.id} etape={v.etape} seule={v.seule} hidden={hidden} ctx={ctx} />;
          case 'rso-mission':
            return <MissionRsoScreen key={key} id={v.id} hidden={hidden} ctx={ctx} />;
          case 'rso-aleas':
            return <AleasRso key={key} ctx={ctx} missionId={v.id} hidden={hidden} />;
          case 'rso-ordre':
            return <OrdreScreen key={key} ctx={ctx} hidden={hidden} exercices={EXERCICES_RSO} titre="Cas pratiques RSO" source="le programme de formation RSO" banque="rso" />;
          case 'rso-missions':
            return <MissionsRsoScreen key={key} hidden={hidden} ctx={ctx} onNew={p.onNewMissionRso} />;
          case 'planning':
            return <PlanningScreen key={key} ctx={ctx} hidden={hidden} partage={v.partage} />;
          case 'poste':
            return <PosteScreen key={key} id={v.id} hidden={hidden} ctx={ctx} />;
          case 'poste-edit':
            return <PosteEdit key={key} id={v.id} nouveau={v.nouveau} hidden={hidden} ctx={ctx} />;
          case 'gestes':
            return <GestesScreen key={key} role={v.role} hidden={hidden} ctx={ctx} />;
          case 'cloture':
            return <FeuilleCloture key={key} type={v.type} id={v.id} ctx={ctx} onClose={ctx.back} />;
          case 'archive':
            return <ArchiveEcran key={key} type={v.type} id={v.id} ctx={ctx} hidden={hidden} />;
          case 'archives':
            return <ArchivesScreen key={key} ctx={ctx} hidden={hidden} />;
          case 'photos':
            return <PhotosEcran key={key} type={v.type} id={v.id} ctx={ctx} hidden={hidden} />;
          case 'doc-materiel':
            return <FichesMaterielEcran key={key} ctx={ctx} hidden={hidden} />;
          case 'doc-chantier':
            return <ChantierDocsEcran key={key} id={v.id} ctx={ctx} hidden={hidden} />;
          case 'mon-dossier':
            return <MonDossierEcran key={key} ctx={ctx} hidden={hidden} />;
          case 'cas':
            return (
              <CasScreen
                key={key}
                onBack={ctx.back}
                onEssayer={(c) => {
                  enregistrer(c);
                  ctx.open({ k: 'fiche', id: c.id });
                  ctx.onToast('Cas pratique ouvert comme chantier : modifie-le librement.');
                }}
              />
            );
        }
      })}
    </>
  );
}
