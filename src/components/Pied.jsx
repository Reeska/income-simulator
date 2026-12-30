// Pied de page commun à toutes les pages : ce qu'est Tedori, les sources officielles et le projet.
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../lib/bareme2027";

const DEPOT = "https://github.com/Reeska/income-simulator";

const COLONNES = [
  {
    titre: "Sources officielles",
    liens: [
      ["impots.gouv.fr", "https://www.impots.gouv.fr/"],
      ["Urssaf", "https://www.urssaf.fr/"],
      ["Mon-entreprise (Urssaf)", "https://mon-entreprise.urssaf.fr/"],
      ["Entreprendre.Service-Public", "https://entreprendre.service-public.gouv.fr/"],
    ],
  },
  {
    titre: "Le projet",
    liens: [
      ["Code sur GitHub", DEPOT],
      ["Signaler une erreur", `${DEPOT}/issues`],
      ["Brancher votre IA (MCP)", "assistant.html"],
    ],
  },
];

export default function Pied() {
  return (
    <footer className="pied">
      <div className="pied-inner">
        <div className="pied-presentation">
          <p><strong>Tedori</strong> · <span lang="ja">手取り</span> : en japonais, ce qui reste en main une fois tout payé.</p>
          <p>Barème {ANNEE_IMPOSITION} (revenus {ANNEE_REVENUS}). Vos saisies restent dans votre navigateur.</p>
          <p>Simulation indicative, qui ne remplace pas l'avis d'un expert-comptable.</p>
        </div>
        {COLONNES.map(c => (
          <nav key={c.titre} className="pied-colonne" aria-label={c.titre}>
            <h2>{c.titre}</h2>
            <ul>{c.liens.map(([nom, href]) => <li key={href}><a href={href}>{nom}</a></li>)}</ul>
          </nav>
        ))}
      </div>
      <p className="pied-signature">Fait par <a href="https://github.com/Reeska">Reeska</a></p>
    </footer>
  );
}
