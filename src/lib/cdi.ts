// Équivalent CDI : le net d'un salarié, puis le chiffre d'affaires freelance qui donne le même net.
import { PASS, COTIS_SALARIE, PLAFOND_MICRO, TITRES_PAR_AN, JOURS_OUVRES, JOURS_CONGES } from "./bareme2027";
import { abattementFrais, irActivite } from "./calculs";
import type { Foyer } from "./calculs";
import { construireColonnes, nomColonne } from "./colonnes";
import type { Colonne } from "./colonnes";
import { fmt } from "./format";
import { simuler, netComparable } from "./simulation";
import type { Saisie } from "./simulation";

// Taux à deux décimales utiles : 0,0401 → « 4,01 % »
const pctFr2 = (n: number) => `${Number((n * 100).toFixed(3)).toString().replace(".", ",")} %`;

// Cotisations d'un salarié non cadre, à temps plein toute l'année, hors mutuelle et prévoyance d'entreprise
export function cotisationsSalarie(brut: number) {
  const b = Math.max(0, brut || 0);
  const t = COTIS_SALARIE;
  const tranche1 = Math.min(b, PASS);
  const tranche2 = Math.max(0, Math.min(b, 8 * PASS) - PASS);
  const assietteCsg = b - Math.min(b, 4 * PASS) * t.abattementCsg;
  const lignesRetraite = [
    { label: `Retraite de base plafonnée ${pctFr2(t.vieillessePlafonnee)} jusqu'à ${fmt(PASS)}`, montant: tranche1 * t.vieillessePlafonnee },
    { label: `Retraite de base ${pctFr2(t.vieillesseDeplafonnee)} sur tout le salaire`, montant: b * t.vieillesseDeplafonnee },
    { label: `Retraite complémentaire ${pctFr2(t.complementaireT1)} jusqu'à ${fmt(PASS)}`, montant: tranche1 * t.complementaireT1 },
    { label: `Retraite complémentaire ${pctFr2(t.complementaireT2)} au-delà`, montant: tranche2 * t.complementaireT2 },
    { label: `Contribution d'équilibre technique ${pctFr2(t.cet)}`, montant: b > PASS ? Math.min(b, 8 * PASS) * t.cet : 0 },
  ];
  const retraite = lignesRetraite.reduce((somme, l) => somme + l.montant, 0);
  const csgDeductible = assietteCsg * t.csgDeductible;
  const csgNonDeductible = assietteCsg * t.csgNonDeductible;
  const lignes = [
    ...lignesRetraite,
    { label: `CSG déductible ${pctFr2(t.csgDeductible)} de ${fmt(assietteCsg)}`, montant: csgDeductible },
    { label: `CSG et CRDS non déductibles ${pctFr2(t.csgNonDeductible)}`, montant: csgNonDeductible },
  ].filter(l => l.montant > 0);
  return { retraite, csgDeductible, csgNonDeductible, total: retraite + csgDeductible + csgNonDeductible, lignes };
}

interface FoyerCdi {
  autresRev?: number;   // autres revenus imposables du foyer, hors le salaire comparé
  foyer: Foyer;
  avantages?: number;   // avantages nets non imposés, par an (tickets restaurant, mutuelle, intéressement…)
}

// Net annuel d'un CDI, après cotisations et après le supplément d'impôt dû au salaire
export function netCdi(brut: number, { autresRev = 0, foyer, avantages = 0 }: FoyerCdi) {
  const b = Math.max(0, brut || 0);
  const autres = Math.max(0, autresRev || 0);
  const cotisations = cotisationsSalarie(b);
  const netAvantIR = b - cotisations.total;
  const netImposable = netAvantIR + cotisations.csgNonDeductible;
  const revenuFiscal = netImposable - abattementFrais(netImposable) + autres;
  const { ir, irFoyer } = irActivite(revenuFiscal, autres, foyer);
  const plus = Math.max(0, avantages || 0);
  return { brut: b, cotisations, netAvantIR, netImposable, revenuFiscal, ir, irFoyer, avantages: plus, net: netAvantIR - ir + plus };
}

export const REGIMES = ["sasu", "eurl", "micro", "sasuIS", "eurlIS"] as const;
export type Regime = (typeof REGIMES)[number];

// "ok" : le net visé est atteint ; "plancher" : le CA minimal que la société peut financer rapporte déjà plus ;
// "plafond" : il faudrait dépasser le plafond micro ; "inatteignable" : aucun CA raisonnable n'y suffit
export type StatutTjm = "ok" | "plancher" | "plafond" | "inatteignable";

export interface Equivalent {
  key: Regime;
  nom: string;
  hypothese: boolean;
  statut: StatutTjm;
  ca: number | null;       // CA annuel à facturer, prime comprise
  net: number | null;      // net comparable à ce CA
  tjm: number | null;      // null aussi quand le nombre de jours n'est pas renseigné
  colonne: Colonne | null; // détail du calcul au CA trouvé
}

export type SaisieEquivalent = Omit<Saisie, "ca" | "depassementPonctuel">;

const CA_MAX = 1e7;

// Jours travaillés du poste actuel
export function joursTravailles({ rtt = 0, congesSup = 0 } = {}) {
  return Math.max(0, JOURS_OUVRES - JOURS_CONGES - Math.max(0, rtt || 0) - Math.max(0, congesSup || 0));
}

// Avantages d'un poste salarié, à l'année. Seule la part des titres-restaurant payée par l'employeur est perdue
export function avantagesAnnuels({ titreValeur = 0, titrePart = 0.5, mutuelleMois = 0, interessement = 0, autres = 0 }) {
  const positif = (v: number) => Math.max(0, v || 0);
  return positif(titreValeur) * positif(titrePart) * TITRES_PAR_AN + positif(mutuelleMois) * 12 + positif(interessement) + positif(autres);
}

