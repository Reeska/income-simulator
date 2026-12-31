// Partage la simulation affichée, montants compris, par une fenêtre à la manière de Google Drive :
// l'avertissement, le lien et « Copier le lien ». Le lien rejoue toute la simulation, pas seulement le meilleur choix.
import { useEffect, useId, useRef, useState } from "react";
import { lienPartage } from "../lib/storage";
import { envoyerLien } from "../lib/partage";
import { Icone } from "./Entete.jsx";

export default function Partager({ mode }) {
  const titre = useId(); // le bouton existe en deux endroits selon la largeur : chaque fenêtre a son propre titre
  const fenetre = useRef(null);
  const champ = useRef(null);
  const [lien, setLien] = useState("");
  const [copie, setCopie] = useState(null); // "ok" quand le lien est copié, "manuel" si le navigateur refuse
  const [menuTelephone, setMenuTelephone] = useState(false);

  // « Lien copié » redevient « Copier le lien » au bout d'un moment
  useEffect(() => {
    if (copie !== "ok") return undefined;
    const minuterie = setTimeout(() => setCopie(null), 2500);
    return () => clearTimeout(minuterie);
  }, [copie]);

  // Au passage mobile / ordinateur, l'emplacement qui porte la fenêtre est masqué : ouverte, elle deviendrait
  // invisible tout en bloquant la page. On la ferme.
  useEffect(() => {
    const seuil = window.matchMedia("(max-width: 639px)");
    const refermer = () => fenetre.current?.close();
    seuil.addEventListener("change", refermer);
    return () => seuil.removeEventListener("change", refermer);
  }, []);

  // Un clic sur le fond referme la fenêtre ; Échap la ferme déjà
  useEffect(() => {
    const d = fenetre.current;
    if (!d) return undefined;
    const fond = e => { if (e.target === d) d.close(); };
    d.addEventListener("click", fond);
    return () => d.removeEventListener("click", fond);
  }, []);

  const ouvrir = () => {
    let l = location.origin + location.pathname;
    try { l = lienPartage(mode, l); } catch { /* stockage indisponible : lien vers la page seule */ }
    setLien(l);
    setCopie(null);
    setMenuTelephone(Boolean(navigator.share) && window.matchMedia("(pointer: coarse)").matches);
    fenetre.current?.showModal();
  };
  const fermer = () => fenetre.current?.close();

  const copier = async () => {
    try { await navigator.clipboard.writeText(lien); setCopie("ok"); }
    catch { setCopie("manuel"); champ.current?.select(); }
  };

  // Sur téléphone, le menu de partage du système, avec la copie en secours
  const envoyer = async () => {
    const issue = await envoyerLien(lien, document.title, {
      partager: navigator.share?.bind(navigator),
      tactile: true,
      copier: async texte => navigator.clipboard.writeText(texte),
    });
    if (issue === "copie") setCopie("ok");
    if (issue === "manuel") { setCopie("manuel"); champ.current?.select(); }
  };

  return (
    <div className="partager">
      <button type="button" className="btn-principal partager-action-icone" aria-label="Partager ma simulation" aria-haspopup="dialog" onClick={ouvrir}>
        <Icone taille={17}><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" /></Icone>
        <span className="partager-texte">Partager</span>
      </button>

      <dialog ref={fenetre} className="partager-fenetre" aria-labelledby={titre}>
        <div className="partager-fenetre-entete">
          <h2 id={titre}>Partager ma simulation</h2>
          <button type="button" className="partager-fermer" aria-label="Fermer" onClick={fermer}>
            <Icone><path d="M6 6l12 12M18 6L6 18" /></Icone>
          </button>
        </div>
        <p>Ce lien rouvre la simulation avec toutes les données du formulaire, montants compris. Ne l'envoyez qu'à des personnes qui peuvent les voir.</p>
        <label className="partager-lien">
          <span>Lien de la simulation</span>
          <input ref={champ} type="text" readOnly value={lien} onFocus={e => e.target.select()} />
        </label>
        <p role="status" className="partager-etat">{copie === "manuel" ? "Copie impossible : sélectionnez le lien et copiez-le." : ""}</p>
        <div className="partager-actions">
          {menuTelephone && <button type="button" className="btn-secondaire" onClick={envoyer}>Envoyer…</button>}
          <button type="button" className="btn-principal" onClick={copier}>
            {copie === "ok"
              ? <><Icone><path d="M5 12l5 5L20 7" /></Icone>Lien copié</>
              : <><Icone><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Icone>Copier le lien</>}
          </button>
        </div>
      </dialog>
    </div>
  );
}
