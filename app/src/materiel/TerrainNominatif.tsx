import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Attribution } from '../organisation/modele';
import type { MetiersData } from '../organisation/metiers-modele';
import {
  avecVerrouTerrain,
  commandeTerrain,
  garderFileTerrain,
  lireFileTerrain,
  rejouerTerrain,
  reponseTerrainValide,
  retirerCommandeTerrain,
  cleTerrain,
  type CommandeTerrain,
} from './terrain-sync';
type Asset = {
  id: string;
  agence_id: string;
  code: string;
  nom: string;
  genre: string;
  provenance: string;
  chantier: string;
  lieu: string;
  etat: string;
  detenteur: string | null;
  revision: number;
  controle: string | null;
  echeance: string | null;
  retour_agent: string | null;
  retour_proprietaire?: string | null;
};
type Remise = {
  id: string;
  materiel_id: string;
  code: string;
  nom: string;
  type: string;
  agent_id: string;
  statut: string;
  cree_par: string;
  decision_par: string | null;
  cree_le: string;
  decision_le: string | null;
  chantier: string;
  lieu: string;
  constat: string;
  note: string;
};
type Anomalie = {
  id: string;
  materiel_id: string;
  code: string;
  constat: string;
  statut: string;
  traitement: string | null;
};
type View = {
  materiels: Asset[];
  remises: Remise[];
  anomalies: Anomalie[];
  journal: { id: number; materiel_id: string; evenement: string; instant: string; note: string }[];
};
type Editor = { action: string; asset?: Asset; remise?: Remise; anomalie?: Anomalie };
const actionLabels: Record<string, string> = {
  creer: 'Ajouter un matériel',
  remise: 'Confier le matériel',
  restitution: 'Restituer le matériel',
  transfert: 'Transférer le matériel',
  controle: 'Contrôle documenté',
  reception: 'Réception du matériel',
  retour_proprietaire: 'Retour au propriétaire',
  archiver: 'Archiver la fiche',
  reintegrer: 'Réintégration administrative',
  signaler: 'Signaler une anomalie',
  cloturer_anomalie: 'Clôturer le dossier',
  confirmer: 'Confirmer la demande',
  refuser: 'Refuser la demande',
  annuler: 'Annuler la demande',
};
const provenanceLabels: Record<string, string> = {
  propriete: 'Propriété',
  location: 'Location',
  pret: 'Prêt',
};
const states: Record<string, string> = {
  stock: 'En stock',
  attribue: 'Attribué',
  anomalie: 'Anomalie signalée',
  rendu: 'Rendu au propriétaire',
  archive: 'Archivé',
  attente: 'En attente',
  confirmee: 'Confirmée',
  refusee: 'Refusée',
  annulee: 'Annulée',
};
export function TerrainNominatif({
  data,
  roles,
  uid,
  client,
}: {
  data: MetiersData;
  roles: Attribution[];
  uid: string;
  client: SupabaseClient;
}) {
  const e = data.entreprise_id,
    allowed = roles.filter((r) => r.actif && r.entreprise_id === e),
    manage = allowed.filter((r) => r.role === 'exploitation'),
    agent = allowed.some((r) => r.role === 'agent');
  const enabled = Boolean(data.modules.materiel) && (manage.length > 0 || agent);
  const [view, setView] = useState<View | null>(null),
    [msg, setMsg] = useState(''),
    [edit, setEdit] = useState<Editor | null>(null),
    [search, setSearch] = useState(''),
    [site, setSite] = useState(''),
    [file, setFile] = useState<CommandeTerrain[]>([]),
    [busy, setBusy] = useState(false),
    [conflit, setConflit] = useState(false),
    running = useRef(false),
    scope = useRef(''),
    readSequence = useRef(0);
  const current = useCallback(() => scope.current === uid + '|' + e, [uid, e]);
  const invalidateReads = useCallback(() => {
    readSequence.current++;
  }, []);
  const lire = useCallback(async () => {
    if (!current()) return;
    const sequence = ++readSequence.current;
    try {
      const { data: v, error } = await client.rpc('asp_org_materiel_terrain', {
        entreprise: e,
        acteur_attendu: uid,
      });
      if (!current() || sequence !== readSequence.current) return;
      if (error) {
        setView(null);
        setMsg('Registre nominatif indisponible : ' + error.message);
        return;
      }
      if (
        !v ||
        !Array.isArray(v.materiels) ||
        !Array.isArray(v.remises) ||
        !Array.isArray(v.anomalies) ||
        !Array.isArray(v.journal)
      ) {
        setView(null);
        setMsg('Registre nominatif non disponible sur cette base.');
        return;
      }
      setView(v as View);
    } catch {
      if (current() && sequence === readSequence.current)
        setMsg('Connexion indisponible. Les demandes locales sont conservées.');
    }
  }, [client, e, uid, current]);
  const replay = useCallback(
    async (q?: CommandeTerrain[]) => {
      if (running.current || !current()) return;
      running.current = true;
      setBusy(true);
      try {
        const original = q ?? lireFileTerrain(localStorage, uid, e);
        const rest = await rejouerTerrain(
          original,
          uid,
          e,
          async (c) => {
            if (!current()) return { ok: false, erreur: 'Profil changé', conflit: true };
            const { data: s } = await client.auth.getSession();
            if (s.session?.user.id !== uid)
              return { ok: false, erreur: 'Reconnecte le compte d’origine', conflit: true };
            const { data: confirmation, error } = await client.rpc('asp_org_materiel_terrain_action', {
              action: c.action,
              p: c.p,
            });
            return error
              ? {
                  ok: false,
                  erreur: error.message,
                  conflit: ['40001', '42501', '22023', '23505', '23514', '23502'].includes(error.code),
                }
              : reponseTerrainValide(confirmation)
                ? { ok: true }
                : { ok: false, erreur: 'Réponse serveur incomplète. Commande conservée.', conflit: true };
          },
          async (_remaining, c) => {
            const actual = await avecVerrouTerrain(uid, e, () =>
              retirerCommandeTerrain(localStorage, uid, e, c),
            );
            if (current()) setFile(actual);
          },
        );
        if (current()) {
          setFile(lireFileTerrain(localStorage, uid, e));
          setConflit(rest.conflit);
          setMsg(rest.erreur || 'Demandes confirmées par le serveur.');
          await lire();
        }
      } catch (err) {
        if (current()) setMsg(err instanceof Error ? err.message : 'File locale indisponible.');
      } finally {
        running.current = false;
        if (current()) setBusy(false);
      }
    },
    [client, uid, e, current, lire],
  );
  useEffect(() => {
    if (!enabled) return;
    scope.current = uid + '|' + e;
    void Promise.resolve().then(() => {
      if (!current()) return;
      try {
        const q = lireFileTerrain(localStorage, uid, e);
        setFile(q);
        if (q.length && navigator.onLine) void replay(q);
        else void lire();
      } catch {
        setMsg('File locale non accessible.');
      }
    });
    const online = () => {
      void replay();
    };
    const changed = (event: StorageEvent) => {
      if (event.key !== cleTerrain(uid, e) || !current()) return;
      try {
        setFile(lireFileTerrain(localStorage, uid, e));
        setMsg('File locale modifiée depuis un autre onglet. Actualise le parc.');
        void lire();
      } catch {
        setMsg('File locale non accessible.');
      }
    };
    window.addEventListener('online', online);
    window.addEventListener('storage', changed);
    return () => {
      scope.current = '';
      invalidateReads();
      window.removeEventListener('online', online);
      window.removeEventListener('storage', changed);
    };
  }, [uid, e, current, replay, lire, enabled, invalidateReads]);
  if (!enabled) return null;
  const canManage = (x: Asset) => manage.some((r) => r.agence_id === x.agence_id);
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!edit || busy || file.length) return;
    const p = Object.fromEntries(new FormData(ev.currentTarget));
    const x = edit.asset;
    if (x) {
      Object.assign(p, { id: x.id, revision: x.revision });
    }
    if (edit.remise) Object.assign(p, { remise_id: edit.remise.id });
    if (edit.anomalie) Object.assign(p, { anomalie_id: edit.anomalie.id });
    const c = commandeTerrain(uid, e, edit.action, p);
    try {
      await avecVerrouTerrain(uid, e, () => {
        const q = lireFileTerrain(localStorage, uid, e);
        if (q.length) throw Error('Une commande locale attend déjà la confirmation.');
        garderFileTerrain(localStorage, uid, e, [c]);
      });
      if (!current()) return;
      setFile([c]);
      setEdit(null);
      setConflit(false);
      setMsg('Demande enregistrée sur cet appareil, non confirmée.');
      if (navigator.onLine) await replay([c]);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Impossible de conserver la demande');
    }
  }
  const rows =
    view?.materiels.filter(
      (x) =>
        (!site || x.chantier === site) &&
        [x.code, x.nom, x.genre, x.lieu].join(' ').toLowerCase().includes(search.toLowerCase()),
    ) ?? [];
  const date = (v: string | null | undefined) => v ?? '—';
  const actionBtn = (label: string, action: string, x: Asset, r?: Remise, z?: Anomalie) => (
    <button
      className="btn"
      disabled={busy || file.length > 0}
      onClick={() => setEdit({ action, asset: x, remise: r, anomalie: z })}
    >
      {label}
    </button>
  );
  return (
    <section className="org-card">
      <div className="saas-panel-title">
        <h2>Parc matériel nominatif</h2>
        <button className="btn" disabled={busy} onClick={() => void lire()}>
          Actualiser le parc
        </button>
      </div>
      <p className="org-msg">
        Traçabilité administrative uniquement. Les dates proviennent des justificatifs ; aucun avis
        d’aptitude. Les mouvements ne sont confirmés qu’après retour du serveur.
      </p>
      {msg && <p role="status">{msg}</p>}
      {file.length > 0 && (
        <div className="org-msg">
          <strong>{file.length} commande(s) non confirmée(s)</strong>
          <button className="btn" disabled={busy} onClick={() => void replay()}>
            Réessayer
          </button>
          {conflit && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    'Abandonner la commande locale non confirmée ? Vérifie d’abord le parc actualisé.',
                  )
                ) {
                  void avecVerrouTerrain(uid, e, () =>
                    file.reduce((_next, c) => retirerCommandeTerrain(localStorage, uid, e, c), file),
                  )
                    .then((next) => {
                      if (current()) {
                        setFile(next);
                        setConflit(false);
                        void lire();
                      }
                    })
                    .catch((err) => {
                      if (current()) setMsg(err instanceof Error ? err.message : 'File locale indisponible.');
                    });
                }
              }}
            >
              Abandonner après vérification
            </button>
          )}
        </div>
      )}
      {manage.length > 0 && (
        <button
          className="btn primary"
          disabled={busy || !!file.length}
          onClick={() => setEdit({ action: 'creer' })}
        >
          Ajouter un matériel
        </button>
      )}
      {edit && (
        <form className="org-grid" onSubmit={(ev) => void submit(ev)}>
          <h3>{actionLabels[edit.action] ?? 'Demande de matériel'}</h3>
          {edit.action === 'creer' && (
            <>
              <label>
                Agence
                <select required name="agence_id">
                  {manage.map((r) => (
                    <option key={r.id} value={r.agence_id}>
                      {r.agence_id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Code
                <input name="code" required maxLength={40} />
              </label>
              <label>
                Nom
                <input name="nom" required maxLength={120} />
              </label>
              <label>
                Type
                <input name="genre" required maxLength={80} />
              </label>
              <label>
                Provenance
                <select name="provenance">
                  <option value="propriete">Propriété</option>
                  <option value="location">Location</option>
                  <option value="pret">Prêt</option>
                </select>
              </label>
              <label>
                Propriétaire (location/prêt)
                <input name="proprietaire" maxLength={120} />
              </label>
              <label>
                Groupe
                <input name="groupe" maxLength={120} />
              </label>
              <label>
                Retour au propriétaire
                <input type="date" name="retour_proprietaire" />
              </label>
            </>
          )}
          {['creer', 'remise', 'restitution', 'transfert', 'reception'].includes(edit.action) && (
            <>
              <label>
                Chantier
                <input name="chantier" required maxLength={160} defaultValue={edit.asset?.chantier} />
              </label>
              <label>
                Emplacement
                <input name="lieu" required maxLength={160} defaultValue={edit.asset?.lieu} />
              </label>
            </>
          )}
          {edit.action === 'remise' && (
            <>
              <label>
                Agent
                <select name="membre_id" required>
                  <option value="">Choisir</option>
                  {data.agents
                    .filter((a) => a.agence_id === edit.asset?.agence_id && a.user_id !== uid)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nom}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Retour prévu
                <input type="date" name="retour" />
              </label>
            </>
          )}
          {['remise', 'restitution'].includes(edit.action) && (
            <label>
              État constaté
              <select name="constat">
                <option value="non_controle">Non contrôlé</option>
                <option value="normal_declare">Normal déclaré</option>
                <option value="ecart">Écart déclaré</option>
              </select>
            </label>
          )}
          {['controle', 'creer'].includes(edit.action) && (
            <>
              <label>
                Dernier contrôle
                <input type="date" name="controle" required={edit.action === 'controle'} />
              </label>
              <label>
                Échéance documentée
                <input type="date" name="echeance" />
              </label>
              <label>
                Source
                <input name="source_date" required={edit.action === 'controle'} maxLength={160} />
              </label>
            </>
          )}
          <label>
            Référence / motif
            <textarea name="note" maxLength={600} required={!['creer', 'confirmer'].includes(edit.action)} />
          </label>
          <button className="btn primary" disabled={busy || !!file.length}>
            Enregistrer
          </button>
          <button type="button" className="btn" onClick={() => setEdit(null)}>
            Annuler
          </button>
        </form>
      )}
      <div className="org-filters">
        <label>
          Rechercher
          <input value={search} onChange={(ev) => setSearch(ev.target.value)} />
        </label>
        <label>
          Chantier
          <select value={site} onChange={(ev) => setSite(ev.target.value)}>
            <option value="">Tous</option>
            {[...new Set(view?.materiels.map((x) => x.chantier))].sort().map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="org-vd-cards">
        {rows.map((x) => (
          <article className="org-vd" key={x.id}>
            <strong>
              {x.code} · {x.nom}
            </strong>
            <p>
              {x.chantier} · {x.lieu} · {states[x.etat] ?? x.etat}
            </p>
            <p>
              Échéance : {date(x.echeance)} · Retour agent : {date(x.retour_agent)}
            </p>
            <p>Provenance : {provenanceLabels[x.provenance] ?? x.provenance}</p>
            {canManage(x) && x.etat === 'stock' && (
              <>
                {actionBtn('Attribuer', 'remise', x)}
                {actionBtn('Transférer', 'transfert', x)}
                {x.provenance !== 'propriete' && actionBtn('Retour propriétaire', 'retour_proprietaire', x)}
              </>
            )}
            {canManage(x) && x.etat === 'rendu' && actionBtn('Réception', 'reception', x)}
            {canManage(x) &&
              x.etat === 'anomalie' &&
              !x.detenteur &&
              actionBtn('Réintégration administrative', 'reintegrer', x)}
            {canManage(x) && x.etat !== 'archive' && actionBtn('Contrôle documenté', 'controle', x)}
            {canManage(x) && ['stock', 'rendu'].includes(x.etat) && actionBtn('Archiver', 'archiver', x)}
            {x.detenteur === uid && agent && actionBtn('Restituer', 'restitution', x)}
            {!['archive', 'rendu'].includes(x.etat) &&
              (canManage(x) || x.detenteur === uid) &&
              actionBtn('Signaler', 'signaler', x)}
          </article>
        ))}
      </div>
      <h3>Remises et restitutions</h3>
      {view?.remises.map((r) => {
        const x = view.materiels.find((x) => x.id === r.materiel_id);
        return (
          <article className="org-vd" key={r.id}>
            <strong>
              {r.code} · {r.type} · {states[r.statut]}
            </strong>
            <p>
              {r.chantier} · {r.lieu} · {r.note}
            </p>
            <p>
              Référence {r.id} · {r.cree_le.slice(0, 16)}{' '}
              {r.decision_le ? '· décision ' + r.decision_le.slice(0, 16) : ''}
            </p>
            {r.statut === 'attente' &&
              x &&
              (r.cree_par === uid ? (
                actionBtn('Annuler', 'annuler', x, r)
              ) : (r.type === 'remise' ? r.agent_id === uid : canManage(x)) ? (
                <>
                  {actionBtn('Confirmer', 'confirmer', x, r)}
                  {actionBtn('Refuser', 'refuser', x, r)}
                </>
              ) : null)}
          </article>
        );
      })}
      <h3>Anomalies</h3>
      {view?.anomalies.map((z) => {
        const x = view.materiels.find((x) => x.id === z.materiel_id);
        return (
          <article className="org-vd" key={z.id}>
            <strong>
              {z.code} · {z.statut}
            </strong>
            <p>{z.constat}</p>
            {z.traitement && <p>{z.traitement}</p>}
            {x &&
              canManage(x) &&
              z.statut === 'ouverte' &&
              actionBtn('Clôturer le dossier', 'cloturer_anomalie', x, undefined, z)}
          </article>
        );
      })}
      {manage.length > 0 && (
        <>
          <h3>Journal des mouvements</h3>
          {view?.journal.slice(0, 50).map((j) => (
            <p key={j.id}>
              {j.instant.slice(0, 16)} · {j.evenement} ·{' '}
              {view.materiels.find((x) => x.id === j.materiel_id)?.code ?? 'Fiche archivée'} · {j.note}
            </p>
          ))}
        </>
      )}
    </section>
  );
}
