// Serveur MCP local : le client (Claude Code, Claude Desktop) le lance et dialogue par stdin/stdout.
// Ne rien écrire sur stdout ici : le canal est réservé au protocole.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { creerServeur } from "./serveur";

// TEDORI_SITE : autre adresse pour les liens de partage (par défaut, le site en ligne)
serveStdio(() => creerServeur(process.env.TEDORI_SITE));
