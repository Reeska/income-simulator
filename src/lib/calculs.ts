// Calculs fiscaux et sociaux du simulateur (aucune dépendance à React).

import {
  TRANCHES, COTIS_MICRO, COTIS_MIN_TNS, PLAFOND_MICRO, PLAFOND_CESU, TAUX_PS_FONCIER,
  ABATT_FRAIS_MIN, ABATT_FRAIS_MAX, PLAFOND_DEMI_PART, PLAFOND_ISOLE, DECOTE_TAUX, DECOTE_SEUL, DECOTE_COUPLE, CEHR,
} from "./bareme2027";
export { TRANCHES, COTIS_MICRO, COTIS_MIN_TNS, PLAFOND_MICRO, PLAFOND_CESU, TAUX_PS_FONCIER };

// Le foyer peut être un nombre de parts (situation déduite : couple à partir de 2 parts)
// ou { parts, situation, alterneSeule } avec situation = "seul" | "couple" | "isole" (parent isolé)
// et alterneSeule = tous les enfants sont en résidence alternée (majoration case T réduite de moitié).
// `etranger` : revenus du foyer imposés à l'étranger, ouvrant droit à un crédit d'impôt égal à l'impôt français
// (méthode du taux effectif, ex. convention France–Royaume-Uni art. 24 § 3 a i). Ils comptent pour le taux
// sans être imposés en France, et ne font pas partie du revenu imposable passé aux calculs.
export type Situation = "seul" | "couple" | "isole";
export type Foyer = number | { parts: number; situation?: Situation; alterneSeule?: boolean; etranger?: number };

export function foyerDe(f: Foyer): { parts: number; situation: Situation; alterneSeule: boolean; etranger?: number } {
  const parts = typeof f === "number" ? f : f.parts;
  const situation = (typeof f === "object" && f.situation) || (parts >= 2 ? "couple" : "seul");
  const alterneSeule = typeof f === "object" && !!f.alterneSeule;
  const etranger = (typeof f === "object" && Math.max(0, f.etranger || 0)) || 0;
  return { parts, situation, alterneSeule, ...(etranger > 0 && { etranger }) };
}

// Nombre de parts selon la situation et les enfants à charge (CGI art. 194, BOI-IR-LIQ-10-10-10-30) :
// - résidence exclusive : 0,5 part pour chacun des 2 premiers enfants, 1 part à partir du 3e ;
// - résidence alternée : la moitié, soit 0,25 part pour chacun des 2 premiers, 0,5 à partir du 3e ;
//   le rang se compte après les enfants en résidence exclusive ;
// - parent isolé (case T) : +0,5 part, ou +0,25 si tous les enfants sont en résidence alternée.
// `alternes` est le nombre d'enfants, parmi `enfants`, en résidence alternée.
export function partsFoyer(situation: Situation, enfants: number, alternes = 0): number {
  const base = situation === "couple" ? 2 : 1;
  const n = Math.max(0, Math.floor(enfants));
  const nAlt = Math.min(n, Math.max(0, Math.floor(alternes)));
  const nExcl = n - nAlt;
  let parEnfants = 0;
  for (let rang = 1; rang <= n; rang++) {
    const pleine = rang <= 2 ? 0.5 : 1;
    parEnfants += rang <= nExcl ? pleine : pleine / 2;
  }
  const caseT = situation === "isole" && n >= 1 ? (nExcl >= 1 ? 0.5 : 0.25) : 0;
  return base + parEnfants + caseT;
}

function baremeParts(revenu: number, parts: number) {
  const base = revenu / parts;
  let impot = 0;
  for (const t of TRANCHES) {
    if (base <= t.min) break;
    impot += (Math.min(base, t.max) - t.min) * t.taux;
  }
  return Math.max(0, impot * parts);
}

