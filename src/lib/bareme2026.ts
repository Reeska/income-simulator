// Paramètres dépendant de l'année : à revoir chaque année, avec leur source.
// Année simulée : impôt 2026 sur les revenus 2025.
export const ANNEE_REVENUS    = 2025;
export const ANNEE_IMPOSITION = 2026;

// Barème de l'impôt sur le revenu, par part (revenus 2025, loi de finances 2026)
// Sources : impots.gouv.fr (simulateur 2026), economie.gouv.fr, BOFiP BOI-IR-LIQ-20-10
export const TRANCHES: { min: number; max: number; taux: number }[] = [
  { min: 0,      max: 11600,    taux: 0    },
  { min: 11600,  max: 29579,    taux: 0.11 },
  { min: 29579,  max: 84577,    taux: 0.30 },
  { min: 84577,  max: 181917,   taux: 0.41 },
  { min: 181917, max: Infinity, taux: 0.45 },
];

// Micro-entrepreneur BNC (profession libérale non réglementée, régime général)
// Source : Urssaf, 24,6 % en 2025 → 25,6 % au 1er janvier 2026
export const COTIS_MICRO = 0.256;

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

// Plafonnement des effets du quotient familial (revenus 2025)
// Sources : economie.gouv.fr (quotient familial), brochure pratique IR 2026, BOI-IR-LIQ-20-20-20
export const PLAFOND_DEMI_PART = 1807;  // avantage maximal par demi-part supplémentaire
export const PLAFOND_ISOLE     = 4262;  // 2 premières demi-parts d'un parent isolé (case T + 1er enfant), BOFiP BOI-IR-LIQ-20-20-20

// Décote (revenus 2025) — BOI-IR-LIQ-20-20-30 : décote = montant − 45,25 % × impôt brut
export const DECOTE_TAUX   = 0.4525;
export const DECOTE_SEUL   = 897;
export const DECOTE_COUPLE = 1483;

// Contribution exceptionnelle sur les hauts revenus : [seuil bas, seuil haut] des paliers 3 % puis 4 %
export const CEHR: Record<"seul" | "couple", [number, number]> = {
  seul:   [250000, 500000],
  couple: [500000, 1000000],
};

// Déduction forfaitaire de 10 % pour frais professionnels (revenus 2025)
// Source : impots.gouv.fr (« Comment puis-je bénéficier de la déduction forfaitaire de 10 % ? »)
export const ABATT_FRAIS_MIN = 509;
export const ABATT_FRAIS_MAX = 14555;
