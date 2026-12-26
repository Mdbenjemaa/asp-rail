export const LIBELLES_ROLES = { agent: 'Agent', chef: 'Chef d’équipe', exploitation: 'Exploitation', qse: 'QSE', paie: 'RH / Paie' } as const;
export type RoleOrg = keyof typeof LIBELLES_ROLES;
export type Statut = 'brouillon' | 'soumis' | 'a_corriger' | 'controle' | 'valide' | 'transmis' | 'paye';
export const STATUTS: Record<Statut, string> = { brouillon: 'Brouillon', soumis: 'À contrôler', a_corriger: 'À corriger', controle: 'À valider', valide: 'Validé', transmis: 'Transmis à la paie', paye: 'Payé' };
export interface Entreprise { id: string; nom: string; admin: boolean; taux: number | null; plateforme?: boolean }
export interface Agence { id: string; entreprise_id: string; nom: string }
export interface Equipe extends Agence { agence_id: string }
export interface Attribution { id: string; entreprise_id: string; agence_id: string; equipe_id: string | null; nom: string; role: RoleOrg; actif: boolean; email?: string }
export interface Mouvement { action: string; acteur: string; instant: string; commentaire: string; revision: number }
export interface VD {
  id: string; entreprise_id: string; agence_id: string; equipe_id: string; agent_id: string; agent_nom: string;
  jour: string; retour: string | null; chantier: string; depart: string; destination: string; vehicule: string; km: number;
  note: string; taux: number | null; montant: number | null; statut: Statut; revision: number;
  controle_par: string | null; valide_par: string | null; journal: Mouvement[];
}
export interface JournalOrg { entreprise_id:string; action:string; instant:string; cible:string; acteur:string }
export interface Espace { user_id: string; entreprises: Entreprise[]; agences: Agence[]; equipes: Equipe[]; roles: Attribution[]; membres: Attribution[]; vd: VD[]; journal_org: JournalOrg[] }
export type ActionVD = 'modifier' | 'soumettre' | 'controler' | 'valider' | 'corriger' | 'transmettre' | 'payer';
export function droit(roles: Attribution[], vd: VD, role: RoleOrg): boolean {
  return roles.some(r => r.actif && r.role === role && r.entreprise_id === vd.entreprise_id && r.agence_id === vd.agence_id && (!r.equipe_id || r.equipe_id === vd.equipe_id));
}
export function actions(v: VD, uid: string, roles: Attribution[]): ActionVD[] {
  if (v.agent_id === uid) return ['brouillon','a_corriger'].includes(v.statut) && droit(roles,v,'agent') ? ['modifier','soumettre'] : [];
  if (v.statut === 'soumis' && droit(roles,v,'chef')) return ['controler','corriger'];
  if (v.statut === 'controle' && v.controle_par !== uid && droit(roles,v,'exploitation')) return ['valider','corriger'];
  if (v.controle_par !== uid && v.valide_par !== uid && droit(roles,v,'paie')) {
    if (v.statut === 'valide') return ['transmettre'];
    if (v.statut === 'transmis') return ['payer'];
  }
  return [];
}
export function exportables(vd: VD[], roles: Attribution[]): VD[] {
  return vd.filter(v => droit(roles,v,'paie') && ['valide','transmis','paye'].includes(v.statut));
}
/** CSV compatible tableur, y compris valeurs utilisateur commençant par une formule. */
export function csvCell(v: string | number | null): string {
  let s = v == null ? '' : typeof v === 'number' ? String(v).replace('.',',') : v;
  if (typeof v === 'string' && /^[\s]*[=+\-@\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"','""') + '"';
}
export function csvVD(vd: VD[]): string {
  return '\uFEFF' + [
    ['Référence','Agent','Date aller','Date retour','Chantier','Départ (commune)','Destination (commune)','Véhicule','Kilomètres','Taux €/km','Montant €','État'],
    ...vd.map(v => [v.id,v.agent_nom,v.jour,v.retour,v.chantier,v.depart,v.destination,v.vehicule,v.km,v.taux,v.montant,STATUTS[v.statut]]),
  ].map(row => row.map(csvCell).join(';')).join('\r\n');
}