// Détail du calcul : barème par parts, plafonnement du quotient familial, décote, CEHR,
// puis crédit d'impôt sur la part des revenus étrangers
export function calcIRDetail(revenuImposable: number, f: Foyer) {
  const { parts, situation, alterneSeule, etranger = 0 } = foyerDe(f);
  const couple = situation === "couple";
  const partsBase = couple ? 2 : 1;
  const imposable = Math.max(0, revenuImposable);
  const revenu = imposable + etranger; // revenu mondial, qui fixe le taux

  const irParts = baremeParts(revenu, parts);
  let brut = irParts, plafonnement = 0;
  if (parts > partsBase) {
    const supplement = parts - partsBase;
    // Parent isolé : la case T et le 1er enfant sont plafonnés ensemble (PLAFOND_ISOLE pour une part entière,
    // la moitié si tous les enfants sont en résidence alternée : 0,25 + 0,25 part).
    // Le reste suit le plafond général, au prorata : PLAFOND_DEMI_PART par demi-part, la moitié par quart de part.
    const partIsole = situation === "isole" ? Math.min(supplement, alterneSeule ? 0.5 : 1) : 0;
    const plafond = partIsole * PLAFOND_ISOLE + (supplement - partIsole) * 2 * PLAFOND_DEMI_PART;
    const irBase = baremeParts(revenu, partsBase);
    if (irBase - irParts > plafond) { brut = irBase - plafond; plafonnement = brut - irParts; }
  }
  const decote = Math.min(brut, Math.max(0, (couple ? DECOTE_COUPLE : DECOTE_SEUL) - DECOTE_TAUX * brut));
  const [bas, haut] = couple ? CEHR.couple : CEHR.seul;
  const cehr = Math.max(0, Math.min(revenu, haut) - bas) * 0.03 + Math.max(0, revenu - haut) * 0.04;
  const mondial = brut - decote + cehr;
  // Impôt français correspondant aux revenus étrangers : mondial × étranger / revenu mondial
  const credit = etranger > 0 ? mondial * etranger / revenu : 0;
  return { irParts, plafonnement, brut, decote, cehr, credit, total: mondial - credit };
}

export function calcIR(revenuImposable: number, f: Foyer): number {
  return calcIRDetail(revenuImposable, f).total;
}
// Seul le supplément d'impôt dû à l'activité lui est imputé :
// calcIR(autres + activité) − calcIR(autres)
export function irActivite(revenuFiscal: number, autresRev: number, parts: Foyer) {
  const irFoyer        = calcIR(revenuFiscal, parts);
  const irSansActivite = calcIR(Math.max(0, autresRev), parts);
  return { irFoyer, irSansActivite, ir: irFoyer - irSansActivite };
}
export function getTMI(revenuFiscal: number, f: Foyer): number {
  const { parts, etranger = 0 } = foyerDe(f);
  return TRANCHES.slice().reverse().find(t => (revenuFiscal + etranger) / parts > t.min)?.taux ?? 0;
}

// ── SASU à l'IR — assimilé salarié ────────────────────────────────────────
export const TAUX_PATRONAL = 0.45;
export const TAUX_SALARIAL = 0.23;
export const ABATT_FRAIS   = 0.10;

// 10 % du salaire net, entre 509 € et 14 555 € (sans pouvoir dépasser le salaire lui-même)
export function abattementFrais(salaireNet: number): number {
  return Math.min(salaireNet, Math.max(ABATT_FRAIS_MIN, Math.min(ABATT_FRAIS_MAX, salaireNet * ABATT_FRAIS)));
}
export const TAUX_PS_PRO   = 0.097;  // activité professionnelle
export const TAUX_PS_PATRI = 0.186;  // patrimoine — LFSS 2026 (ex 17,2%)

