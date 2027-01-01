// Calculs fiscaux et sociaux du simulateur (aucune dépendance à React).

import {
  TRANCHES, COTIS_MICRO, COTIS_MIN_TNS, PLAFOND_MICRO, PLAFOND_CESU, TAUX_PS_FONCIER,
  ABATT_FRAIS_MIN, ABATT_FRAIS_MAX, PLAFOND_DEMI_PART, PLAFOND_ISOLE, DECOTE_TAUX, DECOTE_SEUL, DECOTE_COUPLE, CEHR,
  PASS, COTIS_TNS, PUMA,
} from "./bareme2027";
export { TRANCHES, COTIS_MICRO, COTIS_MIN_TNS, PLAFOND_MICRO, PLAFOND_CESU, TAUX_PS_FONCIER, PUMA };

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
// puis crédit d'impôt sur la part des revenus étrangers.
// `horsBareme` : revenus absents du barème mais compris dans le revenu fiscal de référence (dividendes au PFU,
// abattement de 40 % sur les dividendes). Ils ne comptent que pour la contribution sur les hauts revenus.
export function calcIRDetail(revenuImposable: number, f: Foyer, horsBareme = 0) {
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
  const reference = revenu + Math.max(0, horsBareme);
  const cehr = Math.max(0, Math.min(reference, haut) - bas) * 0.03 + Math.max(0, reference - haut) * 0.04;
  const mondial = brut - decote + cehr;
  // Impôt français correspondant aux revenus étrangers : mondial × étranger / revenu mondial
  const credit = etranger > 0 ? (brut - decote) * etranger / revenu + cehr * etranger / reference : 0;
  return { irParts, plafonnement, brut, decote, cehr, credit, total: mondial - credit };
}

export function calcIR(revenuImposable: number, f: Foyer, horsBareme = 0): number {
  return calcIRDetail(revenuImposable, f, horsBareme).total;
}
// Seul le supplément d'impôt dû à l'activité lui est imputé :
// calcIR(autres + activité) − calcIR(autres)
export function irActivite(revenuFiscal: number, autresRev: number, parts: Foyer, horsBareme = 0) {
  const irFoyer        = calcIR(revenuFiscal, parts, horsBareme);
  const irSansActivite = calcIR(Math.max(0, autresRev), parts);
  return { irFoyer, irSansActivite, ir: irFoyer - irSansActivite };
}
export function getTMI(revenuFiscal: number, f: Foyer): number {
  const { parts, etranger = 0 } = foyerDe(f);
  return TRANCHES.slice().reverse().find(t => (revenuFiscal + etranger) / parts > t.min)?.taux ?? 0;
}

// ── Taxe PUMa (cotisation subsidiaire maladie) ─────────────────────────────
// Due quand les revenus d'activité sont faibles et ceux du capital élevés.
// `activite` : revenus d'activité perçus en France en dehors de la société simulée.
// `exonere` : conjoint marié ou pacsé au-dessus du seuil, ou retraite, rente ou chômage perçus.
export interface SituationPuma { activite?: number; exonere?: boolean }

// `plancher` : un travailleur indépendant ne peut pas retenir moins que la plus faible de ses assiettes minimales
// de cotisations (CSS art. L380-2, 6e alinéa)
export function calcPuma(capital: number, activiteSociete: number, { activite = 0, exonere = false }: SituationPuma = {}, plancher = 0): number {
  if (exonere) return 0;
  const revenus = Math.max(plancher, Math.max(0, activite) + Math.max(0, activiteSociete));
  const reste = Math.max(0, 1 - revenus / PUMA.seuilActivite);
  return PUMA.taux * Math.max(0, Math.min(capital, PUMA.plafond) - PUMA.abattement) * reste;
}

// ── SASU à l'IR — assimilé salarié ────────────────────────────────────────
export const TAUX_PATRONAL = 0.45;
export const TAUX_SALARIAL = 0.23;
export const ABATT_FRAIS   = 0.10;

