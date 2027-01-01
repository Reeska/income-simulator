// Logique des outils MCP : valide la saisie, appelle src/lib et met le résultat en forme.
// Aucune règle fiscale ici, et rien qui dépende du transport (stdio aujourd'hui, HTTP ensuite).
import { z } from "zod";
import { partsFoyer, PLAFOND_CESU, PLAFOND_MICRO, PUMA, TAUX_PS_PATRI, TAUX_PS_PRO } from "../src/lib/calculs";
import { ANNEE_IMPOSITION, ANNEE_REVENUS } from "../src/lib/bareme2027";
import { construireColonnes, synthetiser, nomColonne, netTousRevenus } from "../src/lib/colonnes";
import type { Colonne } from "../src/lib/colonnes";
import { simuler, motifExclusion, CONVENTIONS } from "../src/lib/simulation";
import type { Convention } from "../src/lib/simulation";
import { SITUATIONS, CAPITAL_PAR_DEFAUT, lienPartageSimulateur } from "../src/lib/storage";
import { HYPOTHESES } from "../src/lib/hypotheses";
import { netCdiPour, tjmEquivalents, avantagesAnnuels, joursTravailles } from "../src/lib/cdi";
import { MUTUELLE_FREELANCE, TITRES_PAR_AN } from "../src/lib/bareme2027";
import { pctFr } from "../src/lib/format";

const montant = (max: number, description: string) => z.number().min(0).max(max).default(0).describe(description);

const champs = {
  chiffreAffairesAnnuel: z.number().min(0).max(1e8).describe("CA hors taxes en euros PAR AN (TJM × jours facturés)"),
  chargesMensuelles: montant(1e7, "Charges d'exploitation en euros PAR MOIS, hors rémunération, CESU et bureau à domicile"),
  salaireBrutMensuel: z.number().min(0).max(1e7).optional().describe("Salaire brut du président en euros PAR MOIS (SASU uniquement). OMIS : aucun salaire en SASU IR, et en SASU IS choisi automatiquement pour donner le meilleur net. 0 : aucun salaire"),
  remunerationGerantMensuelle: z.number().min(0).max(1e7).optional().describe("Rémunération NETTE du gérant en euros PAR MOIS (EURL à l'IS uniquement) ; les cotisations TNS s'ajoutent. OMISE : choisie automatiquement pour donner le meilleur net. 0 : tout en dividendes"),
  capitalEtCompteCourant: z.number().min(0).max(1e8).default(CAPITAL_PAR_DEFAUT).describe(`EURL à l'IS : capital social, primes d'émission et solde moyen du compte courant d'associé, en euros. Les dividendes au-delà de 10 % de ce total supportent les cotisations TNS (${CAPITAL_PAR_DEFAUT} si omis)`),
  loyerMensuel: montant(1e6, "Loyer du bureau à domicile versé par la société, en euros PAR MOIS. Incompatible avec fraisOccupationMensuels"),
  fraisOccupationMensuels: montant(1e6, "Frais réels d'occupation remboursés par la société (mise à disposition gratuite), en euros PAR MOIS"),
  cesuMensuel: montant(1e6, `CESU préfinancés en euros PAR MOIS (exonérés jusqu'à ${PLAFOND_CESU} € par an)`),
  autresRevenusAnnuels: montant(1e8, "Autres revenus imposables du foyer, en euros PAR AN et APRÈS abattement, comme le « revenu net imposable » de l'avis d'impôt. Pour un salaire connu par la fiche de paie, retirer d'abord l'abattement de 10 % : 30 000 € de salaire net imposable donnent 27 000"),
  revenusEtrangersAnnuels: montant(1e8, "Cas particulier : revenus du foyer imposés à l'étranger et ouvrant droit à un crédit d'impôt égal à l'impôt français (ex. quote-part de bénéfices d'une LLP britannique imposée au Royaume-Uni), en euros PAR AN, avant impôt étranger. Ils relèvent le taux sans être imposés en France. Ne pas y mettre de dividendes, ni les répéter dans autresRevenusAnnuels"),
  autresRevenusActiviteAnnuels: montant(1e8, `Revenus d'activité de la personne perçus en France EN DEHORS de la société simulée (salaire net, micro-entreprise…), en euros PAR AN. Ne servent qu'à la taxe PUMa, qui disparaît à partir de ${Math.round(PUMA.seuilActivite)} € ; les compter AUSSI, après abattement, dans autresRevenusAnnuels pour l'impôt. Ne pas y mettre ceux du conjoint`),
  exonerationTaxePuma: z.boolean().default(false).describe(`true si le conjoint marié ou pacsé (pas un concubin) a plus de ${Math.round(PUMA.seuilActivite)} € de revenus d'activité par an, ou si la personne ou ce conjoint perçoit une retraite, une rente ou du chômage`),
  situation: z.enum(SITUATIONS).default("seul").describe("seul, couple ou isole (parent isolé)"),
  enfants: z.number().int().min(0).max(10).default(0).describe("Enfants à charge"),
  enfantsAlternes: z.number().int().min(0).max(10).default(0).describe("Parmi les enfants, ceux en résidence alternée"),
  parts: z.number().min(1).max(10).optional().describe("Parts fiscales, seulement pour forcer une valeur : sinon déduites de la situation et des enfants"),
  tauxPrelevementsSociaux: z.union([z.literal(TAUX_PS_PATRI), z.literal(TAUX_PS_PRO), z.literal(0)]).default(TAUX_PS_PATRI)
    .describe(`Prélèvements sociaux sur le bénéfice en SASU IR : ${TAUX_PS_PATRI} (patrimoine, position de l'administration) ou ${TAUX_PS_PRO} (activité professionnelle). 0 : position contestée, seulement si la personne le demande expressément`),
  depassementPonctuel: z.boolean().default(false).describe(`Dépassement du plafond micro (${PLAFOND_MICRO} €) une seule année : la micro reste classée`),
};

