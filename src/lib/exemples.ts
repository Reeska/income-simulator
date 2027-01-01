// Exemples chiffrés de la page d'accueil, calculés avec le barème en vigueur plutôt qu'écrits en dur
import { simuler, motifExclusion } from "./simulation";
import type { Saisie } from "./simulation";
import { construireColonnes, synthetiser } from "./colonnes";
import { avantagesAnnuels, netCdiPour, tjmEquivalents } from "./cdi";
import { TAUX_PS_PATRI } from "./calculs";
import { CAPITAL_PAR_DEFAUT } from "./storage";
import { MUTUELLE_FREELANCE, JOURS_OUVRES, JOURS_CONGES } from "./bareme2027";

export const EXEMPLE_TJM = { tjm: 550, jours: 200, chargesMois: 300 };
export const EXEMPLE_SALAIRE = { brut: 50000, jours: JOURS_OUVRES - JOURS_CONGES, chargesMois: 300 };

// Personne seule, sans autre revenu ni option de société
const foyerSeul = (chargesMois: number): Omit<Saisie, "ca"> => ({
  charges: chargesMois * 12, loyer: 0, cesu: 0, salaireBrut: null, autresRev: 0, parts: 1,
  situation: "seul", tauxPS: TAUX_PS_PATRI, convention: "aucune", capital: CAPITAL_PAR_DEFAUT,
});

export function exempleTjm({ tjm, jours, chargesMois } = EXEMPLE_TJM) {
  const saisie: Saisie = { ...foyerSeul(chargesMois), ca: tjm * jours };
  const cols = construireColonnes(simuler(saisie), { charges: saisie.charges, tauxPS: saisie.tauxPS });
  const meilleur = synthetiser(cols).gagnant;
  // Les exclus sont signalés sans net
  const classables = cols.filter(c => !motifExclusion(c.r)).sort((a, b) => b.comparable - a.comparable);
  const statuts = [...classables, ...cols.filter(c => motifExclusion(c.r))].map(c => ({
    key: c.key, nom: c.label, exclu: motifExclusion(c.r), net: motifExclusion(c.r) ? null : Math.round(c.comparable),
    noteAuto: c.salaireAuto !== undefined ? "salaire auto" : c.remunerationAuto !== undefined ? "rémunération auto" : null,
  }));
  const suivant = classables.find(c => c !== meilleur) ?? null;
  return {
    tjm, jours, chargesMois, statuts,
    meilleur: meilleur && {
      nom: meilleur.label,
      netAnnuel: Math.round(meilleur.comparable),
      netMensuel: Math.round(meilleur.comparable / 12),
      // arrondi de l'écart lui-même, comme le serveur MCP
      ecart: suivant ? Math.round(meilleur.comparable - suivant.comparable) : null,
      suivant: suivant?.label ?? null,
    },
  };
}

export function exempleSalaire({ brut, jours, chargesMois } = EXEMPLE_SALAIRE) {
  const saisie = foyerSeul(chargesMois);
  const cdi = netCdiPour(brut, saisie, avantagesAnnuels({ mutuelleMois: MUTUELLE_FREELANCE }));
  const { meilleur } = tjmEquivalents(saisie, cdi.net, { jours });
  return {
    brut, jours,
    meilleur: meilleur && meilleur.tjm !== null ? { nom: meilleur.colonne?.label ?? meilleur.nom, tjm: Math.ceil(meilleur.tjm) } : null,
  };
}
