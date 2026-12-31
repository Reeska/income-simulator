// Déclaration des outils MCP, indépendante du transport.
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { schemaSimuler, schemaBalayer, schemaTjmEquivalent, outilSimuler, outilBalayer, outilTjmEquivalent, outilHypotheses, SITE } from "./simulateur";

const reponse = (resultat: object) => ({ content: [{ type: "text" as const, text: JSON.stringify(resultat) }] });
const LECTURE_SEULE = { readOnlyHint: true, openWorldHint: false };

// site : adresse du site vers lequel pointent les liens de partage
export function creerServeur(site: string = SITE): McpServer {
  const serveur = new McpServer(
    { name: "income-simulator", version: "1.0.0" },
    { instructions: "Simulateur de revenu net d'un freelance en France (SASU IR, EURL IR, micro BNC, SASU IS). Ne calcule rien toi-même : reprends les montants renvoyés, avec leur année de barème, les exclusions, les alertes et les hypothèses contestées." },
  );

  serveur.registerTool("simuler", {
    title: "Simuler une situation",
    description: "Net disponible de chaque statut pour une situation donnée, avec le détail des prélèvements, le meilleur choix et les scénarios exclus (sans net). Attention aux unités : certains montants sont annuels, d'autres mensuels. Un montant non fourni vaut 0. Donner le chiffre d'affaires, ou bien tjm et joursFactures quand la personne les connaît. lienPartage rouvre la simulation sur le site : le donner tel quel, en précisant qu'il contient les données du formulaire (montants, situation du foyer).",
    inputSchema: schemaSimuler,
    annotations: LECTURE_SEULE,
  }, async saisie => reponse(outilSimuler(saisie, site)));

  serveur.registerTool("balayer", {
    title: "Faire varier un paramètre",
    description: "Calcule le net de chaque statut pour plusieurs valeurs d'un paramètre : pour chercher un salaire optimal (optimum global et par statut), ou la valeur à partir de laquelle le meilleur statut change.",
    inputSchema: schemaBalayer,
    annotations: LECTURE_SEULE,
  }, async saisie => reponse(outilBalayer(saisie)));

  serveur.registerTool("tjm_equivalent", {
    title: "TJM équivalent à un salaire",
    description: "À partir d'un salaire brut annuel (CDI, CDD…), le TJM freelance qui donne le même net après impôt dans chaque statut. Le salarié est calculé pour un non-cadre. Depuis une fiche de paie : prendre le cumul brut annuel (décembre), la valeur et la part employeur des titres-restaurant, les RTT ; demander ce qui manque. Attention aux unités : certains montants sont annuels, d'autres mensuels.",
    inputSchema: schemaTjmEquivalent,
    annotations: LECTURE_SEULE,
  }, async saisie => reponse(outilTjmEquivalent(saisie)));

  serveur.registerTool("hypotheses", {
    title: "Hypothèses du modèle",
    description: "Année du barème, plafonds, hypothèses et limites du simulateur.",
    inputSchema: z.strictObject({}),
    annotations: LECTURE_SEULE,
  }, async () => reponse(outilHypotheses()));

  return serveur;
}
