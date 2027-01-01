// Paramètres dépendant de l'année : à revoir chaque année, avec leur source.
// Année simulée : impôt 2027 sur les revenus 2026.
// Valeurs de la loi n° 2026-1330 du 30 décembre 2026 de finances pour 2027 (JO du 31/12/2026, art. 197 du CGI) :
// https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000055398620
// Tranches, plafonds du quotient familial et montants de la décote relus sur le texte du JO (art. 2).
export const ANNEE_REVENUS    = 2026;
export const ANNEE_IMPOSITION = 2027;

// Barème de l'impôt sur le revenu, par part (revenus 2026)
export const TRANCHES: { min: number; max: number; taux: number }[] = [
  { min: 0,      max: 11855,    taux: 0    },
  { min: 11855,  max: 30230,    taux: 0.11 },
  { min: 30230,  max: 86438,    taux: 0.30 },
  { min: 86438,  max: 185919,   taux: 0.41 },
  { min: 185919, max: Infinity, taux: 0.45 },
];

// Micro-entrepreneur BNC (profession libérale non réglementée, régime général)
// Source : Urssaf, 24,6 % en 2025 → 25,6 % au 1er janvier 2026
export const COTIS_MICRO = 0.256;

// Plafond annuel de la Sécurité sociale 2026 (arrêté du 22/12/2025)
export const PASS = 48060;

// Cotisations d'un indépendant (gérant d'EURL), commerçant ou libéral non réglementé, taux 2026.
// Assiette : revenu avant cotisations, moins un abattement de 26 % (au moins 1,76 % et au plus 130 % du plafond).
// Sources : Urssaf, « Taux de cotisations - Artisan, commerçant et profession libérale non réglementée » ;
// relevé sur https://www.sodecc.fr/tableau-des-cotisations-sociales-dues-par-les-travailleurs-independants-annee-2026-2/
// et https://www.lecoindesentrepreneurs.fr/cotisations-sociales-independants-changements-2026/
// Les seuils sont en nombre de plafonds de la Sécurité sociale (PASS).
export const COTIS_TNS = {
  abattement: { taux: 0.26, min: 0.0176, max: 1.3 },
  // Maladie-maternité : [assiette, taux appliqué à toute l'assiette], progressif entre deux points ; 6,5 % au-delà de 3 PASS
  maladie: [[0.2, 0], [0.4, 0.015], [0.6, 0.04], [1.1, 0.065], [2, 0.077], [3, 0.085]] as [number, number][],
  maladieAuDela: 0.065,
  indemnites: { taux: 0.005, plafond: 5, plancher: 0.4 },
  retraiteBase: { taux: 0.1787, auDela: 0.0072, plancher: 5409 }, // plancher : 450 heures de SMIC
  retraiteComplementaire: { taux: 0.081, auDela: 0.091, plafond: 4 },
  invalidite: { taux: 0.013, plancher: 0.115 },
  allocationsFamiliales: [[1.1, 0], [1.4, 0.031]] as [number, number][],
  csgDeductible: 0.068,
  csgNonDeductible: 0.029, // CSG 2,4 % + CRDS 0,5 %
  formation: 120,
};

// Cotisation subsidiaire maladie, dite « taxe PUMa » (CSS art. L380-2 et D380-1) :
// 6,5 % × (revenus du capital − 50 % du PASS) × (1 − revenus d'activité / 20 % du PASS), capital retenu jusqu'à 8 PASS.
// Le PASS est celui de l'année des revenus.
// Sources : https://professions-liberales.org/prevoyance/cotisation-subsidiaire-maladie/
// et https://www.dougs.fr/blog/taxe-puma/
export const PUMA = { taux: 0.065, abattement: 0.5 * PASS, seuilActivite: 0.2 * PASS, plafond: 8 * PASS };

// Cotisations minimales annuelles d'un indépendant (gérant d'EURL), commerçant ou libéral non réglementé en métropole :
// indemnités journalières 96 € + retraite de base 967 € + invalidité-décès 72 € + formation professionnelle 120 €
// Source : https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/taux-cotisations-ac-plnr.html (2026)
export const COTIS_MIN_TNS = 96 + 967 + 72 + 120;

