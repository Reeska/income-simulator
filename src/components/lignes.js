// Lignes du détail du calcul, décrites une seule fois pour le tableau (ordinateur) et la vue mobile.
// Une cellule : texte affiché (null = sans objet pour ce statut), décomposition éventuelle, classe CSS,
// et montant annuel quand le texte en est un (son équivalent mensuel se lit au survol).
import { TAUX_PS_FONCIER } from "../lib/calculs";
import { netTousRevenus } from "../lib/colonnes";
import { fmt, pct, pctFr, irTranches } from "../lib/format";

const moins = n => `− ${fmt(n)}`;
// Le mensuel porte le signe du montant affiché : une retenue « − x » est passée en positif par l'appelant
const cellule = (texte, classe, detail = null, annuel = null) => ({
  texte, classe, detail,
  annuel: texte === null || annuel === null ? null : texte.startsWith("−") ? -Math.abs(annuel) : annuel,
});
const montant = m => (m && m.total > 0 ? cellule(moins(m.total), "red", m.lignes, m.total) : cellule(null, "red"));

// Infobulle d'une cellule : sa décomposition, puis le montant ramené au mois
export const infobulle = ({ detail, annuel }) => {
  if (!annuel) return detail;
  return [...(detail ?? []), { label: "Soit par mois", value: annuel < 0 ? moins(-annuel / 12) : fmt(annuel / 12), bold: Boolean(detail?.length) }];
};

export function lignesDetail(cols, { ca, charges, autresRev, foyer, motifs }) {
  const ligne = (key, label, rendre, options) => ({ key, label, cellules: cols.map(rendre), ...options });
  const tousRevenus = cols.map(c => netTousRevenus(c, autresRev, foyer.situation));
  // SASU et EURL à l'IS ne prélèvent pas la même chose : un libellé commun quand ils diffèrent
  const libelles = [...new Set(cols.flatMap(c => (c.dividendes ? [c.dividendes.libelle] : [])))];
  return [
    { section: "Charges d'exploitation" },
    ligne("charges", `Charges d'exploitation (${fmt(charges)})`, c => c.key === "micro"
      ? cellule(`− ${fmt(charges)} sur le net`, "red", null, charges)
      : cellule("payées par la société")),
    ligne("disponible", "Net disponible avant charges d'exploitation", c => cellule(fmt(c.r.disponible), undefined, null, c.r.disponible)),
    { section: "Revenus" },
    ligne("ca", "CA", () => cellule(fmt(ca), undefined, null, ca)),
    ligne("deductibles", "Charges déductibles", c => cellule(c.chargesDeductibles === null ? null : fmt(c.chargesDeductibles), undefined, null, c.chargesDeductibles)),
    cols.some(c => c.salaireNet > 0) && ligne("salaire", "Salaire ou rémunération nette", c => cellule(c.salaireNet === null ? null : fmt(c.salaireNet), undefined, null, c.salaireNet)),
    cols.some(c => c.recus.total > 0) && ligne("recus", "Reçu de la société hors salaire (loyer, frais, CESU)", c =>
      c.recus.total > 0 ? cellule(`+ ${fmt(c.recus.total)}`, undefined, c.recus.lignes, c.recus.total) : cellule(null)),
    ligne("imposable", autresRev > 0 ? "Revenu imposable du foyer" : "Revenu imposable (IR)", c => cellule(fmt(c.r.revenuFiscal), undefined, null, c.r.revenuFiscal)),
    { section: "Prélèvements" },
    cols.some(c => c.cotisations.total > 0) && ligne("cotisations", "Cotisations sociales", c => montant(c.cotisations)),
    cols.some(c => c.psBnc > 0) && ligne("psBnc", "Prélèvements sociaux (BNC)", c =>
      c.psBnc > 0 ? cellule(moins(c.psBnc), "red", null, c.psBnc) : cellule(null)),
    cols.some(c => c.is) && ligne("is", "IS", c => (c.is ? cellule(moins(c.is.total), "red", c.is.lignes, c.is.total) : cellule(null))),
    libelles.length > 0 && ligne("dividendes", libelles.length === 1 ? libelles[0] : "Prélèvements sur dividendes", c =>
      c.dividendes ? cellule(moins(c.dividendes.total), "red", c.dividendes.lignes, c.dividendes.total) : cellule(null)),
    ligne("ir", autresRev > 0 ? "IR dû à l'activité" : "Impôt sur le revenu (IR)", c =>
      c.r.ir > 0 ? cellule(moins(c.r.ir), "red", irTranches(c.r.revenuFiscal, foyer, autresRev, c.r.horsBareme), c.r.ir) : cellule(null, "red")),
    autresRev > 0 && ligne("irAutres", "IR dû aux autres revenus (non déduit du net)", c =>
      c.r.irSansActivite > 0 ? cellule(moins(c.r.irSansActivite), "red", null, c.r.irSansActivite) : cellule(null, "red")),
    autresRev > 0 && ligne("irFoyer", "Impôt total du foyer (IR)", c => cellule(moins(c.r.irFoyer), "red", null, c.r.irFoyer)),
    cols.some(c => c.r.psFoncier > 0) && ligne("psFoncier", `PS sur revenus fonciers (${pctFr(TAUX_PS_FONCIER)})`, c =>
      c.r.psFoncier > 0 ? cellule(moins(c.r.psFoncier), "red", null, c.r.psFoncier) : cellule(null, "red")),
    cols.some(c => c.r.taxePuma > 0) && ligne("puma", "Taxe PUMa", c => {
      if (c.r.taxePuma > 0) return cellule(moins(c.r.taxePuma), "red", null, c.r.taxePuma);
      return c.r.pumaEventuelle > 0
        ? cellule("incertaine", undefined, [{ label: "Non déduite : application incertaine" }, { label: "Montant si elle est due", value: moins(c.r.pumaEventuelle), red: true }])
        : cellule(null, "red");
    }),
    ligne("avantImpot", "Net avant impôt personnel", c => {
      const net = c.r.disponible + c.r.ir + (c.psBnc || 0) + (c.r.psFoncier || 0) + (c.r.taxePuma || 0);
      return cellule(fmt(net), undefined, null, net);
    }, { secondaire: true }),
    motifs.includes("tresorerie") && ligne("tresorerie", "Trésorerie société", (c, i) =>
      motifs[i] === "tresorerie" ? cellule(moins(-c.r.tresorerie), "deficit", null, -c.r.tresorerie) : cellule(null)),
    ligne("tmi", "TMI", c => cellule(pct(c.r.tmi), "gold")),
    ...(tousRevenus.some(n => n !== null) ? [
      // apresNet : en vue mobile, ce total se lit après le « Net / an » qu'il complète
      { section: "Avec vos autres revenus", apresNet: true },
      ligne("tousRevenus", "Net tous revenus compris / an", (c, i) => cellule(tousRevenus[i] === null ? null : fmt(tousRevenus[i]), undefined, tousRevenus[i] === null ? null : [
        { label: "Net du statut", value: fmt(c.comparable) },
        { label: "Autres revenus saisis", value: `+ ${fmt(autresRev)}` },
        { label: "IR dû aux autres revenus", value: moins(c.r.irSansActivite), red: true },
        { label: "Net tous revenus compris", value: fmt(tousRevenus[i]), bold: true },
      ], tousRevenus[i]), { apresNet: true }),
    ] : []),
  ].filter(Boolean);
}
