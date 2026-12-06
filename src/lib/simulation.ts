// Assemblage des calculs pour une saisie donnée, et règles de comparaison.
import {
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme,
  PLAFOND_CESU, TAUX_PS_PATRI, foyerDe,
} from "./calculs";
import type { Situation } from "./calculs";

export interface Saisie {
  ca: number; charges: number; loyer: number; cesu: number; salaireBrut: number;
  autresRev: number; parts: number; situation?: Situation; tauxPS: number;
}

// Champs lus pour décider si un scénario est classable
export interface Classable {
  disponible: number;
  tresorerie?: number;
  depassePlafond?: boolean;
  sansActivite?: boolean;
}

// Ajoute le drapeau « sans activité » à un résultat de calcul
const marque = <T extends object>(r: T, sansActivite: boolean) => Object.assign(r, { sansActivite });

// loyer et cesu sont saisis au mois
export function simuler(saisie: Saisie) {
  // Les montants négatifs n'ont pas de sens : ramenés à 0
  const { tauxPS } = saisie;
  const parts = foyerDe({ parts: saisie.parts, situation: saisie.situation }); // foyer fiscal
  const [ca, charges, loyer, cesu, salaireBrut, autresRev] = (
    [saisie.ca, saisie.charges, saisie.loyer, saisie.cesu, saisie.salaireBrut, saisie.autresRev] as number[]
  ).map(v => Math.max(0, v || 0)) as [number, number, number, number, number, number];
  const loyerAnnuel = loyer * 12;
  const cesuSaisi   = cesu * 12;
  // L'excédent au-delà du plafond serait soumis à cotisations et IR : non modélisé, donc non retenu
  const cesuAnnuel  = Math.min(cesuSaisi, PLAFOND_CESU);
  const loyerSasu   = tauxPS > 0 ? loyerAnnuel : 0; // loyer non déductible si PS = 0%
  const depasseCesu = cesuSaisi > PLAFOND_CESU;
  // Sans chiffre d'affaires, il n'y a rien à comparer
  const sansActivite = ca <= 0;

  const sasu          = marque(calcSasu(ca, charges, loyerSasu, cesuAnnuel, salaireBrut, autresRev, parts, tauxPS), sansActivite);
  const eurl          = marque(calcEurl(ca, charges, loyerAnnuel, cesuAnnuel, autresRev, parts), sansActivite);
  const micro         = marque(calcMicro(ca, autresRev, parts), sansActivite);
  const sasuIS        = marque(calcSasuIS(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts), sansActivite);
  const sasuIS_bareme = marque(calcSasuIS_bareme(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts), sansActivite);

  // Calculs fixes pour le tableau comparatif
  const sasuPS0   = marque(calcSasu(ca, charges, 0,           cesuAnnuel, salaireBrut, autresRev, parts, 0), sansActivite);
  const sasuPS186 = marque(calcSasu(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts, TAUX_PS_PATRI), sansActivite);

  // Choisir automatiquement le meilleur régime SASU IS
  const baremeGagne = sasuIS_bareme.disponible > sasuIS.disponible;
  const sasuIS_best = baremeGagne ? sasuIS_bareme : sasuIS;

  return { foyer: parts, loyerAnnuel, cesuAnnuel, cesuSaisi, loyerSasu, depasseCesu,
           sasu, eurl, micro, sasuIS, sasuIS_bareme, sasuPS0, sasuPS186, baremeGagne, sasuIS_best };
}
export type Simulation = ReturnType<typeof simuler>;

export function rangDe(scores: Record<string, number>, id: string): number {
  return Object.entries(scores).sort((a, b) => b[1] - a[1]).findIndex(([k]) => k === id) + 1;
}

// Raison pour laquelle un scénario sort du classement, ou null
export type Motif = "tresorerie" | "plafond" | "activite";
export function motifExclusion(r: Classable): Motif | null {
  if (r.tresorerie !== undefined && r.tresorerie < -0.005) return "tresorerie"; // tolérance d'un demi-centime
  if (r.depassePlafond) return "plafond";         // micro uniquement
  if (r.sansActivite) return "activite";           // CA nul : rien à classer
  return null;
}

// Rang de chaque régime (1 = meilleur net comparable, charges d'exploitation de la micro incluses), null s'il est exclu
export function classer(regimes: Record<string, Classable>, charges = 0): Record<string, number | null> {
  const scores = Object.fromEntries(
    Object.entries(regimes).filter(([, r]) => !motifExclusion(r)).map(([id, r]) => [id, netComparable(id, r.disponible, charges)]),
  );
  return Object.fromEntries(Object.keys(regimes).map(id => [id, id in scores ? rangDe(scores, id) : null]));
}

// Meilleure valeur parmi les scénarios non exclus
export function meilleur(resultats: Classable[], valeurs: number[]): { max: number | null; gagne: boolean[] } {
  const eligibles = resultats.map(r => !motifExclusion(r));
  const retenues  = valeurs.filter((_, i) => eligibles[i]);
  const max       = retenues.length ? Math.max(...retenues) : null;
  return { max, gagne: valeurs.map((v, i) => eligibles[i] && v === max) };
}

// En micro, les charges d'exploitation sont payées sur le net personnel
export function netComparable(key: string, disponible: number, charges: number): number {
  return key === "micro" ? disponible - charges : disponible;
}
