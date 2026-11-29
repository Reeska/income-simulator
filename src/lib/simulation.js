// Assemblage des calculs pour une saisie donnée, et règles de comparaison.
import {
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme,
  PLAFOND_CESU, TAUX_PS_PATRI,
} from "./calculs.js";

// loyer et cesu sont saisis au mois
export function simuler({ ca, charges, loyer, cesu, salaireBrut, autresRev, parts, tauxPS }) {
  const loyerAnnuel = loyer * 12;
  const cesuAnnuel  = cesu * 12;
  const loyerSasu   = tauxPS > 0 ? loyerAnnuel : 0; // loyer non déductible si PS = 0%
  const depasseCesu = cesuAnnuel > PLAFOND_CESU;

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

  return { loyerAnnuel, cesuAnnuel, loyerSasu, depasseCesu,
           sasu, eurl, micro, sasuIS, sasuIS_bareme, sasuPS0, sasuPS186, baremeGagne, sasuIS_best };
}

export function rangDe(scores, id) {
  return Object.entries(scores).sort((a, b) => b[1] - a[1]).findIndex(([k]) => k === id) + 1;
}

// En micro, les charges d'exploitation sont payées sur le net personnel
export function netComparable(key, disponible, charges) {
  return key === "micro" ? disponible - charges : disponible;
}
