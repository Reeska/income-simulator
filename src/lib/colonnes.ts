// Colonnes du tableau comparatif : chaque régime est ramené à la même structure,
// que le tableau lit ligne par ligne (plus de cellules écrites à la main par colonne).
import {
  TAUX_PATRONAL, TAUX_SALARIAL, COTIS_MICRO, TAUX_PS_PATRI, PFU, PFU_IR,
  IS_PLAFOND, IS_TAUX_REDUIT, IS_TAUX_NORMAL, SEUIL_DIVIDENDES_TNS,
} from "./calculs";
import type { Situation } from "./calculs";
import { fmt, pctFr } from "./format";
import type { LigneDetail } from "./format";
import { motifExclusion, netComparable } from "./simulation";
import type { Simulation, Motif } from "./simulation";

export interface Montant { total: number; lignes: LigneDetail[] | null }

export interface Colonne {
  key: string;
  label: string;
  sub: string;
  // repose sur une hypothèse contestée, choisie par l'utilisateur (PS à 0 %) : signalé, mais classé comme les autres
  hypothese?: boolean;
  // champs communs à tous les régimes
  r: {
    disponible: number; ir: number; irFoyer: number; irSansActivite: number; revenuFiscal: number; tmi: number;
    psFoncier?: number; taxePuma?: number; horsBareme?: number; tresorerie?: number; depassePlafond?: boolean; depassementTolere?: boolean; sansActivite?: boolean;
  };
  // net comparable entre régimes : en micro, les charges d'exploitation sont payées sur le net
  comparable: number;
  chargesDeductibles: number | null;
  cotisations: Montant;
  psBnc: number;
  is: Montant | null;
  dividendes: (Montant & { libelle: string }) | null;
  // versé par la société au dirigeant hors rémunération : loyer, frais d'occupation remboursés, CESU
  recus: Montant;
  remunerationAuto?: number;  // EURL à l'IS : rémunération annuelle choisie par le simulateur
  salaireAuto?: number;       // SASU à l'IS : salaire brut annuel choisi par le simulateur
  salaireNet: number | null;  // null : régime sans salaire ni rémunération déductible (EURL à l'IR, micro)
}

interface Contexte { charges: number; tauxPS: number }

const moins = (n: number) => `− ${fmt(n)}`;

function cotisationsSalaire(r: { cotisPatronales: number; cotisSalariales: number }): Montant {
  const total = r.cotisPatronales + r.cotisSalariales;
  return {
    total,
    lignes: total > 0 ? [
      { label: `Patronales ~${pctFr(TAUX_PATRONAL)}`, value: moins(r.cotisPatronales), sub: true },
      { label: `Salariales ~${pctFr(TAUX_SALARIAL)}`, value: moins(r.cotisSalariales), sub: true },
      { label: "Total", value: moins(total), bold: true, red: true },
    ] : null,
  };
}

// Loyer, frais remboursés et CESU reçus par le dirigeant, avec leur détail
function recusDe(loyer: number, frais: number, cesu: number): Montant {
  const lignes: LigneDetail[] = [
    ...(loyer > 0 ? [{ label: "Loyer (revenu foncier imposable)", value: `+ ${fmt(loyer)}` }] : []),
    ...(frais > 0 ? [{ label: "Frais d'occupation remboursés (exonérés)", value: `+ ${fmt(frais)}` }] : []),
    ...(cesu > 0 ? [{ label: "CESU (exonérés)", value: `+ ${fmt(cesu)}` }] : []),
  ];
  return { total: loyer + frais + cesu, lignes: lignes.length ? lignes : null };
}

function impotSocietes({ is, resultatFiscal }: { is: number; resultatFiscal: number }): Montant {
  const base = Math.min(resultatFiscal, IS_PLAFOND);
  const auDela = resultatFiscal - IS_PLAFOND;
  return {
    total: is,
    lignes: [
      { label: `15% sur ${fmt(base)}`, value: moins(base * IS_TAUX_REDUIT), sub: true },
      ...(auDela > 0 ? [{ label: `25% sur ${fmt(auDela)}`, value: moins(auDela * IS_TAUX_NORMAL), sub: true }] : []),
      { label: "IS total", value: moins(is), bold: true, red: true },
    ],
  };
}

