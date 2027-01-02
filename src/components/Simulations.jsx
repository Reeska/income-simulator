// Les simulations enregistrées d'une page : enregistrer la saisie en cours, la mettre à jour, en ouvrir une autre,
// renommer, dupliquer, copier le lien, supprimer (annulable). Et le bandeau d'un lien partagé ouvert à part.
import { useEffect, useReducer, useRef, useState } from "react";
import {
  dupliquerSimulation, enregistrerSimulation, etatSimulations, lienSimulation, mettreAJourSimulation, nomLibre, nomPropose, ouvrirSimulation,
  memeNom, renommerSimulation, restaurerSimulation, resumeSimulation, supprimerSimulation, trouver, LONGUEUR_NOM,
} from "../lib/simulations";
import { adopterPartage, estPartagee, marquerPartageEnregistre, partageModifie, quitterPartage, retenirCourante, saisiesEnCours, toucheSaisie } from "../lib/storage";
import { Icone } from "./Entete.jsx";

const REFUS = "Enregistrement impossible : le stockage du navigateur est bloqué ou plein.";
const adresse = () => location.origin + location.pathname;

// Demande au navigateur de ne pas effacer ce stockage de lui-même (Safari le fait après 7 jours sans visite).
// Pas dans Firefox, qui afficherait une demande d'autorisation au visiteur
const persister = () => { try { if (!/Firefox\//.test(navigator.userAgent)) navigator.storage?.persist?.(); } catch { /* facultatif */ } };

// Redessine quand la liste change dans un autre onglet. Renvoie true dès que la saisie y a changé :
// cette page affiche alors autre chose que ce qui serait enregistré, jusqu'à son rechargement
function useAutreOnglet(mode) {
  const [, redessiner] = useReducer(n => n + 1, 0);
  const [perimee, setPerimee] = useState(false);
  useEffect(() => {
    const ecouter = e => {
      if (e.storageArea !== globalThis.localStorage) return;
      if (toucheSaisie(mode, e.key)) setPerimee(true);
      redessiner();
    };
    addEventListener("storage", ecouter);
    return () => removeEventListener("storage", ecouter);
  }, [mode]);
  return perimee;
}

const IconeEnregistrer = () => (
  <Icone taille={16}><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M7 3v5h8V3" /><path d="M7 21v-8h10v8" /></Icone>
);
const IconeLien = () => (
  <Icone taille={18}><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></Icone>
);

// Saisie d'un nom, pour un enregistrement comme pour un renommage. Échap annule
function FormulaireNom({ id, initial, libelle, aide, action, avertir, onValider, onAnnuler }) {
  const [nom, setNom] = useState(initial);
  const champ = useRef(null);
  useEffect(() => champ.current?.select(), []);
  const alerte = avertir?.(nom.trim());
  return (
    <form className="simulations-formulaire" onSubmit={e => { e.preventDefault(); onValider(nom.trim()); }}>
      <label htmlFor={id}>{libelle}</label>
      <input id={id} ref={champ} type="text" value={nom} maxLength={LONGUEUR_NOM} required aria-describedby={`${id}-aide`}
        onChange={e => setNom(e.target.value)} onKeyDown={e => { if (e.key === "Escape") onAnnuler(); }} />
      <p id={`${id}-aide`} className={alerte ? "simulations-alerte" : "simulations-aide"}>{alerte || aide}</p>
      <div className="simulations-boutons">
        <button type="submit" className="btn-plein">{action(nom.trim())}</button>
        <button type="button" className="btn-lien" onClick={onAnnuler}>Annuler</button>
      </div>
    </form>
  );
}

// Annoncé avant validation : un nom déjà pris n'écrase rien
const nomPris = (liste, nom) => (trouver(liste, nom) ? `Ce nom existe déjà : elle sera enregistrée sous « ${nomLibre(liste, nom)} ».` : "");

// Menu « ⋯ » d'une ligne. Échap ou un clic ailleurs le ferme
function MenuLigne({ nom, index, onChoisir }) {
  const [ouvert, setOuvert] = useState(false);
  const racine = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    racine.current?.querySelector(".simulations-menu button")?.focus();
    const dehors = e => { if (!racine.current?.contains(e.target)) setOuvert(false); };
    const echap = e => { if (e.key === "Escape") { setOuvert(false); racine.current?.querySelector("button")?.focus(); } };
    addEventListener("pointerdown", dehors);
    addEventListener("keydown", echap);
    return () => { removeEventListener("pointerdown", dehors); removeEventListener("keydown", echap); };
  }, [ouvert]);
  const choisir = action => { setOuvert(false); onChoisir(action); };
  return (
    <div className="simulations-plus" ref={racine}>
      <button type="button" id={`simulation-menu-${index}`} className="simulations-icone" aria-label={`Actions sur « ${nom} »`}
        aria-expanded={ouvert} aria-controls={`simulation-actions-${index}`} onClick={() => setOuvert(o => !o)}>
        <Icone taille={18}><circle cx="12" cy="5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="19" r="1.2" /></Icone>
      </button>
      {ouvert && (
        <div className="simulations-menu" id={`simulation-actions-${index}`}>
          <button type="button" onClick={() => choisir("renommer")}>Renommer</button>
          <button type="button" onClick={() => choisir("dupliquer")}>Dupliquer</button>
          <button type="button" onClick={() => choisir("lien")}>Copier le lien</button>
          <hr />
          <button type="button" className="simulations-danger" onClick={() => choisir("supprimer")}>Supprimer</button>
        </div>
      )}
    </div>
  );
}

// Affiché quand la page montre un lien partagé : la saisie du visiteur est de côté, intacte
export function BandeauPartage({ mode }) {
  const [etape, setEtape] = useState(null); // null | "nom" | "revenir" | "continuer"
  const [enregistree, setEnregistree] = useState("");
  const [message, setMessage] = useState("");
  const premier = useRef(null);
  useEffect(() => { if (etape === "revenir" || etape === "continuer") premier.current?.focus(); }, [etape]);
  if (!estPartagee(mode)) return null;

  const liste = etatSimulations(mode).liste;
  const valider = nom => {
    // Réenregistrer sous le nom qu'on vient de lui donner met à jour cette simulation, sans en créer une seconde
    const saisies = saisiesEnCours(mode);
    const retenu = enregistree && memeNom(nom, enregistree)
      ? mettreAJourSimulation(mode, enregistree, undefined, saisies) && enregistree
      : enregistrerSimulation(mode, nom, undefined, saisies);
    if (!retenu) { setMessage(REFUS); return; }
    persister(); marquerPartageEnregistre(mode); setEnregistree(retenu); setEtape(null); setMessage("");
  };
  const revenir = () => { quitterPartage(mode); location.reload(); };
  // Sa saisie à lui redevient celle-ci : il continue là où il l'a enregistrée
  const continuer = () => { adopterPartage(mode); retenirCourante(mode, enregistree); location.reload(); };
  // Sa propre saisie, hors du partage : la remplacer par celle-ci la perdrait si elle n'est enregistrée nulle part
  const siennePerdue = () => { try { return etatSimulations(mode, globalThis.localStorage).nonEnregistree; } catch { return false; } };

  return (
    <section className="bandeau-partage" aria-label="Simulation partagée">
      <span className="bandeau-partage-icone" aria-hidden="true"><IconeLien /></span>
      <div className="bandeau-partage-texte">
        <p className="bandeau-partage-titre">{enregistree ? `Enregistrée sous « ${enregistree} »` : "Simulation reçue par lien"}</p>
        {enregistree ? (
          <p>Continuez avec elle, ou revenez à votre saisie.</p>
        ) : (
          // Sur mobile, la phrase courte suffit : l'avertissement revient au moment de quitter
          <p>Votre saisie est mise de côté, intacte.<span className="bandeau-partage-suite"> Ce que vous changez ici n'est pas gardé si vous revenez à votre saisie.</span></p>
        )}
        {etape === "nom" && (
          <FormulaireNom id={`partage-nom-${mode}`} initial={enregistree || nomPropose(mode, liste, saisiesEnCours(mode))} libelle="Nom de la simulation"
            aide="Proposé d'après la simulation ; modifiable."
            avertir={nom => (enregistree && memeNom(nom, enregistree) ? "" : nomPris(liste, nom))}
            action={nom => (enregistree && memeNom(nom, enregistree) ? "Mettre à jour" : "Enregistrer")}
            onValider={valider} onAnnuler={() => setEtape(null)} />
        )}
        {etape === "revenir" && (
          <div className="simulations-confirme" role="group" aria-label="Revenir à votre saisie">
            <p>Vos changements sur la simulation reçue seront perdus.</p>
            <div className="simulations-boutons">
              <button ref={premier} type="button" className="btn-plein" onClick={() => setEtape("nom")}>L'enregistrer d'abord</button>
              <button type="button" className="btn-contour" onClick={revenir}>Revenir sans enregistrer</button>
              <button type="button" className="btn-lien" onClick={() => setEtape(null)}>Annuler</button>
            </div>
          </div>
        )}
        {etape === "continuer" && (
          <div className="simulations-confirme" role="group" aria-label="Continuer avec cette simulation">
            <p>Votre propre saisie n'est enregistrée nulle part : elle sera remplacée par celle-ci.</p>
            <div className="simulations-boutons">
              <button ref={premier} type="button" className="btn-plein" onClick={continuer}>Continuer quand même</button>
              <button type="button" className="btn-lien" onClick={() => setEtape(null)}>Annuler</button>
            </div>
          </div>
        )}
        <p role="status" className="simulations-message">{message}</p>
      </div>
      {etape === null && (
        <div className="simulations-boutons bandeau-partage-actions">
          {enregistree
            ? <button type="button" className="btn-plein" onClick={() => (siennePerdue() ? setEtape("continuer") : continuer())}>Continuer avec celle-ci</button>
            : <button type="button" className="btn-plein" onClick={() => setEtape("nom")}><IconeEnregistrer /> <span>Enregistrer<span className="bandeau-partage-suite"> dans mes simulations</span></span></button>}
          <button type="button" className="btn-contour"
            onClick={() => (partageModifie(mode) ? setEtape("revenir") : revenir())}>Revenir à ma saisie</button>
        </div>
      )}
    </section>
  );
}

export default function Simulations({ mode }) {
  const perimee = useAutreOnglet(mode);
  // La liste vit dans le navigateur : chaque écriture redessine, même quand le message affiché ne change pas
  const [, rafraichir] = useReducer(n => n + 1, 0);
  // Une seule action en cours à la fois : { type: "enregistrer" | "renommer" | "ouvrir" | "enregistrer-ouvrir", nom }
  const [action, setAction] = useState(null);
  const [message, setMessage] = useState("");
  const [annulable, setAnnulable] = useState(null); // dernière suppression : { simulation, place }
  const [deplie, setDeplie] = useState(false); // sur mobile seulement : la liste est repliée par défaut
  const retour = useRef(null); // id du bouton qui rendra le focus après une action
  const confirme = useRef(null);
  const etat = etatSimulations(mode);
  const { liste, affichees, courante, modifiee, nonEnregistree, saisies } = etat;

  useEffect(() => { if (action?.type === "ouvrir") confirme.current?.focus(); }, [action]);
  // La suppression reste annulable quelques secondes
  useEffect(() => {
    if (!annulable) return undefined;
    const minuterie = setTimeout(() => setAnnulable(null), 8000);
    return () => clearTimeout(minuterie);
  }, [annulable]);

  const rendreFocus = () => requestAnimationFrame(() => document.getElementById(retour.current ?? "")?.focus());
  const demander = (type, nom, depuis) => { retour.current = depuis; setAction({ type, nom }); setMessage(""); };
  const fermer = () => { setAction(null); rendreFocus(); };
  const ouvrir = nom => { if (ouvrirSimulation(mode, nom)) location.reload(); else setMessage(REFUS); };
  const enregistrer = (nom, suite) => {
    const retenu = enregistrerSimulation(mode, nom);
    if (!retenu) { setMessage(REFUS); return; }
    persister();
    rafraichir();
    setAction(null);
    setMessage(`Enregistrée sous « ${retenu} ».`);
    if (suite) ouvrir(suite); else rendreFocus();
  };
  const mettreAJour = () => {
    if (!mettreAJourSimulation(mode, courante)) { setMessage(REFUS); return; }
    persister();
    rafraichir();
    setMessage(`« ${courante} » mise à jour.`);
    rendreFocus();
  };
  const choisir = (type, nom, index) => {
    const depuis = `simulation-menu-${index}`;
    rafraichir();
    if (type === "renommer") demander("renommer", nom, depuis);
    if (type === "dupliquer") {
      const copie = dupliquerSimulation(mode, nom);
      setMessage(copie ? `Copiée sous « ${copie} ».` : REFUS);
    }
    if (type === "lien") {
      const lien = lienSimulation(mode, nom, adresse());
      navigator.clipboard?.writeText(lien ?? "").then(
        () => setMessage(`Lien de « ${nom} » copié. Il contient ses montants.`),
        () => setMessage("Copie impossible : ouvrez la simulation et utilisez Partager."),
      );
    }
    if (type === "supprimer") {
      const retire = supprimerSimulation(mode, nom);
      if (retire) { setAnnulable(retire); setMessage(""); document.getElementById("simulations-enregistrer-" + mode)?.focus(); }
      else setMessage(REFUS);
    }
  };
  const annulerSuppression = () => {
    const nom = annulable && restaurerSimulation(mode, annulable.simulation, annulable.place);
    setMessage(!nom ? REFUS : nom === annulable.simulation.nom ? `« ${nom} » est revenue.` : `Revenue sous « ${nom} » : son nom avait été repris.`);
    rafraichir();
    setAnnulable(null);
  };

  // Pendant un lien partagé, le bandeau remplace la liste : en ouvrir une écrirait dans la simulation partagée
  if (estPartagee(mode)) return null;

  const formulaireEnregistrer = (suite = "") => (
    <FormulaireNom id={`simulation-nom-${mode}`} initial={nomPropose(mode, liste, saisies)} libelle="Nom de la simulation"
      aide="Proposé d'après votre saisie ; modifiable."
      avertir={nom => nomPris(liste, nom)}
      action={() => (suite ? "Enregistrer puis ouvrir" : "Enregistrer")}
      onValider={nom => enregistrer(nom, suite)} onAnnuler={fermer} />
  );

  // La ligne d'état, toujours visible, même liste repliée
  const resume = perimee ? "Page à recharger"
    : liste.length === 0 ? "Aucune pour l'instant"
    : modifiee ? `« ${courante} » modifiée`
    : affichees.size ? `Affichée : ${[...affichees][0]}`
    : nonEnregistree ? "Saisie non enregistrée" : "Valeurs de départ";
  const ton = perimee || modifiee || nonEnregistree ? "attention" : affichees.size ? "ok" : "neutre";

  return (
    <section className={`simulations${deplie || perimee || liste.length === 0 ? " deplie" : ""}`} aria-labelledby={`simulations-titre-${mode}`}>
      <div className="simulations-entete">
        <div className="simulations-titre">
          <h2 id={`simulations-titre-${mode}`}>Mes simulations {liste.length > 0 && <span>({liste.length})</span>}</h2>
          <p className={`simulations-etat ${ton}`}>{resume}</p>
        </div>
        {!perimee && action?.type !== "enregistrer" && (
          <button type="button" id={"simulations-enregistrer-" + mode} className="btn-contour simulations-enregistrer"
            onClick={() => { demander("enregistrer", null, "simulations-enregistrer-" + mode); setDeplie(true); }}>
            <IconeEnregistrer /> <span className="simulations-enregistrer-texte">Enregistrer</span>
          </button>
        )}
        {!perimee && liste.length > 0 && (
          <button type="button" className="simulations-icone simulations-deplier" aria-expanded={deplie}
            aria-controls={`simulations-corps-${mode}`} aria-label={deplie ? "Replier mes simulations" : "Voir mes simulations"}
            onClick={() => setDeplie(d => !d)}>
            <Icone taille={18}><path d={deplie ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></Icone>
          </button>
        )}
      </div>

      <div className="simulations-corps" id={`simulations-corps-${mode}`}>
        {perimee ? (
          <div className="simulations-bloc simulations-modifiee">
            <p><strong>La saisie a changé dans un autre onglet.</strong> Rechargez la page avant d'enregistrer ou d'ouvrir une simulation.</p>
            <div className="simulations-boutons">
              <button type="button" className="btn-plein" onClick={() => location.reload()}>Recharger la page</button>
            </div>
          </div>
        ) : (
          <>
          {liste.length === 0 && action?.type !== "enregistrer" && (
            <p className="simulations-vide">Enregistrez cette saisie pour la retrouver, et comparer un autre TJM ou une autre situation sans rien perdre. Tout reste dans ce navigateur, sans compte.</p>
          )}
          {action?.type === "enregistrer" && <div className="simulations-bloc">{formulaireEnregistrer()}</div>}

          {modifiee && action === null && (
            <div className="simulations-bloc simulations-modifiee">
              <p><strong>Modifiée depuis l'enregistrement.</strong> Mettez-la à jour pour garder ces changements.</p>
              <div className="simulations-boutons">
                <button type="button" className="btn-plein" onClick={mettreAJour}>Mettre à jour « {courante} »</button>
                <button type="button" className="btn-lien" id={`simulations-nouvelle-${mode}`}
                  onClick={() => demander("enregistrer", null, `simulations-nouvelle-${mode}`)}>Enregistrer comme nouvelle</button>
              </div>
            </div>
          )}

          {liste.length > 0 && (
            <ul>
              {liste.map(({ nom, saisies: s }, i) => (
                <li key={nom} className={affichees.has(nom) || nom === courante ? "courante" : undefined}>
                  {action?.type === "renommer" && action.nom === nom ? (
                    <FormulaireNom id={`simulation-renommer-${i}`} initial={nom} libelle={`Nouveau nom de « ${nom} »`}
                      avertir={n => (trouver(liste, n) && n.toLocaleLowerCase("fr") !== nom.toLocaleLowerCase("fr") ? "Ce nom est déjà pris." : "")}
                      action={() => "Renommer"}
                      onValider={n => { if (renommerSimulation(mode, nom, n)) { rafraichir(); fermer(); } else setMessage("Ce nom est vide ou déjà pris."); }}
                      onAnnuler={fermer} />
                  ) : action?.type === "enregistrer-ouvrir" && action.nom === nom ? (
                    formulaireEnregistrer(nom)
                  ) : action?.type === "ouvrir" && action.nom === nom && modifiee && nom === courante ? (
                    <div className="simulations-confirme" role="group" aria-label={`Revenir à « ${nom} »`}>
                      <p><strong>Revenir à la version enregistrée de « {nom} » ?</strong> Vos changements seront perdus.</p>
                      <div className="simulations-boutons">
                        <button ref={confirme} type="button" className="btn-plein" onClick={() => ouvrir(nom)}>Revenir à cette version</button>
                        <button type="button" className="btn-contour" onClick={() => setAction({ type: "enregistrer-ouvrir", nom })}>Enregistrer à part d'abord</button>
                        <button type="button" className="btn-lien" onClick={fermer}>Annuler</button>
                      </div>
                    </div>
                  ) : action?.type === "ouvrir" && action.nom === nom ? (
                    <div className="simulations-confirme" role="group" aria-label={`Ouvrir « ${nom} »`}>
                      <p><strong>Ouvrir « {nom} » ?</strong> {modifiee
                        ? `Vos changements sur « ${courante} » ne sont pas enregistrés.`
                        : "Votre saisie en cours n'est enregistrée nulle part."}</p>
                      <div className="simulations-boutons">
                        {modifiee
                          ? <button ref={confirme} type="button" className="btn-plein" onClick={() => { if (mettreAJourSimulation(mode, courante)) ouvrir(nom); else setMessage(REFUS); }}>Mettre à jour « {courante} » puis ouvrir</button>
                          : <button ref={confirme} type="button" className="btn-plein" onClick={() => setAction({ type: "enregistrer-ouvrir", nom })}>Enregistrer puis ouvrir</button>}
                        <button type="button" className="btn-contour" onClick={() => ouvrir(nom)}>Ouvrir sans enregistrer</button>
                        <button type="button" className="btn-lien" onClick={fermer}>Annuler</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button type="button" id={`simulation-ouvrir-${i}`} className="simulations-ouvrir" aria-current={affichees.has(nom) || undefined}
                        onClick={() => {
                          if (affichees.has(nom)) return;
                          if (nonEnregistree) demander("ouvrir", nom, `simulation-ouvrir-${i}`); else ouvrir(nom);
                        }}>
                        <span className="simulations-nom">
                          {nom}
                          {affichees.has(nom) && <span className="badge-affichee">Affichée</span>}
                          {modifiee && nom === courante && <span className="badge-modifiee">Modifiée</span>}
                        </span>
                        <span className="simulations-resume">{resumeSimulation(mode, s)}</span>
                      </button>
                      <MenuLigne nom={nom} index={i} onChoisir={type => choisir(type, nom, i)} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {liste.length > 0 && <p className="simulations-note">Gardées dans ce navigateur seulement. Pour les garder ailleurs, copiez leur lien (menu ⋯).</p>}
          </>
        )}
      </div>

      <p role="status" className={`simulations-message${message === REFUS ? " erreur" : ""}`}>{perimee ? "" : message}</p>
      {annulable && (
        <div className="simulations-toast" role="status">
          <span>« {annulable.simulation.nom} » supprimée.</span>
          <button type="button" onClick={annulerSuppression}>Annuler</button>
        </div>
      )}
    </section>
  );
}
