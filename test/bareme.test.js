// Valeurs de l'année simulée (revenus 2026), avec des montants calculés à la main.
import { describe, it, expect } from "vitest";
import { calcIR, abattementFrais } from "../src/lib/calculs";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../src/lib/bareme2027";

describe("barème sur les revenus 2026", () => {
  it("annonce la bonne année", () => {
    expect([ANNEE_REVENUS, ANNEE_IMPOSITION]).toEqual([2026, 2027]);
  });

  it("applique les tranches", () => {
    // (30 230 − 11 855) × 11 % + (50 000 − 30 230) × 30 %
    expect(calcIR(50000, 1)).toBeCloseTo(7952.25, 2);
  });

  it("applique la décote de 915 €", () => {
    // brut (20 000 − 11 855) × 11 % = 895,95 ; décote 915 − 45,25 % × 895,95 = 509,58
    expect(calcIR(20000, 1)).toBeCloseTo(386.37, 2);
  });

  it("plafonne la demi-part à 1 847 €", () => {
    // 1 part : 16 952,25 ; l'avantage de la demi-part est limité à 1 847
    expect(calcIR(80000, { parts: 1.5, situation: "seul" })).toBeCloseTo(15105.25, 2);
  });

  it("borne la déduction de 10 % entre 520 € et 14 875 €", () => {
    expect(abattementFrais(3000)).toBe(520);
    expect(abattementFrais(200000)).toBe(14875);
  });
});
