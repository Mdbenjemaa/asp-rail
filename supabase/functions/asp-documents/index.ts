/**
 * ASP Rail — documents des agents (sac à documents des chantiers, dossier personnel).
 *
 * Deux demandes, toujours avec le code d'accès de l'agent :
 * - « lien » : un lien de téléchargement de 10 minutes vers un document que ce code peut lire (un document d'un
 *   chantier en cours de son entreprise, ou de son propre dossier) ;
 * - « deposer » : l'agent met un document dans son dossier personnel (photo de sa carte d'habilitation, PDF de son
 *   autorisation d'accès aux emprises…), rangé dans l'espace privé de son entreprise ;
 * - « partager » : le responsable d'un chantier y dépose un document (ISF, accueil sécurité…) ou une photo, ou l'envoie dans le
 *   dossier d'un agent de son chantier (habilitation, accès aux emprises) ; « à signer » si l'agent doit le signer ;
 *   nouvelle version d'un document (l'ancien est retiré) ;
 * - « retirer » : le responsable retire un document de son chantier, ou qu'il a envoyé à un agent ; le fichier est effacé.
 * Les droits sont vérifiés en base (asp_svc_doc_lien, asp_svc_doc_depot, asp_svc_doc_partage, asp_svc_doc_retirer) ;
 * cette fonction seule tient la clé de service.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const MAX = 10 * 1024 * 1024;
const CATEGORIES = new Set(['habilitation', 'emprise', 'autre']);
const CATEGORIES_CHANTIER = new Set(['isf', 'csf', 'ppsps', 'pdp', 'acces', 'plan', 'photo', 'autre']);
const TYPES: Record<string, { ext: string; debut: number[] }> = {
  'application/pdf': { ext: 'pdf', debut: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  'image/jpeg': { ext: 'jpg', debut: [0xff, 0xd8, 0xff] },
  'image/png': { ext: 'png', debut: [0x89, 0x50, 0x4e, 0x47] },
};
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

function decoder(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, raison: 'methode' }, 405);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ ok: false, raison: 'donnees' }, 400);
  }
  const code = texte(b.code, 20);
  if (!code) return json({ ok: false, raison: 'donnees' }, 400);

  const url = Deno.env.get('SUPABASE_URL');
  const cle = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !cle) return json({ ok: false, raison: 'serveur' }, 500);
  const sb = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });

  if (b.action === 'lien') {
    const doc = texte(b.doc, 40);
    if (!UUID.test(doc)) return json({ ok: false, raison: 'donnees' }, 400);
    const { data, error } = await sb.rpc('asp_svc_doc_lien', { p_code: code, p_doc: doc });
    const v = data as { ok: boolean; raison?: string; chemin?: string; type?: string; nom_fichier?: string } | null;
    if (error || !v) return json({ ok: false, raison: 'serveur' }, 500);
    if (!v.ok || !v.chemin) return json({ ok: false, raison: v.raison ?? 'acces' });
    const s = await sb.storage.from('asp-documents').createSignedUrl(v.chemin, 600);
    if (s.error || !s.data?.signedUrl) return json({ ok: false, raison: 'fichier' });
    return json({ ok: true, url: s.data.signedUrl, type: v.type, nom_fichier: v.nom_fichier });
  }

  // Le fichier et sa description, communs à « deposer » et « partager ».
  type Fichier = { categorie: string; titre: string; reference: string | null; valide_au: string | null; type: string; nom: string; octets: Uint8Array };
  const lireFichier = (categories: Set<string>): { f?: Fichier; erreur?: Response } => {
    const categorie = texte(b.categorie, 20);
    const titre = texte(b.titre, 160);
    const reference = texte(b.reference, 80) || null;
    const valideAu = texte(b.valide_au, 10);
    const type = texte(b.type, 40);
    const t = TYPES[type];
    const nom = texte(b.nom_fichier, 120).replace(/[^A-Za-z0-9._-]/g, '-') || `document.${t?.ext ?? 'pdf'}`;
    if (!categories.has(categorie) || (categorie === 'photo' && type === 'application/pdf') || !titre || !t || (valideAu && !JOUR.test(valideAu))) return { erreur: json({ ok: false, raison: 'donnees' }, 400) };
    if (typeof b.fichier !== 'string' || b.fichier.length > Math.ceil((MAX * 4) / 3) + 8) return { erreur: json({ ok: false, raison: 'taille' }, 413) };
    const octets = decoder(b.fichier);
    if (!octets || octets.length < 100 || octets.length > MAX) return { erreur: json({ ok: false, raison: 'taille' }, 413) };
    if (!t.debut.every((x, i) => octets[i] === x)) return { erreur: json({ ok: false, raison: 'donnees' }, 400) };
    return { f: { categorie, titre, reference, valide_au: valideAu || null, type, nom, octets } };
  };

  // Range le fichier puis l'enregistre ; si l'enregistrement échoue, le fichier est effacé.
  const enregistrer = async (dossier: string, ligne: Record<string, unknown>, f: { type: string; nom: string; octets: Uint8Array }) => {
    const id = crypto.randomUUID();
    const chemin = `${dossier}/${id}-${f.nom}`;
    const up = await sb.storage.from('asp-documents').upload(chemin, f.octets, { contentType: f.type, upsert: false });
    if (up.error) return null;
    const ins = await sb.from('asp_documents').insert({ id, ...ligne, chemin, nom_fichier: f.nom, type: f.type, taille: f.octets.length });
    if (ins.error) {
      await sb.storage.from('asp-documents').remove([chemin]);
      return null;
    }
    return id;
  };

  if (b.action === 'deposer') {
    const { f, erreur } = lireFichier(CATEGORIES);
    if (!f) return erreur!;
    const { data, error } = await sb.rpc('asp_svc_doc_depot', { p_code: code });
    const v = data as { ok: boolean; raison?: string; entreprise_id?: string; code_id?: string; nom?: string } | null;
    if (error || !v) return json({ ok: false, raison: 'serveur' }, 500);
    if (!v.ok) return json({ ok: false, raison: v.raison ?? 'acces' });
    const id = await enregistrer(`${v.entreprise_id}/agents/${v.code_id}`, {
      entreprise_id: v.entreprise_id,
      code_id: v.code_id,
      categorie: f.categorie,
      titre: f.titre,
      reference: f.reference,
      valide_au: f.valide_au,
      ajoute_par: (v.nom ?? 'Agent').slice(0, 120),
      par_agent: true,
    }, f);
    return id ? json({ ok: true, id }) : json({ ok: false, raison: 'serveur' }, 500);
  }

  if (b.action === 'partager') {
    const chantier = texte(b.chantier, 40);
    const agent = texte(b.agent, 40) || null;
    const remplace = texte(b.remplace, 40) || null;
    if (!UUID.test(chantier) || (agent && !UUID.test(agent)) || (remplace && !UUID.test(remplace))) return json({ ok: false, raison: 'donnees' }, 400);
    const { f, erreur } = lireFichier(agent ? CATEGORIES : CATEGORIES_CHANTIER);
    if (!f) return erreur!;
    const { data, error } = await sb.rpc('asp_svc_doc_partage', { p_code: code, p_chantier: chantier, p_agent: agent, p_remplace: remplace });
    const v = data as { ok: boolean; raison?: string; entreprise_id?: string; code_id?: string; nom?: string; categorie?: string | null } | null;
    if (error || !v) return json({ ok: false, raison: 'serveur' }, 500);
    if (!v.ok) return json({ ok: false, raison: v.raison ?? 'acces' });
    const id = await enregistrer(agent ? `${v.entreprise_id}/agents/${agent}` : `${v.entreprise_id}/chantiers/${chantier}`, {
      entreprise_id: v.entreprise_id,
      chantier_id: agent ? null : chantier,
      code_id: agent,
      // Une nouvelle version garde la sorte de l'ancien document.
      categorie: v.categorie ?? f.categorie,
      titre: f.titre,
      reference: f.reference,
      valide_au: f.valide_au,
      remplace_id: remplace,
      a_signer: b.a_signer === true && (v.categorie ?? f.categorie) !== 'photo',
      ajoute_par: (v.nom ?? 'Responsable').slice(0, 120),
      par_agent: false,
      par_code: v.code_id,
    }, f);
    if (!id) return json({ ok: false, raison: 'serveur' }, 500);
    if (remplace) await sb.from('asp_documents').update({ retire_le: new Date().toISOString() }).eq('id', remplace).is('retire_le', null);
    return json({ ok: true, id });
  }

  if (b.action === 'retirer') {
    const doc = texte(b.doc, 40);
    if (!UUID.test(doc)) return json({ ok: false, raison: 'donnees' }, 400);
    const { data, error } = await sb.rpc('asp_svc_doc_retirer', { p_code: code, p_doc: doc });
    const v = data as { ok: boolean; raison?: string; chemin?: string } | null;
    if (error || !v) return json({ ok: false, raison: 'serveur' }, 500);
    if (!v.ok || !v.chemin) return json({ ok: false, raison: v.raison ?? 'document' });
    await sb.storage.from('asp-documents').remove([v.chemin]);
    return json({ ok: true });
  }

  return json({ ok: false, raison: 'donnees' }, 400);
});