export const PARAMETRES_BALAYABLES = [
  "chiffreAffairesAnnuel", "chargesMensuelles", "salaireBrutMensuel", "remunerationGerantMensuelle", "loyerMensuel",
  "fraisOccupationMensuels", "cesuMensuel", "autresRevenusAnnuels",
] as const;

// Paramètres que le dirigeant choisit. Pour les autres (CA, charges, autres revenus), le net varie
// toujours dans le même sens : un « optimum » ne serait que l'une des bornes du balayage.
const PARAMETRES_DE_DECISION: readonly string[] = [
  "salaireBrutMensuel", "remunerationGerantMensuelle", "loyerMensuel", "fraisOccupationMensuels", "cesuMensuel",
];

// simuler accepte le CA, ou le TJM et les jours qui le donnent : le lien de partage les reporte alors sur le site
export const schemaSimuler = z.strictObject({
  ...champs,
  chiffreAffairesAnnuel: champs.chiffreAffairesAnnuel.optional(),
  tjm: z.number().positive().max(100000).optional().describe("TJM hors taxes en euros, avec joursFactures, à la place de chiffreAffairesAnnuel"),
  joursFactures: z.number().int().min(1).max(366).optional().describe("Jours facturés PAR AN, avec tjm"),
});
export const schemaBalayer = z.strictObject({
  ...champs,
  chiffreAffairesAnnuel: champs.chiffreAffairesAnnuel.optional(),
  parametre: z.enum(PARAMETRES_BALAYABLES).describe("Paramètre à faire varier"),
  de: z.number().min(0).max(1e8).describe("Première valeur, dans l'unité du paramètre"),
  a: z.number().min(0).max(1e8).describe("Dernière valeur, dans l'unité du paramètre"),
  points: z.number().int().min(2).max(101).default(11).describe("Nombre de valeurs calculées, bornes comprises"),
});

