import { createRoot } from "react-dom/client";
import "./App.css";
import Entete from "./components/Entete.jsx";
import { SectionMcp } from "./components/SectionMcp";
import Pied from "./components/Pied.jsx";

createRoot(document.getElementById("root")).render(
  <div className="app">
    <Entete page="assistant" bandeau={{
      surtitre: "Avec une IA",
      titre: "Faites les calculs avec votre assistant IA",
      description: "Claude, ChatGPT, Le Chat ou Cursor : branchez Tedori comme serveur MCP.",
    }} />
    <main className="page-mcp">
      <SectionMcp />
    </main>
    <Pied />
  </div>
);