// Plafond de chiffre d'affaires micro BNC : 83 600 € pour 2026-2028 (77 700 € avant)
// Sources : Urssaf (autoentrepreneur.urssaf.fr), impots.gouv.fr
export const PLAFOND_MICRO = 83600;

// Plafond annuel d'exonération de l'aide aux services à la personne (CESU préfinancé),
// par bénéficiaire, au 1er janvier 2026. Source : Urssaf (prestations du CSE).
export const PLAFOND_CESU = 2591;

// Prélèvements sociaux sur revenus fonciers (location nue : CSG 9,2 % + CRDS 0,5 % + solidarité 7,5 %).
// La hausse de la CSG de la LFSS 2026 (18,6 %) vise les revenus du patrimoine, pas les revenus fonciers.
// Source : impots.gouv.fr (« Je donne un bien en location. Dois-je payer des prélèvements sociaux ? »)
export const TAUX_PS_FONCIER = 0.172;

// Plafonnement des effets du quotient familial (revenus 2026) — loi de finances 2027, BOI-IR-LIQ-20-20-20
export const PLAFOND_DEMI_PART = 1847;  // avantage maximal par demi-part supplémentaire
export const PLAFOND_ISOLE     = 4356;  // 2 premières demi-parts d'un parent isolé (case T + 1er enfant), BOFiP BOI-IR-LIQ-20-20-20

// Décote (revenus 2026) — BOI-IR-LIQ-20-20-30 : décote = montant − 45,25 % × impôt brut
export const DECOTE_TAUX   = 0.4525;
export const DECOTE_SEUL   = 915;
export const DECOTE_COUPLE = 1513;

// Contribution exceptionnelle sur les hauts revenus : [seuil bas, seuil haut] des paliers 3 % puis 4 %
export const CEHR: Record<"seul" | "couple", [number, number]> = {
  seul:   [250000, 500000],
  couple: [500000, 1000000],
};

// Déduction forfaitaire de 10 % pour frais professionnels (revenus 2026)
// Minimum et plafond calculés, non encore publiés : 509 € et 14 555 € de 2025, revalorisés comme la
// première tranche (CGI art. 83, 3°), soit × 11 855 / 11 600.
export const ABATT_FRAIS_MIN = 520;
export const ABATT_FRAIS_MAX = 14875;

// ── Salarié en CDI (équivalent CDI), cotisations salariales sur les salaires 2026 ──
// Jours ouvrés 2026 (261 du lundi au vendredi − 9 fériés tombant en semaine) et 5 semaines de congés payés
export const JOURS_OUVRES  = 252;
export const JOURS_CONGES  = 25;

// Titres-restaurant : un par jour travaillé, soit environ 18 par mois sur 11 mois ; l'employeur en paie 50 à 60 %
export const TITRES_PAR_AN = 18 * 11;

// Mutuelle santé d'un indépendant seul, au mois : ordre de grandeur des moyennes de comparateurs (2026)
export const MUTUELLE_FREELANCE = 80;

// Sources : https://www.service-public.gouv.fr/particuliers/vosdroits/F2302 et, pour contrôle,
// https://mon-entreprise.urssaf.fr/simulateurs/salaire-brut-net
export const COTIS_SALARIE = {
  vieillessePlafonnee:   0.069,   // jusqu'à 1 PASS
  vieillesseDeplafonnee: 0.004,   // tout le salaire
  complementaireT1:      0.0401,  // Agirc-Arrco 3,15 % + CEG 0,86 %, jusqu'à 1 PASS
  complementaireT2:      0.0972,  // Agirc-Arrco 8,64 % + CEG 1,08 %, de 1 à 8 PASS
  cet:                   0.0014,  // jusqu'à 8 PASS, seulement si le salaire dépasse 1 PASS
  csgDeductible:         0.068,
  csgNonDeductible:      0.029,   // CSG 2,4 % + CRDS 0,5 %
  abattementCsg:         0.0175,  // abattement d'assiette CSG/CRDS, jusqu'à 4 PASS
};