// SASU à l'IR : régime transparent
// Le salaire du président n'est PAS déductible du BNC fiscal, ni les cotisations patronales et
// salariales associées (confirmé par un expert-comptable) ; le salaire n'est pas imposé une 2e fois.
// Les cotisations restent dues (flux de trésorerie réels)
// exonere : CESU et frais réels remboursés (CMAD gratuite) — charge déductible pour la société,
// non imposables pour le dirigeant
// BNC fiscal = CA - charges - loyer - exonere
// Disponible = CA - charges - cotisPatronales - cotisSalariales + loyer + exonere - IR
export function calcSasu(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number, autresRev: number, parts: Foyer, tauxPS: number) {
  const cotisPatronales = salaireBrut * TAUX_PATRONAL;
  const cotisSalariales = salaireBrut * TAUX_SALARIAL;
  const salaireNet      = salaireBrut - cotisSalariales;
  // BNC fiscal : salaire non déductible
  const bicFiscal       = Math.max(0, ca - charges - loyer - exonere);
  // Base IR : BIC + loyer imposable (micro-foncier 70%) + autres revenus
  const loyerImp        = loyerImposable(loyer);
  const revenuFiscal    = Math.max(0, bicFiscal + loyerImp + autresRev);
  const { ir, irFoyer, irSansActivite } = irActivite(revenuFiscal, autresRev, parts);
  const ps              = bicFiscal * tauxPS;
  // Ce qui reste à la société après loyer, CESU, frais remboursés, salaire et cotisations
  const tresorerie      = ca - charges - loyer - exonere - salaireBrut - cotisPatronales;
  // Trésorerie réelle : on déduit les cotisations sociales (flux cash)
  const tresoAvantIR    = ca - charges - cotisPatronales - cotisSalariales;
  const psFoncier       = loyerImp * TAUX_PS_FONCIER;
  const disponible      = tresoAvantIR - ir - ps - psFoncier;
  // Note : loyer et remboursements exonérés se neutralisent (charge société = revenu personnel)
  return { cotisPatronales, cotisSalariales, salaireNet, bicFiscal, loyerImp, psFoncier, tresoAvantIR, tresorerie, ps, revenuFiscal, ir, irFoyer, irSansActivite, disponible,
           tmi: getTMI(revenuFiscal, parts) };
}

// ── EURL à l'IR — gérant TNS ─────────────────────────────────────────────
// En EURL à l'IR (régime transparent), la rémunération du gérant N'EST PAS
// déductible du BIC. L'intégralité du bénéfice est imposable au nom du gérant.
// Le gérant paie ses cotisations TNS sur ce bénéfice net.
// Cotis TNS ≈ 45 % du net → net = BIC / 1.45 ; cotis = BIC × 0.45/1.45
export const TNS_SUR_NET = 0.45;

// Plancher des cotisations TNS d'une année d'activité. Sans chiffre d'affaires, il n'y a pas de scénario à chiffrer.
const plancherTNS = (ca: number) => (ca > 0 ? COTIS_MIN_TNS : 0);

export function calcEurl(ca: number, charges: number, loyer: number, exonere: number, autresRev: number, parts: Foyer) {
  const bicBrut      = Math.max(0, ca - charges - loyer - exonere); // rémunération NON déductible
  const forfait      = bicBrut - bicBrut / (1 + TNS_SUR_NET);
  const cotisTNS     = Math.max(plancherTNS(ca), forfait);
  const auMinimum    = cotisTNS > forfait;
  const bicNet       = Math.max(0, bicBrut - cotisTNS);   // net après cotis TNS
  // Négative si loyer, CESU, frais remboursés et charges dépassent le CA, ou si le reste ne paie pas le minimum
  const tresorerie   = ca - charges - loyer - exonere - bicNet - cotisTNS;
  // loyer reçu = revenu foncier imposable personnellement
  const loyerImp     = loyerImposable(loyer);
  const revenuFiscal = Math.max(0, bicNet + autresRev + loyerImp);
  const { ir, irFoyer, irSansActivite } = irActivite(revenuFiscal, autresRev, parts);
  const psFoncier    = loyerImp * TAUX_PS_FONCIER;
  const disponible   = bicNet + loyer + exonere - ir - psFoncier;
  return { tresorerie, cotisTNS, auMinimum, bicBrut, bicNet, loyerImp, psFoncier, revenuFiscal, ir, irFoyer, irSansActivite, disponible,
           tmi: getTMI(revenuFiscal, parts) };
}

