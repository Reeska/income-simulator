import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { reprendreDuLien } from "./lib/storage";
import { ouvrirPartage } from "./lib/partage";

// Saisie venue de la page « Depuis un salaire » : reprise avant l'affichage, puis retirée de l'adresse
try {
  const demander = () => window.confirm("Reprendre la simulation depuis votre salaire ? Elle remplacera vos saisies du simulateur.");
  if (reprendreDuLien(location.hash, demander)) history.replaceState(null, "", location.pathname + location.search);
} catch { /* stockage indisponible : la page s'affiche avec ses valeurs habituelles */ }
ouvrirPartage("simulateur");

createRoot(document.getElementById("root")).render(<App />);
