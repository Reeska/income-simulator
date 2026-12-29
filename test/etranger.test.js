// Revenus étrangers au taux effectif : crédit d'impôt égal à l'impôt français sur ces revenus.
import { describe, it, expect } from "vitest";
import { calcIR, calcIRDetail, getTMI } from "../src/lib/calculs";
import { irTranches, fmt } from "../src/lib/format";
import { simuler } from "../src/lib/simulation";
import { construireColonnes } from "../src/lib/colonnes";
import { lire } from "../src/lib/storage";
import { outilSimuler, schemaSimuler } from "../mcp/simulateur";

const SEUL = { parts: 1, situation: "seul" };
const avec = etranger => ({ ...SEUL, etranger });
const SAISIE = { ca: 60000, charges: 3000, loyer: 0, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, situation: "seul", tauxPS: 0.186 };

describe("taux effectif", () => {
  it("impose le revenu français au taux moyen du revenu mondial", () => {
    expect(calcIR(20000, avec(30000))).toBeCloseTo(calcIR(50000, SEUL) * 20000 / 50000, 6);
    expect(calcIR(20000, avec(30000))).toBeGreaterThan(calcIR(20000, SEUL));
    expect(calcIR(20000, avec(30000))).toBeLessThan(calcIR(50000, SEUL) - calcIR(30000, SEUL));
  });

  it("ne change rien sans revenu étranger, et n'impose rien sans revenu français", () => {
    expect(calcIR(40000, avec(0))).toBe(calcIR(40000, SEUL));
    expect(calcIR(0, avec(80000))).toBe(0);
    expect(calcIR(0, avec(0))).toBe(0);
  });

  it("calcule le crédit après la décote, sur l'impôt effectivement dû", () => {
    // brut 895,95 − décote 509,58 = 386,37 ; crédit 386,37 × 5 000 / 20 000 = 96,59
    const d = calcIRDetail(15000, avec(5000));
    expect(d.credit).toBeCloseTo(96.59, 2);
    expect(d.total).toBeCloseTo(289.78, 2);
  });

  it("retient la tranche marginale du revenu mondial", () => {
    expect(getTMI(10000, SEUL)).toBe(0);
    expect(getTMI(10000, avec(40000))).toBe(0.30);
  });

  it("relève l'impôt de chaque statut sans toucher aux cotisations", () => {
    const sans = simuler(SAISIE), etr = simuler({ ...SAISIE, revEtrangers: 30000 });
    for (const k of ["sasu", "eurl", "micro", "sasuIS_bareme"]) {
      expect(etr[k].ir).toBeGreaterThan(sans[k].ir);
      expect(etr[k].disponible).toBeCloseTo(sans[k].disponible - (etr[k].ir - sans[k].ir), 6);
      expect(etr[k].revenuFiscal).toBeCloseTo(sans[k].revenuFiscal, 6);
    }
    expect(etr.sasuIS.pfuDividendes).toBe(sans.sasuIS.pfuDividendes);
  });

  it("donne l'impôt total du foyer à côté de la part due à l'activité", () => {
    const foyer = { ...SAISIE, autresRev: 20000, revEtrangers: 30000 };
    const cols = construireColonnes(simuler(foyer), { charges: 3000, salaireBrut: 0, tauxPS: 0.186 });
    const sasu = cols.find(c => c.key === "sasu");
    expect(sasu.r.irFoyer).toBeCloseTo(calcIR(77000, avec(30000)), 6);
    const mcp = outilSimuler(schemaSimuler.parse({ chiffreAffairesAnnuel: 60000, chargesMensuelles: 250, autresRevenusAnnuels: 20000, revenusEtrangersAnnuels: 30000 }));
    expect(mcp.statuts.find(x => x.id === "sasu").detail.impotTotalDuFoyer).toBe(Math.round(sasu.r.irFoyer));
  });

  it("montre le crédit dans le détail de l'impôt, avec le même total", () => {
    const lignes = irTranches(20000, avec(30000));
    expect(lignes.map(l => l.label)).toContain("Crédit d'impôt sur revenus étrangers");
    expect(lignes.at(-1).value).toBe(`− ${fmt(calcIR(20000, avec(30000)))}`);
  });

  it("est relu du navigateur et accepté par l'outil MCP, avec une alerte", () => {
    expect(lire("etrangers", 0, { getItem: () => "-5", setItem() {} })).toBe(0);
    const base = outilSimuler(schemaSimuler.parse({ chiffreAffairesAnnuel: 60000 }));
    const etr = outilSimuler(schemaSimuler.parse({ chiffreAffairesAnnuel: 60000, revenusEtrangersAnnuels: 30000 }));
    expect(etr.meilleur.netAnnuel).toBeLessThan(base.meilleur.netAnnuel);
    expect(etr.alertes.join(" ")).toMatch(/taux effectif/);
  });
});
