// Tests de caractérisation : les attendus ont été produits en exécutant le code
// d'origine (src/App.jsx au commit 8d3a7fc). Ils figent le comportement, ils ne
// certifient pas les règles fiscales.
import { describe, it, expect } from "vitest";
import {
  calcIR, getTMI, calcIS, loyerImposable,
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme,
} from "../src/lib/calculs.js";
import { fmt, pct, irTranches } from "../src/lib/format.js";
import { TRANCHES, TAUX_PS_FONCIER } from "../src/lib/calculs.js";
import { simuler, rangDe, netComparable, motifExclusion, classer, meilleur } from "../src/lib/simulation.js";

const BASE = { ca: 106000, charges: 7000, loyer: 700, cesu: 100, salaireBrut: 0, autresRev: 0, parts: 1.5 };

// [disponible, ir, revenuFiscal, tmi]
const SCENARIOS = {
  "défaut": [{}, {
    sasu: [63120.26, 18239.99, 95280, 0.3], sasuPS97: [71076.86, 18239.99, 95280, 0.3],
    sasuPS0: [80004.02, 18995.99, 97800, 0.3], eurl: [60327.28, 9916.54, 67535.17, 0.3],
    micro: [68220.02, 10643.98, 69960, 0.3], sasuIS: [57500.44, 0, 5880, 0], bareme: [63721.56, 2905.28, 43811.6, 0.11],
  }],
  // C1 : disponible et IR ne portent plus les 7 655,98 € dus sans l'activité
  "autres revenus 60 000 €": [{ autresRev: 60000 }, {
    sasu: [49650.65, 31709.59, 155280, 0.41], sasuPS97: [57607.25, 31709.59, 155280, 0.41],
    sasuPS0: [66257.21, 32742.8, 157800, 0.41], eurl: [49909.6, 20334.22, 127535.17, 0.41],
    micro: [57535.61, 21328.39, 129960, 0.41], sasuIS: [55736.44, 1764, 65880, 0.3], bareme: [53483.36, 13143.48, 103811.6, 0.3],
  }],
  "salaire brut 40 000 €": [{ salaireBrut: 40000 }, {
    sasu: [35920.25, 18239.99, 95280, 0.3], sasuPS97: [43876.86, 18239.99, 95280, 0.3],
    sasuPS0: [52804.02, 18995.99, 97800, 0.3], eurl: [60327.28, 9916.54, 67535.17, 0.3],
    micro: [68220.02, 10643.98, 69960, 0.3], sasuIS: [55915.98, 1782, 33600, 0.11], bareme: [57118.59, 3995.71, 47799.08, 0.3],
  }],
  "CA nul": [{ ca: 0 }, {
    sasu: [-8011.36, 0, 5880, 0], sasuPS97: [-8011.36, 0, 5880, 0],
    sasuPS0: [-7000, 0, 0, 0], eurl: [8588.64, 0, 5880, 0],
    micro: [0, 0, 0, 0], sasuIS: [8588.64, 0, 5880, 0], bareme: [8588.64, 0, 5880, 0],
  }],
  "salaire non finançable": [{ ca: 20000, salaireBrut: 30000 }, {
    sasu: [-9043.76, 0, 9280, 0], sasuPS97: [-8741.16, 0, 9280, 0],
    sasuPS0: [-7400, 0, 11800, 0], eurl: [10933.47, 0, 8224.83, 0],
    micro: [14880, 0, 13200, 0], sasuIS: [30668.94, 1019.7, 26670, 0.11], bareme: [30668.94, 1019.7, 26670, 0.11],
  }],
  "loyer au régime réel, 3 parts": [{ loyer: 1500, parts: 3 }, {
    sasu: [72409.23, 8651.97, 97800, 0.3], sasuPS97: [79511.43, 8651.97, 97800, 0.3],
    sasuPS0: [90348.03, 8651.97, 97800, 0.3], eurl: [66932.69, 4205.79, 73034.48, 0.11],
    micro: [74996.4, 3867.6, 69960, 0.11], sasuIS: [60076.6, 0, 18000, 0], bareme: [66378.27, 1903.13, 52101.2, 0.11],
  }],
};

