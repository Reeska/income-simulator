import { createRoot } from "react-dom/client";
import "./App.css";
import { SectionMcp } from "./components/SectionMcp";

createRoot(document.getElementById("root")).render(
  <div className="app">
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">€</span>
          <div className="brand-text">
            <h1>Simulateur de revenu freelance</h1>
            <p>SASU IR · EURL IR · Micro BNC · SASU IS, comparés sur votre situation</p>
          </div>
        </div>
        <a className="lien-mcp" href="./">← Retour au simulateur</a>
      </div>
    </header>
    <main className="page-mcp">
      <SectionMcp />
    </main>
  </div>
);