// Le CA est le résultat cherché : ni lui, ni le dépassement ponctuel (un revenu durable ne peut pas s'en servir)
export const schemaTjmEquivalent = z.strictObject(champs).omit({ chiffreAffairesAnnuel: true, depassementPonctuel: true }).extend({
  autresRevenusAnnuels: champs.autresRevenusAnnuels.describe("Autres revenus imposables du foyer, en euros PAR AN et après abattement, SANS le salaire comparé (ex. salaire du conjoint)"),
  salaireBrutAnnuelCDI: z.number().positive().max(1e6).describe("Salaire brut à égaler (CDI, CDD…), en euros PAR AN, primes et 13e mois compris"),
  titreRestaurantValeur: montant(50, "Valeur faciale d'un titre-restaurant en euros (PAR TITRE, pas la part employeur ni un total)"),
  titreRestaurantPartEmployeurPourcent: z.number().min(0).max(100).default(50).describe(`Part du titre payée par l'employeur, en % (sur la fiche de paie, souvent 50 à 60). ${TITRES_PAR_AN} titres comptés par an`),
  interessementAnnuel: montant(1e5, "Intéressement et participation, en euros PAR AN, ce qu'il en reste après impôt"),
  avantagesNetsAnnuelsCDI: montant(1e5, "AUTRES avantages nets du salariat, en euros PAR AN (comité d'entreprise, transport, véhicule…). Ne pas y répéter titres-restaurant, intéressement ni mutuelle"),
  mutuelleFreelanceMensuelle: z.number().min(0).max(2000).optional().describe(`Mutuelle santé que la personne paiera en freelance, en euros PAR MOIS (${MUTUELLE_FREELANCE} si omis, 0 si aucune). Ce n'est pas la ligne de la fiche de paie actuelle. Ne pas la compter aussi dans chargesMensuelles`),
  joursRTT: z.number().min(0).max(100).default(0).describe("Jours de RTT PAR AN du poste actuel"),
  joursCongesSupplementaires: z.number().min(0).max(100).default(0).describe("Congés du poste actuel au-delà des 5 semaines légales, en jours PAR AN"),
  joursFactures: z.number().int().min(1).max(366).optional().describe("Jours facturés par an en freelance. Si omis : 227 (jours ouvrés moins les congés légaux) moins les RTT et congés supplémentaires"),
  primeRisquePourcent: montant(100, "Majoration facultative du TJM en %, pour compenser la protection du salariat (chômage, prévoyance, intercontrats)"),
});

type SaisieSimuler = z.output<typeof schemaSimuler>;
export type Situation = Omit<SaisieSimuler, "tjm" | "joursFactures" | "chiffreAffairesAnnuel"> & { chiffreAffairesAnnuel: number };

const euros = (n: number) => Math.round(n);

const ALERTE_PS0 = "SASU IR PS 0 % : position contestée par l'administration, qui applique 18,6 % au président non rémunéré. À ce taux, ni le loyer ni les frais d'occupation ne sont comptés en SASU IR. Le dire avec ce résultat.";
const ALERTE_CESU = `CESU au-delà du plafond : ${PLAFOND_CESU} € par an retenus.`;
const ALERTE_REMUN_AUTO = "EURL IS : la rémunération du gérant n'a pas été donnée, elle est choisie automatiquement pour donner le meilleur net, sans tenir compte des droits à la retraite. Le dire avec ce résultat, avec son montant.";
const ALERTE_SALAIRE_AUTO = "SASU IS : le salaire du président n'a pas été donné, il est choisi automatiquement pour donner le meilleur net, sans tenir compte des droits à la retraite. Le dire avec ce résultat, avec son montant. La SASU IR reste calculée sans salaire.";
const ALERTE_PUMA = "Taxe PUMa déduite pour au moins un statut (detail.taxePuma ; dans un balayage, taxesPuma de chaque point), faute de revenus d'activité suffisants. Demander à la personne si elle a d'autres revenus d'activité en France, un conjoint marié ou pacsé qui travaille, une retraite ou du chômage : la taxe peut alors disparaître.";
const ALERTE_PUMA_SASU_IR = "SASU IR à 18,6 % : la taxe PUMa est déduite du net, le bénéfice étant traité comme un revenu du patrimoine, visé par l'article L380-2. Aucune position de l'administration ne le confirme pour la SASU à l'IR : le dire avec ce résultat, à faire vérifier par un expert-comptable.";
const AVERTISSEMENT = "Simulation indicative, qui ne remplace pas l'avis d'un expert-comptable.";
export const SITE = "https://tedori.reeska.dev";
const BAREME = { anneeImposition: ANNEE_IMPOSITION, anneeRevenus: ANNEE_REVENUS };