function verifie(r, [disponible, ir, revenuFiscal, tmi]) {
  expect(r.disponible).toBeCloseTo(disponible, 1);
  expect(r.ir).toBeCloseTo(ir, 1);
  expect(r.revenuFiscal).toBeCloseTo(revenuFiscal, 1);
  expect(r.tmi).toBe(tmi);
}

describe.each(Object.entries(SCENARIOS))("scénario %s", (_nom, [surcharge, attendu]) => {
  const p = { ...BASE, ...surcharge };
  const L = p.loyer * 12, C = p.cesu * 12;
  const sasu = (loyer, taux) => calcSasu(p.ca, p.charges, loyer, C, p.salaireBrut, p.autresRev, p.parts, taux);

  it("SASU IR (PS 18,6 / 9,7 / 0 %)", () => {
    verifie(sasu(L, 0.186), attendu.sasu);
    verifie(sasu(L, 0.097), attendu.sasuPS97);
    verifie(sasu(0, 0), attendu.sasuPS0);
  });
  it("EURL IR", () => verifie(calcEurl(p.ca, p.charges, L, C, p.autresRev, p.parts), attendu.eurl));
  it("micro BNC", () => verifie(calcMicro(p.ca, p.autresRev, p.parts), attendu.micro));
  it("SASU IS, PFU", () => verifie(calcSasuIS(p.ca, p.charges, L, C, p.salaireBrut, p.autresRev, p.parts), attendu.sasuIS));
  it("SASU IS, barème", () => verifie(calcSasuIS_bareme(p.ca, p.charges, L, C, p.salaireBrut, p.autresRev, p.parts), attendu.bareme));
});

describe("briques de calcul", () => {
  it("barème IR aux bornes de tranches", () => {
    expect(calcIR(0, 1)).toBe(0);
    // valeurs recalculées indépendamment, barème 2026 (revenus 2025)
    expect(calcIR(11600, 1)).toBe(0);
    expect(calcIR(29579, 1)).toBeCloseTo(1977.69, 2);
    expect(calcIR(100000, 1)).toBeCloseTo(24800.52, 2);
    expect(calcIR(100000, 2)).toBeCloseTo(16207.98, 2);
    expect(calcIR(100000, 3)).toBeCloseTo(9311.97, 2);
  });
  it("TMI", () => {
    expect(getTMI(11600, 1)).toBe(0);
    expect(getTMI(11601, 1)).toBe(0.11);
    expect(getTMI(200000, 1)).toBe(0.45);
  });
  it("IS", () => {
    expect(calcIS(-5)).toBe(0);
    expect(calcIS(42500)).toBe(6375);
    expect(calcIS(100000)).toBe(20750);
  });
  it("loyer imposable", () => {
    expect(loyerImposable(0)).toBe(0);
    expect(loyerImposable(14999)).toBeCloseTo(10499.3, 2);
    expect(loyerImposable(15000)).toBe(15000);
  });
  it("plafond micro", () => {
    expect(calcMicro(83600, 0, 1).depassePlafond).toBe(false);
    expect(calcMicro(83601, 0, 1).depassePlafond).toBe(true);
  });
});

describe("formatage", () => {
  const espaces = s => s.replace(/\s/g, " ");
  it("fmt et pct", () => {
    expect(espaces(fmt(63120.26))).toBe("63 120 €");
    expect(pct(0.3)).toBe("30.0 %");
  });
  it("détail des tranches", () => {
    const lignes = irTranches(60000, 1.5).map(l => [espaces(l.label), espaces(l.value)]);
    expect(lignes).toEqual([
      ["Base imposable", "60 000 €"],
      ["÷ 1.5 parts", "40 000 €"],
      ["Tranche 11% × 17 979 €", "− 2 967 €"],
      ["Tranche 30% × 10 421 €", "− 4 689 €"],
      ["Total IR", "− 7 656 €"],
    ]);
  });
});

