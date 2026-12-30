import { createRoot } from "react-dom/client";
import "./App.css";
import PageCdi from "./components/PageCdi.jsx";
import { ouvrirPartage } from "./lib/partage";

ouvrirPartage("salaire");
createRoot(document.getElementById("root")).render(<PageCdi />);
