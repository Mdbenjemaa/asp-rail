/**
 * Espace administrateur d'ASP Rail : connexion par e-mail et mot de passe (compte Supabase), mot de passe oublié,
 * invitation d'un administrateur d'entreprise ; une fois connecté, l'écran d'administration (AdminApp) : le tableau
 * du jour, les agents (codes d'accès, chef d'équipe), les chantiers partagés (présences), les archives,
 * l'entreprise. L'administrateur d'ASP Rail voit toutes les entreprises ; celui d'une entreprise ne voit que la sienne.
 */
import { useEffect, useState } from 'react';
import { savePref } from '../lib/me';
import { AdminApp, CHOIX } from './AdminApp';
import { invitationDuHash, jetonDuLien, lireRole, sb, fermerSessionSaas, type Role } from './client';
import { Invitation } from './Invitation';
import { SaasLoginHero } from '../saas/ui';

type Etat =
  | { k: 'chargement' }
  | { k: 'connexion' }
  | { k: 'nouveau-mdp' }
  | { k: 'invitation'; jeton: string }
  | { k: 'pas-admin'; email: string }
  | { k: 'admin'; role: Role };

/** Ce que gère le compte connecté (null : pas administrateur). */
async function monRole(email: string): Promise<Role | null> {
  const { data, error } = await sb().rpc('asp_mon_role');
  if (error) throw error;
  const r = lireRole(data);
  if (!r || (!r.super && !r.entreprises.length)) return null;
  return { ...r, email: r.email || email };
}

/** Session en cours sur ce téléphone : administrateur, autre compte, ou pas connecté. */
async function etatSession(): Promise<Etat> {
  const s = sb();
  const { data } = await s.auth.getSession();
  const email = data.session?.user.email;
  if (!email) return { k: 'connexion' };
  try {
    const role = await monRole(email);
    return role ? { k: 'admin', role } : { k: 'pas-admin', email };
  } catch {
    return { k: 'connexion' };
  }
}

export default function AdminScreen({ onExit }: { onExit: () => void }) {
  // Retour du lien « mot de passe oublié » (…#access_token=…&type=recovery) : lu avant que Supabase nettoie l'adresse.
  const [recovery] = useState(() => /type=recovery/.test(location.hash));
  // Lien d'invitation d'un administrateur d'entreprise (…#admin&invitation=…).
  const [invitation] = useState(() => invitationDuHash(location.hash));
  const [etat, setEtat] = useState<Etat>(recovery ? { k: 'nouveau-mdp' } : invitation ? { k: 'invitation', jeton: invitation } : { k: 'chargement' });
  const [msg, setMsg] = useState<string | null>(null);

  const verifier = () =>
    etatSession().then(setEtat, () => {
      setEtat({ k: 'connexion' });
      setMsg('Le serveur ne répond pas. Vérifie le réseau.');
    });

  useEffect(() => {
    const s = sb();
    const { data: sub } = s.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setEtat({ k: 'nouveau-mdp' });
    });
    if (!recovery && !invitation)
      etatSession().then(setEtat, () => {
        setEtat({ k: 'connexion' });
        setMsg('Le serveur ne répond pas. Vérifie le réseau.');
      });
    return () => sub.subscription.unsubscribe();
  }, [recovery, invitation]);

  const deconnexion = async () => {
    await fermerSessionSaas();
    setEtat({ k: 'connexion' });
  };

  if (etat.k === 'admin')
    return (
      <AdminApp
        role={etat.role}
        msg={msg}
        setMsg={setMsg}
        onExit={()=>{void fermerSessionSaas().finally(onExit);}}
        onLogout={() => void deconnexion()}
        onRole={async (choisir) => {
          if (choisir !== undefined) savePref(CHOIX, choisir);
          try {
            const r = await monRole(etat.role.email);
            setEtat(r ? { k: 'admin', role: r } : { k: 'pas-admin', email: etat.role.email });
          } catch {
            setMsg('Le serveur ne répond pas. Vérifie le réseau.');
          }
        }}
      />
    );

  return (
    <main className="gate admin saas-login">
      <SaasLoginHero mode="admin"/>
      <div className="gate-card admin-card">
        <div className="admin-head">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={44} height={44} />
          <div>
            <h1>Administration</h1>
            <small>ASP Rail</small>
          </div>
        </div>
        {msg && (
          <p className="admin-msg" role="status" onClick={() => setMsg(null)}>
            {msg}
          </p>
        )}
        {etat.k === 'chargement' && <p className="muted">Chargement…</p>}
        {etat.k === 'connexion' && (
          <Connexion
            onOk={(email, role) => setEtat(role ? { k: 'admin', role } : { k: 'pas-admin', email })}
            onRecovery={() => setEtat({ k: 'nouveau-mdp' })}
            onMsg={setMsg}
          />
        )}
        {etat.k === 'nouveau-mdp' && (
          <NouveauMdp
            onDone={() => {
              setEtat({ k: 'chargement' });
              void verifier();
            }}
            onMsg={setMsg}
          />
        )}
        {etat.k === 'invitation' && (
          <Invitation
            jeton={etat.jeton}
            onMsg={setMsg}
            onFini={() => {
              history.replaceState(null, '', `${location.pathname}#admin`);
              setEtat({ k: 'chargement' });
              void verifier();
            }}
            onAbandon={() => {
              history.replaceState(null, '', `${location.pathname}#admin`);
              setEtat({ k: 'chargement' });
              void verifier();
            }}
          />
        )}
        {etat.k === 'pas-admin' && (
          <>
            <p className="error">Le compte {etat.email} n’administre aucune entreprise sur ASP Rail.</p>
            <button className="btn wide" onClick={() => void deconnexion()}>
              Changer de compte
            </button>
          </>
        )}
        <button className="link-btn admin-exit" onClick={onExit}>
          ← Revenir à l’appli
        </button>
      </div>
    </main>
  );
}

