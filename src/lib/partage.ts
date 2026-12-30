// À appeler avant l'affichage d'une page de mode : reprend un lien partagé puis le retire de l'adresse.
import { reprendrePartage } from "./storage";
import type { Mode } from "./storage";

export function ouvrirPartage(mode: Mode): void {
  try {
    const demander = () => window.confirm("Ouvrir la simulation partagée ? Elle remplacera vos saisies de ce mode.");
    if (reprendrePartage(mode, location.hash, demander)) history.replaceState(null, "", location.pathname + location.search);
  } catch { /* stockage indisponible : la page s'affiche avec ses valeurs habituelles */ }
  // Un lien collé dans un onglet déjà ouvert sur la page ne change que le fragment
  window.addEventListener("hashchange", () => { if (location.hash.startsWith("#partage=")) location.reload(); });
}

// Envoie le lien : menu de partage du téléphone sur écran tactile, presse-papiers sinon.
// Doit être appelé directement au clic, sans attente préalable, sans quoi le navigateur refuse le menu.
export type Issue = "partage" | "annule" | "copie" | "manuel";
type Appareil = { partager?: (donnees: { title: string; url: string }) => Promise<void>; tactile: boolean; copier: (texte: string) => Promise<void> };

export async function envoyerLien(url: string, title: string, { partager, tactile, copier }: Appareil): Promise<Issue> {
  if (partager && tactile) {
    try { await partager({ title, url }); return "partage"; }
    catch (e) { if ((e as Error).name === "AbortError") return "annule"; }
  }
  try { await copier(url); return "copie"; }
  catch { return "manuel"; }
}
