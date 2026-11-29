import { calcIR } from "./calculs.js";

export function fmt(n) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
export function pct(n) { return (n * 100).toFixed(1) + " %"; }

export function irTranches(revenu, parts, autresRev = 0) {
  const f = n => new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
  const base = revenu / parts;
  const TRS = [
    { min:0,      max:11294,   taux:0,    label:"0%"  },
    { min:11294,  max:28797,   taux:0.11, label:"11%" },
    { min:28797,  max:82341,   taux:0.30, label:"30%" },
    { min:82341,  max:177106,  taux:0.41, label:"41%" },
    { min:177106, max:Infinity,taux:0.45, label:"45%" },
  ];
  const lines = [{ label: `Base imposable`, value: f(revenu) }, { label: `÷ ${parts} parts`, value: f(base), sub: true }];
  let total = 0;
  for (const t of TRS) {
    if (base <= t.min) break;
    const m = Math.min(base, t.max) - t.min;
    const imp = m * t.taux * parts;
    total += imp;
    if (t.taux > 0) lines.push({ label: `Tranche ${t.label} × ${f(m)}`, value: `− ${f(imp)}`, sub: true });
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
