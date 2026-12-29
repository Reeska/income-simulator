// Logique des outils MCP : valide la saisie, appelle src/lib et met le résultat en forme.
// Aucune règle fiscale ici, et rien qui dépende du transport (stdio aujourd'hui, HTTP ensuite).
import { z } from "zod";
import { partsFoyer, PLAFOND_CESU, PLAFOND_MICRO, TAUX_PS_PATRI, TAUX_PS_PRO } from "../src/lib/calculs";
import { ANNEE_IMPOSITION, ANNEE_REVENUS } from "../src/lib/bareme2026";
import { construireColonnes, synthetiser, nomColonne, principalDe } from "../src/lib/colonnes";
import type { Colonne } from "../src/lib/colonnes";
import { simuler, motifExclusion, CONVENTIONS } from "../src/lib/simulation";
import type { Convention } from "../src/lib/simulation";
import { SITUATIONS } from "../src/lib/storage";
import { HYPOTHESES } from "../src/lib/hypotheses";

const montant = (max: number, description: string) => z.number().min(0).max(max).default(0).describe(description);

const champs = {
  chiffreAffairesAnnuel: z.number().min(0).max(1e8).describe("CA hors taxes en euros PAR AN (TJM × jours facturés)"),
  chargesMensuelles: montant(1e7, "Charges d'exploitation en euros PAR MOIS, hors rémunération, CESU et bureau à domicile"),
  salaireBrutMensuel: montant(1e7, "Salaire brut du président en euros PAR MOIS (SASU uniquement)"),
  loyerMensuel: montant(1e6, "Loyer du bureau à domicile versé par la société, en euros PAR MOIS. Incompatible avec fraisOccupationMensuels"),
  fraisOccupationMensuels: montant(1e6, "Frais réels d'occupation remboursés par la société (mise à disposition gratuite), en euros PAR MOIS"),
  cesuMensuel: montant(1e6, `CESU préfinancés en euros PAR MOIS (exonérés jusqu'à ${PLAFOND_CESU} € par an)`),
  autresRevenusAnnuels: montant(1e8, "Autres revenus imposables du foyer, en euros PAR AN"),
  situation: z.enum(SITUATIONS).default("seul").describe("seul, couple ou isole (parent isolé)"),
  enfants: z.number().int().min(0).max(10).default(0).describe("Enfants à charge"),
  enfantsAlternes: z.number().int().min(0).max(10).default(0).describe("Parmi les enfants, ceux en résidence alternée"),
  parts: z.number().min(1).max(10).optional().describe("Parts fiscales, seulement pour forcer une valeur : sinon déduites de la situation et des enfants"),
  tauxPrelevementsSociaux: z.union([z.literal(TAUX_PS_PATRI), z.literal(TAUX_PS_PRO)]).default(TAUX_PS_PATRI)
    .describe(`Prélèvements sociaux sur le bénéfice en SASU IR : ${TAUX_PS_PATRI} (patrimoine, position de l'administration) ou ${TAUX_PS_PRO} (activité professionnelle)`),
  depassementPonctuel: z.boolean().default(false).describe(`Dépassement du plafond micro (${PLAFOND_MICRO} €) une seule année : la micro reste classée`),
};

export const PARAMETRES_BALAYABLES = [
  "chiffreAffairesAnnuel", "chargesMensuelles", "salaireBrutMensuel", "loyerMensuel",
  "fraisOccupationMensuels", "cesuMensuel", "autresRevenusAnnuels",
] as const;

export const schemaSimuler = z.strictObject(champs);
export const schemaBalayer = z.strictObject({
  ...champs,
  chiffreAffairesAnnuel: champs.chiffreAffairesAnnuel.optional(),
  parametre: z.enum(PARAMETRES_BALAYABLES).describe("Paramètre à faire varier"),
  de: z.number().min(0).max(1e8).describe("Première valeur, dans l'unité du paramètre"),
  a: z.number().min(0).max(1e8).describe("Dernière valeur, dans l'unité du paramètre"),
  points: z.number().int().min(2).max(101).default(11).describe("Nombre de valeurs calculées, bornes comprises"),
});

export type Situation = z.output<typeof schemaSimuler>;

const euros = (n: number) => Math.round(n);

const AVERTISSEMENT = "Simulation indicative, qui ne remplace pas l'avis d'un expert-comptable.";
const BAREME = { anneeImposition: ANNEE_IMPOSITION, anneeRevenus: ANNEE_REVENUS };

function calculer(s: Situation) {
  if (s.loyerMensuel > 0 && s.fraisOccupationMensuels > 0) {
    throw new Error("loyerMensuel et fraisOccupationMensuels s'excluent : une seule convention de mise à disposition.");
  }
  if (s.enfantsAlternes > s.enfants) throw new Error("enfantsAlternes ne peut pas dépasser enfants.");
  const convention: Convention = s.loyerMensuel > 0 ? CONVENTIONS[2] : s.fraisOccupationMensuels > 0 ? CONVENTIONS[1] : CONVENTIONS[0];
  const parts = s.parts ?? partsFoyer(s.situation, s.enfants, s.enfantsAlternes);
  const charges = s.chargesMensuelles * 12;
  const salaireBrut = s.salaireBrutMensuel * 12;
  const sim = simuler({
    ca: s.chiffreAffairesAnnuel, charges, loyer: s.loyerMensuel, frais: s.fraisOccupationMensuels, cesu: s.cesuMensuel,
    salaireBrut, autresRev: s.autresRevenusAnnuels, parts, situation: s.situation,
    alterneSeule: s.enfants > 0 && s.enfantsAlternes === s.enfants,
    tauxPS: s.tauxPrelevementsSociaux, convention, depassementPonctuel: s.depassementPonctuel,
  });
  const cols = construireColonnes(sim, { charges, salaireBrut, tauxPS: s.tauxPrelevementsSociaux });
  const synthese = synthetiser(cols);
  return { sim, cols, synthese, meilleur: principalDe(synthese), parts, convention };
}

