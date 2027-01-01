// Les simulations enregistrées d'une page : enregistrer la saisie en cours, en ouvrir une autre, renommer, supprimer.
import { useEffect, useRef, useState } from "react";
import {
  enregistrerSimulation, etatSimulations, ouvrirSimulation, renommerSimulation, supprimerSimulation, LONGUEUR_NOM,
} from "../lib/simulations";
import { estPartagee, quitterPartage } from "../lib/storage";
import { Icone } from "./Entete.jsx";

const REFUS = "Enregistrement impossible : le stockage du navigateur est bloqué ou plein.";

// Saisie d'un nom, pour un nouvel enregistrement comme pour un renommage. Échap annule
function FormulaireNom({ initial, libelle, action, onValider, onAnnuler }) {
  const [nom, setNom] = useState(initial);
  const champ = useRef(null);
  useEffect(() => champ.current?.select(), []);
  return (
    <form onSubmit={e => { e.preventDefault(); onValider(nom.trim()); }}>
      <input ref={champ} type="text" aria-label={libelle} value={nom} maxLength={LONGUEUR_NOM} required
        onChange={e => setNom(e.target.value)} onKeyDown={e => { if (e.key === "Escape") onAnnuler(); }} />
      <button type="submit" className="btn-secondaire">{action(nom.trim())}</button>
      <button type="button" className="btn-secondaire" onClick={onAnnuler}>Annuler</button>
    </form>
  );
}

// Nom proposé à l'enregistrement : le premier « Simulation n » libre
function nomLibre(liste) {
  let numero = liste.length + 1;
  while (liste.some(s => s.nom === `Simulation ${numero}`)) numero++;
  return `Simulation ${numero}`;
}

// Affiché quand la page montre un lien partagé : la saisie du visiteur est de côté, intacte
export function BandeauPartage({ mode }) {
  const [saisie, setSaisie] = useState(false);
  const [enregistree, setEnregistree] = useState("");
  const [message, setMessage] = useState("");
  if (!estPartagee(mode)) return null;

  const { liste } = etatSimulations(mode);
  const valider = nom => {
    if (enregistrerSimulation(mode, nom)) { setEnregistree(nom); setSaisie(false); setMessage(""); }
    else setMessage(REFUS);
  };
  const revenir = () => { quitterPartage(mode); location.reload(); };

  return (
    <section className="simulations bandeau-partage" aria-label="Simulation partagée">
      <p><strong>Simulation partagée.</strong> Votre saisie n'a pas été modifiée.</p>
      <div className="bandeau-partage-actions">
        {!enregistree && <button type="button" className="btn-secondaire" onClick={() => setSaisie(true)}>L'enregistrer dans mes simulations</button>}
        <button type="button" className="btn-secondaire" onClick={revenir}>Revenir à ma simulation</button>
      </div>
      {saisie && (
        <FormulaireNom initial={nomLibre(liste)} libelle="Nom de la simulation"
          action={nom => (liste.some(s => s.nom === nom) ? "Remplacer" : "Valider")}
          onValider={valider} onAnnuler={() => setSaisie(false)} />
      )}
      <p role="status" className="bandeau-partage-etat">{message || (enregistree && `Enregistrée sous « ${enregistree} ».`)}</p>
    </section>
  );
}

export default function Simulations({ mode }) {
  // Une seule action en cours à la fois : { type: "enregistrer" | "renommer" | "supprimer" | "ouvrir", nom }
  const [action, setAction] = useState(null);
  const [message, setMessage] = useState("");
  // Relu à chaque rendu : la page se redessine à chaque saisie, et « affichée » suit
  const { liste, affichees, nonEnregistree } = etatSimulations(mode);
  const demander = (type, nom) => { setAction({ type, nom }); setMessage(""); };
  const fermer = () => { setAction(null); setMessage(""); };
  const conclure = (reussi, refus = REFUS) => { if (reussi) fermer(); else setMessage(refus); };
  const ouvrir = nom => { if (ouvrirSimulation(mode, nom)) location.reload(); else setMessage(REFUS); };

  // Pendant un lien partagé, le bandeau remplace la liste : en ouvrir une écrirait dans la simulation partagée
  if (estPartagee(mode)) return null;

  return (
    <section className="simulations" aria-label="Simulations enregistrées">
      <div className="simulations-entete">
        <h2>Mes simulations {liste.length > 0 && <span>({liste.length})</span>}</h2>
        <button type="button" className="btn-secondaire simulations-enregistrer" onClick={() => demander("enregistrer")}>
          <Icone taille={16}><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M7 3v5h8V3" /><path d="M7 21v-8h10v8" /></Icone>
          Enregistrer
        </button>
      </div>
      {action?.type === "enregistrer" && (
        <FormulaireNom initial={nomLibre(liste)} libelle="Nom de la simulation"
          action={nom => (liste.some(s => s.nom === nom) ? "Remplacer" : "Valider")}
          onValider={nom => conclure(enregistrerSimulation(mode, nom))} onAnnuler={fermer} />
      )}
      {liste.length > 0 && (
        <ul>
          {liste.map(({ nom }) => (
            <li key={nom}>
              {action?.type === "renommer" && action.nom === nom ? (
                <FormulaireNom initial={nom} libelle={`Nouveau nom de « ${nom} »`} action={() => "Renommer"}
                  onValider={nouveau => conclure(renommerSimulation(mode, nom, nouveau), "Ce nom est vide ou déjà pris.")} onAnnuler={fermer} />
              ) : action?.nom === nom && (action.type === "supprimer" || action.type === "ouvrir") ? (
                <div className="simulations-confirme">
                  <p>{action.type === "supprimer"
                    ? `Supprimer « ${nom} » ?`
                    : `Ouvrir « ${nom} » ? La saisie en cours n'est pas enregistrée et sera perdue.`}</p>
                  <button type="button" className="btn-secondaire"
                    onClick={() => (action.type === "supprimer" ? conclure(supprimerSimulation(mode, nom)) : ouvrir(nom))}>
                    {action.type === "supprimer" ? "Oui, supprimer" : "Oui, ouvrir"}
                  </button>
                  <button type="button" className="btn-secondaire" onClick={fermer}>Annuler</button>
                </div>
              ) : (
                <>
                  <button type="button" className="simulations-ouvrir" aria-current={affichees.has(nom) || undefined}
                    onClick={() => { if (affichees.has(nom)) return; if (nonEnregistree) demander("ouvrir", nom); else ouvrir(nom); }}>
                    {nom}{affichees.has(nom) && <small>Affichée</small>}
                  </button>
                  <button type="button" className="simulations-icone" aria-label={`Renommer « ${nom} »`} title="Renommer" onClick={() => demander("renommer", nom)}>
                    <Icone taille={16}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icone>
                  </button>
                  <button type="button" className="simulations-icone" aria-label={`Supprimer « ${nom} »`} title="Supprimer" onClick={() => demander("supprimer", nom)}>
                    <Icone taille={16}><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></Icone>
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="simulations-message">{message}</p>
    </section>
  );
}