// Traduit les champs des outils en saisie pour src/lib (montants mensuels ramenés à l'année)
function saisieDe(s: Omit<Situation, "chiffreAffairesAnnuel" | "depassementPonctuel">) {
  if (s.loyerMensuel > 0 && s.fraisOccupationMensuels > 0) {
    throw new Error("loyerMensuel et fraisOccupationMensuels s'excluent : une seule convention de mise à disposition.");
  }
  if (s.enfantsAlternes > s.enfants) throw new Error("enfantsAlternes ne peut pas dépasser enfants.");
  const convention: Convention = s.loyerMensuel > 0 ? CONVENTIONS[2] : s.fraisOccupationMensuels > 0 ? CONVENTIONS[1] : CONVENTIONS[0];
  const parts = s.parts ?? partsFoyer(s.situation, s.enfants, s.enfantsAlternes);
  return {
    charges: s.chargesMensuelles * 12, loyer: s.loyerMensuel, frais: s.fraisOccupationMensuels, cesu: s.cesuMensuel,
    salaireBrut: s.salaireBrutMensuel === undefined ? null : s.salaireBrutMensuel * 12,
    remunGerant: s.remunerationGerantMensuelle === undefined ? null : s.remunerationGerantMensuelle * 12, capital: s.capitalEtCompteCourant, autresRev: s.autresRevenusAnnuels, revEtrangers: s.revenusEtrangersAnnuels,
    revActivite: s.autresRevenusActiviteAnnuels, exonerePuma: s.exonerationTaxePuma, parts, situation: s.situation,
    alterneSeule: s.enfants > 0 && s.enfantsAlternes === s.enfants,
    tauxPS: s.tauxPrelevementsSociaux, convention,
  };
}

function calculer(s: Situation) {
  const saisie = saisieDe(s);
  const { parts, convention, charges } = saisie;
  const sim = simuler({ ...saisie, ca: s.chiffreAffairesAnnuel, depassementPonctuel: s.depassementPonctuel });
  const cols = construireColonnes(sim, { charges, tauxPS: s.tauxPrelevementsSociaux });
  const synthese = synthetiser(cols);
  const meilleur = synthese.gagnant;

  const alertes: string[] = [];
  if (sim.depasseCesu) alertes.push(ALERTE_CESU);
  if (cols.some(c => c.remunerationAuto !== undefined)) alertes.push(ALERTE_REMUN_AUTO);
  if (cols.some(c => c.salaireAuto !== undefined)) alertes.push(ALERTE_SALAIRE_AUTO);
  if (s.tauxPrelevementsSociaux === 0) alertes.push(ALERTE_PS0);
  if (s.tauxPrelevementsSociaux === TAUX_PS_PRO && !s.salaireBrutMensuel && s.chiffreAffairesAnnuel > 0) {
    alertes.push(`SASU IR PS ${pctFr(TAUX_PS_PRO)} suppose que le bénéfice relève d'une activité professionnelle. Sans salaire, l'administration applique ${pctFr(TAUX_PS_PATRI)} : le préciser avec ce résultat.`);
  }
  if (s.autresRevenusAnnuels > 0) {
    alertes.push("impotSurLeRevenu, netAnnuel et netMensuel ne retiennent que la part due à l'activité : l'impôt sur les autres revenus n'est pas déduit (il est dans impotSurAutresRevenus). Ne pas additionner soi-même un net et les autres revenus : quand netTousRevenusAnnuel est présent (personne seule ou parent isolé), c'est ce total qu'il faut donner, hors prélèvements sociaux et crédits d'impôt sur ces revenus.");
  }
  if (s.revenusEtrangersAnnuels > 0) {
    alertes.push("Revenus étrangers au taux effectif : ils ne sont ni imposés en France ni comptés dans les nets affichés. Cela suppose un crédit d'impôt égal à l'impôt français, à confirmer selon la convention fiscale et la nature du revenu. Prélèvements sociaux sur ces revenus non modélisés.");
  }
  const puma = Math.max(0, ...cols.map(c => c.r.taxePuma ?? 0));
  if (puma > 0) alertes.push(ALERTE_PUMA);
  if ((cols.find(c => c.key === "sasu")?.r.taxePuma ?? 0) > 0) alertes.push(ALERTE_PUMA_SASU_IR);
  if (!meilleur) {
    alertes.push(
      s.chiffreAffairesAnnuel <= 0 ? "Chiffre d'affaires nul : aucun scénario à classer."
          : "Aucun scénario n'est réalisable avec cette saisie.",
    );
  }
  return { cols, meilleur, parts, convention, alertes };
}

