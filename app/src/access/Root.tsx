/**
 * Entrée de l'appli : code d'accès, espace administrateur, ou l'appli elle-même.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import App from '../App';
import { proprietaireDe } from './proprietaire';
import { changerDossierAgent } from '../documents/stock';
import { PREVIEW } from '../lib/env';
import { definirChef } from '../partage/session';
import { installerDemo } from '../demo/demo';
import { Confidentialite } from '../legal/Confidentialite';
import { SaasLoginHero } from '../saas/ui';
import { oublierEntreprise, retenirEntreprise } from './entreprise';
import { checkCode, clearAccess, cleanCode, codeFromHash, decide, dureeTexte, formatCode, isAdminRoute, loadAccess, saveAccess, type StoredAccess, type Verification } from './gate';

// L'espace administrateur (et la bibliothèque Supabase) ne se charge que quand on l'ouvre.
const AdminScreen = lazy(() => import('../admin/AdminScreen'));
const Organisation = lazy(() => import('../organisation/Organisation'));
const isOrganisation = () => location.hash === '#gestion' || (!/^#admin(?:$|[&?/])/.test(location.hash) && new URLSearchParams(location.search).get('gestion') === '1');

type Raison = 'premier' | 'coupe' | 'expire' | 'fin';

/** Une minute : délai maximal pour qu'un code coupé ferme l'appli (s'il y a du réseau). */
const VERIF_MS = 60_000;

/** Le code gardé, mis à jour après une vérification réussie. */
const apresVerif = (stored: StoredAccess, r: Verification): StoredAccess => ({
  ...stored,
  proprietaire: r.proprietaire,
  nom: r.nom ?? stored.nom,
  verifie: Date.now(),
  horsLigneH: r.horsLigneH ?? stored.horsLigneH,
  fin: r.fin === undefined ? (stored.fin ?? null) : r.fin,
  chef: r.chef ?? stored.chef,
  demo: r.demo ?? stored.demo,
});

