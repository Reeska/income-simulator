import { partsFoyer } from "./calculs";
import { CONVENTIONS } from "./simulation";
import type { Convention } from "./simulation";

// Persistance des saisies dans le localStorage, avec validation à la lecture.
// Les clés sont préfixées : le localStorage est partagé par tout le domaine *.github.io.
const PREFIX = "income-simulator:";

export const SITUATIONS = ["seul", "couple", "isole"] as const;
export type SituationStockee = (typeof SITUATIONS)[number];

type Stockage = Pick<Storage, "getItem" | "setItem"> | null;

// [min, max] pour les nombres ; liste pour les valeurs énumérées
const REGLES: Record<string, readonly [number, number] | readonly string[]> = {
  tjm: [0, 100000], jours: [0, 366], ca: [0, 1e8], charges: [0, 1e8], chargesMois: [0, 1e7], salMois: [0, 1e7], loyer: [0, 1e6],
  sal: [0, 1e8], autres: [0, 1e8], etrangers: [0, 1e8], cesu: [0, 1e6], frais: [0, 1e6], parts: [1, 10], enfants: [0, 10], alternes: [0, 10], tauxPS: [0, 0.3],
  cdiBrut: [0, 1e6], cdiAvantages: [0, 1e5], cdiPrime: [0, 100],
  situation: SITUATIONS, convention: CONVENTIONS, depassementPonctuel: ["oui", "non"],
};

function stockage(): Stockage {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function lire(key: string, fallback: number, store?: Stockage): number;
export function lire(key: string, fallback: string, store?: Stockage): string;
export function lire(key: string, fallback: number | string, store: Stockage = stockage()): number | string {
  try {
    const brut = store?.getItem(PREFIX + key);
    if (brut == null) return fallback;
    const regle = REGLES[key];
    if (typeof fallback === "string") return (regle as readonly string[] | undefined)?.includes(brut) ? brut : fallback;
    const n = Number(brut);
    if (brut === "" || !Number.isFinite(n)) return fallback;
    const [min, max] = (regle as readonly [number, number] | undefined) ?? [-Infinity, Infinity];
    return n < min || n > max ? fallback : n;
  } catch { return fallback; }
}

export function ecrire(key: string, value: number | string, store: Stockage = stockage()): void {
  try { store?.setItem(PREFIX + key, String(value)); } catch { /* stockage indisponible */ }
}

// Valeurs d'exemple du simulateur tant que rien n'est saisi
const EXEMPLE = { tjm: 530, jours: 200, ca: 95400, charges: 7200, loyer: 700, cesu: 100 };
// La page « Équivalent CDI » ne préremplit rien : seules les saisies du visiteur comptent
export const SANS_EXEMPLE: typeof EXEMPLE = { tjm: 0, jours: 0, ca: 0, charges: 0, loyer: 0, cesu: 0 };

export function chargerParams(store: Stockage = stockage(), defaut: typeof EXEMPLE = EXEMPLE) {
  const situation = lire("situation", "seul", store) as SituationStockee;
  const enfants = lire("enfants", 0, store);
  const alternes = Math.min(enfants, lire("alternes", 0, store));
  const tjm   = lire("tjm", defaut.tjm, store);
  const jours = lire("jours", defaut.jours, store);
  return {
    ca:          (tjm > 0 && jours > 0) ? tjm * jours : lire("ca", defaut.ca, store),
    tjm, jours,
    // Charges saisies au mois depuis 12/2026 : l'ancienne valeur annuelle (clé "charges") est reprise ÷ 12
    chargesMois: lire("chargesMois", Math.round(lire("charges", defaut.charges, store) / 12 * 100) / 100, store),
    convention:  lire("convention", "loyer", store) as Convention,
    depassementPonctuel: lire("depassementPonctuel", "non", store) === "oui",
    loyer:       lire("loyer", defaut.loyer, store),
    frais:       lire("frais", 0, store),
    // Salaire saisi au mois depuis 12/2026 : l'ancienne valeur annuelle (clé "sal") est reprise ÷ 12
    salaireMois: lire("salMois", Math.round(lire("sal", 0, store) / 12 * 100) / 100, store),
    // Équivalent CDI : brut et avantages à l'année, prime de risque en %
    cdiBrut:       lire("cdiBrut", 0, store),
    cdiAvantages:  lire("cdiAvantages", 0, store),
    cdiPrime:      lire("cdiPrime", 0, store),
    autresRev:   lire("autres", 0, store),
    revEtrangers: lire("etrangers", 0, store),
    cesu:        lire("cesu", defaut.cesu, store),
    situation,
    enfants,
    alternes,
    parts:       lire("parts", partsFoyer(situation, enfants, alternes), store),
    tauxPS:      lire("tauxPS", 0.186, store),
  };
}
