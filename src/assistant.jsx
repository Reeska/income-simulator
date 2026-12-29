import { createRoot } from "react-dom/client";
import "./App.css";
import Entete from "./components/Entete.jsx";
import { SectionMcp } from "./components/SectionMcp";

createRoot(document.getElementById("root")).render(
  <div className="app">
    <Entete page="assistant" sousTitre="Faites les calculs avec votre assistant IA" />
    <main className="page-mcp">
      <SectionMcp />
    </main>
  </div>
);
