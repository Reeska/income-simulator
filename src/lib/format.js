import { calcIR, TRANCHES } from "./calculs.js";

export function fmt(n) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
export function pct(n) { return (n * 100).toFixed(1) + " %"; }

export function irTranches(revenu, parts, autresRev = 0) {
  const f = n => new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
  const base = revenu / parts;
  const lines = [{ label: `Base imposable`, value: f(revenu) }, { label: `÷ ${parts} parts`, value: f(base), sub: true }];
  let total = 0;
  for (const t of TRANCHES) {
    if (base <= t.min) break;
    const m = Math.min(base, t.max) - t.min;
    const imp = m * t.taux * parts;
    total += imp;
    if (t.taux > 0) lines.push({ label: `Tranche ${Math.round(t.taux * 100)}% × ${f(m)}`, value: `− ${f(imp)}`, sub: true });
  }
  const sansActivite = calcIR(Math.max(0, autresRev), parts);
  if (sansActivite > 0) {
    lines.push({ label: "IR du foyer", value: `− ${f(total)}` });
    lines.push({ label: "IR sans l'activité", value: `+ ${f(sansActivite)}`, sub: true });
    lines.push({ label: "IR dû à l'activité", value: `− ${f(total - sansActivite)}`, bold: true, red: true });
  } else {
    lines.push({ label: "Total IR", value: `− ${f(total)}`, bold: true, red: true });
  }
  return lines;
}