export function Root() {
  const [gestion, setGestion] = useState(() => !PREVIEW && isOrganisation());
  const [admin, setAdmin] = useState(() => !PREVIEW && isAdminRoute(location.hash, location.search));
  const [open, setOpen] = useState(() => PREVIEW || (!codeFromHash(location.hash) && decide(loadAccess(), Date.now()).open));
  const [raison, setRaison] = useState<Raison>(() => decide(loadAccess(), Date.now()).raison ?? 'premier');
  const [linkCode, setLinkCode] = useState(() => codeFromHash(location.hash));

  useEffect(() => {
    let pro=!PREVIEW&&(isOrganisation()||isAdminRoute(location.hash,location.search));
    const onHash=()=>{
      const g=!PREVIEW&&isOrganisation(),a=!PREVIEW&&isAdminRoute(location.hash,location.search);
      if(pro&&!g&&!a)void import('../admin/client').then(m=>m.fermerSessionSaas()).catch(()=>undefined);
      pro=g||a;setGestion(g);setAdmin(a);
    };
    const autreOnglet = (e: StorageEvent) => {
      if (e.key !== 'asp-acces' && e.key !== null) return;
      try {
        const avant = JSON.parse(e.oldValue ?? 'null');
        const apres = loadAccess();
        if (avant?.code !== apres?.code || proprietaireDe(avant) !== proprietaireDe(apres)) {try{sessionStorage.removeItem('asp-saas-auth');}catch{/* stockage indisponible */}location.reload();}
      } catch {
        location.reload();
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('storage', autreOnglet);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('storage', autreOnglet);
    };
  }, []);

  // Appli ouverte : le code est revérifié tout de suite, puis chaque minute et à chaque retour sur l'appli.
  // Coupé, supprimé ou arrivé à sa fin : l'appli se ferme. Sans réseau : elle reste ouverte le temps permis au code.
  useEffect(() => {
    if (PREVIEW || !open || admin || gestion) return;
    let cancel = false;
    let enCours = false;
    const fermer = (r: Raison) => {
      if (cancel) return;
      if (r === 'coupe') {
        clearAccess();
        oublierEntreprise();
      }
      setRaison(r);
      setOpen(false);
    };
    const verifier = () => {
      const stored = loadAccess();
      if (!stored) return fermer('coupe');
      const d = decide(stored, Date.now());
      if (!d.open) return fermer(d.raison ?? 'expire');
      if (enCours || !navigator.onLine || document.visibilityState === 'hidden') return;
      enCours = true;
      checkCode(stored.code)
        .then(
          (r) => {
            const courant = loadAccess();
            if (cancel || courant?.code !== stored.code || courant.proprietaire !== stored.proprietaire) return;
            if (r.ok) {
              const nouveau = apresVerif(stored, r);
              if (stored.proprietaire && stored.proprietaire !== nouveau.proprietaire) return fermer('coupe');
              saveAccess(nouveau);
              if (proprietaireDe(stored) !== proprietaireDe(nouveau)) changerDossierAgent();
              retenirEntreprise(stored.code, r.entreprise);
              if (typeof r.chef === 'boolean' || r.demo) definirChef(!!(r.chef || r.demo));
            }
            else fermer(r.raison === 'fin' ? 'fin' : 'coupe');
          },
          () => undefined, // pas de réseau, serveur lent : on garde l'accès le temps permis
        )
        .finally(() => {
          enCours = false;
        });
    };
    verifier();
    const t = setInterval(verifier, VERIF_MS);
    const auRetour = () => {
      if (document.visibilityState === 'visible') verifier();
    };
    document.addEventListener('visibilitychange', auRetour);
    window.addEventListener('online', verifier);
    return () => {
      cancel = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', auRetour);
      window.removeEventListener('online', verifier);
    };
  }, [open, admin, gestion]);

  if (gestion) {
    return <Suspense fallback={<main className="gate">Chargement…</main>}><Organisation onExit={() => { history.replaceState(null, '', location.pathname); setGestion(false); setAdmin(false); }}/></Suspense>;
  }
  if (admin) {
    return (
      <Suspense fallback={<main className="gate">Chargement…</main>}>
        <AdminScreen
          onExit={() => {
            history.replaceState(null, '', `${location.pathname}`);
            setAdmin(false);
          }}
        />
      </Suspense>
    );
  }
  if (open) return <App />;
  return (
    <CodeScreen
      raison={raison}
      initialCode={linkCode ?? loadAccess()?.code ?? ''}
      autoSubmit={!!linkCode || raison === 'expire'}
      onOk={(code, r) => {
        saveAccess(apresVerif({ code, nom: '', verifie: Date.now() }, r));
        changerDossierAgent();
        retenirEntreprise(code, r.entreprise);
        // Code démo : chantier, missions et équipe fictifs, déjà sur un chantier partagé (faux serveur).
        if (r.demo) {
          definirChef(true);
          void installerDemo();
        }
        if (linkCode) history.replaceState(null, '', location.pathname);
        setLinkCode(null);
        setOpen(true);
      }}
    />
  );
}

function message(r: Raison): string {
  if (r === 'premier') return 'Accès réservé. Entre le code que tu as reçu.';
  if (r === 'coupe') return 'Ton code n’est plus actif. Demande un nouveau code à l’administrateur.';
  if (r === 'fin') return 'Ton code est arrivé à sa fin. Demande un nouveau code à l’administrateur.';
  const h = loadAccess()?.horsLigneH;
  return h === 0
    ? 'Ce code demande du réseau : connecte-toi pour continuer.'
    : `Ton code n’a pas été vérifié depuis ${dureeTexte(h ?? 720)} : il faut du réseau pour le revérifier.`;
}

function CodeScreen(p: { raison: Raison; initialCode: string; autoSubmit: boolean; onOk: (code: string, r: Verification) => void }) {
  const [value, setValue] = useState(formatCode(p.initialCode));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confidentialite, setConfidentialite] = useState(false);
  const tried = useRef(false);
  const nbSignes = cleanCode(value).length;

  const submit = async (raw: string) => {
    if (busy) return;
    const code = cleanCode(raw);
    if (code.length !== 8) {
      setError('Le code a 8 signes, par exemple ABCD-EF23.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await checkCode(code);
      if (r.ok) p.onOk(code, r);
      else
        setError(
          r.raison === 'fin'
            ? 'Ce code est arrivé à sa fin. Demande un nouveau code.'
            : r.raison === 'coupe'
              ? 'Ce code a été coupé. Demande un nouveau code.'
              : 'Code inconnu ou coupé. Vérifie-le, ou demande un nouveau code.',
        );
    } catch {
      setError(
        navigator.onLine
          ? 'Le serveur ne répond pas. Réessaie dans un instant.'
          : 'Pas de réseau. Il faut une connexion pour vérifier le code ; ensuite, l’appli marche hors ligne.',
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!p.autoSubmit || tried.current || !p.initialCode) return;
    tried.current = true;
    void submit(p.initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="gate saas-entry">
      <SaasLoginHero mode="terrain"/>
      <div className="saas-entry-main"><div className="gate-card">
        <img className="gate-logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={72} height={72} />
        <h1>ASP Rail</h1>
        <p className={`gate-sub ${p.raison !== 'premier' ? 'warn-text' : ''}`}>{message(p.raison)}</p>
        <form
          className="gate-form"
          aria-busy={busy}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(value);
          }}
        >
          <label className="gate-label" htmlFor="gate-code">
            Code d’accès
          </label>
          <input
            id="gate-code"
            className="gate-input"
            value={value}
            onChange={(e) => { setValue(formatCode(e.target.value)); setError(null); }}
            disabled={busy}
            placeholder="ABCD-EF23"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={9}
            aria-invalid={!!error}
            aria-describedby={error ? 'gate-indice gate-msg' : 'gate-indice'}
          />
          <p id="gate-indice" className="gate-indice"><span>8 lettres ou chiffres</span><strong aria-live="polite">{nbSignes}/8</strong></p>
          <button className="btn primary gate-btn" disabled={busy}>
            {busy ? 'Vérification…' : 'Entrer'}
          </button>
        </form>
        {busy && <p className="gate-progress" role="status">Vérification du code en cours…</p>}
        {error && (
          <p id="gate-msg" className="gate-error" role="alert">
            {error}
          </p>
        )}
        <p className="gate-help">Pas de code ? Demande-le à la personne qui t’a parlé de l’appli.</p>
      </div>
      <div className="gate-liens">
        <button type="button" className="gate-admin link-btn" onClick={() => setConfidentialite(true)}>
          Confidentialité
        </button>
        <a className="gate-admin" href="#gestion">Espace professionnel / VD</a>
        <a className="gate-admin" href="#admin">
          Espace administrateur
        </a>
      </div>
      </div>
      {confidentialite && <Confidentialite onClose={() => setConfidentialite(false)} />}
    </main>
  );
}
