import { partsFoyer } from "./calculs";
import { JOURS_OUVRES, JOURS_CONGES, MUTUELLE_FREELANCE } from "./bareme2027";
import { CONVENTIONS } from "./simulation";
import type { Convention } from "./simulation";

// Persistance des saisies dans le localStorage, avec validation à la lecture.
// Les clés sont préfixées : elles sont déjà enregistrées ainsi chez les visiteurs.
const PREFIX = "income-simulator:";

export const SITUATIONS = ["seul", "couple", "isole"] as const;
export type SituationStockee = (typeof SITUATIONS)[number];

type Stockage = Pick<Storage, "getItem" | "setItem"> | null;

// [min, max] pour les nombres ; liste pour les valeurs énumérées
const REGLES: Record<string, readonly [number, number] | readonly string[]> = {
  tjm: [0, 100000], jours: [0, 366], ca: [0, 1e8], charges: [0, 1e8], chargesMois: [0, 1e7], salMois: [0, 1e7], remunMois: [0, 1e7], capital: [0, 1e8], loyer: [0, 1e6], activite: [0, 1e8],
  sal: [0, 1e8], autres: [0, 1e8], etrangers: [0, 1e8], cesu: [0, 1e6], frais: [0, 1e6], parts: [1, 10], enfants: [0, 10], alternes: [0, 10], tauxPS: [0, 0.3],
  cdiRtt: [0, 100], cdiConges: [0, 100], cdiJours: [0, 366], cdiBrut: [0, 1e6], cdiAutresAvantages: [0, 1e5], cdiPrime: [0, 100], cdiTitreValeur: [0, 50], cdiTitrePart: [0.5, 0.6], cdiMutuelle: [0, 2000], cdiInteressement: [0, 1e5],
  situation: SITUATIONS, convention: CONVENTIONS, depassementPonctuel: ["oui", "non"], exonerePuma: ["oui", "non"],
};

// ── Où sont les saisies ──
// En temps normal dans le localStorage. Un lien partagé, lui, s'ouvre dans le sessionStorage de l'onglet,
// pour le seul mode concerné : la saisie du visiteur reste intacte et revient quand il quitte la simulation partagée.
export type Mode = "simulateur" | "salaire";
type StockageComplet = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem"> | null;

const DRAPEAU = "tedori:partage:";
// Saisies du lien telles qu'il est arrivé, pour savoir si le visiteur les a changées
const RECU = "tedori:partage-recu:";