describe("simulation", () => {
  const s = simuler({ ...BASE, tauxPS: 0.186 });
  it("annualise loyer et CESU et choisit le meilleur mode SASU IS", () => {
    expect(s.loyerAnnuel).toBe(8400);
    expect(s.cesuAnnuel).toBe(1200);
    expect(s.baremeGagne).toBe(true);
    expect(s.sasuIS_best).toBe(s.sasuIS_bareme);
    expect(s.sasuPS0.disponible).toBeCloseTo(80004.02, 1);
    expect(s.sasuPS186.disponible).toBeCloseTo(63120.26, 1);
  });
  it("ne déduit pas le loyer en SASU IR quand PS = 0 %", () => {
    expect(simuler({ ...BASE, tauxPS: 0 }).loyerSasu).toBe(0);
  });
  it("signale le plafond CESU", () => {
    expect(s.depasseCesu).toBe(false);
    expect(simuler({ ...BASE, cesu: 500, tauxPS: 0.186 }).depasseCesu).toBe(true);
  });
  it("classe par net décroissant", () => {
    const scores = { sasu: 1, eurl: 3, micro: 4, sasuIS: 2 };
    expect(["sasu", "eurl", "micro", "sasuIS"].map(id => rangDe(scores, id))).toEqual([4, 2, 1, 3]);
  });
  it("net comparable : les charges sortent de la poche en micro", () => {
    expect(netComparable("micro", 1000, 300)).toBe(700);
    expect(netComparable("eurl", 1000, 300)).toBe(1000);
  });
});

describe("C1 — seul l'impôt différentiel est imputé à l'activité", () => {
  const sans = simuler({ ...BASE, tauxPS: 0.186 });
  const avec = simuler({ ...BASE, autresRev: 60000, tauxPS: 0.186 });
  const REGIMES = ["sasu", "sasuPS0", "sasuPS186", "eurl", "micro", "sasuIS", "sasuIS_bareme"];

  it.each(REGIMES)("%s : IR = IR(autres + activité) − IR(autres)", id => {
    const r = avec[id];
    expect(r.irSansActivite).toBeCloseTo(calcIR(60000, 1.5), 6);
    expect(r.irFoyer).toBeCloseTo(calcIR(r.revenuFiscal, 1.5), 6);
    expect(r.ir).toBeCloseTo(r.irFoyer - r.irSansActivite, 6);
  });

  it("sans activité, aucun impôt n'est imputé", () => {
    const r = calcMicro(0, 60000, 1.5);
    expect(r.ir).toBe(0);
    expect(r.disponible).toBe(0);
  });

  it("les autres revenus ne coûtent plus que l'effet de tranche", () => {
    const attendu = sans.sasu.disponible - avec.sasu.disponible;
    expect(attendu).toBeCloseTo(avec.sasu.ir - sans.sasu.ir, 6);
    expect(avec.sasu.disponible).toBeCloseTo(49650.65, 1);
  });

  it("sans autres revenus, IR imputé = IR du foyer", () => {
    expect(sans.eurl.irSansActivite).toBe(0);
    expect(sans.eurl.ir).toBe(sans.eurl.irFoyer);
  });

  it("le détail des tranches aboutit à l'IR imputé", () => {
    const lignes = irTranches(95280, 1.5, 60000).slice(-3).map(l => [l.label, l.value.replace(/\s/g, " ")]);
    expect(lignes.map(l => l[0])).toEqual(["IR du foyer", "IR sans l'activité", "IR dû à l'activité"]);
    expect(lignes[1][1]).toBe("+ 7 656 €");
    expect(irTranches(60000, 1.5).at(-1).label).toBe("Total IR");
  });
});

