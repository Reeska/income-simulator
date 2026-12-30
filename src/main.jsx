import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { reprendreDuLien } from "./lib/storage";
import { ouvrirPartage } from "./lib/partage";

// Saisie venue de la page « Depuis un salaire » : reprise avant l'affichage, puis retirée de l'adresse
if (reprendreDuLien(location.hash)) history.replaceState(null, "", location.pathname + location.search);
ouvrirPartage("simulateur");

createRoot(document.getElementById("root")).render(<App />);