// ── Micro-entreprise BNC ───────────────────────────────────────────────────
export const ABATT_BNC     = 0.34;

// En micro, pas de personne morale distincte → pas de convention de mise à disposition possible
export function calcMicro(ca: number, autresRev: number, parts: Foyer) {
  const cotisSociales  = ca * COTIS_MICRO;
  const revenuNet      = ca - cotisSociales;
  const baseIR         = ca * (1 - ABATT_BNC);
  const revenuFiscal   = Math.max(0, baseIR + autresRev);
  const { ir, irFoyer, irSansActivite } = irActivite(revenuFiscal, autresRev, parts);
  const disponible     = revenuNet - ir;
  return { cotisSociales, revenuNet, baseIR, revenuFiscal, ir, irFoyer, irSansActivite, disponible,
           tmi: getTMI(revenuFiscal, parts), depassePlafond: ca > PLAFOND_MICRO };
}

// ── SASU à l'IS ────────────────────────────────────────────────────────────
// Salaire déductible du résultat → réduit l'assiette IS
// IS : 15% sur les 42 500 premiers €, 25% au-delà
// Dividendes : flat tax 30% (PFU) sur le résultat après IS
// Loyer : charge déductible société, revenu foncier personnel (micro-foncier −30%)
export const IS_TAUX_REDUIT  = 0.15;
export const IS_TAUX_NORMAL  = 0.25;
export const IS_PLAFOND      = 42500;
export const PFU             = 0.314;  // flat tax dividendes — LFSS 2026 (ex 30%)
export const PFU_IR          = 0.128;  // part IR du PFU (le reste = PS 18,6 %)

export function calcIS(resultat: number): number {
  if (resultat <= 0) return 0;
  const baseReduit = Math.min(resultat, IS_PLAFOND);
  const baseNormal = Math.max(0, resultat - IS_PLAFOND);
  return baseReduit * IS_TAUX_REDUIT + baseNormal * IS_TAUX_NORMAL;
}

// Partie société, commune aux deux modes de taxation des dividendes
function resultatSasuIS(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number) {
  const cotisPatronales = salaireBrut * TAUX_PATRONAL;
  const cotisSalariales = salaireBrut * TAUX_SALARIAL;
  const salaireNet      = salaireBrut - cotisSalariales;
  // Résultat fiscal : salaire ET cotisations patronales déductibles
  const tresorerie      = ca - charges - loyer - exonere - salaireBrut - cotisPatronales;
  const resultatFiscal  = Math.max(0, tresorerie);
  const is              = calcIS(resultatFiscal);
  return { cotisPatronales, cotisSalariales, salaireNet, tresorerie, resultatFiscal, is };
}

// Partie personnelle, SASU et EURL à l'IS : IR sur salaire ou rémunération du gérant (+ dividendes imposables) + loyer + autres revenus
function netPersonnelIS(soc: { salaireNet: number }, dividendesImp: number, dividendesNets: number, loyer: number, exonere: number, autresRev: number, parts: Foyer) {
  const salaireImp   = soc.salaireNet - abattementFrais(soc.salaireNet);
  const loyerImp     = loyerImposable(loyer);
  const revenuFiscal = Math.max(0, salaireImp + dividendesImp + loyerImp + autresRev);
  const { ir, irFoyer, irSansActivite } = irActivite(revenuFiscal, autresRev, parts);
  const psFoncier    = loyerImp * TAUX_PS_FONCIER;
  const disponible   = soc.salaireNet + dividendesNets + loyer + exonere - ir - psFoncier;
  return { salaireImp, loyerImp, psFoncier, revenuFiscal, ir, irFoyer, irSansActivite, disponible,
           tmi: getTMI(revenuFiscal, parts) };
}