function Connexion({ onOk, onRecovery, onMsg }: { onOk: (email: string, role: Role | null) => void; onRecovery: () => void; onMsg: (m: string) => void }) {
  const [email, setEmail] = useState('');
  const [mdp, setMdp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lien, setLien] = useState<string | null>(null);
  const valider = async () => {
    const token_hash = jetonDuLien(lien ?? '');
    if (!token_hash) return setErr('Lien non reconnu : copie le lien du bouton dans le mail (appui long › Copier le lien).');
    setBusy(true);
    setErr(null);
    const { error } = await sb().auth.verifyOtp({ token_hash, type: 'recovery' });
    setBusy(false);
    if (error) return setErr('Lien expiré ou déjà utilisé : redemande « Mot de passe oublié ».');
    onRecovery();
  };
  const connecter = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { error } = await sb().auth.signInWithPassword({ email: email.trim().toLowerCase(), password: mdp });
      if (error) {
        setErr(/confirm/i.test(error.message) ? 'Adresse pas encore confirmée : ouvre le lien reçu par e-mail.' : 'E-mail ou mot de passe incorrect.');
        return;
      }
      const m = email.trim().toLowerCase();
      onOk(m, await monRole(m));
    } catch {
      setErr('Le serveur ne répond pas. Vérifie le réseau.');
    } finally {
      setBusy(false);
    }
  };
  const oubli = async () => {
    if (!email.trim()) return setErr('Écris ton e-mail, puis touche « Mot de passe oublié ».');
    const redirectTo = `${location.origin}${import.meta.env.BASE_URL}?admin`;
    const { error } = await sb().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
    onMsg(
      error
        ? 'Envoi impossible pour le moment. Administrateur d’une entreprise : demande un nouveau lien d’accès à l’administrateur d’ASP Rail.'
        : 'Si ce compte existe, un lien pour changer le mot de passe vient d’être envoyé par e-mail. Pas de mail ? Demande un nouveau lien d’accès à l’administrateur d’ASP Rail.',
    );
    if (!error) setLien('');
  };
  return (
    <form
      className="gate-form"
      onSubmit={(e) => {
        e.preventDefault();
        void connecter();
      }}
    >
      <p className="muted small">Administrateur d’ASP Rail ou d’une entreprise cliente.</p>
      <label className="gate-label" htmlFor="adm-email">
        E-mail
      </label>
      <input id="adm-email" className="gate-input admin-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className="gate-label" htmlFor="adm-mdp">
        Mot de passe
      </label>
      <input id="adm-mdp" className="gate-input admin-input" type="password" autoComplete="current-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
      <button className="btn primary gate-btn" disabled={busy || !email || !mdp}>
        {busy ? 'Connexion…' : 'Se connecter'}
      </button>
      {err && (
        <p className="gate-error" role="alert">
          {err}
        </p>
      )}
      <button type="button" className="link-btn" onClick={() => void oubli()}>
        Mot de passe oublié
      </button>
      {lien !== null && (
        <div className="admin-lien">
          <label className="gate-label" htmlFor="adm-lien">
            Lien reçu par mail
          </label>
          <p className="muted small">Dans le mail, appui long sur le bouton › « Copier le lien » (sans l’ouvrir), puis colle-le ici.</p>
          <input id="adm-lien" className="gate-input admin-input" value={lien} placeholder="https://…supabase.co/auth/v1/verify?token=…" onChange={(e) => setLien(e.target.value)} />
          <button type="button" className="btn wide" disabled={busy || !lien.trim()} onClick={() => void valider()}>
            Choisir mon mot de passe
          </button>
        </div>
      )}
    </form>
  );
}

function NouveauMdp({ onDone, onMsg }: { onDone: () => void; onMsg: (m: string) => void }) {
  const [mdp, setMdp] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="gate-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const { error } = await sb().auth.updateUser({ password: mdp });
        setBusy(false);
        if (error) return onMsg('Mot de passe refusé (8 caractères au moins).');
        onMsg('Mot de passe changé.');
        history.replaceState(null, '', `${location.pathname}#admin`);
        onDone();
      }}
    >
      <label className="gate-label" htmlFor="adm-new">
        Nouveau mot de passe
      </label>
      <input id="adm-new" className="gate-input admin-input" type="password" autoComplete="new-password" minLength={8} value={mdp} onChange={(e) => setMdp(e.target.value)} />
      <button className="btn primary gate-btn" disabled={busy || mdp.length < 8}>
        Enregistrer
      </button>
    </form>
  );
}
