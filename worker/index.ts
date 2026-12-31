// Worker Cloudflare : le serveur MCP sur /mcp. Le site est servi par les fichiers statiques (wrangler.jsonc).
// Sans authentification ni état, et rien n'est journalisé : les requêtes contiennent les revenus du foyer.
import { createMcpHandler } from "@modelcontextprotocol/server";
import { creerServeur } from "../mcp/serveur";

// Une saisie tient en quelques centaines d'octets : inutile d'accepter davantage
const TAILLE_MAX = 64 * 1024;

// Les liens de partage pointent vers le site servi par ce même Worker (production, préversion ou local)
const mcp = createMcpHandler(({ requestInfo }) => creerServeur(requestInfo && new URL(requestInfo.url).origin), { maxRequestBodySize: TAILLE_MAX });

export default {
  fetch(request: Request): Promise<Response> | Response {
    if (new URL(request.url).pathname === "/mcp") return mcp.fetch(request);
    return new Response("Not found", { status: 404 });
  },
};
