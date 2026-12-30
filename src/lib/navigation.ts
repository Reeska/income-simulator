// Pages du site, dans l'ordre du menu. L'accueil est à la racine, le simulateur sur sa propre page.
export const PAGES = [
  { id: "simulateur", href: "simulateur.html", titre: "Depuis un TJM", court: "TJM" },
  { id: "cdi", href: "equivalent-cdi.html", titre: "Depuis un salaire", court: "Salaire" },
  { id: "assistant", href: "assistant.html", titre: "Avec une IA", court: "IA" },
] as const;
export type IdPage = (typeof PAGES)[number]["id"];

// Avant l'accueil, le simulateur était à la racine : un lien de la page « salaire » (#depuis=…) y arrive encore.
// Renvoie l'adresse du simulateur qui garde ce fragment, ou null s'il n'y a rien à rediriger.
export function redirectionAncienLien(fragment: string): string | null {
  return new URLSearchParams(fragment.replace(/^#/, "")).has("depuis") ? `simulateur.html${fragment.startsWith("#") ? fragment : `#${fragment}`}` : null;
}
