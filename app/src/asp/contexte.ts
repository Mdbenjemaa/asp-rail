/** Ce que la carte et le GPS prêtent aux écrans de l'ASP, et la liste des écrans qu'on peut ouvrir. */
import type { Manifest } from '../lib/data';
import type { Chantier } from './chantier';
import type { RoleChaine } from '../chaine/poste';
import type { TypeMission } from '../archive/cloture';

/** Où est l'agent (dernier repérage) : pour remplir la ligne et le PK d'un chantier. */
export interface Here {
  code: string;
  pk: number;
  ligneNom: string | null;
  /** Heure de la mesure GPS (ms). */
  at?: number;
  /** Position placée à la main sur la carte (pas le GPS). */
  manuel?: boolean;
}

export type EtapeId = 'lieu' | 'type' | 'voies' | 'vitesses' | 'outillage' | 'degagement' | 'cas' | 'resultat';

/** Écrans ouverts par-dessus les onglets (le dernier est au-dessus). */
export type Vue =
  | { k: 'assistant'; id: string; etape?: EtapeId; seule?: boolean }
  | { k: 'fiche'; id: string; ouvrir?: 'compte-rendu' | 'fin' }
  | { k: 'checklists'; id: string }
  | { k: 'chantiers' }
  | { k: 'memo'; section?: string; banque?: 'asp' | 'pn' | 'lam' | 'rso' }
  | { k: 'quiz'; banque?: 'asp' | 'pn' | 'lam' | 'rso'; seance?: boolean }
  | { k: 'cas' }
  | { k: 'pn-nouvelle'; id: string; etape?: EtapePn; seule?: boolean }
  | { k: 'pn-mission'; id: string }
  | { k: 'pn-diagnostic'; id?: string }
  | { k: 'pn-ordre' }
  | { k: 'pn-missions' }
  | { k: 'lam-nouvelle'; id: string; etape?: EtapeLam; seule?: boolean }
  | { k: 'lam-mission'; id: string }
  | { k: 'lam-urgences'; id?: string }
  | { k: 'lam-ordre' }
  | { k: 'lam-missions' }
  | { k: 'lam-dsh' }
  | { k: 'rso-nouvelle'; id: string; etape?: EtapeRso; seule?: boolean }
  | { k: 'rso-mission'; id: string }
  | { k: 'rso-aleas'; id?: string }
  | { k: 'rso-ordre' }
  | { k: 'rso-missions' }
  | { k: 'planning'; partage?: boolean }
  | { k: 'poste'; id: string }
  | { k: 'poste-edit'; id: string; nouveau?: boolean }
  | { k: 'gestes'; role?: RoleChaine }
  | { k: 'cloture'; type: TypeMission; id: string }
  | { k: 'archive'; type: TypeMission; id: string }
  | { k: 'archives' }
  | { k: 'photos'; type: TypeMission; id: string }
  | { k: 'doc-materiel' }
  | { k: 'doc-chantier'; id: string }
  | { k: 'mon-dossier' };

export type EtapePn = 'role' | 'pn' | 'equipement' | 'chantier';
export type EtapeLam = 'type' | 'lieu' | 'detail' | 'chantier';
export type EtapeRso = 'lieu' | 'isf' | 'rce' | 'phases';

export interface Ctx {
  manifest: Manifest | null;
  here: Here | null;
  locating: boolean;
  locError: string | null;
  onLocate: () => void;
  onToast: (t: string) => void;
  /** Aller à un PK sur la carte (point d'annonce). */
  onGoPk: (code: string, pk: number) => void;
  /** Montrer le chantier sur la carte. */
  onShowMap: (c: Chantier) => void;
  /** Montrer un point sur la carte (un intervenant d'un chantier partagé). */
  onVoirPoint?: (at: [number, number]) => void;
  /** Ouvrir un écran par-dessus. */
  open: (v: Vue) => void;
  /** Fermer l'écran du dessus. */
  back: () => void;
  /** Remplacer l'écran du dessus. */
  replace: (v: Vue) => void;
}
