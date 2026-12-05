/**
 * Mode démo : un faux serveur, sur le téléphone, qui répond comme le vrai aux fonctions du chantier partagé
 * (rejoindre, voir, partager, présence, équipe, appel). L'équipe est fictive ; à l'appel, chacun répond
 * « Présent » en quelques secondes, sauf une personne, pour montrer « qui manque ». Rien ne part sur le réseau.
 */

/** Chantier partagé de la démo. */
export const SESSION_DEMO = { code: 'DEMO42', nom: 'Démo · Lieusaint', duree: 24 * 3600_000 };

/** Numéros réservés par l'ARCEP pour la fiction (06 39 98 xx xx) : ils n'appellent personne. */
const tel = (n: number) => `06 39 98 00 ${String(n).padStart(2, '0')}`;

interface MembreDemo {
  appareil: string;
  nom: string;
  activite: 'asp' | 'pn' | 'lam' | 'chaine';
  titre: string;
  etat: (h: (minutes: number) => string) => string;
  niveau: 'aucune' | 'attente' | 'en-place' | 'fini';
  details: string[];
  /** En poste depuis (minutes avant maintenant), ou null. */
  enPoste: number | null;
  /** Dernières nouvelles (minutes avant maintenant). */
  vu: number;
  /** Répond à l'appel après ce nombre de secondes ; null : ne répond pas. */
  repond: number | null;
}

export const EQUIPE_DEMO: MembreDemo[] = [
  {
    appareil: 'demo-asp',
    nom: 'Alex Martin',
    activite: 'asp',
    titre: 'Remplacement de traverses',
    etat: (h) => `Chaîne d’annonce en place depuis ${h(70)}`,
    niveau: 'en-place',
    details: ['ASP · ligne 830 000', 'PK 28+718 à 28+768'],
    enPoste: 75,
    vu: 1,
    repond: 2,
  },
  {
    appareil: 'demo-a1',
    nom: 'Sam Diallo',
    activite: 'chaine',
    titre: 'Annonceur A1',
    etat: (h) => `En place depuis ${h(68)}`,
    niveau: 'en-place',
    details: ['Voie 1, vers les PK croissants', 'PK 28+268'],
    enPoste: 68,
    vu: 2,
    repond: 3.5,
  },
  {
    appareil: 'demo-a2',
    nom: 'Léa Bernard',
    activite: 'chaine',
    titre: 'Annonceuse A2',
    etat: (h) => `En place depuis ${h(66)}`,
    niveau: 'en-place',
    details: ['Voie 2, vers les PK décroissants', 'PK 29+218'],
    enPoste: 66,
    vu: 1,
    repond: 5,
  },
  {
    appareil: 'demo-pn',
    nom: 'Yanis Robert',
    activite: 'pn',
    titre: 'PN 12 · Agent PN en travaux',
    etat: () => 'Mission ouverte, PN pas encore gardé',
    niveau: 'attente',
    details: ['Ligne 830 000', 'PN 12, SAL 2'],
    enPoste: null,
    vu: 4,
    repond: 6.5,
  },
  {
    appareil: 'demo-lam',
    nom: 'Inès Petit',
    activite: 'lam',
    titre: 'AP LAM · mise en voie au PK 28+500',
    etat: () => 'A rejoint le chantier, sans mission ouverte',
    niveau: 'aucune',
    details: ['Ligne 830 000'],
    enPoste: null,
    vu: 42,
    repond: null,
  },
];

