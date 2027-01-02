// Efface les saisies du mode affiché, après confirmation, puis recharge la page sur ses valeurs de départ.
import { useState } from "react";
import { effacerSaisies, estPartagee, retenirCourante } from "../lib/storage";
import { Icone } from "./Entete.jsx";

export default function Reinitialiser({ mode }) {
  const [confirme, setConfirme] = useState(false);
  const effacer = () => {
    try { effacerSaisies(mode); retenirCourante(mode, null); } catch { /* stockage indisponible : le rechargement suffit */ }
    location.reload();
  };
  // Sur un lien partagé, il n'y a pas de saisie à soi à effacer : le bandeau propose de revenir à la sienne
  if (estPartagee(mode)) return null;

  return (
    <div className="reinitialiser">
      {confirme ? (
        <>
          <p>Effacer de ce navigateur les saisies de ce mode&nbsp;?</p>
          <button type="button" className="btn-secondaire" onClick={effacer}>Oui, effacer</button>
          <button type="button" className="btn-secondaire" onClick={() => setConfirme(false)}>Annuler</button>
        </>
      ) : (
        <button type="button" className="btn-discret" onClick={() => setConfirme(true)}>
          <Icone><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Icone>
          Réinitialiser la simulation
        </button>
      )}
    </div>
  );
}
