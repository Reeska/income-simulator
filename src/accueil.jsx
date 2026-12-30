import { createRoot } from "react-dom/client";
import "./App.css";
import PageAccueil from "./components/PageAccueil.jsx";
import { redirectionAncienLien } from "./lib/navigation";

// Un lien de la page « salaire » antérieur à l'accueil vise la racine : il mène au simulateur
const cible = redirectionAncienLien(location.hash);
if (cible) location.replace(cible);
else createRoot(document.getElementById("root")).render(<PageAccueil />);
