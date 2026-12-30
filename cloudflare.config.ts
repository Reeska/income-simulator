// Site statique et serveur MCP sur la même adresse. Déploiement : npm run deploy:cloudflare
import { defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "tedori",
    entrypoint,
    compatibilityDate: "2026-12-01",
    // /mcp va au Worker, tout le reste aux fichiers du site
    assets: { runWorkerFirst: ["/mcp"] },
    // L'ancienne adresse reste servie : les assistants déjà branchés appellent son /mcp
    domains: ["tedori.reeska.dev", "tedori.swinv.com"],
    workersDev: false,
    previewUrls: false,
    // Pas de journaux : ils pourraient contenir les montants saisis
    observability: { enabled: false },
  },
});
