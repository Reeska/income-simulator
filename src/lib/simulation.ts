// Assemblage des calculs pour une saisie donnée, et règles de comparaison.
import {
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme, calcEurlIS, calcEurlIS_optimal, salaireSasuIS_optimal,
  PLAFOND_CESU, TAUX_PS_PATRI, foyerDe,
} from "./calculs";
import type { Situation } from "./calculs";

// Convention de mise à disposition du bureau à domicile :
// - "aucune" : la société ne verse rien
// - "gratuite" : mise à disposition gratuite, la société rembourse les frais réels d'occupation (non imposables)
// - "loyer" : la société verse un loyer (revenu foncier imposable)
export const CONVENTIONS = ["aucune", "gratuite", "loyer"] as const;
export type Convention = (typeof CONVENTIONS)[number];

export interface Saisie {
  ca: number; charges: number; loyer: number; cesu: number; salaireBrut: number | null; // absent : aucun en SASU IR, choisi automatiquement en SASU IS
  autresRev: number; parts: number; situation?: Situation; tauxPS: number;
  revEtrangers?: number;   // revenus étrangers au taux effectif, à l'année
  alterneSeule?: boolean;  // tous les enfants en résidence alternée (case T réduite, plafond divisé par 2)
  convention?: Convention; // "loyer" par défaut
  frais?: number;          // frais d'occupation remboursés, au mois (convention gratuite)
  remunGerant?: number | null; // rémunération nette du gérant en EURL à l'IS, à l'année ; absente : choisie automatiquement
  capital?: number;        // EURL à l'IS : capital, primes d'émission et compte courant d'associé
  revActivite?: number;    // autres revenus d'activité en France, à l'année : ne servent qu'à la taxe PUMa
  exonerePuma?: boolean;   // conjoint marié ou pacsé au-dessus du seuil d'activité, ou retraite, rente, chômage perçus
  // Micro au-delà du plafond une seule année (1re année, année exceptionnelle) : le régime est conservé,
  // la sortie n'intervient qu'après deux années consécutives de dépassement
  depassementPonctuel?: boolean;
}

// Champs lus pour décider si un scénario est classable
export interface Classable {
  disponible: number;
  tresorerie?: number;
  depassePlafond?: boolean;
  depassementTolere?: boolean; // dépassement ponctuel déclaré : la micro reste classée
  sansActivite?: boolean;
}

// Ajoute le drapeau « sans activité » à un résultat de calcul
const marque = <T extends object>(r: T, sansActivite: boolean) => Object.assign(r, { sansActivite });