// 10 % du salaire net, entre le minimum et le plafond légaux (sans pouvoir dépasser le salaire lui-même)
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
export function calcSasu(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number, autresRev: number, parts: Foyer, tauxPS: number, puma: SituationPuma = {}) {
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
  // Taxe PUMa : à 18,6 %, le bénéfice est un revenu du patrimoine, donc du capital (CSS art. L380-2, « bénéfices
  // non commerciaux non professionnels ») ; aux autres taux, il est traité comme un revenu d'activité
  const patrimoine      = tauxPS === TAUX_PS_PATRI;
  const taxePuma        = calcPuma(loyerImp + (patrimoine ? bicFiscal : 0), salaireNet + (patrimoine ? 0 : bicFiscal), puma);
  const disponible      = tresoAvantIR - ir - ps - psFoncier - taxePuma;
  // Note : loyer et remboursements exonérés se neutralisent (charge société = revenu personnel)
  return { cotisPatronales, cotisSalariales, salaireNet, bicFiscal, loyerImp, psFoncier, tresoAvantIR, tresorerie, ps, revenuFiscal, ir, irFoyer, irSansActivite, disponible, taxePuma,
           tmi: getTMI(revenuFiscal, parts) };
}

// ── EURL à l'IR — gérant TNS ─────────────────────────────────────────────
// En EURL à l'IR (régime transparent), la rémunération du gérant N'EST PAS
// déductible du BIC. L'intégralité du bénéfice est imposable au nom du gérant.
// Le gérant paie ses cotisations TNS sur ce bénéfice.

// Taux progressif : interpolé entre les points [assiette en PASS, taux], constant en dehors
function tauxProgressif(points: [number, number][], assiette: number): number {
  const x = assiette / PASS;
  let avant = points[0]!;
  if (x <= avant[0]) return avant[1];
  for (const point of points) {
    if (x <= point[0]) return avant[1] + (point[1] - avant[1]) * (x - avant[0]) / (point[0] - avant[0]);
    avant = point;
  }
  return avant[1];
}

// Cotisations et contributions d'une année complète, pour un revenu avant cotisations
// (bénéfice à l'IR ; rémunération, cotisations et dividendes au-delà du seuil à l'IS)
export function cotisationsTNS(revenu: number) {
  const t = COTIS_TNS;
  const r = Math.max(0, revenu);
  const abattement = Math.min(t.abattement.max * PASS, Math.max(t.abattement.min * PASS, r * t.abattement.taux));
  const assiette = Math.max(0, r - abattement);
  const entre = (min: number, max: number) => Math.min(max, Math.max(min, assiette));
  const plafondMaladie = t.maladie.at(-1)![0] * PASS;
  const base = entre(t.retraiteBase.plancher, Infinity);
  const maladie = Math.min(assiette, plafondMaladie) * tauxProgressif(t.maladie, assiette) + Math.max(0, assiette - plafondMaladie) * t.maladieAuDela;
  const indemnites = entre(t.indemnites.plancher * PASS, t.indemnites.plafond * PASS) * t.indemnites.taux;
  const retraite = Math.min(base, PASS) * t.retraiteBase.taux + Math.max(0, base - PASS) * t.retraiteBase.auDela
    + Math.min(assiette, PASS) * t.retraiteComplementaire.taux
    + Math.max(0, Math.min(assiette, t.retraiteComplementaire.plafond * PASS) - PASS) * t.retraiteComplementaire.auDela;
  const invalidite = entre(t.invalidite.plancher * PASS, PASS) * t.invalidite.taux;
  const famille = assiette * tauxProgressif(t.allocationsFamiliales, assiette);
  const csgNonDeductible = assiette * t.csgNonDeductible;
  const csg = assiette * t.csgDeductible + csgNonDeductible;
  const total = maladie + indemnites + retraite + invalidite + famille + csg + t.formation;
  return { total, csgNonDeductible, sante: maladie + indemnites + invalidite, retraite, famille, csg, formation: t.formation };
}

// Cotisations qui s'ajoutent à une rémunération nette : le revenu avant cotisations R qui la laisse, R − cotisations(R) = net.
// Méthode de la sécante (quelques essais au lieu d'une trentaine par dichotomie). Le dernier résultat est gardé :
// le PFU et le barème demandent la même rémunération l'un après l'autre.
let dernierNet = NaN;
let dernier: ReturnType<typeof cotisationsTNS> & { revenu: number };
function cotisationsSurNet(net: number) {
  if (net <= 0) return { revenu: 0, ...cotisationsTNS(0) };
  if (net === dernierNet) return dernier;
  let r0 = net, e0 = -cotisationsTNS(r0).total;          // écart : R − cotisations(R) − net
  let r1 = r0 - e0, c1 = cotisationsTNS(r1), e1 = r1 - c1.total - net;
  for (let i = 0; i < 50 && Math.abs(e1) > 1e-6; i++) {
    const r2 = r1 - e1 * (r1 - r0) / (e1 - e0);
    r0 = r1; e0 = e1; r1 = r2;
    c1 = cotisationsTNS(r1); e1 = r1 - c1.total - net;
  }
  dernierNet = net;
  return (dernier = { revenu: r1, ...c1 });
}