function cotisationsEurl({ cotisations: c }: Simulation["eurl"]): Montant {
  if (!c) return { total: 0, lignes: null };
  return {
    total: c.total,
    lignes: [
      { label: "Retraite", value: moins(c.retraite), sub: true },
      { label: "Maladie, indemnités journalières, invalidité", value: moins(c.sante), sub: true },
      ...(c.famille > 0 ? [{ label: "Allocations familiales", value: moins(c.famille), sub: true }] : []),
      ...(c.csg > 0 ? [{ label: "CSG-CRDS", value: moins(c.csg), sub: true }] : []),
      { label: "Formation professionnelle", value: moins(c.formation), sub: true },
      { label: "Cotisations TNS", value: moins(c.total), bold: true, red: true },
    ],
  };
}

function colonneEurlIS(r: Simulation["eurlIS"], recus: Montant, deductibles: number): Omit<Colonne, "comparable"> {
  const cotisations = r.cotisRemuneration + r.cotisDividendes;
  const seuil = `${pctFr(SEUIL_DIVIDENDES_TNS)} du capital`;
  return {
    key: "eurlIS", label: "EURL IS", sub: r.bareme ? "Barème 2OP" : "PFU", r,
    chargesDeductibles: deductibles + r.salaireNet + r.cotisRemuneration,
    cotisations: {
      total: cotisations,
      lignes: cotisations > 0 ? [
        { label: r.salaireNet > 0 ? `Sur la rémunération (${pctFr(r.cotisRemuneration / r.salaireNet)} du net)` : "Minimum, sans rémunération", value: moins(r.cotisRemuneration), sub: true },
        { label: `Sur les dividendes au-delà de ${seuil}`, value: moins(r.cotisDividendes), sub: true },
        { label: "Total", value: moins(cotisations), bold: true, red: true },
      ] : null,
    },
    psBnc: 0,
    is: impotSocietes(r),
    dividendes: {
      libelle: r.bareme ? "PS sur dividendes" : "IR forfaitaire et PS sur dividendes",
      total: r.irForfaitaire + r.psDividendes,
      lignes: [
        { label: "Dividendes bruts", value: fmt(r.dividendesBruts) },
        { label: `Dont au-delà de ${seuil} (cotisations)`, value: fmt(r.dividendesAuDela), sub: true },
        ...(r.bareme
          ? [{ label: "Impôt au barème, abattement 40%", value: "dans l'IR", sub: true }]
          : [{ label: `IR forfaitaire ${pctFr(PFU_IR)}`, value: moins(r.irForfaitaire), sub: true }]),
        { label: `PS ${pctFr(TAUX_PS_PATRI)} sur ${fmt(r.dividendesSousSeuil)}`, value: moins(r.psDividendes), sub: true },
        { label: "Dividendes nets, après cotisations", value: fmt(r.dividendesNets), bold: true },
      ],
    },
    recus, salaireNet: r.salaireNet,
    ...(r.auto && !motifExclusion(r) && { remunerationAuto: r.salaireNet }),
  };
}