// Net du CDI pour le même foyer que la saisie freelance, revenus étrangers au taux effectif compris
export function netCdiPour(brut: number, saisie: SaisieEquivalent, avantages = 0) {
  const { parts, situation, alterneSeule, revEtrangers, autresRev } = saisie;
  return netCdi(brut, { foyer: { parts, situation, alterneSeule, etranger: revEtrangers }, autresRev, avantages });
}

function resultat(saisie: SaisieEquivalent, ca: number, key: Regime) {
  // La recherche du meilleur salaire ou de la meilleure rémunération n'est lancée que pour le statut qui s'en sert
  const sim = simuler({ ...saisie, ca, remunGerant: key === "eurlIS" ? saisie.remunGerant : 0, salaireBrut: key === "sasuIS" ? saisie.salaireBrut : saisie.salaireBrut ?? 0 });
  const r = key === "sasuIS" ? sim.sasuIS_best : sim[key];
  const net = netComparable(key, r.disponible, Math.max(0, saisie.charges || 0));
  const finance = !("tresorerie" in r) || r.tresorerie >= -0.005;
  return { sim, net, finance };
}

// Plus petit CA qui donne au moins le net visé avec une trésorerie positive : le net et la trésorerie croissent avec
// le CA dans tous les régimes. On encadre, puis on vise le point où la droite entre les deux bornes atteint la cible
// (variante « Illinois »), avec une coupe en deux dès que l'encadrement ne se resserre pas assez.
export function caPourNet(saisie: SaisieEquivalent, cible: number, key: Regime, max = CA_MAX): number | null {
  // écart au net visé ; null quand la société ne peut pas financer ce CA
  const ecart = (ca: number) => { const r = resultat(saisie, ca, key); return r.finance ? r.net - cible : null; };
  const atteint = (e: number | null) => e !== null && e >= 0;
  let bas = 0, eBas = ecart(0), haut = Math.min(max, Math.max(10000, 2 * cible)), eHaut = ecart(haut);
  if (atteint(eBas)) { eBas = null; } // comme avant : la recherche part de 0 sans le tester
  while (!atteint(eHaut)) {
    if (haut >= max) return null;
    bas = haut; eBas = eHaut; haut = Math.min(max, haut * 4); eHaut = ecart(haut);
  }
  let cote = 0, largeurAvant = haut - bas, essais = 0;
  while (haut - bas > 0.5) {
    let x = (bas + haut) / 2;
    if (eBas !== null && eBas < 0 && eHaut! > eBas) {
      const vise = bas - eBas * (haut - bas) / (eHaut! - eBas);
      x = Math.min(haut - 0.2, Math.max(bas + 0.2, vise));
    }
    if (++essais % 4 === 0) { if (haut - bas > largeurAvant / 4) x = (bas + haut) / 2; largeurAvant = haut - bas; }
    const e = ecart(x);
    if (atteint(e)) { haut = x; eHaut = e; if (cote === 1 && eBas !== null) eBas /= 2; cote = 1; }
    else { bas = x; eBas = e; if (cote === -1) eHaut! /= 2; cote = -1; }
  }
  return haut;
}

interface Options { jours: number; prime?: number } // prime : majoration du CA, 0.15 pour 15 %

export function tjmEquivalents(saisie: SaisieEquivalent, cible: number, { jours, prime = 0 }: Options) {
  const majoration = 1 + Math.max(0, prime || 0);
  const lignes: Equivalent[] = REGIMES.map(key => {
    const egal = caPourNet(saisie, cible, key);
    const ca = egal === null ? null : egal * majoration;
    // Nom du scénario au CA trouvé (le mode de taxation des dividendes en SASU IS en dépend)
    const { sim, net } = resultat(saisie, ca ?? CA_MAX, key);
    const colonne = construireColonnes(sim, { charges: saisie.charges, tauxPS: saisie.tauxPS })
      .find(c => c.key === key)!;
    const base = { key, nom: nomColonne(colonne), hypothese: !!colonne.hypothese };
    const statut: StatutTjm = ca === null ? "inatteignable"
      : key === "micro" && ca > PLAFOND_MICRO ? "plafond"
        : resultat(saisie, egal!, key).net - cible > 1 ? "plancher" : "ok";
    const vide = statut === "plafond" || statut === "inatteignable";
    return { ...base, statut, colonne: vide ? null : colonne, ca: vide ? null : ca, net: vide ? null : net, tjm: vide || jours <= 0 ? null : ca! / jours };
  });
  // Le régime le plus avantageux demande le moins de CA
  const meilleur = lignes.filter(l => l.ca !== null).sort((a, b) => a.ca! - b.ca!)[0] ?? null;
  return { lignes, meilleur };
}

// Du CA au net, poste par poste : la somme des retraits redonne exactement le net comparable
export function detailFreelance(c: Colonne, ca: number, charges: number) {
  const retraits = [
    { label: "Charges d'exploitation", montant: charges },
    { label: "Cotisations sociales", montant: c.cotisations.total },
    { label: "Prélèvements sociaux sur le bénéfice", montant: c.psBnc },
    { label: "Impôt sur les sociétés", montant: c.is?.total ?? 0 },
    { label: c.dividendes?.libelle ?? "Dividendes", montant: c.dividendes?.total ?? 0 },
    { label: "Impôt sur le revenu", montant: c.r.ir },
    { label: "Taxe PUMa", montant: c.r.taxePuma ?? 0 },
    { label: "Prélèvements sociaux sur le loyer", montant: c.r.psFoncier ?? 0 },
  ];
  return { ca, retraits: retraits.filter(l => l.montant > 0.5), net: c.comparable };
}