function statut(c: Colonne, meilleur: Colonne | null, classes: Colonne[], s: Situation) {
  const motif = motifExclusion(c.r);
  const rang = classes.indexOf(c);
  // Même total que sur le site : absent en couple, sans autres revenus ou pour un scénario exclu
  const tousRevenus = netTousRevenus(c, s.autresRevenusAnnuels, s.situation);
  return {
    id: c.key,
    nom: nomColonne(c),
    rang: rang < 0 ? null : rang + 1,
    exclu: motif,
    hypothese: !!c.hypothese,
    // null : un scénario exclu n'a pas de net à présenter
    netAnnuel: motif ? null : euros(c.comparable),
    netMensuel: motif ? null : euros(c.comparable / 12),
    ...(tousRevenus === null ? {} : { netTousRevenusAnnuel: euros(tousRevenus), netTousRevenusMensuel: euros(tousRevenus / 12) }),
    ecartAvecMeilleur: meilleur && !motif ? euros(c.comparable - meilleur.comparable) : null,
    detail: {
      revenuImposable: euros(c.r.revenuFiscal),
      trancheMarginale: c.r.tmi,
      impotSurLeRevenu: euros(c.r.ir),
      impotTotalDuFoyer: euros(c.r.irFoyer),
      cotisationsSociales: euros(c.cotisations.total),
      prelevementsSociaux: euros(c.psBnc + (c.r.psFoncier ?? 0)),
      impotSurLesSocietes: c.is ? euros(c.is.total) : 0,
      taxationDividendes: c.dividendes ? euros(c.dividendes.total) : 0,
      taxePuma: euros(c.r.taxePuma ?? 0),
      recuHorsSalaire: euros(c.recus.total),
      salaireNet: c.salaireNet === null ? null : euros(c.salaireNet),
      ...(c.remunerationAuto === undefined ? {} : { remunerationAutomatique: true }),
      ...(c.salaireAuto === undefined ? {} : { salaireAutomatique: true, salaireBrut: euros(c.salaireAuto) }),
      ...(motif === "tresorerie" ? { tresorerieManquante: euros(-(c.r.tresorerie ?? 0)) } : {}),
    },
  };
}

// Lien qui rouvre la même simulation sur le site
function lienDe(site: string, s: Situation, tjm: number, jours: number, parts: number, convention: Convention): string {
  return lienPartageSimulateur(`${site}/depuis-tjm`, {
    // Quand seul le CA est connu, le TJM et les jours à 0 laissent le site le reprendre tel quel
    tjm, jours, ca: s.chiffreAffairesAnnuel,
    chargesMois: s.chargesMensuelles, loyer: s.loyerMensuel, frais: s.fraisOccupationMensuels, cesu: s.cesuMensuel,
    salMois: s.salaireBrutMensuel ?? "auto", remunMois: s.remunerationGerantMensuelle ?? "auto", capital: s.capitalEtCompteCourant, autres: s.autresRevenusAnnuels, etrangers: s.revenusEtrangersAnnuels,
    situation: s.situation, enfants: s.enfants, alternes: s.enfantsAlternes, parts, convention,
    tauxPS: s.tauxPrelevementsSociaux, depassementPonctuel: s.depassementPonctuel ? "oui" : "non",
    activite: s.autresRevenusActiviteAnnuels, exonerePuma: s.exonerationTaxePuma ? "oui" : "non",
  });
}

