// Pied de page commun à toutes les pages : trois colonnes (sources officielles, projet, à propos),
// puis une barre avec la signature et les liens GitHub et X.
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

const LOGO_X = "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

export default function Pied() {
  return (
    <footer className="pied">
      <div className="pied-inner">
        {COLONNES.map(c => (
          <nav key={c.titre} className="pied-colonne" aria-label={c.titre}>
            <h2>{c.titre}</h2>
            <ul>{c.liens.map(([nom, href]) => <li key={href}><a href={href}>{nom}</a></li>)}</ul>
          </nav>
        ))}
        <section className="pied-colonne pied-apropos" aria-labelledby="pied-apropos">
          <h2 id="pied-apropos">À propos</h2>
          <p><strong>Tedori</strong> · <span lang="ja">手取り</span>, « ce qui reste en main » en japonais.</p>
          <p>Barème {ANNEE_IMPOSITION} sur les revenus {ANNEE_REVENUS}. Les saisies du simulateur restent dans votre navigateur.</p>
          <p>Simulation indicative, pas un avis d'expert-comptable.</p>
        </section>
      </div>
      <div className="pied-signature">
        <p>Fait par <a href="https://github.com/Reeska">Reeska</a></p>
        <div className="pied-reseaux">
          <a href={DEPOT} aria-label="Code sur GitHub" title="Code sur GitHub">
            <svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={LOGO_GITHUB} /></svg>
          </a>
          <a href="https://x.com/ReeskaFR" aria-label="@ReeskaFR sur X" title="@ReeskaFR sur X">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d={LOGO_X} /></svg>
          </a>
        </div>
      </div>
    </footer>
  );
}
