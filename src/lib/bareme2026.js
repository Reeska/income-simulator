// Paramètres dépendant de l'année : à revoir chaque année, avec leur source.
// Année simulée : impôt 2026 sur les revenus 2025.
export const ANNEE_REVENUS    = 2025;
export const ANNEE_IMPOSITION = 2026;

// Barème de l'impôt sur le revenu, par part (revenus 2025, loi de finances 2026)
// Sources : impots.gouv.fr (simulateur 2026), economie.gouv.fr, BOFiP BOI-IR-LIQ-20-10
export const TRANCHES = [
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