function statut(c: Colonne, meilleur: Colonne | null, classes: Colonne[]) {
  const motif = motifExclusion(c.r);
  const rang = classes.indexOf(c);
  return {
    id: c.key,
    nom: nomColonne(c),
    rang: rang < 0 ? null : rang + 1,
    exclu: motif,
    hypothese: !!c.hypothese,
    netAnnuel: euros(c.comparable),
    netMensuel: euros(c.comparable / 12),
    ecartAvecMeilleur: meilleur && !motif ? euros(c.comparable - meilleur.comparable) : null,
    detail: {
      revenuImposable: euros(c.r.revenuFiscal),
      trancheMarginale: c.r.tmi,
      impotSurLeRevenu: euros(c.r.ir),
      cotisationsSociales: euros(c.cotisations.total),
      prelevementsSociaux: euros(c.psBnc + (c.r.psFoncier ?? 0)),
      impotSurLesSocietes: c.is ? euros(c.is.total) : 0,
      taxationDividendes: c.dividendes ? euros(c.dividendes.total) : 0,
      recuHorsSalaire: euros(c.recus.total),
      salaireNet: c.salaireNet === null ? null : euros(c.salaireNet),
      ...(motif === "tresorerie" ? { tresorerieManquante: euros(-(c.r.tresorerie ?? 0)) } : {}),
    },
  };
}

export function outilSimuler(s: Situation) {
  const { sim, cols, synthese, meilleur, parts, convention } = calculer(s);
  // Seuls les scénarios réalisables et sans hypothèse contestée reçoivent un rang
  const classes = cols.filter(c => !c.hypothese && !motifExclusion(c.r)).sort((a, b) => b.comparable - a.comparable);
  const alertes = [
    ...(sim.depasseCesu ? [`CESU au-delà du plafond : ${PLAFOND_CESU} € par an retenus.`] : []),
    ...(synthese.gagnant?.hypothese ? [`${nomColonne(synthese.gagnant)} affiche le net le plus élevé, mais repose sur une hypothèse contestée par l'administration : ne pas le présenter comme le meilleur choix.`] : []),
    ...(!meilleur ? ["Aucun scénario n'est classable sans hypothèse contestée."] : []),
  ];
  return {
    meilleur: meilleur ? { nom: nomColonne(meilleur), netAnnuel: euros(meilleur.comparable), netMensuel: euros(meilleur.comparable / 12) } : null,
    statuts: cols.map(c => statut(c, meilleur, classes)),
    saisieRetenue: { ...s, parts, convention },
    alertes,
    bareme: BAREME,
    avertissement: AVERTISSEMENT,
  };
}

export function outilBalayer({ parametre, de, a, points, ...base }: z.output<typeof schemaBalayer>) {
  if (parametre !== "chiffreAffairesAnnuel" && base.chiffreAffairesAnnuel === undefined) {
    throw new Error("chiffreAffairesAnnuel est requis, sauf quand c'est le paramètre balayé.");
  }
  const resultats = Array.from({ length: points }, (_, i) => {
    const valeur = Math.round((de + (a - de) * i / (points - 1)) * 100) / 100;
    const { cols, meilleur } = calculer({ ...base, chiffreAffairesAnnuel: base.chiffreAffairesAnnuel ?? 0, [parametre]: valeur });
    return {
      valeur,
      meilleur: meilleur ? { id: meilleur.key, nom: nomColonne(meilleur), netAnnuel: euros(meilleur.comparable) } : null,
      // null : scénario hors classement à cette valeur
      netsAnnuels: Object.fromEntries(cols.map(c => [c.key, motifExclusion(c.r) ? null : euros(c.comparable)])),
    };
  });
  const changements = resultats.slice(1).flatMap((r, i) => {
    const avant = resultats[i]!;
    return r.meilleur?.id === avant.meilleur?.id ? []
      : [{ entre: avant.valeur, et: r.valeur, de: avant.meilleur?.nom ?? null, vers: r.meilleur?.nom ?? null }];
  });
  const optimum = resultats.reduce<(typeof resultats)[number] | null>(
    (max, r) => (r.meilleur && (!max?.meilleur || r.meilleur.netAnnuel > max.meilleur.netAnnuel) ? r : max), null);
  return {
    parametre,
    points: resultats,
    changementsDeMeilleur: changements,
    optimum: optimum && { valeur: optimum.valeur, ...optimum.meilleur },
    precision: "Seules les valeurs listées sont calculées : resserrer de et a pour situer un changement plus précisément.",
    legende: { sasuPS0: "SASU IR PS 0 % (hypothèse contestée, jamais retenue comme meilleur)", sasu: "SASU IR", eurl: "EURL IR", micro: "Micro BNC", sasuIS: "SASU IS" },
    bareme: BAREME,
    avertissement: AVERTISSEMENT,
  };
}

export function outilHypotheses() {
  return { bareme: BAREME, hypotheses: HYPOTHESES, plafonds: { microBNC: PLAFOND_MICRO, cesuAnnuel: PLAFOND_CESU }, avertissement: AVERTISSEMENT };
}