function local(): StockageComplet {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
function session(): StockageComplet {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

export function estPartagee(mode: Mode, temporaire: StockageComplet = session()): boolean {
  try { return temporaire?.getItem(DRAPEAU + mode) === "oui"; } catch { return false; }
}

// Le stockage vu par la page : chaque saisie est lue et écrite là où se trouve son mode
export function navigateur(base: StockageComplet = local(), temporaire: StockageComplet = session()): StockageComplet {
  if (!base || !temporaire) return base;
  const ou = (cle: string) =>
    cle.startsWith(PREFIX) && estPartagee(cle.startsWith(PREFIX + "cdi") ? "salaire" : "simulateur", temporaire) ? temporaire : base;
  const cles = () => [base, temporaire].flatMap(b =>
    Array.from({ length: b.length }, (_, i) => b.key(i) ?? "").filter(c => ou(c) === b));
  return {
    get length() { return cles().length; },
    key: i => cles()[i] ?? null,
    getItem: k => ou(k).getItem(k),
    setItem: (k, v) => ou(k).setItem(k, v),
    removeItem: k => ou(k).removeItem(k),
  };
}

// Nom de la dernière simulation ouverte ou enregistrée : la saisie en part, et « Mettre à jour » y revient
const COURANTE = "tedori:simulations-courante:";

export function courante(mode: Mode, base: StockageComplet = navigateur()): string | null {
  try { return base?.getItem(COURANTE + mode) ?? null; } catch { return null; }
}

// null : la saisie ne part plus d'aucune simulation (réinitialisation, saisie venue d'ailleurs)
export function retenirCourante(mode: Mode, nom: string | null, base: StockageComplet = navigateur()): void {
  try { if (nom) base?.setItem(COURANTE + mode, nom); else base?.removeItem(COURANTE + mode); }
  catch { /* sans elle, la saisie apparaît simplement comme non enregistrée */ }
}

// Vrai si l'écriture d'une clé par un autre onglet change la saisie d'un mode (null : tout le stockage vidé)
export const toucheSaisie = (mode: Mode, cle: string | null): boolean =>
  cle === null || (cle.startsWith(PREFIX) && cle.startsWith(PREFIX + "cdi") === (mode === "salaire"));

// Abandonne la simulation partagée d'un mode : la page retrouve la saisie du visiteur
export function quitterPartage(mode: Mode, temporaire: StockageComplet = session()): void {
  if (!temporaire || !estPartagee(mode, temporaire)) return;
  effacerSaisies(mode, temporaire);
  temporaire.removeItem(DRAPEAU + mode);
  temporaire.removeItem(RECU + mode);
}

export function lire(key: string, fallback: number, store?: Stockage): number;
export function lire(key: string, fallback: string, store?: Stockage): string;
export function lire(key: string, fallback: number | string, store: Stockage = navigateur()): number | string {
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

export function ecrire(key: string, value: number | string, store: Stockage = navigateur()): void {
  try { store?.setItem(PREFIX + key, String(value)); } catch { /* stockage indisponible */ }
}

// Réglages de la page « Depuis un salaire », rangés à part : rien de ce qui est saisi dans le simulateur n'y entre.
// Les clés déjà propres à cette page (cdi…) gardent leur nom, les autres sont préfixées.
export function stockageSalaire(base: Stockage = navigateur()): Stockage {
  if (!base) return null;
  const cle = (k: string) => (k.startsWith(PREFIX + "cdi") ? k : k.replace(PREFIX, PREFIX + "cdi."));
  return { getItem: k => base.getItem(cle(k)), setItem: (k, v) => base.setItem(cle(k), v) };
}

// Lien qui ouvre une ligne du tableau dans le simulateur. La saisie voyage dans le fragment (jamais envoyé
// au serveur), zéros compris, pour qu'aucune valeur d'exemple ou ancienne saisie ne fausse la comparaison
const CLES_DU_LIEN = [
  "tjm", "jours", "ca", "chargesMois", "loyer", "frais", "cesu", "salMois", "remunMois", "capital", "autres", "etrangers",
  "situation", "enfants", "alternes", "parts", "convention", "tauxPS", "depassementPonctuel", "activite", "exonerePuma",
] as const;
type ValeursDuLien = Record<(typeof CLES_DU_LIEN)[number], number | string>;
const ORIGINE = "salaire";

export function lienSimulateur(
  p: Pick<ReturnType<typeof chargerParams>, "chargesMois" | "loyer" | "frais" | "cesu" | "salaireMois" | "remunMois" | "capital" | "autresRev" | "revEtrangers" | "situation" | "enfants" | "alternes" | "parts" | "convention" | "tauxPS" | "revActivite" | "exonerePuma">,
  tjm: number, jours: number,
): string {
  const valeurs: ValeursDuLien = {
    tjm, jours, ca: tjm * jours, chargesMois: p.chargesMois, loyer: p.loyer, frais: p.frais, cesu: p.cesu,
    salMois: p.salaireMois ?? "auto", remunMois: p.remunMois ?? "auto", capital: p.capital, autres: p.autresRev, etrangers: p.revEtrangers, situation: p.situation,
    enfants: p.enfants, alternes: p.alternes, parts: p.parts, convention: p.convention, tauxPS: p.tauxPS,
    depassementPonctuel: "non", activite: p.revActivite, exonerePuma: p.exonerePuma ? "oui" : "non",
  };
  return `depuis-tjm.html#${new URLSearchParams([["depuis", ORIGINE], ...CLES_DU_LIEN.map(c => [c, String(valeurs[c])])])}`;
}

// Anciennes clés annuelles, encore reprises tant que la clé mensuelle n'est pas enregistrée
const ANCIENNES_CLES: Partial<Record<(typeof CLES_DU_LIEN)[number], string>> = { salMois: "sal", chargesMois: "charges" };

// À l'ouverture du simulateur : enregistre la saisie portée par le lien, après accord si une saisie enregistrée
// devait changer. Renvoie true si le fragment était un tel lien, repris ou non. Les valeurs sont validées à la lecture
export function reprendreDuLien(fragment: string, confirmer: () => boolean, store: Stockage = navigateur()): boolean {
  const recu = new URLSearchParams(fragment.replace(/^#/, ""));
  if (recu.get("depuis") !== ORIGINE) return false;
  quitterPartage("simulateur"); // la saisie venue du salaire rejoint celle du visiteur, pas un lien partagé
  const ecraserait = CLES_DU_LIEN.some(cle => {
    const v = recu.get(cle);
    if (v === null) return false;
    const enregistree = store?.getItem(PREFIX + cle);
    if (enregistree != null) return enregistree !== v;
    const ancienne = ANCIENNES_CLES[cle];
    return ancienne !== undefined && store?.getItem(PREFIX + ancienne) != null;
  });
  if (ecraserait && !confirmer()) return true;
  retenirCourante("simulateur", null, store as StockageComplet);
  for (const cle of CLES_DU_LIEN) {
    const v = recu.get(cle);
    if (v !== null) ecrire(cle, v, store);
  }
  return true;
}

// Vrai si la saisie a été enregistrée (et ne vient pas d'une valeur par défaut)
export const estSaisi = (cle: string, store: Stockage = navigateur()): boolean => store?.getItem(PREFIX + cle) != null;

// Capital, primes et compte courant d'une EURL tant que rien n'est saisi
export const CAPITAL_PAR_DEFAUT = 1000;

// Valeurs d'exemple du simulateur tant que rien n'est saisi
const EXEMPLE = { tjm: 530, jours: 200, ca: 95400, charges: 7200, loyer: 700, cesu: 100 };
// La page « Équivalent CDI » ne préremplit aucun montant ; seuls les jours partent d'une valeur usuelle en freelance
export const SANS_EXEMPLE: typeof EXEMPLE = { tjm: 0, jours: JOURS_OUVRES - JOURS_CONGES, ca: 0, charges: 0, loyer: 0, cesu: 0 };

export function chargerParams(store: Stockage = navigateur(), defaut: typeof EXEMPLE = EXEMPLE) {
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
    // null : pas de montant saisi (ou « auto »), aucun salaire en SASU IR, choisi automatiquement en SASU IS
    salaireMois: store?.getItem(PREFIX + "salMois") === "auto" ? null : ((v: number) => (v < 0 ? null : v))(
      lire("salMois", ((ancien: number) => (ancien < 0 ? -1 : Math.round(ancien / 12 * 100) / 100))(lire("sal", -1, store)), store)),
    // EURL à l'IS : rémunération nette du gérant au mois ; capital, primes et compte courant
    // null : pas de montant saisi (ou « auto » dans un lien), le simulateur choisit
    remunMois:   ((v: number) => (v < 0 ? null : v))(lire("remunMois", -1, store)),
    capital:     lire("capital", CAPITAL_PAR_DEFAUT, store),
    // Équivalent CDI : brut et avantages à l'année, prime de risque en %
    cdiBrut:       lire("cdiBrut", 0, store),
    // Nouvelle clé : l'ancienne (« cdiAvantages ») pouvait contenir la mutuelle et les titres, désormais comptés à part
    cdiAutresAvantages: lire("cdiAutresAvantages", 0, store),
    cdiPrime:      lire("cdiPrime", 0, store),
    cdiRtt:           lire("cdiRtt", 0, store),           // jours par an
    cdiConges:        lire("cdiConges", 0, store),        // au-delà de 5 semaines
    cdiJours:         lire("cdiJours", -1, store),        // jours facturés saisis ; -1 : déduits des RTT et congés
    cdiTitreValeur:   lire("cdiTitreValeur", 0, store),   // valeur faciale d'un titre
    cdiTitrePart:     lire("cdiTitrePart", 0.5, store),   // part payée par l'employeur
    cdiMutuelle:      lire("cdiMutuelle", MUTUELLE_FREELANCE, store),      // payée en freelance, au mois
    cdiInteressement: lire("cdiInteressement", 0, store), // à l'année
    autresRev:   lire("autres", 0, store),
    revEtrangers: lire("etrangers", 0, store),
    // Taxe PUMa : autres revenus d'activité à l'année, et cas d'exonération
    revActivite: lire("activite", 0, store),
    exonerePuma: lire("exonerePuma", "non", store) === "oui",
    cesu:        lire("cesu", defaut.cesu, store),
    situation,
    enfants,
    alternes,
    parts:       lire("parts", partsFoyer(situation, enfants, alternes), store),
    tauxPS:      lire("tauxPS", 0.186, store),
  };
}

// Efface du navigateur les saisies d'un mode, sans toucher à celles de l'autre ni au choix du thème.
// Les clés de la page salaire commencent toutes par « cdi » ; les autres sont celles du simulateur.
export function effacerSaisies(mode: "simulateur" | "salaire", base: Pick<Storage, "length" | "key" | "removeItem"> | null = navigateur()): void {
  if (!base) return;
  const cles = Array.from({ length: base.length }, (_, i) => base.key(i));
  for (const cle of cles) {
    if (cle?.startsWith(PREFIX) && cle.startsWith(PREFIX + "cdi") === (mode === "salaire")) base.removeItem(cle);
  }
}

// ── Partage d'une simulation ──
// Le lien porte les saisies enregistrées du mode, dans le fragment (jamais envoyé au serveur).
// Saisies enregistrées d'un mode, en couples [nom sans préfixe, valeur], dans un ordre stable
export type Saisies = [string, string][];

export function saisiesEnCours(mode: Mode, base: StockageComplet = navigateur()): Saisies {
  if (!base) return [];
  return saisiesDuMode(mode, base).sort().map(n => [n, base.getItem(PREFIX + n) ?? ""]);
}

// Remplace les saisies du mode. Seuls les noms connus de ce mode sont écrits ; les valeurs sont validées à la lecture
export function remplacerSaisies(mode: Mode, saisies: Iterable<[string, string]>, base: NonNullable<StockageComplet>): void {
  effacerSaisies(mode, base);
  for (const [nom, valeur] of saisies) {
    const connue = Object.hasOwn(REGLES, nom.replace(/^cdi\./, "")) && nom.startsWith("cdi") === (mode === "salaire");
    if (connue) base.setItem(PREFIX + nom, valeur);
  }
}

// Ce que la page afficherait avec ces saisies : deux jeux de saisies équivalents donnent la même empreinte,
// même si l'un enregistre une valeur que l'autre laisse par défaut
export function empreinte(mode: Mode, saisies: Saisies): string {
  const valeurs = new Map(saisies.map(([nom, valeur]) => [PREFIX + nom, valeur]));
  const store = { getItem: (k: string) => valeurs.get(k) ?? null, setItem: () => {} };
  return JSON.stringify(mode === "salaire" ? chargerParams(stockageSalaire(store), SANS_EXEMPLE) : chargerParams(store));
}

// Noms (sans préfixe) des saisies enregistrées pour un mode
function saisiesDuMode(mode: Mode, base: NonNullable<StockageComplet>): string[] {
  return Array.from({ length: base.length }, (_, i) => base.key(i) ?? "")
    .filter(c => c.startsWith(PREFIX) && c.startsWith(PREFIX + "cdi") === (mode === "salaire"))
    .map(c => c.slice(PREFIX.length));
}

const adressePartage = (mode: Mode, adresse: string, saisies: string[][]) =>
  `${adresse}#${new URLSearchParams([["partage", mode], ...saisies])}`;

// Le lien d'un jeu de saisies donné, comme une simulation enregistrée
export const lienSaisies = (mode: Mode, adresse: string, saisies: Saisies): string => adressePartage(mode, adresse, saisies);

export function lienPartage(mode: Mode, adresse: string, base: StockageComplet = navigateur()): string {
  return adressePartage(mode, adresse, saisiesEnCours(mode, base));
}

// Le même lien pour le simulateur, à partir de valeurs et sans navigateur (serveur MCP). Toutes les saisies
// sont exigées, zéros compris : le site remplacerait celles qui manquent par ses valeurs d'exemple
export function lienPartageSimulateur(adresse: string, valeurs: ValeursDuLien): string {
  return adressePartage("simulateur", adresse, CLES_DU_LIEN.map(c => [c, String(valeurs[c])]));
}

// À l'ouverture d'un lien partagé : ses saisies sont rangées à part, sans toucher à celles du visiteur.
// Renvoie true si le fragment était un lien de partage du mode.
export function reprendrePartage(mode: Mode, fragment: string, base: StockageComplet = local(), temporaire: StockageComplet = session()): boolean {
  const recu = new URLSearchParams(fragment.replace(/^#/, ""));
  if (recu.get("partage") !== mode) return false;
  if (!base || !temporaire) return true;
  temporaire.setItem(DRAPEAU + mode, "oui");
  const vue = navigateur(base, temporaire)!;
  remplacerSaisies(mode, recu, vue); // « partage » n'est pas une saisie connue : ignoré
  temporaire.setItem(RECU + mode, JSON.stringify(saisiesEnCours(mode, vue)));
  return true;
}

// Vrai si le visiteur a changé la simulation partagée depuis son arrivée : ces changements seraient perdus en la quittant
export function partageModifie(mode: Mode, base: StockageComplet = local(), temporaire: StockageComplet = session()): boolean {
  if (!base || !temporaire || !estPartagee(mode, temporaire)) return false;
  let recu: Saisies = [];
  try { recu = JSON.parse(temporaire.getItem(RECU + mode) ?? "[]"); } catch { /* illisible : comparé à une saisie vide */ }
  return empreinte(mode, saisiesEnCours(mode, navigateur(base, temporaire))) !== empreinte(mode, recu);
}

// Après un enregistrement, seules les retouches suivantes seraient perdues
export function marquerPartageEnregistre(mode: Mode, base: StockageComplet = local(), temporaire: StockageComplet = session()): void {
  if (!base || !temporaire || !estPartagee(mode, temporaire)) return;
  temporaire.setItem(RECU + mode, JSON.stringify(saisiesEnCours(mode, navigateur(base, temporaire))));
}

// Garde la simulation partagée, telle que le visiteur l'a laissée, à la place de sa propre saisie, puis quitte le partage
export function adopterPartage(mode: Mode, base: StockageComplet = local(), temporaire: StockageComplet = session()): void {
  if (!base || !temporaire || !estPartagee(mode, temporaire)) return;
  const saisies = saisiesEnCours(mode, navigateur(base, temporaire));
  quitterPartage(mode, temporaire);
  remplacerSaisies(mode, saisies, base);
}
