/**
 * Photos pour le dossier de fin de mission : la ligne dans l'écran de la mission, et l'écran où l'agent prend ses
 * photos, écrit un commentaire sous chacune et en retire. Elles entrent dans le dossier PDF à la clôture.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/parts';
import type { Ctx } from '../asp/contexte';
import { Ecran, Ligne } from '../asp/kit';
import { fmtLine, fmtPk } from '../lib/format';
import { newId } from '../lib/collection';
import {
  ajouterPhoto,
  cleMission,
  lieuPhoto,
  majPhoto,
  MAX_PHOTOS_DOSSIER,
  reduirePhoto,
  supprimerPhoto,
  titrePhoto,
  usePhotos,
  type PhotoMission,
} from '../lib/photos';
import type { TypeMission } from './cloture';
import { trouver } from './missions';

/** Ligne « Photos pour le dossier », dans l'écran de la mission. */
export function LignePhotos({ ctx, type, id }: { ctx: Ctx; type: TypeMission; id: string }) {
  const photos = usePhotos(cleMission(type, id));
  const n = photos?.length ?? 0;
  return (
    <Ligne
      icon="camera"
      title="Photos pour le dossier"
      sub={n ? `${n} sur ${MAX_PHOTOS_DOSSIER} · ajoutées au PDF à la clôture` : 'Avec l’heure, la ligne et le PK, ajoutées au PDF à la clôture'}
      end={n ? <b className="ph-compte">{n}</b> : undefined}
      onClick={() => ctx.open({ k: 'photos', type, id })}
    />
  );
}

