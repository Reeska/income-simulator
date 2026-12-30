import { useState } from "react";

const URL_MCP = "https://tedori.reeska.dev/mcp";
const COMMANDE = `claude mcp add --transport http --scope user income-simulator ${URL_MCP}`;

const Copiable = ({ texte, libelle }) => {
  const [copie, setCopie] = useState(false);
  const copier = () => navigator.clipboard?.writeText(texte).then(() => {
    setCopie(true);
    setTimeout(() => setCopie(false), 2000);
  });
  return (
    <div className="mcp-copiable">
      <code>{texte}</code>
      <button type="button" onClick={copier} aria-label={`Copier ${libelle}`}>{copie ? "Copié" : "Copier"}</button>
    </div>
  );
};

export const SectionMcp = () => (
  <section className="mcp" aria-labelledby="h-mcp">
    <h2 id="h-mcp">Utiliser avec votre assistant IA</h2>
    <p>
      Le simulateur est aussi un serveur MCP : un assistant compatible peut faire les calculs pour vous,
      comparer les statuts et chercher à partir de quel montant le meilleur choix change.
    </p>
    <p className="mcp-exemple">
      « Avec 90 000 € de chiffre d'affaires, seul sans enfant, quel statut me laisse le plus ?
      Et à partir de quel salaire en SASU cela change-t-il ? »
    </p>

    <h3>Adresse du serveur</h3>
    <p>
      MCP est un standard ouvert, pris en charge par Claude, ChatGPT, Le Chat de Mistral ou Cursor, entre autres
      (selon l'offre). Dans les réglages de votre assistant, ajoutez un connecteur ou serveur MCP avec cette adresse :
    </p>
    <Copiable texte={URL_MCP} libelle="l'adresse du serveur" />

    <h3>Exemple avec Claude Code, en ligne de commande</h3>
    <Copiable texte={COMMANDE} libelle="la commande" />

    <p className="mcp-note">
      Le simulateur en ligne calcule dans votre navigateur. Avec le serveur MCP, les montants sont vus par l'assistant et
      envoyés au serveur, hébergé chez Cloudflare : il ne les enregistre pas. Il est public et sans compte.
    </p>
  </section>
);
