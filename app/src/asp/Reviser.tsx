/**
 * Onglet « Réviser » : une mission à la fois (bascule en haut, celle du jour par défaut).
 * - « Ma séance » : la progression au quiz en grand et un bouton « Réviser 5 min » (mes erreurs d'abord, puis
 *   des questions jamais vues) ;
 * - trois cases Mémo, Quiz et Cas pratiques, chacune avec sa barre de progression ;
 * - « À savoir par cœur » : les règles essentielles en cartes à retourner (question devant, réponse derrière).
 */
import { useState } from 'react';
import { useModules } from '../access/entreprise';
import { Icon, type IconName } from '../components/parts';
import { MEMO_LAM } from '../lam/memo';
import { EXERCICES_LAM } from '../lam/ordre';
import { MEMO_PN } from '../pn/memo';
import { EXERCICES_ORDRE } from '../pn/ordre';
import { MEMO_RSO } from '../rso/memo';
import { EXERCICES_RSO } from '../rso/ordre';
import { useActivite, type Activite } from './activite';
import { CAS } from './cas';
import type { Ctx, Vue } from './contexte';
import { Bascule } from './kit';
import { MEMO } from './memo';
import { useVus } from './progres';
import { useQuizStats } from './quizStats';
import { dApres } from '../lib/references';

interface Contenu {
  source: string;
  memo: { ids: string[]; vue: Vue };
  quiz: Vue;
  cas: { ids: string[]; vue: Vue; icon: IconName };
  /** Les règles à savoir par cœur : [question, réponse], réponses reprises mot pour mot du mémo. */
  cartes: [string, string][];
}

const CONTENU: Record<Activite, Contenu> = {
  asp: {
    source: dApres('asp'),
    memo: { ids: MEMO.map((s) => s.id), vue: { k: 'memo' } },
    quiz: { k: 'quiz', banque: 'asp' },
    cas: { ids: CAS.map((c) => c.id), vue: { k: 'cas' }, icon: 'calc' },
    cartes: [
      ['Comment calcule-t-on le délai d’annonce (DA) ?', 'DA = DD + MS. Au-delà de 160 km/h, au moins 10 s.'],
      ['Comment trouve-t-on la distance d’annonce ?', 'Distance = vitesse ÷ 3,6 × DA, arrondie à la dizaine de mètres supérieure.'],
      [
        'Quelle marge de sécurité (MS) ?',
        '5 s en général sur voie circulée, 15 s pour la 2e catégorie, le soudage ou le meulage, un obstacle masquant, un annonceur pour 2 sens ou l’ASP qui surveille lui-même.',
      ],
    ],
  },
  pn: {
    source: dApres('pn'),
    memo: { ids: MEMO_PN.map((s) => s.id), vue: { k: 'memo', banque: 'pn' } },
    quiz: { k: 'quiz', banque: 'pn' },
    cas: { ids: EXERCICES_ORDRE.map((e) => e.id), vue: { k: 'pn-ordre' }, icon: 'list' },
    cartes: [
      ['Feu rouge clignotant au PN ?', 'Arrêt absolu pour tous les usagers de la route.'],
      ['Ligne BAL : avant de mettre une annonce hors service ?', 'Blocage sur FERMETURE.'],
      ['Mobile travaux : quel SAM retirer, quel SAM repositionner en premier ?', 'Retirer d’abord le SAM le plus éloigné, repositionner d’abord le plus proche.'],
    ],
  },
  lam: {
    source: dApres('lam'),
    memo: { ids: MEMO_LAM.map((s) => s.id), vue: { k: 'memo', banque: 'lam' } },
    quiz: { k: 'quiz', banque: 'lam' },
    cas: { ids: EXERCICES_LAM.map((e) => e.id), vue: { k: 'lam-ordre' }, icon: 'list' },
    cartes: [
      ['Mode chantier : vitesse, klaxon, distance ?', '30 km/h au plus, klaxon à chaque démarrage, 100 m avec le mobile qui précède.'],
      ['Les SAM et les aiguilles ?', 'Aucun SAM franchi : arrêt du LAM et appel au CCh. Talonnage des aiguilles interdit.'],
      ['Passage d’un TTx : dans quel ordre ?', 'Pinces, pétard, SAM, dépêche ; puis SAM, pétard, pinces, dépêche.'],
    ],
  },
  rso: {
    source: dApres('rso'),
    memo: { ids: MEMO_RSO.map((s) => s.id), vue: { k: 'memo', banque: 'rso' } },
    quiz: { k: 'quiz', banque: 'rso' },
    cas: { ids: EXERCICES_RSO.map((e) => e.id), vue: { k: 'rso-ordre' }, icon: 'list' },
    cartes: [
      ['Quand l’ARF est-elle obligatoire ?', 'Dès une interdiction des circulations ou une mise hors tension caténaire.'],
      ['Quels PK porter sur l’ARF ?', 'Les plus restrictifs des attestations reçues (AVIC, AMHT, AAN), voie par voie.'],
      ['Annonce seule : qui autorise ?', 'L’AAN vaut autorisation, l’ASP la remet au RCE : le RSO n’intervient pas.'],
      ['Fin des travaux : dans quel ordre ?', 'ARF restituées (cadre C), puis AMHT rendue, cessation de la voie par dépêche au CCh, AAN rendue.'],
    ],
  },
};

