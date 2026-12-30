import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

// Deux cibles : Cloudflare par défaut (site à la racine et Worker, voir cloudflare.config.ts),
// GitHub Pages avec --mode github-pages (site seul, sous /income-simulator/).
export default defineConfig(({ mode }) => {
  const pages = mode === "github-pages";
  return {
    plugins: [react(), ...(pages || mode === "test" ? [] : [cloudflare()])],
    base: pages ? "/income-simulator/" : "/",
    // Quatre pages : l'accueil, le simulateur, l'équivalent CDI et le mode d'emploi du serveur MCP (« mcp » est pris par le serveur)
    environments: { client: { build: { rollupOptions: { input: ["index.html", "simulateur.html", "assistant.html", "equivalent-cdi.html"] } } } },
  };
});
