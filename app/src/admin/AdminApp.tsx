/**
 * Espace administrateur, une fois connecté : un écran plein, pensé pour le téléphone, avec six onglets en bas :
 * Aujourd'hui (le tableau du jour), Agents (les codes d'accès), Chantiers (partagés), Matériel, Archives (dossiers de fin
 * de mission) et Entreprise (nom, logo, administrateurs). Les données sont relues toutes les 30 secondes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../components/parts';
import { Modal } from '../components/Sheets';
import { loadPref, savePref } from '../lib/me';
import { Agents } from './Agents';
import { MaterielOnglet } from './Materiel';
import { EquipesOnglet } from './Equipes';
import { Archives } from './Archives';
import { Chantiers } from './Chantiers';
import { entrepriseChoisie, type Role } from './client';
import { chargerDonnees, VIDE, type DonneesAdmin } from './donnees';
import { EntrepriseOnglet } from './Entreprise';
import { Tableau, type Aller } from './Tableau';
import { DocumentsChantiers } from './Documents';
import { SaasBrand } from '../saas/ui';
import './admin.css';
import './saas-admin.css';

/** Dernière entreprise choisie dans l'espace administrateur. */
export const CHOIX = 'asp-admin-entreprise';

type Onglet = 'jour' | 'agents' | 'chantiers' | 'materiel' | 'archives' | 'entreprise';
const ONGLETS: [Onglet, string, IconName, string][] = [
  ['jour', 'Aujourd’hui', 'home', 'Aujourd’hui'],
  ['agents', 'Agents', 'people', 'Agents'],
  ['chantiers', 'Chantiers', 'map', 'Chantiers partagés'],
  ['materiel', 'Matériel', 'tool', 'Matériel'],
  ['archives', 'Archives', 'file', 'Archives'],
  ['entreprise', 'Entreprise', 'sliders', 'Entreprise'],
];