// Le CA retenu : celui donné, ou TJM × jours. Les trois ensemble doivent concorder, le site recalculant le CA
function chiffreAffaires(ca?: number, tjm?: number, jours?: number): number {
  if ((tjm === undefined) !== (jours === undefined)) throw new Error("tjm et joursFactures se donnent ensemble.");
  if (tjm === undefined || jours === undefined) {
    if (ca === undefined) throw new Error("Donner chiffreAffairesAnnuel, ou tjm et joursFactures.");
    return ca;
  }
  const produit = Math.round(tjm * jours * 100) / 100;
  if (ca !== undefined && Math.abs(ca - produit) >= 1) {
    throw new Error(`chiffreAffairesAnnuel (${ca}) ne correspond pas à tjm × joursFactures (${produit}) : ne donner que l'un des deux.`);
  }
  return produit;
}

export function outilSimuler({ tjm, joursFactures, chiffreAffairesAnnuel, ...reste }: SaisieSimuler, site = SITE) {
  const s: Situation = { ...reste, chiffreAffairesAnnuel: chiffreAffaires(chiffreAffairesAnnuel, tjm, joursFactures) };
  const { cols, meilleur, parts, convention, alertes } = calculer(s);
  // Seuls les scénarios réalisables reçoivent un rang
  const classes = cols.filter(c => !motifExclusion(c.r)).sort((a, b) => b.comparable - a.comparable);
  return {
    meilleur: meilleur ? { nom: nomColonne(meilleur), netAnnuel: euros(meilleur.comparable), netMensuel: euros(meilleur.comparable / 12) } : null,
    statuts: cols.map(c => statut(c, meilleur, classes, s)),
    // Le même pour tous les statuts ; non déduit de netAnnuel
    ...(s.autresRevenusAnnuels > 0 ? { impotSurAutresRevenus: euros(cols[0]!.r.irSansActivite) } : {}),
    saisieRetenue: { ...s, ...(tjm === undefined ? {} : { tjm, joursFactures }), parts, convention },
    lienPartage: lienDe(site, s, tjm ?? 0, joursFactures ?? 0, parts, convention),
    alertes,
    bareme: BAREME,
    avertissement: AVERTISSEMENT,
  };
}