// loyer, cesu et frais sont saisis au mois
export function simuler(saisie: Saisie) {
  // Les montants négatifs n'ont pas de sens : ramenés à 0
  const { tauxPS } = saisie;
  const parts = foyerDe({ parts: saisie.parts, situation: saisie.situation, alterneSeule: saisie.alterneSeule, etranger: saisie.revEtrangers }); // foyer fiscal
  const [ca, charges, loyer, cesu, salaireSaisi, autresRev, frais] = (
    [saisie.ca, saisie.charges, saisie.loyer, saisie.cesu, saisie.salaireBrut, saisie.autresRev, saisie.frais] as number[]
  ).map(v => Math.max(0, v || 0)) as [number, number, number, number, number, number, number];
  const salaireBrut = salaireSaisi; // SASU IR : 0 tant que rien n'est saisi
  const convention  = saisie.convention ?? "loyer";
  const loyerAnnuel = convention === "loyer" ? loyer * 12 : 0;
  const fraisAnnuel = convention === "gratuite" ? frais * 12 : 0;
  const cesuSaisi   = cesu * 12;
  // L'excédent au-delà du plafond serait soumis à cotisations et IR : non modélisé, donc non retenu
  const cesuAnnuel  = Math.min(cesuSaisi, PLAFOND_CESU);
  // Sans activité professionnelle (PS = 0 %), pas de convention de mise à disposition en SASU IR
  const loyerSasu   = tauxPS > 0 ? loyerAnnuel : 0;
  const fraisSasu   = tauxPS > 0 ? fraisAnnuel : 0;
  // CESU et frais remboursés : même traitement (charge société, non imposables pour le dirigeant)
  const exonere     = cesuAnnuel + fraisAnnuel;
  const depasseCesu = cesuSaisi > PLAFOND_CESU;
  const puma = { activite: Math.max(0, saisie.revActivite || 0), exonere: !!saisie.exonerePuma };
  // Sans chiffre d'affaires, il n'y a rien à comparer
  const sansActivite = ca <= 0;

  const sasu          = marque(calcSasu(ca, charges, loyerSasu, cesuAnnuel + fraisSasu, salaireBrut, autresRev, parts, tauxPS, puma), sansActivite);
  const eurl          = marque(calcEurl(ca, charges, loyerAnnuel, exonere, autresRev, parts), sansActivite);
  const micro         = Object.assign(marque(calcMicro(ca, autresRev, parts), sansActivite),
                                      { depassementTolere: !!saisie.depassementPonctuel });
  const salaireAuto   = saisie.salaireBrut == null;
  const salaireIS     = salaireAuto ? salaireSasuIS_optimal(ca, charges, loyerAnnuel, exonere, autresRev, parts, puma) : salaireBrut;
  const sasuIS        = marque(calcSasuIS(ca, charges, loyerAnnuel, exonere, salaireIS, autresRev, parts, puma), sansActivite);
  const sasuIS_bareme = marque(calcSasuIS_bareme(ca, charges, loyerAnnuel, exonere, salaireIS, autresRev, parts, puma), sansActivite);

  const capital       = Math.max(0, saisie.capital || 0);
  const auto          = saisie.remunGerant == null;
  const remuneration  = Math.max(0, saisie.remunGerant || 0);
  const eurlISImposee = (bareme: boolean) => calcEurlIS(ca, charges, loyerAnnuel, exonere, remuneration, capital, autresRev, parts, bareme, puma);
  const eurlISChoix   = () => { const pfu = eurlISImposee(false), bareme = eurlISImposee(true); return bareme.disponible > pfu.disponible ? bareme : pfu; };
  const eurlIS        = marque(Object.assign(
    auto ? calcEurlIS_optimal(ca, charges, loyerAnnuel, exonere, capital, autresRev, parts, puma) : eurlISChoix(), { auto }), sansActivite);

  // Calculs fixes pour le tableau comparatif
  const sasuPS186 = marque(calcSasu(ca, charges, loyerAnnuel, exonere, salaireBrut, autresRev, parts, TAUX_PS_PATRI, puma), sansActivite);

  // Choisir automatiquement le meilleur régime SASU IS
  const baremeGagne = sasuIS_bareme.disponible > sasuIS.disponible;
  const sasuIS_best = baremeGagne ? sasuIS_bareme : sasuIS;

  return { foyer: parts, convention, loyerAnnuel, fraisAnnuel, cesuAnnuel, cesuSaisi, loyerSasu, fraisSasu, depasseCesu,
           sasu, eurl, micro, sasuIS, sasuIS_bareme, sasuPS186, baremeGagne, sasuIS_best, salaireAuto, eurlIS };
}
export type Simulation = ReturnType<typeof simuler>;

export function rangDe(scores: Record<string, number>, id: string): number {
  return Object.entries(scores).sort((a, b) => b[1] - a[1]).findIndex(([k]) => k === id) + 1;
}

// Raison pour laquelle un scénario sort du classement, ou null
export type Motif = "tresorerie" | "plafond" | "activite";
export function motifExclusion(r: Classable): Motif | null {
  if (r.tresorerie !== undefined && r.tresorerie < -0.005) return "tresorerie"; // tolérance d'un demi-centime
  if (r.depassePlafond && !r.depassementTolere) return "plafond"; // micro uniquement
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
