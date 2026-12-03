// Assemblage des calculs pour une saisie donnée, et règles de comparaison.
import {
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme,
  PLAFOND_CESU, TAUX_PS_PATRI, foyerDe,
} from "./calculs.js";

// loyer et cesu sont saisis au mois
export function simuler(saisie) {
  // Les montants négatifs n'ont pas de sens : ramenés à 0
  const { tauxPS } = saisie;
  const parts = foyerDe({ parts: saisie.parts, situation: saisie.situation }); // foyer fiscal
  const [ca, charges, loyer, cesu, salaireBrut, autresRev] =
    ["ca", "charges", "loyer", "cesu", "salaireBrut", "autresRev"].map(k => Math.max(0, saisie[k] || 0));
  const loyerAnnuel = loyer * 12;
  const cesuSaisi   = cesu * 12;
  // L'excédent au-delà du plafond serait soumis à cotisations et IR : non modélisé, donc non retenu
  const cesuAnnuel  = Math.min(cesuSaisi, PLAFOND_CESU);
  const loyerSasu   = tauxPS > 0 ? loyerAnnuel : 0; // loyer non déductible si PS = 0%
  const depasseCesu = cesuSaisi > PLAFOND_CESU;

  const sasu          = calcSasu(ca, charges, loyerSasu, cesuAnnuel, salaireBrut, autresRev, parts, tauxPS);
  const eurl          = calcEurl(ca, charges, loyerAnnuel, cesuAnnuel, autresRev, parts);
  const micro         = calcMicro(ca, autresRev, parts);
  const sasuIS        = calcSasuIS(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts);
  const sasuIS_bareme = calcSasuIS_bareme(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts);

  // Calculs fixes pour le tableau comparatif
  const sasuPS0   = calcSasu(ca, charges, 0,           cesuAnnuel, salaireBrut, autresRev, parts, 0);
  const sasuPS186 = calcSasu(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts, TAUX_PS_PATRI);

  // Choisir automatiquement le meilleur régime SASU IS
  const baremeGagne = sasuIS_bareme.disponible > sasuIS.disponible;
  const sasuIS_best = baremeGagne ? sasuIS_bareme : sasuIS;

  // Sans chiffre d'affaires, il n'y a rien à comparer
  const sansActivite = ca <= 0;
  for (const r of [sasu, eurl, micro, sasuIS, sasuIS_bareme, sasuPS0, sasuPS186]) r.sansActivite = sansActivite;

  return { foyer: parts, loyerAnnuel, cesuAnnuel, cesuSaisi, loyerSasu, depasseCesu,
           sasu, eurl, micro, sasuIS, sasuIS_bareme, sasuPS0, sasuPS186, baremeGagne, sasuIS_best };
}

export function rangDe(scores, id) {
  return Object.entries(scores).sort((a, b) => b[1] - a[1]).findIndex(([k]) => k === id) + 1;
}

// Raison pour laquelle un scénario sort du classement, ou null
export function motifExclusion(r) {
  if (r.tresorerie < -0.005) return "tresorerie"; // tolérance d'un demi-centime
  if (r.depassePlafond) return "plafond";         // micro uniquement
  if (r.sansActivite) return "activite";           // CA nul : rien à classer
  return null;
}

// Rang de chaque régime (1 = meilleur net), null s'il est exclu
export function classer(regimes) {
  const scores = Object.fromEntries(
    Object.entries(regimes).filter(([, r]) => !motifExclusion(r)).map(([id, r]) => [id, r.disponible]),
  );
  return Object.fromEntries(Object.keys(regimes).map(id => [id, id in scores ? rangDe(scores, id) : null]));
}

// Meilleure valeur parmi les scénarios non exclus
export function meilleur(resultats, valeurs) {
  const eligibles = resultats.map(r => !motifExclusion(r));
  const retenues  = valeurs.filter((_, i) => eligibles[i]);
  const max       = retenues.length ? Math.max(...retenues) : null;
  return { max, gagne: valeurs.map((v, i) => eligibles[i] && v === max) };
}

// En micro, les charges d'exploitation sont payées sur le net personnel
export function netComparable(key, disponible, charges) {
  return key === "micro" ? disponible - charges : disponible;
}
