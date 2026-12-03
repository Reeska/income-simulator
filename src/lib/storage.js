// Persistance des saisies dans le localStorage, avec validation à la lecture.
// Les clés sont préfixées : le localStorage est partagé par tout le domaine *.github.io.
const PREFIX = "income-simulator:";

export const SITUATIONS = ["seul", "couple", "isole"];

// [min, max] pour les nombres ; liste pour les valeurs énumérées
const REGLES = {
  tjm: [0, 100000], jours: [0, 366], ca: [0, 1e8], charges: [0, 1e8], loyer: [0, 1e6],
  sal: [0, 1e8], autres: [0, 1e8], cesu: [0, 1e6], parts: [1, 10], tauxPS: [0, 0.3],
  situation: SITUATIONS,
};

function stockage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function lire(key, fallback, store = stockage()) {
  try {
    const brut = store?.getItem(PREFIX + key);
    if (brut == null) return fallback;
    const regle = REGLES[key];
    if (Array.isArray(regle) && typeof regle[0] === "string") return regle.includes(brut) ? brut : fallback;
    const n = Number(brut);
    if (brut === "" || !Number.isFinite(n)) return fallback;
    return regle && (n < regle[0] || n > regle[1]) ? fallback : n;
  } catch { return fallback; }
}

export function ecrire(key, value, store = stockage()) {
  try { store?.setItem(PREFIX + key, String(value)); } catch { /* stockage indisponible */ }
}

export function chargerParams(store = stockage()) {
  const tjm   = lire("tjm", 530, store);
  const jours = lire("jours", 200, store);
  return {
    ca:          (tjm > 0 && jours > 0) ? tjm * jours : lire("ca", 95400, store),
    tjm, jours,
    charges:     lire("charges", 7000, store),
    loyer:       lire("loyer", 700, store),
    salaireBrut: lire("sal", 0, store),
    autresRev:   lire("autres", 0, store),
    cesu:        lire("cesu", 100, store),
    parts:       lire("parts", 1.5, store),
    situation:   lire("situation", "seul", store),
    tauxPS:      lire("tauxPS", 0.186, store),
  };
}
