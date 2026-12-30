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
      ["Signaler une erreur", `${DEPOT}/issues`],
      ["Brancher votre IA (MCP)", "assistant.html"],
    ],
  },
];

// Marque GitHub (Octicons, licence MIT)
const LOGO_GITHUB = "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z";

export default function Pied() {
  return (
    <footer className="pied">
      <div className="pied-inner">
        <div className="pied-presentation">
          <p><strong>Tedori</strong> · <span lang="ja">手取り</span> : en japonais, ce qui reste en main une fois tout payé.</p>
          <p>Barème {ANNEE_IMPOSITION} (revenus {ANNEE_REVENUS}). Les saisies du simulateur en ligne restent dans votre navigateur.</p>
          <p>Simulation indicative, qui ne remplace pas l'avis d'un expert-comptable.</p>
        </div>
        {COLONNES.map(c => (
          <nav key={c.titre} className="pied-colonne" aria-label={c.titre}>
            <h2>{c.titre}</h2>
            <ul>{c.liens.map(([nom, href]) => <li key={href}><a href={href}>{nom}</a></li>)}</ul>
          </nav>
        ))}
      </div>
      <div className="pied-signature">
        <p>Fait par <a href="https://github.com/Reeska">Reeska</a> · <a href="https://x.com/ReeskaFR">@ReeskaFR</a></p>
        <a className="pied-github" href={DEPOT} aria-label="Code sur GitHub" title="Code sur GitHub">
          <svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={LOGO_GITHUB} /></svg>
        </a>
      </div>
    </footer>
  );
}