export function construireColonnes(sim: Simulation, ctx: Contexte): Colonne[] {
  const { sasu, eurl, eurlIS, micro, sasuIS, sasuIS_bareme, sasuIS_best, baremeGagne, loyerAnnuel, loyerSasu, fraisAnnuel, fraisSasu, cesuAnnuel, salaireAuto } = sim;
  const { charges, tauxPS } = ctx;

  const dividendes = baremeGagne
    ? {
        libelle: `PS dividendes (${pctFr(TAUX_PS_PATRI)})`,
        total: sasuIS_bareme.psDividendes,
        lignes: [
          { label: "Dividendes bruts", value: fmt(sasuIS_bareme.dividendesBruts) },
          { label: `PS ${pctFr(TAUX_PS_PATRI)}`, value: moins(sasuIS_bareme.psDividendes), sub: true },
          { label: "Abattement IR 40%", value: "−40% base IR", sub: true },
          { label: "CSG déductible 6,8%", value: "−6,8% base IR", sub: true },
          { label: "Dividendes nets", value: fmt(sasuIS_bareme.dividendesNets), bold: true },
        ],
      }
    : {
        libelle: `Flat tax (PFU ${pctFr(PFU)})`,
        total: sasuIS.pfuDividendes,
        lignes: [
          { label: "Dividendes bruts", value: fmt(sasuIS.dividendesBruts) },
          { label: `IR forfaitaire ${pctFr(PFU_IR)}`, value: moins(sasuIS.dividendesBruts * PFU_IR), sub: true },
          { label: `PS ${pctFr(TAUX_PS_PATRI)}`, value: moins(sasuIS.dividendesBruts * TAUX_PS_PATRI), sub: true },
          { label: "Dividendes nets", value: fmt(sasuIS.dividendesNets), bold: true },
        ],
      };

  const base: Omit<Colonne, "comparable">[] = [
    { key: "sasu", label: "SASU IR", sub: `PS ${pctFr(tauxPS)}`, hypothese: tauxPS === 0, r: sasu,
      chargesDeductibles: charges + loyerSasu + fraisSasu + cesuAnnuel,
      cotisations: cotisationsSalaire(sasu), psBnc: sasu.ps, is: null, dividendes: null,
      recus: recusDe(loyerSasu, fraisSasu, cesuAnnuel), salaireNet: sasu.salaireNet },
    { key: "eurl", label: "EURL IR", sub: "", r: eurl,
      chargesDeductibles: charges + loyerAnnuel + fraisAnnuel + cesuAnnuel,
      cotisations: cotisationsEurl(eurl),
      psBnc: 0, is: null, dividendes: null,
      recus: recusDe(loyerAnnuel, fraisAnnuel, cesuAnnuel), salaireNet: null },
    { key: "micro", label: "Micro BNC", sub: "", r: micro,
      chargesDeductibles: null,
      cotisations: { total: micro.cotisSociales, lignes: [{ label: `URSSAF ${pctFr(COTIS_MICRO)} du CA`, value: moins(micro.cotisSociales), bold: true, red: true }] },
      psBnc: 0, is: null, dividendes: null,
      recus: recusDe(0, 0, 0), salaireNet: null },
    { key: "sasuIS", label: "SASU IS", sub: baremeGagne ? "Barème 2OP" : `PFU ${pctFr(PFU)}`, r: sasuIS_best,
      chargesDeductibles: charges + loyerAnnuel + fraisAnnuel + cesuAnnuel + sasuIS_best.salaireBrut + sasuIS_best.cotisPatronales,
      cotisations: cotisationsSalaire(sasuIS_best), psBnc: 0,
      is: impotSocietes(sasuIS_best),
      dividendes,
      recus: recusDe(loyerAnnuel, fraisAnnuel, cesuAnnuel), salaireNet: sasuIS_best.salaireNet,
      ...(salaireAuto && !motifExclusion(sasuIS_best) && { salaireAuto: sasuIS_best.salaireBrut }) },
    colonneEurlIS(eurlIS, recusDe(loyerAnnuel, fraisAnnuel, cesuAnnuel), charges + loyerAnnuel + fraisAnnuel + cesuAnnuel),
  ];
  return base.map(c => ({ ...c, comparable: netComparable(c.key, c.r.disponible, charges) }));
}

// Net du statut + autres revenus du foyer − leur impôt. null en couple (les autres revenus peuvent être ceux du
// conjoint), sans autres revenus, ou si le scénario n'est pas réalisable. Les revenus étrangers, saisis avant
// impôt étranger, n'y sont pas comptés.
export function netTousRevenus(c: Colonne, autresRev: number, situation: Situation): number | null {
  if (situation === "couple" || autresRev <= 0 || motifExclusion(c.r)) return null;
  return c.comparable + autresRev - c.r.irSansActivite;
}

// ── Synthèse : le meilleur choix, lisible d'un coup d'œil ─────────────────
export interface Synthese {
  gagnant: Colonne | null;
  deuxieme: Colonne | null;
  ecart: number | null;               // net comparable du gagnant − celui du deuxième
  exclus: { colonne: Colonne; motif: Motif }[];
}

// Dit qu'un montant n'a pas été saisi mais choisi par le simulateur
export const noteRemuneration = (c: Pick<Colonne, "remunerationAuto" | "salaireAuto">): string | null =>
  c.salaireAuto !== undefined ? `Salaire automatique : ${fmt(c.salaireAuto / 12)} brut / mois`
    : c.remunerationAuto === undefined ? null : `Rémunération automatique : ${fmt(c.remunerationAuto / 12)} / mois`;

export const nomColonne = (c: Pick<Colonne, "label" | "sub">): string => (c.sub ? `${c.label} ${c.sub}` : c.label);

export function synthetiser(cols: Colonne[]): Synthese {
  const eligibles = cols.filter(c => !motifExclusion(c.r)).sort((a, b) => b.comparable - a.comparable);
  const [gagnant = null, deuxieme = null] = eligibles;
  return {
    gagnant,
    deuxieme,
    ecart: gagnant && deuxieme ? gagnant.comparable - deuxieme.comparable : null,
    exclus: cols.flatMap(c => { const motif = motifExclusion(c.r); return motif ? [{ colonne: c, motif }] : []; }),
  };
}
