import { empreinte, navigateur, remplacerSaisies, saisiesEnCours } from "./storage";
import type { Mode, Saisies } from "./storage";

// Simulations enregistrées sous un nom, dans le navigateur seulement : une liste par mode.
// Leurs clés sont hors du préfixe des saisies, pour que « Réinitialiser » et le partage ne les touchent pas.
const CLE = "tedori:simulations:";
export const LONGUEUR_NOM = 60;

export type Simulation = { nom: string; saisies: Saisies };
type Base = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

const estSimulation = (s: unknown): s is Simulation => {
  const { nom, saisies } = (s ?? {}) as Partial<Simulation>;
  return typeof nom === "string" && Array.isArray(saisies)
    && saisies.every(c => Array.isArray(c) && typeof c[0] === "string" && typeof c[1] === "string");
};

export function listerSimulations(mode: Mode, base: Base | null = navigateur()): Simulation[] {
  try {
    const lu: unknown = JSON.parse(base?.getItem(CLE + mode) ?? "[]");
    return Array.isArray(lu) ? lu.filter(estSimulation) : [];
  } catch { return []; }
}

// Renvoie false si le navigateur refuse d'écrire (stockage bloqué ou plein)
function ecrireListe(mode: Mode, liste: Simulation[], base: Base | null): boolean {
  if (!base) return false;
  try { base.setItem(CLE + mode, JSON.stringify(liste)); return true; }
  catch { return false; }
}

// Enregistre la saisie en cours ; un nom déjà pris est remplacé, à sa place dans la liste
export function enregistrerSimulation(mode: Mode, nom: string, base: Base | null = navigateur()): boolean {
  if (!base || !nom.trim()) return false;
  const nouvelle = { nom: nom.trim(), saisies: saisiesEnCours(mode, base) };
  const liste = listerSimulations(mode, base);
  const suite = liste.some(s => s.nom === nouvelle.nom)
    ? liste.map(s => (s.nom === nouvelle.nom ? nouvelle : s))
    : [...liste, nouvelle];
  return ecrireListe(mode, suite, base);
}

// Renvoie false si le nouveau nom est vide ou déjà porté par une autre simulation
export function renommerSimulation(mode: Mode, ancien: string, nom: string, base: Base | null = navigateur()): boolean {
  const nouveau = nom.trim();
  const liste = listerSimulations(mode, base);
  if (!nouveau || (nouveau !== ancien && liste.some(s => s.nom === nouveau))) return false;
  return ecrireListe(mode, liste.map(s => (s.nom === ancien ? { ...s, nom: nouveau } : s)), base);
}

export function supprimerSimulation(mode: Mode, nom: string, base: Base | null = navigateur()): boolean {
  return ecrireListe(mode, listerSimulations(mode, base).filter(s => s.nom !== nom), base);
}

// La liste, avec celle que la page affiche, et si la saisie en cours serait perdue en en ouvrant une autre
export function etatSimulations(mode: Mode, base: Base | null = navigateur()) {
  const liste = listerSimulations(mode, base);
  const saisies = base ? saisiesEnCours(mode, base) : [];
  const affichee = liste.length ? empreinte(mode, saisies) : "";
  const noms = liste.filter(s => empreinte(mode, s.saisies) === affichee).map(s => s.nom);
  return { liste, affichees: new Set(noms), nonEnregistree: saisies.length > 0 && noms.length === 0 };
}

// Met les saisies d'une simulation à la place de la saisie en cours ; la page doit ensuite être rechargée
export function ouvrirSimulation(mode: Mode, nom: string, base: Base | null = navigateur()): boolean {
  const simulation = listerSimulations(mode, base).find(s => s.nom === nom);
  if (!base || !simulation) return false;
  try { remplacerSaisies(mode, simulation.saisies, base); return true; }
  catch { return false; }
}
