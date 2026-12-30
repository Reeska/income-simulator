// Thème clair ou sombre. Sans choix enregistré, celui du système.
// Le même calcul tourne dans un petit script en tête de chaque page HTML, pour éviter un flash au chargement.
export const THEMES = ["clair", "sombre"] as const;
export type Theme = (typeof THEMES)[number];
export const CLE_THEME = "tedori-theme";

const estTheme = (v: unknown): v is Theme => THEMES.includes(v as Theme);

export function themeInitial(enregistre: string | null | undefined, systemeSombre: boolean): Theme {
  return estTheme(enregistre) ? enregistre : systemeSombre ? "sombre" : "clair";
}

export const themeSuivant = (t: Theme): Theme => (t === "sombre" ? "clair" : "sombre");

// Côté navigateur : thème affiché (posé par le script de tête), changement et mémorisation
export function themeAffiche(doc: Document = document): Theme {
  return themeInitial(doc.documentElement.dataset.theme, false);
}

export function appliquerTheme(t: Theme, doc: Document = document, store?: Pick<Storage, "setItem">): void {
  doc.documentElement.dataset.theme = t;
  try { (store ?? localStorage).setItem(CLE_THEME, t); } catch { /* stockage indisponible : le choix vaut pour la page */ }
}