/** Matériel fictif de la démo : une voiture, une radio, une trompe, des banderoles, et des pétards à confirmer. */
function materielDemo(now: number) {
  const j = (k: number) => {
    const d = new Date(now + k * 86_400_000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const base = {
    modele: '', km_remise: null, carte_carburant: '', etat_remise: 'bon', retour_prevu: null, echeance: null, echeance_quoi: '', note: '',
    remise_par: 'Responsable d’agence (démo)', remise_sign_admin: null, recu_le: new Date(now - 20 * 86_400_000).toISOString(), remise_sign_agent: null,
    rendu_le: null, etat_retour: null, km_retour: null, retour_par: '', retour_sign_admin: null, retour_confirme_le: null, retour_sign_agent: null,
    cree_le: new Date(now - 20 * 86_400_000).toISOString(), maj: new Date(now).toISOString(),
  };
  return [
    { ...base, id: 'demo-m1', genre: 'vehicule', nom: 'Voiture de service', numero: 'FX-217-KL', metier: 'tous', modele: 'Renault Kangoo', km_remise: 48210, carte_carburant: 'Carte n° 7789', remis_le: j(-20) },
    { ...base, id: 'demo-m2', genre: 'equipement', nom: 'Radio portative', numero: 'RP-0482', metier: 'tous', remis_le: j(-20), echeance: j(20), echeance_quoi: 'Contrôle' },
    { ...base, id: 'demo-m3', genre: 'equipement', nom: 'Trompe', numero: 'TR-117', metier: 'asp', remis_le: j(-20) },
    { ...base, id: 'demo-m4', genre: 'equipement', nom: 'Banderoles PN', numero: 'BAN-08', metier: 'pn', remis_le: j(-20) },
    { ...base, id: 'demo-m5', genre: 'equipement', nom: 'Pétards (boîte de 10)', numero: 'LOT-4471', metier: 'lam', remis_le: j(0), echeance: j(12), echeance_quoi: 'Péremption', recu_le: null, etat_remise: 'neuf' },
  ];
}
const confirmesDemo = new Map<string, { recu_le?: string; remise_sign_agent?: string; retour_confirme_le?: string; retour_sign_agent?: string }>();

interface Appel {
  id: string;
  par: string;
  lanceLe: number;
  finLe: number;
}

let appel: Appel | null = null;
let appels = 0;
let presenceMoi: unknown = null;

const iso = (t: number) => new Date(t).toISOString();
const heure = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function membres(now: number) {
  const ilYa = (min: number) => now - min * 60_000;
  return EQUIPE_DEMO.map((m) => ({
    appareil: m.appareil,
    nom: m.nom,
    tel: tel(EQUIPE_DEMO.indexOf(m) + 1),
    entreprise: 'Entreprise démo',
    activite: m.activite,
    titre: m.titre,
    etat: m.etat((min) => heure(ilYa(min))),
    niveau: m.niveau,
    details: m.details,
    rejoint_le: iso(ilYa(90)),
    en_poste_depuis: m.enPoste === null ? null : iso(ilYa(m.enPoste)),
    maj: iso(ilYa(m.vu)),
  }));
}

function reponses(now: number) {
  if (!appel) return [];
  const a = appel;
  const r: { appareil: string; nom: string; repondu_le: string }[] = [];
  for (const m of EQUIPE_DEMO) {
    if (m.repond === null) continue;
    const t = a.lanceLe + m.repond * 1000;
    if (t <= now) r.push({ appareil: m.appareil, nom: m.nom, repondu_le: iso(t) });
  }
  return r;
}

/* ---------- Équipes d'annonce (fictives) ---------- */

type MembreEq = {
  id: string;
  nom: string;
  tel: string | null;
  role: 'asp' | 'annonceur' | 'doublon' | 'dispatch';
  vl: boolean;
  source: 'fiche' | 'ajout';
  ajoute_par: string | null;
  moi: boolean;
  code: boolean;
  retire_le: string | null;
  retire_motif: string | null;
  retire_commentaire: string | null;
  retire_par: string | null;
};
const jourDemo = (now: number, n: number) => {
  const d = new Date(now);
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const membreEq = (id: string, nom: string, role: MembreEq['role'], n: number | null, o: Partial<MembreEq> = {}): MembreEq => ({
  id, nom, tel: n === null ? null : tel(n), role, vl: false, source: 'fiche', ajoute_par: null, moi: false, code: true,
  retire_le: null, retire_motif: null, retire_commentaire: null, retire_par: null, ...o,
});
/** Changements faits par l'ASP pendant la démo : ajoutés et retirés, par équipe. */
const changementsEq = new Map<string, { ajouts: MembreEq[]; retraits: Map<string, Partial<MembreEq>> }>();
const CANDIDATS_DEMO = [
  { id: 'demo-c-karim', nom: 'Karim Benali', tel: tel(21), planning: '"RGI Démo" · [ANN] · 21h00-05h00', equipe: null, asp: null },
  { id: 'demo-c-julie', nom: 'Julie Roche', tel: tel(22), planning: '"RGI Démo" · [ANN] · 21h00-05h00', equipe: 'Zone sud (RGI Démo)', asp: 'Hugo Petit' },
  { id: 'demo-c-tom', nom: 'Tom Girard', tel: tel(23), planning: null, equipe: null, asp: null },
];
function equipesDemo(now: number) {
  // Nuit d'hier tant qu'il est tôt, puis les deux nuits suivantes.
  const debut = new Date(now).getHours() < 9 ? -1 : 0;
  return [0, 1, 2].map((k) => {
    const date = jourDemo(now, debut + k);
    const id = `demo-eq-${date}`;
    const base = [
      membreEq(`${id}-moi`, 'Agent démo', 'asp', 10, { moi: true }),
      membreEq(`${id}-sam`, 'Sam Diallo', 'annonceur', 2),
      membreEq(`${id}-lea`, 'Léa Bernard', 'annonceur', 3),
      membreEq(`${id}-nora`, 'Nora Haddad', 'doublon', 4, { vl: true }),
      membreEq(`${id}-ines`, 'Inès Morel', 'annonceur', null, { code: false }),
    ];
    const ch = changementsEq.get(id);
    const membres = [...base, ...(ch?.ajouts ?? [])].map((m) => ({ ...m, ...ch?.retraits.get(m.id) }));
    return {
      id, date, nom: k === 0 ? 'Zone nord · CAT 2' : 'Zone nord', rdv: '21h00', pk: '28+400', chantier: 'RGI Démo', nuit: true,
      consignes: k === 0 ? ['PERCHAGE EN PRIORITÉ'] : [], mon_role: 'asp' as const, membres,
    };
  });
}


/* ---------- Fiches CADA (fictives) ---------- */

/** Signature dessinée pour la démo (les annonceurs fictifs signent tout seuls). */
const SIGNATURE_DEMO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAABICAYAAADIzHiKAAADfUlEQVR42u2dwW3DMAxFY6FTZJdM312yhnsKUASOI8kU+Sm9dynaQ21FfCZFy8627/sNAHJS+AgAEBgAEBgAEBgAgQEAgQEAgQEAgQEQGAAQGAAQGACBAQCB83O/P/az3wEQWFzeTz8BEDhpJgZA4MTCIjQgsKgIteeExLC0wEdrSlUpns/fjfAABD6RWUHeo3N4yXskMVlYt+mIwEFlatQE9B4XiXXvGCDw4h3d96ybuZSeNbg/jUelqluihH4Xw/uDPyuda/6uHiizZqiacawkcVEShXu8ZCirWFolG5dIUaKzcMtFJUsWnjVDtTYbV7lYl9Vuz1hXBEoB0nIumQK7Zs6ez99txWy8jfpmhtZyx0PyT5PYcjzFJUHNeZ0FsGqjrne+Mo6VrZROFYFiKV2bobLvjjvLsqtm4yEZuCdLjc7ClpnTIpNHZajWvkT2Zc7s2biw1znnNsvei8i3LJahmmidq6zZuObcikqZ6t2RviphZCl9pbxULqlH9heyLCFeF5XaczItoa9OwIgyemRQRJTSI8ajUGZ6NgcVy+recypKZap1FlbP4ipBHp2dvDv7Ktm4NdsOzcBWk2CZhb0Cw+M4UceIyIaeF0aVMfce20Tg0ZsjLC4E6veXlYLcK6hV7ql7jLc2y7Ye74eus01JNuqYEUF+Np77/bGr9yZ6S+qjc3r9zSqJWF8kSoYO74j1tceYR6zhvYJ85DpRdTeb1Zhr17Wtdw7MS2jPDm/t/40MDstSWinILUtMVXmvjtkj25oK7HELpVVihR1SFgGa7RHMmnNT2b1mPWbLhlS4wKO7oj0CqzRFMlQQ1o+HZsu61ksGjzF2CRzZ4c0QJL3nMmN5mV3e6BL5Zt3Eouts39D61PRQDfTaZs8s8tY0nCwaUi4ZOGJSvmXhTGvG2g57lkBvuXjO8izulVtLoRk4iyjqtyQsH0q4JXmeeqYH6ZXmqGQMkixvWjwrpWcrL/mWC3GBswRchmCZSd5vWQl5BdbA6m+gyPpup1mD3Gq7JQwsoZkgm89qxs+R2BASWHHT+SxBQ6DDUIGzvL0vgwjvLyFHXggpoaMDL3PgIy+4CazeKUUGgIou9H+RkQUgWQlNpgNY8LuRAICtlACAwAAIDAAIDAAIDAAIDIDAAIDAAIDAAAgMAAgMAAgMAAgMgMAAgMAAgMAACAwAKfkDlVJ6+Gz/gIEAAAAASUVORK5CYII=';
type FicheCadaDemo = {
  id: string; numero: number; equipe_id: string | null; membre_id: string | null; date: string; heure: string | null; chantier: string;
  ligne_de: string | null; ligne_a: string | null; colonnes: unknown[]; asp_nom: string; asp_signature: string; annonceur_nom: string;
  annonceur_signature: string | null; signe_le: string | null; sur_place?: boolean; cree_le: string;
};
const cadaEnvoyees: (FicheCadaDemo & { creeA: number; delai: number })[] = [];
let cadaRecue: FicheCadaDemo | null = null;
let numeroCada = 41227;
function cadaRecueDemo(now: number): FicheCadaDemo {
  cadaRecue ??= {
    id: 'demo-cada-recue', numero: 41190, equipe_id: null, membre_id: null, date: jourDemo(now, 0), heure: '21:15', chantier: 'RGI Démo',
    ligne_de: 'Paris-Lyon', ligne_a: 'Marseille-St-Charles',
    colonnes: [{ cote_sens: 'Marseille-St-Charles', voies: 'V2', degagement: 15, marge: 5, delai: 20, vitesse: 160, distance: 890 }],
    asp_nom: 'Hugo Petit', asp_signature: SIGNATURE_DEMO, annonceur_nom: 'Agent démo', annonceur_signature: null, signe_le: null,
    cree_le: iso(now - 20 * 60_000),
  };
  return cadaRecue;
}

/** Répond comme la fonction du serveur du même nom. */
export async function demoRpc(nom: string, corps: Record<string, unknown>, now = Date.now()): Promise<unknown> {
  const moi = { appareil: String(corps.p_appareil ?? ''), nom: String(corps.p_nom ?? 'Moi') };
  if (appel && now > appel.finLe) appel = null;
  switch (nom) {
    case 'asp_rejoindre_session':
      return { ok: true, code: SESSION_DEMO.code, nom: SESSION_DEMO.nom, expire_le: iso(now + SESSION_DEMO.duree) };
    case 'asp_voir_session': {
      const partages = membres(now).map((m) => ({
        appareil: m.appareil,
        activite: m.activite,
        nom: m.nom,
        tel: m.tel,
        entreprise: m.entreprise,
        maj: m.maj,
        donnees: { v: 1, titre: m.titre, etat: m.etat, niveau: m.niveau === 'aucune' ? 'attente' : m.niveau, ligne: '830000', details: m.details, geo: [] },
      }));
      return {
        ok: true,
        nom: SESSION_DEMO.nom,
        expire_le: iso(now + SESSION_DEMO.duree),
        partages,
        appel: appel ? { id: appel.id, par: appel.par, lance_le: iso(appel.lanceLe), fin_le: iso(appel.finLe), repondu: true } : null,
      };
    }
    case 'asp_partager':
      return { ok: true };
    case 'asp_presence':
      presenceMoi = corps.p_presence ?? null;
      return { ok: true, chef: true };
    case 'asp_repondre_appel':
      return { ok: true };
    case 'asp_lancer_appel':
      if (appel && now - appel.lanceLe < 30_000) return { ok: false, raison: 'trop_tot' };
      appels += 1;
      appel = { id: `demo-appel-${appels}`, par: moi.nom || 'Chef d’équipe', lanceLe: now, finLe: now + 15 * 60_000 };
      return { ok: true };
    case 'asp_equipe': {
      const r = reponses(now);
      const journal = EQUIPE_DEMO.filter((m) => m.enPoste !== null).map((m) => ({ nom: m.nom, niveau: 'en-place', etat: 'En poste', t: iso(now - m.enPoste! * 60_000) }));
      return {
        ok: true,
        presences: membres(now),
        appel: appel ? { id: appel.id, par: appel.par, lance_le: iso(appel.lanceLe), fin_le: iso(appel.finLe), reponses: r } : null,
        journal,
      };
    }
    case 'asp_mon_materiel':
      return { ok: true, materiel: materielDemo(now).map((m) => ({ ...m, ...confirmesDemo.get(m.id) })) };
    case 'asp_confirmer_materiel': {
      const id = String(corps.p_id);
      const m = materielDemo(now).find((x) => x.id === id);
      if (!m) return { ok: false, raison: 'deja' };
      const c = { ...confirmesDemo.get(id) };
      if (corps.p_etape === 'remise') Object.assign(c, { recu_le: new Date(now).toISOString(), remise_sign_agent: String(corps.p_signature ?? '') });
      else Object.assign(c, { retour_confirme_le: new Date(now).toISOString(), retour_sign_agent: String(corps.p_signature ?? '') });
      confirmesDemo.set(id, c);
      return { ok: true, materiel: { ...m, ...c } };
    }
    case 'asp_mon_equipe':
      return { ok: true, equipes: equipesDemo(now) };
    case 'asp_equipe_candidats': {
      const e = equipesDemo(now).find((x) => x.id === corps.p_equipe);
      if (!e) return { ok: false, raison: 'acces' };
      const la = new Set(e.membres.filter((m) => !m.retire_le).map((m) => m.nom));
      return { ok: true, agents: CANDIDATS_DEMO.filter((c) => !la.has(c.nom)) };
    }
    case 'asp_equipe_ajouter': {
      const e = equipesDemo(now).find((x) => x.id === corps.p_equipe);
      const c = CANDIDATS_DEMO.find((x) => x.id === corps.p_agent);
      if (!e || !c) return { ok: false, raison: 'donnees' };
      if (c.equipe) return { ok: false, raison: 'deja', equipe: 'Zone sud', asp: c.asp };
      const ch = changementsEq.get(e.id) ?? { ajouts: [] as MembreEq[], retraits: new Map<string, Partial<MembreEq>>() };
      changementsEq.set(e.id, ch);
      const ancien = ch.ajouts.find((m) => m.nom === c.nom);
      if (ancien) ch.retraits.delete(ancien.id);
      else ch.ajouts.push(membreEq(`${e.id}-${c.id}`, c.nom, 'annonceur', null, { tel: c.tel, source: 'ajout', ajoute_par: 'Agent démo' }));
      return { ok: true };
    }
    case 'asp_equipe_retirer': {
      const id = String(corps.p_membre);
      const e = equipesDemo(now).find((x) => x.membres.some((m) => m.id === id));
      const m = e?.membres.find((x) => x.id === id);
      if (!e || !m) return { ok: false, raison: 'donnees' };
      if (m.moi) return { ok: false, raison: 'soi' };
      const motif = String(corps.p_motif ?? '');
      const com = String(corps.p_commentaire ?? '').trim();
      if (!['absent', 'malade', 'retard', 'autre'].includes(motif) || (motif === 'autre' && !com)) return { ok: false, raison: 'motif' };
      const ch = changementsEq.get(e.id) ?? { ajouts: [] as MembreEq[], retraits: new Map<string, Partial<MembreEq>>() };
      changementsEq.set(e.id, ch);
      ch.retraits.set(id, { retire_le: iso(now), retire_motif: motif, retire_commentaire: com || null, retire_par: 'Agent démo' });
      return { ok: true };
    }
    case 'asp_cada_agents':
      return { ok: true, agents: CANDIDATS_DEMO.map((c) => ({ id: c.id, nom: c.nom, planning: c.planning })) };
    case 'asp_cada_remplir': {
      const e = corps.p_equipe ? equipesDemo(now).find((x) => x.id === corps.p_equipe) : null;
      if (corps.p_equipe && !e) return { ok: false, raison: 'acces' };
      const f = (corps.p_fiche ?? {}) as Record<string, unknown>;
      const liste = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
      const ids = liste(corps.p_membres);
      const agents = liste(corps.p_agents).map((id) => CANDIDATS_DEMO.find((c) => c.id === id));
      const surPlace = Array.isArray(corps.p_sur_place) ? (corps.p_sur_place as { nom?: string; signature?: string }[]) : [];
      const membres = ids.map((id) => e?.membres.find((m) => m.id === id && !m.retire_le && m.code && !m.moi));
      if (membres.some((m) => !m) || agents.some((a) => !a)) return { ok: false, raison: 'destinataire' };
      if (!ids.length && !agents.length && !surPlace.length) return { ok: false, raison: 'donnees' };
      if (surPlace.some((x) => !String(x.nom ?? '').trim() || !String(x.signature ?? '').startsWith('data:image/png;base64,'))) return { ok: false, raison: 'donnees' };
      const date = e?.date ?? jourDemo(now, 0);
      const base = (nomA: string, membre: string | null) => {
        numeroCada += 1;
        return {
          id: `demo-cada-${numeroCada}`, numero: numeroCada, equipe_id: e?.id ?? null, membre_id: membre, date, heure: String(f.heure ?? '') || null,
          chantier: String(f.chantier ?? e?.chantier ?? ''), ligne_de: (f.ligne_de as string) || null, ligne_a: (f.ligne_a as string) || null,
          colonnes: (f.colonnes as unknown[]) ?? [], asp_nom: 'Agent démo', asp_signature: String(f.asp_signature ?? SIGNATURE_DEMO),
          annonceur_nom: nomA, annonceur_signature: null as string | null, signe_le: null as string | null, sur_place: false, cree_le: iso(now), creeA: now, delai: 0,
        };
      };
      const loin = [...membres.map((m) => ({ nom: m!.nom, membre: m!.id })), ...agents.map((a) => ({ nom: a!.nom, membre: null }))];
      const fiches = loin.map((d, k) => {
        const x = { ...base(d.nom, d.membre), delai: 5_000 + k * 4_000 };
        cadaEnvoyees.push(x);
        return { numero: x.numero, annonceur: x.annonceur_nom, sur_place: false };
      });
      for (const sp of surPlace) {
        const x = { ...base(String(sp.nom).trim(), null), annonceur_signature: String(sp.signature), signe_le: iso(now), sur_place: true };
        cadaEnvoyees.push(x);
        fiches.push({ numero: x.numero, annonceur: x.annonceur_nom, sur_place: true });
      }
      return { ok: true, fiches };
    }
    case 'asp_cada_mes_fiches': {
      // Les annonceurs fictifs signent quelques secondes après l'envoi.
      for (const x of cadaEnvoyees) if (!x.signe_le && now >= x.creeA + x.delai) Object.assign(x, { signe_le: iso(x.creeA + x.delai), annonceur_signature: SIGNATURE_DEMO });
      const envoyees = [...cadaEnvoyees].reverse().map(({ creeA: _c, delai: _d, ...x }) => x);
      return { ok: true, envoyees, recues: [cadaRecueDemo(now)] };
    }
    case 'asp_cada_signer': {
      const r = cadaRecueDemo(now);
      if (corps.p_id !== r.id) return { ok: false, raison: 'acces' };
      if (r.signe_le) return { ok: false, raison: 'deja' };
      Object.assign(r, { signe_le: iso(now), annonceur_signature: String(corps.p_signature ?? '') });
      return { ok: true, fiche: r };
    }
    default:
      return { ok: false, raison: 'donnees' };
  }
}

/** Pour les tests : l'état du faux serveur revient à zéro. */
export function remettreDemo() {
  confirmesDemo.clear();
  changementsEq.clear();
  cadaEnvoyees.length = 0;
  cadaRecue = null;
  numeroCada = 41227;
  appel = null;
  appels = 0;
  presenceMoi = null;
}
export const presenceDemo = () => presenceMoi;