/** Une photo : l'image, sa légende, le commentaire (gardé en quittant la case) et le bouton pour la retirer. */
function CartePhoto({ p, n, jour, onToast }: { p: PhotoMission; n: number; jour?: string; onToast: (t: string) => void }) {
  const url = useMemo(() => URL.createObjectURL(new Blob([p.jpeg], { type: 'image/jpeg' })), [p.jpeg]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const [texte, setTexte] = useState(p.commentaire);
  const garder = () => {
    if (texte !== p.commentaire) majPhoto(p.id, { commentaire: texte }).catch(() => onToast('Commentaire non enregistré : stockage du téléphone plein ?'));
  };
  return (
    <figure className="ph-carte">
      <img src={url} alt={`Photo ${n}`} className="ph-img" style={{ aspectRatio: `${p.w} / ${p.h}` }} />
      <figcaption>
        <b className="ph-titre">{titrePhoto(p, n, jour)}</b>
        <textarea
          className="sig-comment"
          rows={2}
          value={texte}
          placeholder="Commentaire (facultatif) : ce que montre la photo"
          aria-label={`Commentaire de la photo ${n}`}
          onChange={(e) => setTexte(e.target.value)}
          onBlur={garder}
        />
        <button
          className="ds-btn text danger"
          onClick={() => {
            if (!window.confirm(`Retirer la photo ${n} du dossier ? Elle sera effacée du téléphone.`)) return;
            supprimerPhoto(p.id).catch(() => onToast('La photo n’a pas pu être retirée.'));
          }}
        >
          <Icon name="trash" size={18} />
          Retirer
        </button>
      </figcaption>
    </figure>
  );
}

/** Écran des photos d'une mission. */
export function PhotosEcran(p: { type: TypeMission; id: string; ctx: Ctx; hidden?: boolean }) {
  const { ctx } = p;
  const cle = cleMission(p.type, p.id);
  const photos = usePhotos(cle);
  const u = trouver(p.type, p.id);
  const [busy, setBusy] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const galerie = useRef<HTMLInputElement>(null);
  // La position au moment où la photo revient de l'appareil (pas celle du premier affichage).
  const ici = useRef(ctx.here);
  useEffect(() => {
    ici.current = ctx.here;
  }, [ctx.here]);
  // L'heure, revue toutes les 30 s : une position trop ancienne cesse d'être proposée.
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setMaintenant(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const n = photos?.length ?? 0;
  const plein = n >= MAX_PHOTOS_DOSSIER;
  const lieu = lieuPhoto(ctx.here, Math.max(maintenant, ctx.here?.at ?? 0));

  const ajouter = async (files: FileList | null, prise: boolean) => {
    if (!files?.length) return;
    setBusy(true);
    const place = MAX_PHOTOS_DOSSIER - n;
    let ajoutees = 0;
    let illisibles = 0;
    try {
      for (const f of [...files].slice(0, place)) {
        const r = await reduirePhoto(f);
        if (!r) {
          illisibles++;
          continue;
        }
        // Prise à l'instant : maintenant ; choisie dans la galerie : l'heure du fichier.
        const t = prise || !f.lastModified ? Date.now() : f.lastModified;
        const l = lieuPhoto(ici.current, t);
        await ajouterPhoto({ id: newId(), mission: cle, t, ...(l ?? {}), commentaire: '', ...r });
        ajoutees++;
      }
      if (files.length > place) ctx.onToast(`${MAX_PHOTOS_DOSSIER} photos au plus par dossier : ${files.length - place} n’ont pas été ajoutées.`);
      else if (illisibles)
        ctx.onToast(`${illisibles} photo${illisibles > 1 ? 's' : ''} illisible${illisibles > 1 ? 's' : ''} : essaie de la reprendre avec l’appareil photo.`);
      else if (ajoutees) ctx.onToast(ajoutees > 1 ? `${ajoutees} photos ajoutées au dossier.` : 'Photo ajoutée au dossier.');
    } catch {
      ctx.onToast('Photo non enregistrée : stockage du téléphone plein ?');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ecran label="Photos pour le dossier" title="Photos pour le dossier" onBack={ctx.back} hidden={p.hidden}>
      {!u ? (
        <p className="ds-hint">Mission introuvable sur ce téléphone.</p>
      ) : (
        <>
          <p className="ds-hint ph-intro">
            Jusqu’à {MAX_PHOTOS_DOSSIER} photos, ajoutées au dossier PDF à la clôture, avant les signatures. Sous chacune : l’heure, la ligne et le PK si le GPS
            les a trouvés, et ton commentaire.
          </p>

          <div className={`ph-gps ${lieu ? 'ok' : ''}`}>
            <Icon name={lieu ? 'locate' : 'info'} size={20} />
            {lieu ? (
              <span>
                Position GPS : ligne {fmtLine(lieu.ligne)}, PK {fmtPk(lieu.pk)}. Elle sera écrite sous les photos prises maintenant.
              </span>
            ) : ctx.locating ? (
              <span>Recherche de la position…</span>
            ) : (
              <span>
                Pas de position GPS récente : les photos n’auront ni ligne ni PK.{' '}
                <button className="ds-btn text" onClick={ctx.onLocate}>
                  Chercher ma position
                </button>
              </span>
            )}
          </div>

          <div className="ph-actions">
            <button className="ds-btn primary wide" onClick={() => camera.current?.click()} disabled={busy || plein}>
              <Icon name="camera" size={20} />
              Prendre une photo
            </button>
            <button className="ds-btn wide" onClick={() => galerie.current?.click()} disabled={busy || plein}>
              Choisir dans la galerie
            </button>
          </div>
          {plein && <p className="ds-hint">{MAX_PHOTOS_DOSSIER} photos : c’est le maximum pour un dossier. Retire une photo pour en ajouter une autre.</p>}
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => void ajouter(e.target.files, true).finally(() => (e.target.value = ''))}
          />
          <input
            ref={galerie}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => void ajouter(e.target.files, false).finally(() => (e.target.value = ''))}
          />

          <h2 className="ds-section-title">
            <span>
              Photos · {n} sur {MAX_PHOTOS_DOSSIER}
            </span>
          </h2>
          {photos === null ? (
            <p className="ds-hint">Lecture des photos…</p>
          ) : !n ? (
            <p className="ds-hint">Aucune photo pour l’instant.</p>
          ) : (
            <div className="ph-liste">
              {photos.map((x, i) => (
                <CartePhoto key={x.id} p={x} n={i + 1} jour={u.x.date} onToast={ctx.onToast} />
              ))}
            </div>
          )}
        </>
      )}
    </Ecran>
  );
}
