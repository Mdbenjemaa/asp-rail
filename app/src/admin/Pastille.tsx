import type { Teinte } from './commun';

/** Pastille d'état colorée (en poste, mission ouverte, sur le chantier…). */
export function Pastille({ t, children, label }: { t: Teinte; children: React.ReactNode; label?: string }) {
  return (
    <span className={`adm-pastille ${t}`} aria-label={label}>
      {children}
    </span>
  );
}