export function AdminApp(p: { role: Role; msg: string | null; setMsg: (m: string | null) => void; onLogout: () => void; onRole: (choisir?: string | null) => void; onExit: () => void }) {
  const [onglet, setOnglet] = useState<Onglet>('jour');
  const [gardee, setGardee] = useState(() => loadPref<string | null>(CHOIX, null));
  const id = entrepriseChoisie(p.role, gardee);
  const ent = p.role.entreprises.find((e) => e.id === id) ?? null;
  const [lecture,setLecture] = useState<{entreprise:string|null;d:DonneesAdmin}>({entreprise:null,d:VIDE});
  const pret=lecture.entreprise===id&&id!==null;
  const d=pret?lecture.d:VIDE;
  // Un retour d'une mutation lancée dans l'ancien tenant ne doit jamais alimenter le nouveau.
  const setD=(f:(x:DonneesAdmin)=>DonneesAdmin)=>setLecture(x=>x.entreprise===id&&id!==null?{...x,d:f(x.d)}:x);
  const requete = useRef(0);
  const invalider=useCallback(()=>{requete.current++;},[]);
  const [now, setNow] = useState(() => Date.now());
  const [menu, setMenu] = useState(false);
  const [agentFiche, setAgentFiche] = useState<string | null>(null);
  const [agentCreer, setAgentCreer] = useState(false);
  const [chantierFiche, setChantierFiche] = useState<string | null>(null);
  const [chantierCreer, setChantierCreer] = useState(false);
  const [materielFiche, setMaterielFiche] = useState<string | null>(null);
  const [materielCreer, setMaterielCreer] = useState<string | true | null>(null);
  /** Onglet Chantiers : les chantiers partagés, ou les fiches des chantiers. */
  const [vueChantiers, setVueChantiers] = useState<'partages' | 'documents'>('partages');
  const [sacFiche, setSacFiche] = useState<string | null>(null);
  /** Onglet Agents : la liste des agents, ou les équipes d'annonce (fiches importées) d'un jour. */
  const [vueAgents, setVueAgents] = useState<'agents' | 'equipes'>('agents');
  const [jourEquipes, setJourEquipes] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const { setMsg } = p;

  const charger = useCallback(async () => {
    if (!id) return;
    const n=++requete.current;
    try {
      const x = await chargerDonnees(id);
      if(n!==requete.current)return;
      setLecture({entreprise:id,d:x});
      setNow(x.lu);
    } catch {
      if(n===requete.current)setMsg('Le serveur ne répond pas. Vérifie le réseau.');
    }
  }, [id, setMsg]);
  // Relu toutes les 30 secondes (qui est en ligne, en poste) ; l'heure avance toutes les 15 secondes.
  useEffect(() => {
    void Promise.resolve().then(charger);
    let tour = 0;
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      tour++;
      if (tour % 2 === 0) void charger();
      else setNow(Date.now());
    }, 15_000);
    return () => {clearInterval(t);invalider();};
  }, [charger,invalider]);

  // Message en bas de l'écran : disparaît seul.
  useEffect(() => {
    if (!p.msg) return;
    const t = setTimeout(() => setMsg(null), 9_000);
    return () => clearTimeout(t);
  }, [p.msg, setMsg]);

  const choisir = (v: string) => {
    requete.current++;
    setGardee(v);
    savePref(CHOIX, v);
    setLecture({entreprise:null,d:VIDE});
    setAgentFiche(null);setChantierFiche(null);setMaterielFiche(null);setSacFiche(null);
    setAgentCreer(false);setChantierCreer(false);setMaterielCreer(null);
  };
  const aller: Aller = (o) => {
    setOnglet(o.onglet);
    if (o.onglet === 'agents') {
      setAgentFiche(o.id ?? null);
      setAgentCreer(!!o.creer);
      setVueAgents(o.equipes ? 'equipes' : 'agents');
      if (o.equipes) setJourEquipes(o.equipes);
    } else if (o.onglet === 'materiel') {
      setMaterielFiche(o.id ?? null);
      setMaterielCreer(o.creer ? (o.agent ?? true) : null);
    } else if (o.docs) {
      setVueChantiers('documents');
      setSacFiche(o.docs);
    } else {
      setVueChantiers('partages');
      setChantierFiche(o.id ?? null);
      setChantierCreer(!!o.creer);
    }
  };
  const majDocuments = (f: (x: DonneesAdmin['documents']) => DonneesAdmin['documents']) => setD((x) => ({ ...x, documents: f(x.documents) }));
  const titre = onglet === 'chantiers' && vueChantiers === 'documents' ? 'Documents des chantiers' : ONGLETS.find((o) => o[0] === onglet)![3];

  return (
    <div className="adm saas-admin" data-onglet={onglet}>
      <header className="adm-tete">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={36} height={36} />
        <div className="adm-tete-txt">
          <h1>{titre}</h1>
          <small>
            {ent?.nom ?? 'ASP Rail'}
            {p.role.super ? ' · administrateur d’ASP Rail' : ''}
          </small>
        </div>
        <div className="adm-wide-context">
          {(p.role.super || p.role.entreprises.length>1)&&ent&&<label>Entreprise active<select aria-label="Entreprise active" value={ent.id} onChange={ev=>choisir(ev.target.value)}>{p.role.entreprises.map(e=><option key={e.id} value={e.id}>{e.nom}</option>)}</select></label>}
          <button className="adm-refresh" onClick={()=>void charger()} disabled={!id}><Icon name="clock" size={18}/><span>Actualiser</span></button>
        </div>
        <button className="icon-btn adm-compte" aria-label="Compte et entreprise" onClick={() => setMenu(true)}>
          <Icon name="dots" size={24} />
        </button>
      </header>

      <main className="adm-corps">
        <a className="btn wide adm-mobile-org" href="#gestion">Organisation et frais VD</a>
        {!ent ? (
          <p className="adm-vide">Aucune entreprise pour le moment.</p>
        ) : !pret && onglet !== 'archives' && onglet !== 'entreprise' ? (
          <p className="adm-vide">Chargement…</p>
        ) : onglet === 'jour' ? (
          <Tableau d={d} now={now} aller={aller} />
        ) : onglet === 'agents' ? (
          <>
          <div className="ds-seg adm-vue" role="radiogroup" aria-label="Agents ou équipes">
            <button role="radio" aria-checked={vueAgents === 'agents'} onClick={() => setVueAgents('agents')}>
              Agents
            </button>
            <button role="radio" aria-checked={vueAgents === 'equipes'} onClick={() => setVueAgents('equipes')}>
              Équipes d’annonce
              {d.eqJournal.some((j) => !j.vu_le) && <span className="adm-point" aria-label="changements à voir" />}
            </button>
          </div>
          {vueAgents === 'equipes' ? (
            <EquipesOnglet key={ent.id} entreprise={ent} d={d} now={now} jour={jourEquipes} setJour={setJourEquipes} onMsg={setMsg} recharger={() => void charger()} />
          ) : (
          <Agents
            key={ent.id}
            entreprise={ent}
            d={d}
            now={now}
            onMsg={setMsg}
            majCodes={(f) => setD((x) => ({ ...x, codes: f(x.codes) }))}
            recharger={() => void charger()}
            fiche={agentFiche}
            setFiche={setAgentFiche}
            creer={agentCreer}
            setCreer={setAgentCreer}
            onMateriel={(o) => aller({ onglet: 'materiel', id: o.id, creer: !o.id, agent: o.agent })}
            par={p.role.email}
            majDocuments={majDocuments}
          />
          )}
          </>
        ) : onglet === 'chantiers' ? (
          <>
          <div className="ds-seg adm-vue" role="radiogroup" aria-label="Chantiers partagés ou fiches chantier">
            <button role="radio" aria-checked={vueChantiers === 'partages'} onClick={() => setVueChantiers('partages')}>
              Chantiers partagés
            </button>
            <button role="radio" aria-checked={vueChantiers === 'documents'} onClick={() => setVueChantiers('documents')}>
              Fiches chantier
            </button>
          </div>
          {vueChantiers === 'documents' ? (
            <DocumentsChantiers
              key={ent.id}
              entreprise={ent}
              d={d}
              now={now}
              par={p.role.email}
              onMsg={setMsg}
              majChantiers={(f) => setD((x) => ({ ...x, docChantiers: f(x.docChantiers) }))}
              majDocuments={majDocuments}
              majMembres={(f) => setD((x) => ({ ...x, docMembres: f(x.docMembres) }))}
              majFormations={(f) => setD((x) => ({ ...x, docFormations: f(x.docFormations) }))}
              fiche={sacFiche}
              setFiche={setSacFiche}
            />
          ) : (
          <Chantiers
            key={ent.id}
            entreprise={ent}
            d={d}
            now={now}
            onMsg={setMsg}
            majSessions={(f) => setD((x) => ({ ...x, sessions: f(x.sessions) }))}
            recharger={() => void charger()}
            fiche={chantierFiche}
            setFiche={setChantierFiche}
            creer={chantierCreer}
            setCreer={setChantierCreer}
          />
          )}
          </>
        ) : onglet === 'materiel' ? (
          <MaterielOnglet
            key={ent.id}
            entreprise={ent}
            d={d}
            now={now}
            onMsg={setMsg}
            majMateriel={(f) => setD((x) => ({ ...x, materiel: f(x.materiel) }))}
            fiche={materielFiche}
            setFiche={setMaterielFiche}
            creer={materielCreer}
            setCreer={setMaterielCreer}
          />
        ) : onglet === 'archives' ? (
          <div className="adm-page adm-ancien">
            <Archives key={ent.id} entreprise={ent} onMsg={setMsg} />
          </div>
        ) : (
          <div className="adm-page adm-ancien">
            <EntrepriseOnglet
              key={ent.id}
              role={p.role}
              id={ent.id}
              onMsg={setMsg}
              onRole={(c) => {
                if (c !== undefined && c !== null) choisir(c);
                p.onRole(c);
              }}
            />
          </div>
        )}
      </main>

      {p.msg && (
        <p className="admin-msg adm-msg" role="status" onClick={() => setMsg(null)}>
          {p.msg}
        </p>
      )}

      <aside className="adm-sidebar saas-side">
      <div className="adm-sidebar-brand"><SaasBrand sub="Administration"/></div>
      <div className="adm-sidebar-tenant"><span className="saas-kicker">Espace actif</span><strong>{ent?.nom??'ASP Rail'}</strong><small>{p.role.super?'Plateforme':'Entreprise cliente'}</small></div>
      <p className="saas-kicker adm-sidebar-label">Exploitation</p>
      <nav className="ds-nav adm-nav" role="tablist" aria-label="Administration">
        {ONGLETS.map(([v, l, ico]) => (
          <button
            key={v}
            role="tab"
            aria-selected={onglet === v}
            aria-current={onglet === v ? 'page' : undefined}
            className="ds-nav-btn"
            onClick={() => {
              setOnglet(v);
              setAgentFiche(null);
              setChantierFiche(null);
              setSacFiche(null);
              setAgentCreer(false);
              setChantierCreer(false);
            }}
          >
            <span className="ds-nav-ico">
              <Icon name={ico} size={22} />
            </span>
            {l}
          </button>
        ))}
      </nav>
      <div className="adm-sidebar-links">
        <p className="saas-kicker">Gestion professionnelle</p>
        <a className="saas-side-btn" href="#gestion"><Icon name="people" size={20}/><span>Organisation et frais VD</span></a>
      </div>
      <div className="adm-side-footer saas-side-footer">
        <button className="saas-side-btn" onClick={p.onExit}><Icon name="map" size={20}/><span>Espace terrain</span></button>
        <button className="saas-side-btn" onClick={()=>setMenu(true)}><Icon name="sliders" size={20}/><span>Paramètres du compte</span></button>
        <small>{p.role.email}</small>
      </div>
      </aside>

      {menu && (
        <Modal title="Compte" onClose={() => setMenu(false)}>
          <div className="adm-form">
            <p>
              Connecté : {p.role.email}
              {p.role.super ? ' (administrateur d’ASP Rail)' : ''}
            </p>
            {(p.role.super || p.role.entreprises.length > 1) && ent && (
              <>
                <label className="adm-label" htmlFor="adm-ent">
                  Entreprise
                </label>
                <select
                  id="adm-ent"
                  className="asp-input"
                  value={ent.id}
                  onChange={(e) => {
                    choisir(e.target.value);
                    setMenu(false);
                  }}
                >
                  {p.role.entreprises.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nom}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button className="ds-btn wide" onClick={p.onExit}>
              Revenir à l’appli
            </button>
            <button className="ds-btn danger-tonal wide" onClick={p.onLogout}>
              Se déconnecter
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
