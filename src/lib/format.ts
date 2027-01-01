import { calcIR, calcIRDetail, foyerDe, TRANCHES } from "./calculs"
import type { Foyer } from "./calculs";

// Créé une seule fois : le construire à chaque montant coûtait l'essentiel du temps d'un balayage
const EUROS = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export function fmt(n: number): string { return EUROS.format(n); }
export function pct(n: number): string { return (n * 100).toFixed(1).replace(".", ",") + " %"; }

export interface LigneDetail { label: string; value: string; sub?: boolean; bold?: boolean; red?: boolean }

export function irTranches(revenu: number, foyer: Foyer, autresRev = 0, horsBareme = 0): LigneDetail[] {
  const { parts, etranger = 0 } = foyerDe(foyer);
  const base = (revenu + etranger) / parts;
  const lines: LigneDetail[] = [{ label: `Base imposable`, value: fmt(revenu) }];
  if (etranger > 0) lines.push({ label: "Revenus étrangers, pour le taux", value: `+ ${fmt(etranger)}`, sub: true });
  lines.push({ label: `÷ ${parts} parts`, value: fmt(base), sub: true });
  for (const t of TRANCHES) {
    if (base <= t.min) break;
    const m = Math.min(base, t.max) - t.min;
    if (t.taux > 0) lines.push({ label: `Tranche ${Math.round(t.taux * 100)}% × ${fmt(m)}`, value: `− ${fmt(m * t.taux * parts)}`, sub: true });
  }
  const d = calcIRDetail(revenu, foyer, horsBareme);
  if (d.plafonnement > 0) lines.push({ label: "Plafonnement du quotient familial", value: `− ${fmt(d.plafonnement)}`, sub: true });
  if (d.decote > 0) lines.push({ label: "Décote", value: `+ ${fmt(d.decote)}`, sub: true });
  if (d.cehr > 0) lines.push({ label: "Contribution hauts revenus", value: `− ${fmt(d.cehr)}`, sub: true });
  if (d.credit > 0) lines.push({ label: "Crédit d'impôt sur revenus étrangers", value: `+ ${fmt(d.credit)}`, sub: true });
  const sansActivite = calcIR(Math.max(0, autresRev), foyer);
  if (sansActivite > 0) {
    lines.push({ label: "IR du foyer", value: `− ${fmt(d.total)}` });
    lines.push({ label: "IR sans l'activité", value: `+ ${fmt(sansActivite)}`, sub: true });
    lines.push({ label: "IR dû à l'activité", value: `− ${fmt(d.total - sansActivite)}`, bold: true, red: true });
  } else {
    lines.push({ label: "Total IR", value: `− ${fmt(d.total)}`, bold: true, red: true });
  }
  return lines;
}

// Pourcentage à la française, sans « ,0 » inutile : 0,186 → « 18,6 % », 0,3 → « 30 % »
export const pctFr = (n: number): string => (n * 100).toFixed(1).replace(".", ",").replace(/,0$/, "") + " %";