export function calcSasuIS(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number, autresRev: number, parts: Foyer) {
  const soc = resultatSasuIS(ca, charges, loyer, exonere, salaireBrut);
  const resultatApresIS = soc.resultatFiscal - soc.is;
  // Dividendes = résultat après IS distribué en totalité (hypothèse simulateur)
  const dividendesBruts = resultatApresIS;
  const pfuDividendes   = dividendesBruts * PFU;
  const dividendesNets  = dividendesBruts - pfuDividendes;
  // Le PFU est libératoire : les dividendes n'entrent pas dans le revenu fiscal
  const perso = netPersonnelIS(soc, 0, dividendesNets, loyer, exonere, autresRev, parts);
  return { ...soc, ...perso, resultatApresIS, dividendesBruts, dividendesNets, pfuDividendes };
}


// ── SASU IS — barème progressif (case 2OP) ────────────────────────────────
// Dividendes : abattement 40% sur base IR, PS 18,6% sur brut
// CSG déductible 6,8% du brut (réduit la base IR — simplification : appliquée directement)
const ABATT_DIV    = 0.40;
const PS_DIV       = TAUX_PS_PATRI;    // 18,6% sur brut
const CSG_DEDUCT   = 0.068;            // partie déductible de la CSG

export function calcSasuIS_bareme(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number, autresRev: number, parts: Foyer) {
  const soc = resultatSasuIS(ca, charges, loyer, exonere, salaireBrut);
  const dividendesBruts = soc.resultatFiscal - soc.is;
  // PS sur dividendes bruts (pas d'abattement)
  const psDividendes    = dividendesBruts * PS_DIV;
  // Base IR dividendes : abattement 40% + CSG déductible 6,8%
  const dividendesImp   = dividendesBruts * (1 - ABATT_DIV) - dividendesBruts * CSG_DEDUCT;
  const dividendesNets  = dividendesBruts - psDividendes;
  const perso = netPersonnelIS(soc, dividendesImp, dividendesNets, loyer, exonere, autresRev, parts);
  return { ...soc, ...perso, dividendesBruts, psDividendes, dividendesNets, dividendesImp };
}

// ── EURL à l'IS — gérant TNS ──────────────────────────────────────────────
// La rémunération nette du gérant et ses cotisations TNS sont déductibles du résultat ; elle est imposée
// comme un salaire, avec la déduction de 10 % (CGI art. 62).
// Dividendes du gérant : la part au-delà de 10 % du capital, des primes d'émission et des sommes en compte
// courant supporte les cotisations TNS (CSS art. L136-3 II) à la place des prélèvements sociaux.
// L'impôt (PFU ou barème avec abattement de 40 %) porte sur la totalité des dividendes.
export const SEUIL_DIVIDENDES_TNS = 0.10;

