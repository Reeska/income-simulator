// Tests de caractérisation : les attendus ont été produits en exécutant le code
// d'origine (src/App.jsx au commit 8d3a7fc). Ils figent le comportement, ils ne
// certifient pas les règles fiscales.
import { describe, it, expect } from "vitest";
import {
  calcIR, getTMI, calcIS, loyerImposable,
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme,
} from "../src/lib/calculs.js";
import { fmt, pct, irTranches } from "../src/lib/format.js";
import { simuler, rangDe, netComparable, motifExclusion, classer, meilleur } from "../src/lib/simulation.js";

const BASE = { ca: 106000, charges: 7000, loyer: 700, cesu: 100, salaireBrut: 0, autresRev: 0, parts: 1.5 };

// [disponible, ir, revenuFiscal, tmi]
const SCENARIOS = {
  "défaut": [{}, {
    sasu: [63858.26, 18513.35, 95280, 0.3], sasuPS97: [71814.86, 18513.35, 95280, 0.3],
    sasuPS0: [79730.66, 19269.35, 97800, 0.3], eurl: [61065.28, 10189.9, 67535.17, 0.3],
    micro: [69006.66, 10917.34, 69960, 0.3], sasuIS: [58511.8, 0, 5880, 0], bareme: [64565.38, 3072.83, 43811.6, 0.3],
  }],
  // C1 : disponible et IR ne portent plus les 7 929,34 € dus sans l'activité
  "autres revenus 60 000 €": [{ autresRev: 60000 }, {
    sasu: [50293.07, 32078.53, 155280, 0.41], sasuPS97: [58249.67, 32078.53, 155280, 0.41],
    sasuPS0: [65888.26, 33111.74, 157800, 0.41], eurl: [50552.01, 20703.15, 127535.17, 0.41],
    micro: [58226.67, 21697.33, 129960, 0.41], sasuIS: [56747.81, 1764.0, 65880, 0.3], bareme: [54494.72, 13143.49, 103811.6, 0.3],
  }],
  "salaire brut 40 000 €": [{ salaireBrut: 40000 }, {
    sasu: [36658.25, 18513.35, 95280, 0.3], sasuPS97: [44614.86, 18513.35, 95280, 0.3],
    sasuPS0: [52530.66, 19269.35, 97800, 0.3], eurl: [61065.28, 10189.9, 67535.17, 0.3],
    micro: [69006.66, 10917.34, 69960, 0.3], sasuIS: [56876.85, 1832.49, 33600, 0.11], bareme: [57856.59, 4269.07, 47799.08, 0.3],
  }],
  "CA nul": [{ ca: 0 }, {
    sasu: [-7000, 0, 5880, 0], sasuPS97: [-7000, 0, 5880, 0], sasuPS0: [-7000, 0, 0, 0],
    eurl: [9600, 0, 5880, 0], micro: [0, 0, 0, 0], sasuIS: [9600, 0, 5880, 0], bareme: [9600, 0, 5880, 0],
  }],
  "salaire non finançable": [{ ca: 20000, salaireBrut: 30000 }, {
    sasu: [-8032.4, 0, 9280, 0], sasuPS97: [-7729.8, 0, 9280, 0], sasuPS0: [-7400, 0, 11800, 0],
    eurl: [11944.83, 0, 8224.83, 0], micro: [15080, 0, 13200, 0],
    sasuIS: [31629.81, 1070.19, 26670, 0.11], bareme: [31629.81, 1070.19, 26670, 0.11],
  }],
  "loyer au régime réel, 3 parts": [{ loyer: 1500, parts: 3 }, {
    sasu: [74958.51, 9198.69, 97800, 0.3], sasuPS97: [82060.71, 9198.69, 97800, 0.3],
    sasuPS0: [89801.31, 9198.69, 97800, 0.3], eurl: [69927.71, 4306.77, 73034.48, 0.11],
    micro: [75955.42, 3968.58, 69960, 0.11], sasuIS: [63172.6, 0, 18000, 0], bareme: [69373.29, 2004.11, 52101.2, 0.11],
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
    expect(calcIR(11294, 1)).toBe(0);
    expect(calcIR(28797, 1)).toBeCloseTo(1925.33, 2);
    expect(calcIR(100000, 1)).toBeCloseTo(25228.72, 2);
    expect(calcIR(100000, 2)).toBeCloseTo(16572.46, 2);
    expect(calcIR(100000, 3)).toBeCloseTo(9858.69, 2);
  });
  it("TMI", () => {
    expect(getTMI(11294, 1)).toBe(0);
    expect(getTMI(11295, 1)).toBe(0.11);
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
    expect(calcMicro(77700, 0, 1).depassePlafond).toBe(false);
    expect(calcMicro(77701, 0, 1).depassePlafond).toBe(true);
  });
});

describe("formatage", () => {
  const espaces = s => s.replace(/\s/g, " ");
  it("fmt et pct", () => {
    expect(espaces(fmt(63858.26))).toBe("63 858 €");
    expect(pct(0.3)).toBe("30.0 %");
  });
  it("détail des tranches", () => {
    const lignes = irTranches(60000, 1.5).map(l => [espaces(l.label), espaces(l.value)]);
    expect(lignes).toEqual([
      ["Base imposable", "60 000 €"],
      ["÷ 1.5 parts", "40 000 €"],
      ["Tranche 11% × 17 503 €", "− 2 888 €"],
      ["Tranche 30% × 11 203 €", "− 5 041 €"],
      ["Total IR", "− 7 929 €"],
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
    expect(s.sasuPS0.disponible).toBeCloseTo(79730.66, 1);
    expect(s.sasuPS186.disponible).toBeCloseTo(63858.26, 1);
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
    expect(avec.sasu.disponible).toBeCloseTo(50293.06, 1);
  });

  it("sans autres revenus, IR imputé = IR du foyer", () => {
    expect(sans.eurl.irSansActivite).toBe(0);
    expect(sans.eurl.ir).toBe(sans.eurl.irFoyer);
  });

  it("le détail des tranches aboutit à l'IR imputé", () => {
    const lignes = irTranches(95280, 1.5, 60000).slice(-3).map(l => [l.label, l.value.replace(/\s/g, " ")]);
    expect(lignes.map(l => l[0])).toEqual(["IR du foyer", "IR sans l'activité", "IR dû à l'activité"]);
    expect(lignes[1][1]).toBe("+ 7 929 €");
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

  it("la micro n'a pas de trésorerie de société", () => {
    expect(motifExclusion(lance({ ca: 0 }).micro)).toBeNull();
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
    expect(motifExclusion(regimes(77700).micro)).toBeNull();
    expect(classer(regimes(77700)).micro).not.toBeNull();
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
