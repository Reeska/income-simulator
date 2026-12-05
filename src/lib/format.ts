import { calcIR, calcIRDetail, foyerDe, TRANCHES } from "./calculs"
import type { Foyer } from "./calculs";

export function fmt(n: number): string {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
export function pct(n: number): string { return (n * 100).toFixed(1).replace(".", ",") + " %"; }

export interface LigneDetail { label: string; value: string; sub?: boolean; bold?: boolean; red?: boolean }

export function irTranches(revenu: number, foyer: Foyer, autresRev = 0): LigneDetail[] {
  const f = (n: number) => new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
  const { parts } = foyerDe(foyer);
  const base = revenu / parts;
  const lines: LigneDetail[] = [{ label: `Base imposable`, value: f(revenu) }, { label: `÷ ${parts} parts`, value: f(base), sub: true }];
  for (const t of TRANCHES) {
    if (base <= t.min) break;
    const m = Math.min(base, t.max) - t.min;
    if (t.taux > 0) lines.push({ label: `Tranche ${Math.round(t.taux * 100)}% × ${f(m)}`, value: `− ${f(m * t.taux * parts)}`, sub: true });
  }
  const d = calcIRDetail(revenu, foyer);
  if (d.plafonnement > 0) lines.push({ label: "Plafonnement du quotient familial", value: `− ${f(d.plafonnement)}`, sub: true });
  if (d.decote > 0) lines.push({ label: "Décote", value: `+ ${f(d.decote)}`, sub: true });
  if (d.cehr > 0) lines.push({ label: "Contribution hauts revenus", value: `− ${f(d.cehr)}`, sub: true });
  const sansActivite = calcIR(Math.max(0, autresRev), foyer);
  if (sansActivite > 0) {
    lines.push({ label: "IR du foyer", value: `− ${f(d.total)}` });
    lines.push({ label: "IR sans l'activité", value: `+ ${f(sansActivite)}`, sub: true });
    lines.push({ label: "IR dû à l'activité", value: `− ${f(d.total - sansActivite)}`, bold: true, red: true });
  } else {
    lines.push({ label: "Total IR", value: `− ${f(d.total)}`, bold: true, red: true });
  }
  return lines;
}

// Pourcentage à la française, sans « ,0 » inutile : 0,186 → « 18,6 % », 0,3 → « 30 % »
export const pctFr = (n: number): string => (n * 100).toFixed(1).replace(".", ",").replace(/,0$/, "") + " %";