// `capital` : capital social + primes d'émission + solde moyen annuel du compte courant d'associé
export function calcEurlIS(ca: number, charges: number, loyer: number, exonere: number, remuneration: number, capital: number, autresRev: number, parts: Foyer, bareme = false) {
  const cotisRemuneration = remuneration * TNS_SUR_NET;
  const avantComplement   = ca - charges - loyer - exonere - remuneration - cotisRemuneration;
  const seuil             = Math.max(0, capital) * SEUIL_DIVIDENDES_TNS;
  // Même convention que l'EURL à l'IR : cotisations = 45 % de ce qui reste après elles
  const surDividendes     = (dividendes: number) => Math.max(0, dividendes - seuil) * TNS_SUR_NET / (1 + TNS_SUR_NET);
  // Complément jusqu'au minimum, payé par la société et déductible. Il réduit les dividendes, donc leurs
  // cotisations : on l'ajuste jusqu'à stabilité (l'écart est divisé par 3 au moins à chaque passage)
  let cotisComplement = 0;
  for (let i = 0; i < 30; i++) {
    const resultat = Math.max(0, avantComplement - cotisComplement);
    const suivant = Math.max(0, plancherTNS(ca) - cotisRemuneration - surDividendes(resultat - calcIS(resultat)));
    const stable = Math.abs(suivant - cotisComplement) < 1e-6;
    cotisComplement = suivant;
    if (stable) break;
  }
  const tresorerie        = avantComplement - cotisComplement;
  const resultatFiscal    = Math.max(0, tresorerie);
  const is                = calcIS(resultatFiscal);
  const dividendesBruts   = resultatFiscal - is;
  const dividendesSousSeuil = Math.min(dividendesBruts, seuil);
  const dividendesAuDela  = dividendesBruts - dividendesSousSeuil;
  const cotisDividendes   = surDividendes(dividendesBruts);
  const psDividendes      = dividendesSousSeuil * PS_DIV;
  const irForfaitaire     = bareme ? 0 : dividendesBruts * PFU_IR;
  // Barème : abattement 40 %, et CSG déductible sur la seule part soumise aux prélèvements sociaux.
  // Les cotisations sur dividendes ne sont pas déduites (hypothèse prudente).
  const dividendesImp     = bareme ? dividendesBruts * (1 - ABATT_DIV) - dividendesSousSeuil * CSG_DEDUCT : 0;
  const dividendesNets    = dividendesBruts - cotisDividendes - psDividendes - irForfaitaire;
  const salaireNet        = remuneration;
  const perso = netPersonnelIS({ salaireNet }, dividendesImp, dividendesNets, loyer, exonere, autresRev, parts);
  return { bareme, tresorerie, resultatFiscal, is, salaireNet, cotisRemuneration, cotisDividendes, cotisComplement, dividendesBruts,
           dividendesSousSeuil, dividendesAuDela, psDividendes, irForfaitaire, dividendesImp, dividendesNets, ...perso };
}

// Rémunération qui donne le meilleur net, en PFU ou au barème, parmi celles que la société peut financer.
// Le net n'est pas régulier (tranches, décote, minimum de cotisations) : balayage, puis trois passes plus fines.
export function calcEurlIS_optimal(ca: number, charges: number, loyer: number, exonere: number, capital: number, autresRev: number, parts: Foyer) {
  const calcul = (remuneration: number) => {
    const pfu    = calcEurlIS(ca, charges, loyer, exonere, remuneration, capital, autresRev, parts);
    const bareme = calcEurlIS(ca, charges, loyer, exonere, remuneration, capital, autresRev, parts, true);
    return bareme.disponible > pfu.disponible ? bareme : pfu;
  };
  const max = Math.max(0, ca - charges - loyer - exonere) / (1 + TNS_SUR_NET);
  let meilleure = calcul(0);
  const essayer = (remuneration: number) => {
    const r = calcul(Math.min(max, Math.max(0, remuneration)));
    if (r.tresorerie >= -0.005 && (meilleure.tresorerie < -0.005 || r.disponible > meilleure.disponible + 0.005)) meilleure = r;
  };
  if (max > 0) {
    let pas = max / 100;
    for (let i = 1; i <= 100; i++) essayer(i * pas);
    for (let passe = 0; passe < 3; passe++) {
      const centre = meilleure.salaireNet;
      pas /= 10;
      for (let i = -10; i <= 10; i++) essayer(centre + i * pas);
    }
  }
  return meilleure;
}

// ── CESU préfinancés ──────────────────────────────────────────────────────
// Charge déductible pour la société, exonérée IR + cotisations pour le bénéficiaire
// Plafond d'exonération : voir bareme2027.ts

// ── Micro-foncier ─────────────────────────────────────────────────────────
// Abattement 30% si revenus fonciers annuels ≤ 15 000 € (à apprécier sur l'ensemble des revenus fonciers du foyer)
const PLAFOND_MICRO_FONCIER = 15000;
const ABATT_MICRO_FONCIER   = 0.30;

export function loyerImposable(loyerAnnuel: number): number {
  if (loyerAnnuel <= 0) return 0;
  if (loyerAnnuel <= PLAFOND_MICRO_FONCIER) return loyerAnnuel * (1 - ABATT_MICRO_FONCIER);
  return loyerAnnuel; // régime réel au-delà, supposé sans aucune charge déductible
}
