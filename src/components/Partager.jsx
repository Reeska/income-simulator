// Copie un lien qui rouvre la simulation affichée, montants compris.
// Placé dans le bandeau de la page : le lien rejoue toute la simulation, pas seulement le meilleur choix.
import { useEffect, useRef, useState } from "react";
import { lienPartage } from "../lib/storage";
import { envoyerLien } from "../lib/partage";
import { Icone } from "./Entete.jsx";

export default function Partager({ mode }) {
  const [etat, setEtat] = useState(null); // { avertir } sur mobile, puis { lien, copie }
  const zone = useRef(null);

  // Le message se referme à la touche Échap, au clic ailleurs ou dès qu'une saisie change (le lien ne la contient pas)
  useEffect(() => {
    if (!etat) return undefined;
    const ailleurs = e => { if (!zone.current?.contains(e.target)) setEtat(null); };
    const echap = e => { if (e.key === "Escape") setEtat(null); };
    const ecoutes = [["pointerdown", ailleurs], ["input", ailleurs], ["keydown", echap]];
    for (const [type, fn] of ecoutes) document.addEventListener(type, fn);
    return () => { for (const [type, fn] of ecoutes) document.removeEventListener(type, fn); };
  }, [etat]);

  // « Lien copié » s'efface seul ; le lien à copier à la main reste, le temps de le prendre
  useEffect(() => {
    if (!etat?.copie) return undefined;
    const minuterie = setTimeout(() => setEtat(null), 2500);
    return () => clearTimeout(minuterie);
  }, [etat]);

  // Sur mobile, la mention n'a pas sa place sous l'icône : le premier toucher l'ouvre, avec le bouton qui partage
  const toucher = () => {
    if (!window.matchMedia("(max-width: 639px)").matches) return partager();
    setEtat(etat?.avertir ? null : { avertir: true });
  };

  const partager = async () => {
    let lien = location.origin + location.pathname;
    try { lien = lienPartage(mode, lien); } catch { /* stockage indisponible : lien vers la page seule */ }
    setEtat(null);
    const issue = await envoyerLien(lien, document.title, {
      partager: navigator.share?.bind(navigator),
      tactile: window.matchMedia("(pointer: coarse)").matches,
      copier: async texte => navigator.clipboard.writeText(texte),
    });
    if (issue === "copie" || issue === "manuel") setEtat({ lien, copie: issue === "copie" });
  };

  return (
    <div className="partager" ref={zone}>
      <button type="button" className="btn-principal partager-action-icone" aria-label="Partager ma simulation" onClick={toucher}>
        <Icone taille={17}><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" /></Icone>
        <span className="partager-texte">Partager<span className="partager-suite"> ma simulation</span></span>
      </button>
      <p className="partager-mention">Le lien contient les données du formulaire</p>
      <div role="status">
        {etat?.avertir && <>
          <p>Le lien contient les données du formulaire</p>
          <button type="button" className="btn-principal partager-confirmer" onClick={partager}>Partager le lien</button>
        </>}
        {etat?.lien && <p>{etat.copie ? "Lien copié" : "Copiez ce lien"}</p>}
        {etat?.lien && !etat.copie && <input type="text" readOnly value={etat.lien} aria-label="Lien de la simulation" onFocus={e => e.target.select()} />}
      </div>
    </div>
  );
}