describe("C2 — trésorerie de la société", () => {
  const lance = s => simuler({ ...BASE, tauxPS: 0.186, ...s });
  const SOCIETES = ["sasu", "sasuPS0", "sasuPS186", "eurl", "sasuIS", "sasuIS_bareme"];

  it("CA − charges − loyer − CESU − salaire − cotisations", () => {
    const s = lance({ salaireBrut: 40000 });
    const attendu = 106000 - 7000 - 8400 - 1200 - 40000 * 1.45;
    for (const id of ["sasu", "sasuPS186", "sasuIS", "sasuIS_bareme"]) expect(s[id].tresorerie).toBeCloseTo(attendu, 6);
    expect(s.sasuPS0.tresorerie).toBeCloseTo(attendu + 8400, 6); // pas de loyer versé à PS 0 %
    expect(s.eurl.tresorerie).toBeCloseTo(0, 6);                 // tout le bénéfice est rémunération + cotisations
  });

  it("salaire maximal finançable : viable juste en dessous, exclu juste au-dessus", () => {
    expect(motifExclusion(lance({ salaireBrut: 61655 }).sasuIS)).toBeNull();
    expect(motifExclusion(lance({ salaireBrut: 61656 }).sasuIS)).toBe("tresorerie");
  });

  it("une trésorerie nulle au centime près n'est pas un déficit", () => {
    expect(motifExclusion({ tresorerie: -1e-9 })).toBeNull();
    expect(motifExclusion({ tresorerie: -1 })).toBe("tresorerie");
  });

  it("CA 20 000 € et salaire 30 000 € : les SASU sont signalées, pas l'EURL (sans salaire)", () => {
    const s = lance({ ca: 20000, salaireBrut: 30000 });
    for (const id of SOCIETES.filter(id => id !== "eurl")) expect(motifExclusion(s[id]), id).toBe("tresorerie");
    expect(motifExclusion(s.eurl)).toBeNull();
  });

  it("CA nul : toutes les sociétés sont signalées", () => {
    const s = lance({ ca: 0 });
    for (const id of SOCIETES) expect(motifExclusion(s[id]), id).toBe("tresorerie");
  });

  it("la micro n'a pas de trésorerie de société : à CA nul, elle est exclue pour absence d'activité", () => {
    expect(motifExclusion(lance({ ca: 0 }).micro)).toBe("activite");
  });

  it("les scénarios déficitaires sortent du classement", () => {
    const s = lance({ salaireBrut: 100000 });
    const rangs = classer({ sasu: s.sasu, eurl: s.eurl, micro: s.micro, sasuIS: s.sasuIS_best });
    expect(rangs.sasu).toBeNull();
    expect(rangs.sasuIS).toBeNull();
    expect(rangs.eurl).toBe(1);
    expect(rangs.micro).toBeNull(); // 106 000 € : au-delà du plafond (C3)
  });

  it("le « meilleur » ignore les scénarios exclus, même à valeur égale ou supérieure", () => {
    const ok = { tresorerie: 0 }, ko = { tresorerie: -10 };
    expect(meilleur([ko, ok, ok, ko], [100, 50, 40, 50])).toEqual({ max: 50, gagne: [false, true, false, false] });
    expect(meilleur([ko], [100])).toEqual({ max: null, gagne: [false] });
  });
});

describe("C3 — micro au-delà du plafond", () => {
  const regimes = ca => {
    const s = simuler({ ...BASE, ca, tauxPS: 0.186 });
    return { sasu: s.sasu, eurl: s.eurl, micro: s.micro, sasuIS: s.sasuIS_best };
  };

  it("au plafond, la micro reste classée", () => {
    expect(motifExclusion(regimes(83600).micro)).toBeNull();
    expect(classer(regimes(83600)).micro).not.toBeNull();
  });

  it("au-delà, elle n'a ni rang ni « meilleur », et les autres sont renumérotés", () => {
    const r = regimes(106000);
    expect(motifExclusion(r.micro)).toBe("plafond");
    expect(classer(r)).toEqual({ sasu: 2, eurl: 3, micro: null, sasuIS: 1 });
    const liste = Object.values(r);
    const { max, gagne } = meilleur(liste, liste.map(x => x.disponible));
    expect(max).toBe(r.sasuIS.disponible); // et non les 69 007 € de la micro
    expect(gagne).toEqual([false, false, false, true]);
  });

  it("aucun régime éligible : pas de rang ni de meilleur", () => {
    const r = regimes(106000);
    const ko = { tresorerie: -10, disponible: 1 };
    expect(classer({ sasu: ko, micro: r.micro })).toEqual({ sasu: null, micro: null });
    expect(meilleur([ko, r.micro], [1, 2]).max).toBeNull();
  });
});


