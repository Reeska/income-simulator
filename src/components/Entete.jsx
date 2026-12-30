// En-tête commun : le nom Tedori, les trois modes, le barème et le choix du thème.
// Sur les pages de mode, un bandeau dit où l'on est et propose l'autre parcours.
import { useState } from "react";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../lib/bareme2027";
import { PAGES } from "../lib/navigation";
import { appliquerTheme, themeAffiche, themeSuivant } from "../lib/theme";

const trace = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" };

export const ICONES_PAGES = {
  simulateur: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2" /></>,
  cdi: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
  assistant: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
};

export const Icone = ({ children, taille = 16 }) => (
  <svg width={taille} height={taille} viewBox="0 0 24 24" {...trace} aria-hidden="true">{children}</svg>
);

export const Logo = () => (
  <span className="brand-mark" aria-hidden="true">
    <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M7 22l6-7 4 4 8-10" /></svg>
  </span>
);

const BoutonTheme = () => {
  const [theme, setTheme] = useState(themeAffiche);
  const basculer = () => { const t = themeSuivant(theme); appliquerTheme(t); setTheme(t); };
  return (
    <button type="button" className="theme-toggle" onClick={basculer}
      aria-label={theme === "sombre" ? "Passer en thème clair" : "Passer en thème sombre"}>
      {theme === "sombre"
        ? <Icone taille={18}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Icone>
        : <Icone taille={18}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></Icone>}
    </button>
  );
};

export default function Entete({ page, bandeau }) {
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="./" aria-label="Tedori, accueil">
            <Logo />
            <span className="brand-text">
              <span className="brand-name">Tedori</span>
              <span className="brand-tagline">Le net du freelance<span className="tagline-suite">, statut par statut</span></span>
            </span>
          </a>
          <nav className="modes" aria-label="Modes">
            {PAGES.map(p => (
              <a key={p.id} href={p.href} aria-current={p.id === page ? "page" : undefined}>
                <Icone>{ICONES_PAGES[p.id]}</Icone>
                <span className="nav-long">{p.titre}</span><span className="nav-court">{p.court}</span>
              </a>
            ))}
          </nav>
          <div className="topbar-actions">
            <span className="badge"><span className="badge-long">Barème </span>{ANNEE_IMPOSITION} · revenus {ANNEE_REVENUS}</span>
            <BoutonTheme />
          </div>
        </div>
      </header>
      {bandeau && (
        <div className="bandeau">
          <div>
            <p className="bandeau-surtitre">{bandeau.surtitre}</p>
            <h1>{bandeau.titre}</h1>
            {bandeau.description && <p className="bandeau-description">{bandeau.description}</p>}
          </div>
          {bandeau.lien && (
            <a className="bandeau-lien" href={bandeau.lien.href}>
              {bandeau.lien.texte} <Icone><path d="M5 12h14M13 6l6 6-6 6" /></Icone>
            </a>
          )}
        </div>
      )}
    </>
  );
}