const pourcent = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** Anneau de progression, avec le pourcentage au centre. */
function Anneau({ pct }: { pct: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ds-ring rv-anneau" viewBox="0 0 42 42" width="56" height="56" aria-hidden="true">
      <circle cx="21" cy="21" r={r} className="ds-ring-bg" />
      {pct > 0 && <circle cx="21" cy="21" r={r} className="ds-ring-fg" strokeDasharray={`${(c * pct) / 100} ${c}`} />}
      <text x="21" y="25" textAnchor="middle">
        {pct}%
      </text>
    </svg>
  );
}

/** Une case : icône, titre, où j'en suis, barre de progression. */
function Case(p: { icon: IconName; titre: string; detail: string; pct: number; onClick: () => void }) {
  return (
    <button className="rv-case" onClick={p.onClick} aria-label={`${p.titre} : ${p.detail}`}>
      <span className="rv-case-ico">
        <Icon name={p.icon} size={22} />
      </span>
      <b>{p.titre}</b>
      <small>{p.detail}</small>
      <span className="rv-barre" aria-hidden="true">
        <i style={{ width: `${p.pct}%` }} />
      </span>
    </button>
  );
}

/** Les règles à savoir par cœur, en cartes qu'on retourne d'un toucher. */
function Cartes({ cartes }: { cartes: [string, string][] }) {
  const [vues, setVues] = useState<number[]>([]);
  const retourner = (i: number) => setVues((v) => (v.includes(i) ? v.filter((x) => x !== i) : [...v, i]));
  return (
    <section aria-label="À savoir par cœur">
      <h2 className="ds-section-title">
        <span>À savoir par cœur</span>
        <span className="rv-compte">
          {vues.length}/{cartes.length} retournées
        </span>
      </h2>
      <p className="ux-tab-note">Fais défiler les cartes puis touche-les pour afficher ou masquer la réponse.</p>
      <div className="rv-cartes">
        {cartes.map(([q, r], i) => {
          const verso = vues.includes(i);
          return (
            <button key={q} className={`rv-carte ${verso ? 'verso' : ''}`} aria-pressed={verso} onClick={() => retourner(i)}>
              <small>{verso ? 'Réponse' : `Question ${i + 1}`}</small>
              <b>{verso ? r : q}</b>
              <span className="rv-carte-aide">
                <Icon name="history" size={16} />
                {verso ? 'Toucher pour revoir la question' : 'Toucher pour voir la réponse'}
              </span>
            </button>
          );
        })}
      </div>
      <p className="ux-revision-fin" role="status">{vues.length === cartes.length ? 'Toutes les réponses sont affichées. Tu peux reprendre les questions à tout moment.' : ''}</p>
    </section>
  );
}

export function Reviser({ ctx }: { ctx: Ctx }) {
  const activite = useActivite();
  const m = useModules();
  const [choix, setChoix] = useState<Activite>(activite);
  const c = CONTENU[choix];
  const s = useQuizStats(choix);
  const lues = useVus('memo', choix, c.memo.ids);
  const faits = useVus('cas', choix, c.cas.ids);
  const reussi = pourcent(s.justes, s.total);
  return (
    <main className="ds-page" aria-label="Réviser">
      <header className="ds-page-head">
        <div>
          <h1>Réviser</h1>
          <p>{c.source}</p>
        </div>
      </header>
      <Bascule
        label="Mission à réviser"
        value={choix}
        options={[
          ['asp', 'Annonce', 'vest'],
          ['pn', 'Agent PN', 'tracks'],
          ['lam', 'LAM / S9', 'train'],
          ['rso', 'RSO', 'people'],
        ]}
        onChange={setChoix}
      />

      {m.quiz && (
        <section className="ds-card rv-seance" aria-label="Ma séance">
          <h2 className="ux-tab-titre">Ma séance</h2>
          <div className="rv-seance-top">
            <Anneau pct={reussi} />
            <span>
              <b>
                {s.justes}/{s.total} questions réussies
              </b>
              <small>
                {s.erreurs
                  ? `${s.erreurs} erreur${s.erreurs > 1 ? 's' : ''} à revoir`
                  : s.justes
                    ? 'Aucune erreur à revoir'
                    : 'Pas encore commencé'}
              </small>
            </span>
          </div>
          <button className="ds-btn primary big wide" onClick={() => ctx.open({ k: 'quiz', banque: choix, seance: true })}>
            <Icon name="play" size={20} />
            Réviser 5 min
          </button>
          <p className="rv-seance-note">
            {s.erreurs
              ? `10 questions : ${s.erreurs > 1 ? `tes ${Math.min(s.erreurs, 10)} erreurs` : 'ton erreur'} d’abord, puis des questions nouvelles.`
              : '10 questions, d’abord celles que tu n’as jamais vues.'}
          </p>
        </section>
      )}

      <h2 className="ds-section-title">Mes ressources</h2>
      <div className="rv-cases">
        {m.memo && (
          <Case icon="book" titre="Mémo" detail={`${lues}/${c.memo.ids.length} fiches lues`} pct={pourcent(lues, c.memo.ids.length)} onClick={() => ctx.open(c.memo.vue)} />
        )}
        {m.quiz && <Case icon="sparkle" titre="Quiz" detail={`${s.justes}/${s.total} réussies`} pct={reussi} onClick={() => ctx.open(c.quiz)} />}
        {m.quiz && (
          <Case icon={c.cas.icon} titre="Cas pratiques" detail={`${faits}/${c.cas.ids.length} faits`} pct={pourcent(faits, c.cas.ids.length)} onClick={() => ctx.open(c.cas.vue)} />
        )}
      </div>

      {m.memo && <Cartes key={choix} cartes={c.cartes} />}

      <p className="ds-foot">Aide à la révision : en cas de doute, le support de formation, les documents officiels et les consignes locales priment.</p>
    </main>
  );
}
