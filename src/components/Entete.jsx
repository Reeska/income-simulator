// En-tête commun aux trois pages : un lien par page, la page courante signalée
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../lib/bareme2027";

const PAGES = [
  { id: "simulateur", href: "./", titre: "Simuler à partir d'un TJM" },
  { id: "cdi", href: "equivalent-cdi.html", titre: "Passer de CDI à freelance" },
  { id: "assistant", href: "assistant.html", titre: "Utiliser avec une IA" },
];

export default function Entete({ page, sousTitre }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">€</span>
          <div className="brand-text">
            <h1>Simulateur de revenu freelance</h1>
            <p>{sousTitre}</p>
          </div>
        </div>
        <span className="badge">Barème {ANNEE_IMPOSITION} · revenus {ANNEE_REVENUS}</span>
      </div>
      <nav className="navigation" aria-label="Pages du site">
        {PAGES.map(p => (
          <a key={p.id} href={p.href} aria-current={p.id === page ? "page" : undefined}>{p.titre}</a>
        ))}
      </nav>
    </header>
  );
}
