// Équivalent CDI : le net d'un salarié, puis le chiffre d'affaires freelance qui donne le même net.
import { PASS, COTIS_SALARIE, PLAFOND_MICRO } from "./bareme2027";
import { abattementFrais, irActivite } from "./calculs";
import type { Foyer } from "./calculs";
import { construireColonnes, nomColonne } from "./colonnes";
import { simuler, netComparable } from "./simulation";
import type { Saisie } from "./simulation";

// Cotisations d'un salarié non cadre, à temps plein toute l'année, hors mutuelle et prévoyance d'entreprise
export function cotisationsSalarie(brut: number) {
  const b = Math.max(0, brut || 0);
  const t = COTIS_SALARIE;
  const tranche1 = Math.min(b, PASS);
  const tranche2 = Math.max(0, Math.min(b, 8 * PASS) - PASS);
  const retraite = tranche1 * (t.vieillessePlafonnee + t.complementaireT1)
    + b * t.vieillesseDeplafonnee
    + tranche2 * t.complementaireT2
    + (b > PASS ? Math.min(b, 8 * PASS) * t.cet : 0);
  const assietteCsg = b - Math.min(b, 4 * PASS) * t.abattementCsg;
  const csgDeductible = assietteCsg * t.csgDeductible;
  const csgNonDeductible = assietteCsg * t.csgNonDeductible;
  return { retraite, csgDeductible, csgNonDeductible, total: retraite + csgDeductible + csgNonDeductible };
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

export const REGIMES = ["sasuPS0", "sasu", "eurl", "micro", "sasuIS"] as const;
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
}

export type SaisieEquivalent = Omit<Saisie, "ca" | "depassementPonctuel">;

const CA_MAX = 1e7;

// Net du CDI pour le même foyer que la saisie freelance, revenus étrangers au taux effectif compris
export function netCdiPour(brut: number, saisie: SaisieEquivalent, avantages = 0) {
  const { parts, situation, alterneSeule, revEtrangers, autresRev } = saisie;
  return netCdi(brut, { foyer: { parts, situation, alterneSeule, etranger: revEtrangers }, autresRev, avantages });
}

function resultat(saisie: SaisieEquivalent, ca: number, key: Regime) {
  const sim = simuler({ ...saisie, ca });
  const r = key === "sasuIS" ? sim.sasuIS_best : sim[key];
  const net = netComparable(key, r.disponible, Math.max(0, saisie.charges || 0));
  const finance = !("tresorerie" in r) || r.tresorerie >= -0.005;
  return { sim, net, finance };
}

// Plus petit CA qui donne au moins le net visé avec une trésorerie positive, par dichotomie :
// le net et la trésorerie croissent avec le CA dans tous les régimes.
export function caPourNet(saisie: SaisieEquivalent, cible: number, key: Regime, max = CA_MAX): number | null {
  const atteint = (ca: number) => { const r = resultat(saisie, ca, key); return r.finance && r.net >= cible; };
  if (!atteint(max)) return null;
  let bas = 0, haut = max;
  while (haut - bas > 0.5) {
    const milieu = (bas + haut) / 2;
    if (atteint(milieu)) haut = milieu; else bas = milieu;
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
    const colonne = construireColonnes(sim, { charges: saisie.charges, salaireBrut: saisie.salaireBrut, tauxPS: saisie.tauxPS })
      .find(c => c.key === key)!;
    const base = { key, nom: nomColonne(colonne), hypothese: !!colonne.hypothese };
    const statut: StatutTjm = ca === null ? "inatteignable"
      : key === "micro" && ca > PLAFOND_MICRO ? "plafond"
        : resultat(saisie, egal!, key).net - cible > 1 ? "plancher" : "ok";
    const vide = statut === "plafond" || statut === "inatteignable";
    return { ...base, statut, ca: vide ? null : ca, net: vide ? null : net, tjm: vide || jours <= 0 ? null : ca! / jours };
  });
  // Le régime le plus avantageux demande le moins de CA ; un scénario d'hypothèse n'est jamais retenu
  const meilleur = lignes.filter(l => !l.hypothese && l.ca !== null).sort((a, b) => a.ca! - b.ca!)[0] ?? null;
  return { lignes, meilleur };
}
