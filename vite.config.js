import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

// Site à la racine et Worker, voir cloudflare.config.ts. Les tests se passent du moteur Cloudflare.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === "test" ? [] : [cloudflare()])],
  // Quatre pages : l'accueil, le simulateur, l'équivalent CDI et le mode d'emploi du serveur MCP (« mcp » est pris par le serveur)
  environments: { client: { build: { rollupOptions: { input: ["index.html", "depuis-tjm.html", "assistant.html", "depuis-salaire.html"] } } } },
}));
