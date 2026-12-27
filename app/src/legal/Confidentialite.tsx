/**
 * Politique de confidentialité d'ASP Rail, lisible depuis l'écran du code d'accès et depuis le menu.
 * Texte à faire relire par le juriste ou le DPO de chaque entreprise cliente avant un déploiement.
 */
import { CONTACT_APPLI } from '../lib/references';
import { Modal } from '../components/Sheets';

export const MAJ_CONFIDENTIALITE = '8 décembre 2026';

export function Confidentialite({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Confidentialité et données" onClose={onClose}>
      <div className="legal">
        <p className="muted small">Mise à jour le {MAJ_CONFIDENTIALITE}.</p>
        <p>
          <b>En bref :</b> presque tout reste sur ton téléphone. Le serveur ne reçoit que ce qu’il faut pour ton code d’accès, le chantier partagé
          que tu rejoins, les dossiers de fin de mission et la sauvegarde de tes missions en cours. Rien n’est vendu, aucune publicité, aucun
          traceur publicitaire.
        </p>

        <h3>Qui est responsable</h3>
        <p>
          L’entreprise qui t’a donné ton code d’accès (ton employeur ou son client) décide de l’usage de l’appli pour ses agents : elle est
          responsable de tes données. L’éditeur d’ASP Rail fournit l’appli et le serveur pour son compte. Contact de l’éditeur :{' '}
          <a href={`mailto:${CONTACT_APPLI}`}>{CONTACT_APPLI}</a>.
        </p>

        <h3>Ce qui reste sur ton téléphone</h3>
        <ul>
          <li>Tes chantiers, missions, journaux, trains annoncés, signatures et PDF.</li>
          <li>Ta position GPS : elle sert à trouver ton PK et n’est jamais envoyée en direct.</li>
          <li>Tes signalements et leurs photos : ils partent seulement si tu les envoies toi-même (WhatsApp, SMS, mail).</li>
          <li>Ton planning importé, tes révisions et tes réglages.</li>
        </ul>

        <h3>Ce qui passe par le serveur</h3>
        <ul>
          <li>
            <b>Ton code d’accès</b> : le nom donné par l’administrateur, sa date de dernière utilisation, et tes téléphones (un numéro tiré au
            hasard et leur type, par exemple « Android · Chrome »).
          </li>
          <li>
            <b>Le chantier partagé</b>, si tu le rejoins : ton nom et ton téléphone si tu les donnes, ta présence (mission, état, en poste
            depuis quand), l’historique des prises de poste, et ce que tu choisis de partager (ta mission et ses points
            sur la carte).
          </li>
          <li>
            <b>Les dossiers de fin de mission</b> : à la clôture, le PDF signé est envoyé à ton entreprise.
          </li>
          <li>
            <b>La sauvegarde de tes missions en cours</b> : une copie, liée à ton code, pour ne rien perdre si le téléphone casse. Elle est
            retirée à la clôture de la mission ou quand tu la supprimes.
          </li>
          <li>
            <b>Les documents</b> : quand tu indiques avoir lu un document de chantier (« J’ai lu ») ou que tu le signes au doigt, ton nom, l’heure
            et ta signature sont notés pour ton entreprise ; le responsable du chantier voit qui a lu et signé (pas l’image de la signature). Le
            nom des responsables d’un chantier s’affiche sur sa fiche, que les agents de l’entreprise peuvent consulter. Les
            documents de ton dossier (habilitations, accès aux emprises) sont gardés pour toi et l’administrateur de ton entreprise ; le
            responsable d’un de tes chantiers voit seulement ceux qu’un responsable t’a envoyés.
          </li>
          <li>
            <b>Une erreur de l’appli</b> que tu signales par mail à l’équipe de l’appli.
          </li>
        </ul>
        <p className="muted small">Avec un code démo, rien de tout cela n’est envoyé : les données sont fictives.</p>

        <h3>Pourquoi</h3>
        <p>
          Ouvrir l’appli aux seules personnes autorisées ; coordonner la sécurité sur un chantier (savoir qui est en poste) ;
          garder la preuve de fin de mission ; ne pas perdre une mission en cours. L’administrateur de ton entreprise peut aussi exporter les
          heures en poste notées sur les chantiers partagés, par exemple pour la paie.
        </p>

        <h3>Qui les voit</h3>
        <ul>
          <li>Les administrateurs de ton entreprise : codes, présences, historique, dossiers et exports.</li>
          <li>Le chef d’équipe d’un chantier partagé : l’équipe de ce chantier.</li>
          <li>Les intervenants du même chantier partagé : ce que tu partages.</li>
          <li>L’éditeur de l’appli, seulement pour la faire marcher et la réparer.</li>
        </ul>

        <h3>Où</h3>
        <p>
          Le serveur (Supabase) est dans l’Union européenne, à Paris. L’appli est servie par GitHub Pages ; les fonds de carte viennent de l’IGN
          et d’OpenStreetMap (OpenFreeMap). Ces services voient l’adresse internet de ton téléphone quand ils lui envoient l’appli ou la carte.
        </p>

        <h3>Combien de temps</h3>
        <ul>
          <li>Présences et historique : tant que le chantier partagé existe ; l’administrateur peut le supprimer à tout moment.</li>
          <li>Ton code et tes téléphones : jusqu’à la suppression du code, qui efface aussi ta sauvegarde.</li>
          <li>Dossiers de fin de mission : la durée fixée par ton entreprise pour ses archives.</li>
          <li>Sauvegarde des missions en cours : jusqu’à leur clôture.</li>
          <li>Documents de ton dossier : jusqu’à ce que toi, l’administrateur ou le responsable qui te les a envoyés les retire, ou la suppression de ton code.</li>
          <li>Lectures et signatures des documents : tant que le document ou le chantier existe, ou jusqu’à la suppression de ton code.</li>
        </ul>

        <h3>Tes droits</h3>
        <p>
          Tu peux demander à voir, corriger ou effacer tes données, ou t’opposer à un usage : auprès de ton entreprise, ou en écrivant à{' '}
          <a href={`mailto:${CONTACT_APPLI}`}>{CONTACT_APPLI}</a>. Si tu n’obtiens pas de réponse, tu peux saisir la CNIL (cnil.fr).
        </p>
      </div>
    </Modal>
  );
}