export function calcEurl(ca: number, charges: number, loyer: number, exonere: number, autresRev: number, parts: Foyer) {
  const bicBrut      = Math.max(0, ca - charges - loyer - exonere); // rémunération NON déductible
  // Sans chiffre d'affaires, il n'y a pas de scénario à chiffrer
  const cotisations  = ca > 0 ? cotisationsTNS(bicBrut) : null;
  const cotisTNS     = cotisations?.total ?? 0;
  const bicNet       = Math.max(0, bicBrut - cotisTNS);   // net après cotis TNS
  // Négative si loyer, CESU, frais remboursés et charges dépassent le CA, ou si le reste ne paie pas le minimum
  const tresorerie   = ca - charges - loyer - exonere - bicNet - cotisTNS;
  // loyer reçu = revenu foncier imposable personnellement
  const loyerImp     = loyerImposable(loyer);
  // La CSG non déductible reste imposable
  const bicImposable = Math.max(0, bicBrut - cotisTNS + (cotisations?.csgNonDeductible ?? 0));
  const revenuFiscal = Math.max(0, bicImposable + autresRev + loyerImp);
  const { ir, irFoyer, irSansActivite } = irActivite(revenuFiscal, autresRev, parts);
  const psFoncier    = loyerImp * TAUX_PS_FONCIER;
  const disponible   = bicNet + loyer + exonere - ir - psFoncier;
  return { tresorerie, cotisTNS, cotisations, bicBrut, bicNet, loyerImp, psFoncier, revenuFiscal, ir, irFoyer, irSansActivite, disponible,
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
// Dividendes : flat tax 31,4 % (PFU) sur le résultat après IS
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
  return { salaireBrut, cotisPatronales, cotisSalariales, salaireNet, tresorerie, resultatFiscal, is };
}

// Partie personnelle, SASU et EURL à l'IS : IR sur salaire ou rémunération du gérant (+ dividendes imposables) + loyer + autres revenus
// salaireImposable : avant la déduction de 10 %, quand il diffère du net perçu
// dividendesImp : part au barème ; dividendesHorsBareme : le reste, qui compte pour la contribution sur les hauts revenus
// capital et activite : revenus retenus pour la taxe PUMa, hors loyer
interface Personnel {
  salaireNet: number; salaireImposable?: number; dividendesImp: number; dividendesHorsBareme: number;
  dividendesNets: number; capital: number; activite: number; puma: SituationPuma; plancherActivite?: number;
}
function netPersonnelIS(p: Personnel, loyer: number, exonere: number, autresRev: number, parts: Foyer) {
  const brutImposable = p.salaireImposable ?? p.salaireNet;
  const salaireImp   = brutImposable - abattementFrais(brutImposable);
  const loyerImp     = loyerImposable(loyer);
  const revenuFiscal = Math.max(0, salaireImp + p.dividendesImp + loyerImp + autresRev);
  const { ir, irFoyer, irSansActivite } = irActivite(revenuFiscal, autresRev, parts, p.dividendesHorsBareme);
  const psFoncier    = loyerImp * TAUX_PS_FONCIER;
  const taxePuma     = calcPuma(p.capital + loyerImp, p.activite, p.puma, p.plancherActivite);
  const disponible   = p.salaireNet + p.dividendesNets + loyer + exonere - ir - psFoncier - taxePuma;
  return { salaireImp, taxePuma, horsBareme: p.dividendesHorsBareme, loyerImp, psFoncier, revenuFiscal, ir, irFoyer, irSansActivite, disponible,
           tmi: getTMI(revenuFiscal, parts) };
}

export function calcSasuIS(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number, autresRev: number, parts: Foyer, puma: SituationPuma = {}) {
  const soc = resultatSasuIS(ca, charges, loyer, exonere, salaireBrut);
  const resultatApresIS = soc.resultatFiscal - soc.is;
  // Dividendes = résultat après IS distribué en totalité (hypothèse simulateur)
  const dividendesBruts = resultatApresIS;
  const pfuDividendes   = dividendesBruts * PFU;
  const dividendesNets  = dividendesBruts - pfuDividendes;
  // Le PFU est libératoire : les dividendes n'entrent pas dans le revenu fiscal
  const perso = netPersonnelIS({ salaireNet: soc.salaireNet, dividendesImp: 0, dividendesHorsBareme: dividendesBruts, dividendesNets,
    capital: dividendesBruts, activite: soc.salaireNet, puma }, loyer, exonere, autresRev, parts);
  return { ...soc, ...perso, resultatApresIS, dividendesBruts, dividendesNets, pfuDividendes };
}


// ── SASU IS — barème progressif (case 2OP) ────────────────────────────────
// Dividendes : abattement 40% sur base IR, PS 18,6% sur brut
// CSG déductible 6,8% du brut (réduit la base IR — simplification : appliquée directement)
const ABATT_DIV    = 0.40;
const PS_DIV       = TAUX_PS_PATRI;    // 18,6% sur brut
const CSG_DEDUCT   = 0.068;            // partie déductible de la CSG

export function calcSasuIS_bareme(ca: number, charges: number, loyer: number, exonere: number, salaireBrut: number, autresRev: number, parts: Foyer, puma: SituationPuma = {}) {
  const soc = resultatSasuIS(ca, charges, loyer, exonere, salaireBrut);
  const dividendesBruts = soc.resultatFiscal - soc.is;
  // PS sur dividendes bruts (pas d'abattement)
  const psDividendes    = dividendesBruts * PS_DIV;
  // Base IR dividendes : abattement 40% + CSG déductible 6,8%
  const dividendesImp   = dividendesBruts * (1 - ABATT_DIV) - dividendesBruts * CSG_DEDUCT;
  const dividendesNets  = dividendesBruts - psDividendes;
  // Le revenu fiscal de référence reprend l'abattement de 40 %
  const perso = netPersonnelIS({ salaireNet: soc.salaireNet, dividendesImp, dividendesHorsBareme: dividendesBruts * ABATT_DIV, dividendesNets,
    capital: dividendesBruts, activite: soc.salaireNet, puma }, loyer, exonere, autresRev, parts);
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
export function calcEurlIS(ca: number, charges: number, loyer: number, exonere: number, remuneration: number, capital: number, autresRev: number, parts: Foyer, bareme = false, puma: SituationPuma = {}) {
  const sansCotisation    = { revenu: 0, total: 0, csgNonDeductible: 0 };
  const surRemuneration   = ca > 0 ? cotisationsSurNet(remuneration) : sansCotisation; // dont le minimum
  const cotisRemuneration = surRemuneration.total;
  const tresorerie        = ca - charges - loyer - exonere - remuneration - cotisRemuneration;
  const resultatFiscal    = Math.max(0, tresorerie);
  const is                = calcIS(resultatFiscal);
  const dividendesBruts   = resultatFiscal - is;
  const dividendesSousSeuil = Math.min(dividendesBruts, Math.max(0, capital) * SEUIL_DIVIDENDES_TNS);
  const dividendesAuDela  = dividendesBruts - dividendesSousSeuil;
  // Ils s'ajoutent à la rémunération dans l'assiette : leurs cotisations sont le supplément dû
  const cotisDividendes   = dividendesAuDela > 0 ? cotisationsTNS(surRemuneration.revenu + dividendesAuDela).total - cotisRemuneration : 0;
  const psDividendes      = dividendesSousSeuil * PS_DIV;
  const irForfaitaire     = bareme ? 0 : dividendesBruts * PFU_IR;
  // Barème : abattement 40 %, et CSG déductible sur la seule part soumise aux prélèvements sociaux.
  // Les cotisations sur dividendes ne sont pas déduites (hypothèse prudente).
  const dividendesImp     = bareme ? dividendesBruts * (1 - ABATT_DIV) - dividendesSousSeuil * CSG_DEDUCT : 0;
  const dividendesNets    = dividendesBruts - cotisDividendes - psDividendes - irForfaitaire;
  const salaireNet        = remuneration;
  const perso = netPersonnelIS({
    salaireNet, salaireImposable: remuneration > 0 ? remuneration + surRemuneration.csgNonDeductible : 0,
    dividendesImp, dividendesHorsBareme: bareme ? dividendesBruts * ABATT_DIV : dividendesBruts, dividendesNets,
    // Les dividendes soumis aux cotisations comptent comme un revenu d'activité
    capital: dividendesSousSeuil, activite: remuneration + dividendesAuDela, puma,
    // Le gérant est indépendant dès que la société a une activité
    plancherActivite: ca > 0 ? COTIS_TNS.retraiteBase.plancher : 0,
  }, loyer, exonere, autresRev, parts);
  return { bareme, tresorerie, resultatFiscal, is, salaireNet, cotisRemuneration, cotisDividendes, dividendesBruts,
           dividendesSousSeuil, dividendesAuDela, psDividendes, irForfaitaire, dividendesImp, dividendesNets, ...perso };
}

// Meilleur net parmi les montants que la société peut financer, de 0 à `max`.
// Le net n'est pas régulier (tranches, décote, minimum de cotisations, taxe PUMa) : une première passe repère
// les sommets, puis trois passes plus fines autour des deux plus hauts.
function chercherMeilleur<C extends { tresorerie: number; disponible: number }>(
  calcul: (montant: number) => C, montantDe: (r: C) => number, max: number,
): C {
  const mieux = (r: C, m: C) => r.tresorerie >= -0.005 && (m.tresorerie < -0.005 || r.disponible > m.disponible + 0.005);
  const essayer = (montant: number) => calcul(Math.min(max, Math.max(0, montant)));
  let meilleure = calcul(0);
  if (max > 0) {
    const pas0 = max / 40;
    const grille = [meilleure, ...Array.from({ length: 40 }, (_, i) => essayer((i + 1) * pas0))];
    const valeur = (r: C) => r.tresorerie >= -0.005 ? r.disponible : -Infinity;
    const sommets = grille
      .filter((r, i) => valeur(r) >= valeur(grille[i - 1] ?? r) && valeur(r) >= valeur(grille[i + 1] ?? r))
      .sort((x, y) => valeur(y) - valeur(x))
      .slice(0, 2);
    for (const sommet of sommets) {
      let local = sommet, pas = pas0;
      for (let passe = 0; passe < 3; passe++) {
        const centre = montantDe(local);
        pas /= 10;
        for (let i = -10; i <= 10; i++) {
          const r = essayer(centre + i * pas);
          if (mieux(r, local)) local = r;
        }
      }
      if (mieux(local, meilleure)) meilleure = local;
    }
  }
  return meilleure;
}

// Rémunération du gérant qui donne le meilleur net, en PFU ou au barème
export function calcEurlIS_optimal(ca: number, charges: number, loyer: number, exonere: number, capital: number, autresRev: number, parts: Foyer, puma: SituationPuma = {}) {
  const calcul = (remuneration: number) => {
    const pfu    = calcEurlIS(ca, charges, loyer, exonere, remuneration, capital, autresRev, parts, false, puma);
    const bareme = calcEurlIS(ca, charges, loyer, exonere, remuneration, capital, autresRev, parts, true, puma);
    return bareme.disponible > pfu.disponible ? bareme : pfu;
  };
  const financable = Math.max(0, ca - charges - loyer - exonere);
  const max = Math.max(0, financable - cotisationsTNS(financable).total);
  return chercherMeilleur(calcul, r => r.salaireNet, max);
}

// Salaire brut annuel du président de SASU à l'IS qui donne le meilleur net, en PFU ou au barème
export function salaireSasuIS_optimal(ca: number, charges: number, loyer: number, exonere: number, autresRev: number, parts: Foyer, puma: SituationPuma = {}): number {
  const calcul = (salaireBrut: number) => {
    const pfu    = calcSasuIS(ca, charges, loyer, exonere, salaireBrut, autresRev, parts, puma);
    const bareme = calcSasuIS_bareme(ca, charges, loyer, exonere, salaireBrut, autresRev, parts, puma);
    return { salaireBrut, tresorerie: pfu.tresorerie, disponible: Math.max(pfu.disponible, bareme.disponible) };
  };
  const max = Math.max(0, ca - charges - loyer - exonere) / (1 + TAUX_PATRONAL);
  return chercherMeilleur(calcul, r => r.salaireBrut, max).salaireBrut;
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
