import { courante as courantRetenue, empreinte, lienSaisies, navigateur, remplacerSaisies, retenirCourante, saisiesEnCours } from "./storage";
import type { Mode, Saisies } from "./storage";

// Simulations enregistrées sous un nom, dans le navigateur seulement : une liste par mode.
// Leurs clés sont hors du préfixe des saisies, pour que « Réinitialiser » et le partage ne les touchent pas.
const CLE = "tedori:simulations:";
export const LONGUEUR_NOM = 60;

export type Simulation = { nom: string; saisies: Saisies };
type Base = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

const estSimulation = (s: unknown): s is Simulation => {
  const { nom, saisies } = (s ?? {}) as Partial<Simulation>;
  return typeof nom === "string" && Array.isArray(saisies)
    && saisies.every(c => Array.isArray(c) && typeof c[0] === "string" && typeof c[1] === "string");
};

// Deux noms qui ne diffèrent que par la casse ou les espaces autour désignent la même simulation
const cle = (nom: string) => nom.trim().toLocaleLowerCase("fr");
export const memeNom = (a: string, b: string): boolean => cle(a) === cle(b);
export const trouver = (liste: Simulation[], nom: string): Simulation | undefined => liste.find(s => memeNom(s.nom, nom));

export function listerSimulations(mode: Mode, base: Base | null = navigateur()): Simulation[] {
  try {
    const lu: unknown = JSON.parse(base?.getItem(CLE + mode) ?? "[]");
    return Array.isArray(lu) ? lu.filter(estSimulation) : [];
  } catch { return []; }
}

// Renvoie false si le navigateur refuse d'écrire (stockage bloqué ou plein)
function ecrireListe(mode: Mode, liste: Simulation[], base: Base | null): boolean {
  if (!base) return false;
  try { base.setItem(CLE + mode, JSON.stringify(liste)); return true; }
  catch { return false; }
}

// Un nom qui passe à d'autres saisies que celles en cours ne dit plus d'où part la saisie :
// « Mettre à jour » les écraserait
function oublierHomonyme(mode: Mode, nom: string, base: Base | null): void {
  const retenue = courantRetenue(mode, base);
  if (retenue && memeNom(retenue, nom)) retenirCourante(mode, null, base);
}

// Enregistre des saisies (par défaut la saisie en cours) sous un nouveau nom. Rien n'est écrasé : un nom déjà pris
// est numéroté. Renvoie le nom retenu, ou null si rien n'a été enregistré
export function enregistrerSimulation(mode: Mode, nom: string, base: Base | null = navigateur(), saisies?: Saisies): string | null {
  if (!base || !nom.trim()) return null;
  const liste = listerSimulations(mode, base);
  const nouvelle = { nom: nomLibre(liste, nom.trim()), saisies: saisies ?? saisiesEnCours(mode, base) };
  if (!ecrireListe(mode, [...liste, nouvelle], base)) return null;
  if (saisies) oublierHomonyme(mode, nouvelle.nom, base);
  else retenirCourante(mode, nouvelle.nom, base);
  return nouvelle.nom;
}

// Remplace le contenu d'une simulation, à sa place dans la liste : le seul écrasement, toujours demandé en clair
export function mettreAJourSimulation(mode: Mode, nom: string, base: Base | null = navigateur(), saisies?: Saisies): boolean {
  const liste = listerSimulations(mode, base);
  if (!base || !trouver(liste, nom)) return false;
  const contenu = saisies ?? saisiesEnCours(mode, base);
  if (!ecrireListe(mode, liste.map(s => (memeNom(s.nom, nom) ? { nom: s.nom, saisies: contenu } : s)), base)) return false;
  if (!saisies) retenirCourante(mode, trouver(liste, nom)!.nom, base);
  return true;
}

// Renvoie false si le nouveau nom est vide ou déjà porté par une autre simulation
export function renommerSimulation(mode: Mode, ancien: string, nom: string, base: Base | null = navigateur()): boolean {
  const nouveau = nom.trim();
  const liste = listerSimulations(mode, base);
  if (!nouveau || (!memeNom(nouveau, ancien) && trouver(liste, nouveau))) return false;
  if (!ecrireListe(mode, liste.map(s => (s.nom === ancien ? { ...s, nom: nouveau } : s)), base)) return false;
  if (courantRetenue(mode, base) === ancien) retenirCourante(mode, nouveau, base);
  else oublierHomonyme(mode, nouveau, base);
  return true;
}

// Renvoie la simulation retirée et sa place, pour pouvoir l'annuler ; null si rien n'a été supprimé
export function supprimerSimulation(mode: Mode, nom: string, base: Base | null = navigateur()): { simulation: Simulation; place: number } | null {
  const liste = listerSimulations(mode, base);
  const place = liste.findIndex(s => s.nom === nom);
  if (place < 0 || !ecrireListe(mode, liste.filter((_, i) => i !== place), base)) return null;
  return { simulation: liste[place], place };
}