export function outilBalayer({ parametre, de, a, points, ...base }: z.output<typeof schemaBalayer>) {
  if (parametre !== "chiffreAffairesAnnuel" && base.chiffreAffairesAnnuel === undefined) {
    throw new Error("chiffreAffairesAnnuel est requis, sauf quand c'est le paramètre balayé.");
  }
  // Les bornes du balayage suivent celles du paramètre balayé
  if (![de, a].every(v => champs[parametre].safeParse(v).success)) {
    throw new Error(`de et a sortent des valeurs acceptées pour ${parametre}.`);
  }
  const calculs = Array.from({ length: points }, (_, i) => {
    const valeur = Math.round((de + (a - de) * i / (points - 1)) * 100) / 100;
    return { valeur, ...calculer({ ...base, chiffreAffairesAnnuel: base.chiffreAffairesAnnuel ?? 0, [parametre]: valeur }) };
  });
  const resultats = calculs.map(({ valeur, cols, meilleur }) => {
    // Le montant que l'alerte de rémunération automatique demande de citer
    const auto = cols.find(c => c.remunerationAuto !== undefined)?.remunerationAuto;
    const salaire = cols.find(c => c.salaireAuto !== undefined)?.salaireAuto;
    const puma = cols.filter(c => (c.r.taxePuma ?? 0) > 0);
    return {
      valeur,
      ...(puma.length === 0 ? {} : { taxesPuma: Object.fromEntries(puma.map(c => [c.key, euros(c.r.taxePuma!)])) }),
      ...(auto === undefined ? {} : { remunerationGerantAutomatiqueAnnuelle: euros(auto) }),
      ...(salaire === undefined ? {} : { salairePresidentAutomatiqueBrutAnnuel: euros(salaire) }),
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

  // Première valeur qui donne le net le plus élevé, parmi celles où il y en a un
  const maximum = (nets: { valeur: number; netAnnuel: number | null }[]) =>
    nets.reduce<{ valeur: number; netAnnuel: number } | null>(
      (max, { valeur, netAnnuel }) => (netAnnuel !== null && (!max || netAnnuel > max.netAnnuel) ? { valeur, netAnnuel } : max), null);
  const decision = PARAMETRES_DE_DECISION.includes(parametre);
  const optimum = decision ? maximum(resultats.map(r => ({ valeur: r.valeur, netAnnuel: r.meilleur?.netAnnuel ?? null }))) : null;

  // Chaque alerte avec les valeurs balayées auxquelles elle s'applique
  const alertes = [...new Set(calculs.flatMap(c => c.alertes))]
    .map(message => ({ message, valeurs: calculs.filter(c => c.alertes.includes(message)).map(c => c.valeur) }));
  const saisieRetenue: Record<string, unknown> = {
    ...base, parts: calculs[0]!.parts, conventions: [...new Set(calculs.map(c => c.convention))],
  };
  delete saisieRetenue[parametre]; // c'est lui qui varie

  return {
    parametre,
    points: resultats,
    changementsDeMeilleur: changements,
    optimum: optimum && { ...optimum, ...resultats.find(r => r.valeur === optimum.valeur)!.meilleur },
    optimumParStatut: decision
      ? Object.fromEntries(calculs[0]!.cols.map(c =>
          [c.key, maximum(resultats.map(r => ({ valeur: r.valeur, netAnnuel: r.netsAnnuels[c.key] ?? null })))]))
      : null,
    saisieRetenue,
    alertes,
    precision: "Seules les valeurs listées sont calculées : resserrer de et a pour situer un changement plus précisément.",
    legende: { sasu: "SASU IR", eurl: "EURL IR", micro: "Micro BNC", sasuIS: "SASU IS", eurlIS: "EURL IS" },
    bareme: BAREME,
    avertissement: AVERTISSEMENT,
  };
}

export function outilTjmEquivalent(s: z.output<typeof schemaTjmEquivalent>) {
  const saisie = saisieDe(s);
  const mutuelle = s.mutuelleFreelanceMensuelle ?? MUTUELLE_FREELANCE;
  const jours = s.joursFactures ?? Math.round(joursTravailles({ rtt: s.joursRTT, congesSup: s.joursCongesSupplementaires }));
  if (jours < 1) throw new Error("Aucun jour facturé : vérifier joursRTT et joursCongesSupplementaires, ou donner joursFactures.");
  const avantages = avantagesAnnuels({
    titreValeur: s.titreRestaurantValeur, titrePart: s.titreRestaurantPartEmployeurPourcent / 100,
    mutuelleMois: mutuelle, interessement: s.interessementAnnuel, autres: s.avantagesNetsAnnuelsCDI,
  });
  const cdi = netCdiPour(s.salaireBrutAnnuelCDI, saisie, avantages);
  const { lignes, meilleur } = tjmEquivalents(saisie, cdi.net, { jours, prime: s.primeRisquePourcent / 100 });
  const vers = (l: (typeof lignes)[number]) => ({
    id: l.key, nom: l.nom, hypothese: l.hypothese, statut: l.statut,
    tjm: l.tjm === null ? null : Math.ceil(l.tjm),
    chiffreAffairesAnnuel: l.ca === null ? null : euros(l.ca),
    netAnnuel: l.net === null ? null : euros(l.net),
    ...(l.colonne?.remunerationAuto === undefined ? {} : { remunerationGerantAutomatiqueAnnuelle: euros(l.colonne.remunerationAuto) }),
    ...(l.colonne?.salaireAuto === undefined ? {} : { salairePresidentAutomatiqueBrutAnnuel: euros(l.colonne.salaireAuto) }),
  });
  const alertes = [
    "À net égal, le freelance n'a ni congés payés ni assurance chômage, et a une protection sociale plus faible : le dire avec le TJM.",
  ];
  if (s.mutuelleFreelanceMensuelle === undefined) alertes.push(`Mutuelle freelance supposée à ${MUTUELLE_FREELANCE} € par mois : la faire confirmer.`);
  if (s.joursFactures === undefined) alertes.push(`${jours} jours facturés supposés (seuls les congés et les RTT sont déduits, ni maladie, ni prospection, ni intercontrats) : à confirmer.`);
  if (saisie.charges === 0) alertes.push("Aucune charge professionnelle comptée (comptable, assurance, matériel) : le TJM est un minimum.");
  if (saisie.cesu * 12 > PLAFOND_CESU) alertes.push(ALERTE_CESU);
  if (lignes.some(l => l.colonne?.remunerationAuto !== undefined)) alertes.push(ALERTE_REMUN_AUTO);
  if (lignes.some(l => l.colonne?.salaireAuto !== undefined)) alertes.push(ALERTE_SALAIRE_AUTO);
  if (lignes.some(l => (l.colonne?.r.taxePuma ?? 0) > 0)) alertes.push("Taxe PUMa comptée pour au moins un statut, faute de revenus d'activité suffisants : demander si la personne a d'autres revenus d'activité en France, un conjoint marié ou pacsé qui travaille, une retraite ou du chômage.");
  if (lignes.some(l => l.key === "sasu" && (l.colonne?.r.taxePuma ?? 0) > 0)) alertes.push("SASU IR à 18,6 % : le TJM compte la taxe PUMa, ce qu'aucune position de l'administration ne confirme : à faire vérifier par un expert-comptable.");
  if (s.tauxPrelevementsSociaux === 0) alertes.push(ALERTE_PS0);
  if (saisie.autresRev > 0) alertes.push("autresRevenusAnnuels ne doit pas contenir le salaire comparé.");
  if (s.tauxPrelevementsSociaux === TAUX_PS_PRO && !s.salaireBrutMensuel) {
    alertes.push(`SASU IR PS ${pctFr(TAUX_PS_PRO)} suppose que le bénéfice relève d'une activité professionnelle. Sans salaire, l'administration applique ${pctFr(TAUX_PS_PATRI)}.`);
  }
  if (!saisie.salaireBrut) alertes.push(saisie.salaireBrut === 0 ? "Sans salaire de président, la SASU ne valide aucun trimestre de retraite." : "La SASU IR est calculée sans salaire de président : elle ne valide aucun trimestre de retraite.");
  return {
    cdi: {
      brutAnnuel: euros(cdi.brut), cotisationsSalariales: euros(cdi.cotisations.total), netAvantImpot: euros(cdi.netAvantIR),
      impotDuAuSalaire: euros(cdi.ir), avantagesEtMutuelle: euros(cdi.avantages), netAEgaler: euros(cdi.net),
    },
    meilleur: meilleur ? vers(meilleur) : null,
    statuts: lignes.map(vers),
    legendeStatut: { ok: "net visé égalé avant prime de risque : avec une prime, netAnnuel dépasse la cible", plancher: "le CA minimal que la société peut financer rapporte déjà plus", plafond: "il faudrait dépasser le plafond micro", inatteignable: "aucun CA raisonnable n'y suffit" },
    saisieRetenue: { ...s, joursFactures: jours, mutuelleFreelanceMensuelle: mutuelle, parts: saisie.parts, convention: saisie.convention },
    alertes,
    bareme: BAREME,
    avertissement: AVERTISSEMENT,
  };
}

export function outilHypotheses() {
  return { bareme: BAREME, hypotheses: HYPOTHESES, plafonds: { microBNC: PLAFOND_MICRO, cesuAnnuel: PLAFOND_CESU }, avertissement: AVERTISSEMENT };
}