describe("CA nul", () => {
  it("aucun régime n'est classé ni « meilleur », même sans charges", () => {
    const s = simuler({ ...BASE, ca: 0, charges: 0, loyer: 0, cesu: 0, tauxPS: 0.186 });
    const r = { sasu: s.sasu, eurl: s.eurl, micro: s.micro, sasuIS: s.sasuIS_best };
    expect(classer(r)).toEqual({ sasu: null, eurl: null, micro: null, sasuIS: null });
    expect(meilleur(Object.values(r), Object.values(r).map(x => x.disponible)).max).toBeNull();
  });
});

describe("saisies négatives", () => {
  it("sont ramenées à 0 (autres revenus, charges, loyer, CESU, salaire)", () => {
    const neg = simuler({ ...BASE, autresRev: -60000, charges: -5000, loyer: -100, cesu: -50, salaireBrut: -1000, tauxPS: 0.186 });
    const zero = simuler({ ...BASE, autresRev: 0, charges: 0, loyer: 0, cesu: 0, salaireBrut: 0, tauxPS: 0.186 });
    for (const id of ["sasu", "eurl", "micro", "sasuIS", "sasuIS_bareme"]) expect(neg[id].disponible, id).toBeCloseTo(zero[id].disponible, 6);
  });
});

describe("barème unique", () => {
  it("le détail des tranches suit TRANCHES", () => {
    const lignes = irTranches(200000, 1);
    const taux = lignes.filter(l => l.label.startsWith("Tranche")).map(l => l.label.match(/(\d+)%/)[1]);
    expect(taux).toEqual(TRANCHES.filter(t => t.taux > 0).map(t => String(Math.round(t.taux * 100))));
  });
});


describe("C5 — prélèvements sociaux sur le loyer perçu", () => {
  const s = simuler({ ...BASE, tauxPS: 0.186 });
  const attendu = 8400 * 0.7 * 0.172; // loyer annuel × (1 − abattement 30 %) × 17,2 %

  it("taux de 17,2 % (location nue), pas 18,6 %", () => {
    expect(TAUX_PS_FONCIER).toBe(0.172);
  });
  it.each(["sasu", "sasuPS186", "eurl", "sasuIS", "sasuIS_bareme"])("%s : PS sur le loyer net d'abattement", id => {
    expect(s[id].psFoncier).toBeCloseTo(attendu, 6);
  });
  it("pas de PS foncier en micro ni sans loyer perçu (SASU IR à PS 0 %)", () => {
    expect(s.micro.psFoncier).toBeUndefined();
    expect(s.sasuPS0.psFoncier).toBe(0);
    expect(simuler({ ...BASE, loyer: 0, tauxPS: 0.186 }).eurl.psFoncier).toBe(0);
  });
  it("le net baisse exactement des PS (ni l'IR ni la trésorerie ne changent)", () => {
    const sans = simuler({ ...BASE, tauxPS: 0.186 });
    const { psFoncier, disponible, ir, tresorerie } = sans.eurl;
    expect(disponible).toBeCloseTo(sans.eurl.bicNet + 8400 + 1200 - ir - psFoncier, 6);
    expect(tresorerie).toBeCloseTo(0, 6);
  });
  it("micro-foncier : base nette de 30 % jusqu'à 15 000 €, brute au-delà", () => {
    const r = simuler({ ...BASE, loyer: 1500, tauxPS: 0.186 }); // 18 000 € / an
    expect(r.eurl.psFoncier).toBeCloseTo(18000 * 0.172, 6);
  });
});