// Remet une simulation supprimée à sa place, numérotée si son nom a été repris entre-temps.
// Renvoie le nom retenu, ou null si rien n'a été remis
export function restaurerSimulation(mode: Mode, simulation: Simulation, place: number, base: Base | null = navigateur()): string | null {
  const liste = listerSimulations(mode, base);
  const remise = { ...simulation, nom: nomLibre(liste, simulation.nom) };
  return ecrireListe(mode, [...liste.slice(0, place), remise, ...liste.slice(place)], base) ? remise.nom : null;
}

// Premier nom libre de la forme « racine », « racine (2) », « racine (3) »…, sans dépasser la longueur permise
export function nomLibre(liste: Simulation[], racine: string): string {
  if (!trouver(liste, racine)) return racine;
  const sansNumero = racine.replace(/ \(\d{1,2}\)$/, "");
  for (let n = 2; ; n++) {
    const suffixe = ` (${n})`;
    const essai = sansNumero.slice(0, LONGUEUR_NOM - suffixe.length).trimEnd() + suffixe;
    if (!trouver(liste, essai)) return essai;
  }
}

// Copie d'une simulation, rangée juste après elle
export function dupliquerSimulation(mode: Mode, nom: string, base: Base | null = navigateur()): string | null {
  const liste = listerSimulations(mode, base);
  const place = liste.findIndex(s => s.nom === nom);
  if (place < 0) return null;
  const copie = { nom: nomLibre(liste, `${nom} (copie)`.slice(0, LONGUEUR_NOM)), saisies: liste[place].saisies };
  if (!ecrireListe(mode, [...liste.slice(0, place + 1), copie, ...liste.slice(place + 1)], base)) return null;
  oublierHomonyme(mode, copie.nom, base);
  return copie.nom;
}

const euros = (v: string) => `${Math.round(Number(v)).toLocaleString("fr-FR")} €`;
// La page enregistre des zéros (TJM et jours quand le chiffre d'affaires est saisi directement) : ils ne disent rien
const valeur = (saisies: Saisies, nom: string) => saisies.find(([n, v]) => n === nom && Number(v) > 0)?.[1];

// Une ligne qui dit de quoi parle une simulation : ce qui la distingue d'une autre au premier coup d'œil
export function resumeSimulation(mode: Mode, saisies: Saisies): string {
  if (mode === "salaire") {
    const brut = valeur(saisies, "cdiBrut");
    return brut ? `${euros(brut)} brut / an` : "Salaire non saisi";
  }
  const tjm = valeur(saisies, "tjm"), jours = valeur(saisies, "jours"), ca = valeur(saisies, "ca");
  if (tjm && jours) return `${euros(tjm)} × ${jours} j`;
  if (tjm) return `TJM ${euros(tjm)}`;
  if (ca) return `CA ${euros(ca)} / an`;
  return "Valeurs de départ";
}

// Nom proposé pour enregistrer la saisie en cours : tiré de ce qui a été saisi, sinon « Simulation n »
export function nomPropose(mode: Mode, liste: Simulation[], saisies: Saisies): string {
  const tjm = valeur(saisies, "tjm"), jours = valeur(saisies, "jours"), brut = valeur(saisies, "cdiBrut");
  const racine = mode === "salaire"
    ? (brut ? `Salaire ${euros(brut)}` : "")
    : (tjm ? `TJM ${euros(tjm)}${jours ? ` · ${jours} j` : ""}` : "");
  if (racine) return nomLibre(liste, racine);
  let numero = liste.length + 1;
  while (trouver(liste, `Simulation ${numero}`)) numero++;
  return `Simulation ${numero}`;
}

// La liste, avec celle que la page affiche, celle dont la saisie part, et si la saisie en cours serait perdue
export function etatSimulations(mode: Mode, base: Base | null = navigateur()) {
  const liste = listerSimulations(mode, base);
  const saisies = base ? saisiesEnCours(mode, base) : [];
  const affichee = liste.length ? empreinte(mode, saisies) : "";
  const noms = liste.filter(s => empreinte(mode, s.saisies) === affichee).map(s => s.nom);
  const retenue = courantRetenue(mode, base);
  const courante = retenue && liste.some(s => s.nom === retenue) ? retenue : null;
  return {
    liste,
    saisies,
    affichees: new Set(noms),
    courante,
    modifiee: courante !== null && !noms.includes(courante),
    nonEnregistree: saisies.length > 0 && noms.length === 0,
  };
}

// Met les saisies d'une simulation à la place de la saisie en cours ; la page doit ensuite être rechargée
export function ouvrirSimulation(mode: Mode, nom: string, base: Base | null = navigateur()): boolean {
  const simulation = listerSimulations(mode, base).find(s => s.nom === nom);
  if (!base || !simulation) return false;
  try { remplacerSaisies(mode, simulation.saisies, base); retenirCourante(mode, simulation.nom, base); return true; }
  catch { return false; }
}

// Le lien de partage d'une simulation enregistrée : une copie de sauvegarde hors du navigateur
export function lienSimulation(mode: Mode, nom: string, adresse: string, base: Base | null = navigateur()): string | null {
  const simulation = listerSimulations(mode, base).find(s => s.nom === nom);
  return simulation ? lienSaisies(mode, adresse, simulation.saisies) : null;
}
