// Tests de caractérisation : les attendus ont été produits en exécutant le code
// d'origine (src/App.jsx au commit 8d3a7fc). Ils figent le comportement, ils ne
// certifient pas les règles fiscales.
// Ils tournent sur le barème des revenus 2025, figé ci-dessous : ils vérifient les formules et restent
// valables quand le barème change. Les valeurs de l'année sont vérifiées dans bareme.test.js.
import { describe, it, expect, vi } from "vitest";
import {
  calcIR, calcIRDetail, getTMI, calcIS, abattementFrais, partsFoyer, loyerImposable,
  calcSasu, calcEurl, calcMicro, calcSasuIS, calcSasuIS_bareme, calcEurlIS, calcEurlIS_optimal, calcPuma, cotisationsTNS, COTIS_MIN_TNS,
} from "../src/lib/calculs";

vi.mock("../src/lib/bareme2027", async original => ({
  ...await original(),
  TRANCHES: [
    { min: 0,      max: 11600,    taux: 0    },
    { min: 11600,  max: 29579,    taux: 0.11 },
    { min: 29579,  max: 84577,    taux: 0.30 },
    { min: 84577,  max: 181917,   taux: 0.41 },
    { min: 181917, max: Infinity, taux: 0.45 },
  ],
  PLAFOND_DEMI_PART: 1807, PLAFOND_ISOLE: 4262, DECOTE_SEUL: 897, DECOTE_COUPLE: 1483,
  ABATT_FRAIS_MIN: 509, ABATT_FRAIS_MAX: 14555,
}));
import { detailFreelance } from "../src/lib/cdi";
import { fmt, pct, irTranches } from "../src/lib/format";
import { TRANCHES, TAUX_PS_FONCIER } from "../src/lib/calculs";
import { construireColonnes, synthetiser, nomColonne, netTousRevenus } from "../src/lib/colonnes";
import { lignesDetail, infobulle } from "../src/components/lignes.js";
import { lire, ecrire, chargerParams } from "../src/lib/storage";
import { simuler, rangDe, netComparable, motifExclusion, classer, meilleur } from "../src/lib/simulation";

const BASE = { ca: 106000, charges: 7000, loyer: 700, cesu: 100, salaireBrut: 0, autresRev: 0, parts: 1.5 };

// [disponible, ir, revenuFiscal, tmi] ; en SASU IR à 18,6 % sans salaire, disponible après la taxe PUMa
const SCENARIOS = {
  "défaut": [{}, {
    sasu: [55670.67, 21058.32, 95280, 0.3], sasuPS97: [68258.52, 21058.32, 95280, 0.3],
    sasuPS0: [76908.48, 22091.52, 97800, 0.3], eurl: [57802.35, 12000.94, 69013.17, 0.3],
    micro: [66579.01, 12284.99, 69960, 0.3], sasuIS: [54045.69, 0, 5880, 0], bareme: [58731.62, 4440.47, 43811.6, 0.11],
  }],
  // C1 : disponible et IR ne portent plus les 9 296,99 € dus sans l'activité
  "autres revenus 60 000 €": [{ autresRev: 60000 }, {
    sasu: [40367.66, 36361.33, 155280, 0.41], sasuPS97: [52955.51, 36361.33, 155280, 0.41],
    sasuPS0: [61605.47, 37394.53, 157800, 0.41], eurl: [44211.36, 25591.93, 129013.17, 0.41],
    micro: [52883.87, 25980.13, 129960, 0.41], sasuIS: [52281.69, 1764, 65880, 0.3], bareme: [47912.80, 15259.29, 103811.6, 0.3],
  }],
  "salaire brut 40 000 €": [{ salaireBrut: 40000 }, {
    sasu: [33101.92, 21058.32, 95280, 0.3], sasuPS97: [41058.52, 21058.32, 95280, 0.3],
    sasuPS0: [49708.48, 22091.52, 97800, 0.3], eurl: [57802.35, 12000.94, 69013.17, 0.3],
    micro: [66579.01, 12284.99, 69960, 0.3], sasuIS: [56006.62, 1691.36, 33600, 0.11], bareme: [55477.59, 5636.71, 47799.08, 0.3],
  }],
  "CA nul": [{ ca: 0 }, {
    sasu: [-8011.36, 0, 5880, 0], sasuPS97: [-8011.36, 0, 5880, 0],
    sasuPS0: [-7000, 0, 0, 0], eurl: [8588.64, 0, 5880, 0],
    micro: [0, 0, 0, 0], sasuIS: [8588.64, 0, 5880, 0], bareme: [8588.64, 0, 5880, 0],
  }],
  "salaire non finançable": [{ ca: 20000, salaireBrut: 30000 }, {
    sasu: [-9043.76, 0, 9280, 0], sasuPS97: [-8741.16, 0, 9280, 0],
    sasuPS0: [-7400, 0, 11800, 0], eurl: [10286.23, 0, 7650.56, 0],
    micro: [14880, 0, 13200, 0], sasuIS: [31104.53, 584.11, 26670, 0.11], bareme: [31104.53, 584.11, 26670, 0.11],
  }],
  "loyer au régime réel, 3 parts": [{ loyer: 1500, parts: 3 }, {
    sasu: [64332.17, 11933.98, 97800, 0.3], sasuPS97: [76229.42, 11933.98, 97800, 0.3],
    sasuPS0: [87066.02, 11933.98, 97800, 0.3], eurl: [65918.59, 4931.59, 74458.68, 0.11],
    micro: [74996.4, 3867.6, 69960, 0.11], sasuIS: [56302.05, 0, 18000, 0], bareme: [63225.55, 1281.3, 52101.2, 0.11],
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
    expect(calcIR(29579, 1)).toBeCloseTo(1975.59, 2); // 1 977,69 € de barème − 2,10 € de décote
    expect(calcIR(100000, 1)).toBeCloseTo(24800.52, 2);
    expect(calcIR(100000, 2)).toBeCloseTo(16207.98, 2);
    // 3 parts : 9 311,97 € au barème, mais l'avantage (6 896 €) est plafonné à 2 × 1 807 = 3 614 €
    expect(calcIR(100000, 3)).toBeCloseTo(12593.98, 2);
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
    expect(loyerImposable(15000)).toBe(10500); // seuil inclus (≤ 15 000 €)
    expect(loyerImposable(15001)).toBe(15001);
  });
  it("plafond micro", () => {
    expect(calcMicro(83600, 0, 1).depassePlafond).toBe(false);
    expect(calcMicro(83601, 0, 1).depassePlafond).toBe(true);
  });
});

describe("formatage", () => {
  const espaces = s => s.replace(/\s/g, " ");
  it("fmt et pct", () => {
    expect(espaces(fmt(60301.92))).toBe("60 302 €");
    expect(pct(0.3)).toBe("30,0 %");
  });
  it("détail des tranches", () => {
    const lignes = irTranches(60000, 1.5).map(l => [espaces(l.label), espaces(l.value)]);
    expect(lignes).toEqual([
      ["Base imposable", "60 000 €"],
      ["÷ 1.5 parts", "40 000 €"],
      ["Tranche 11% × 17 979 €", "− 2 967 €"],
      ["Tranche 30% × 10 421 €", "− 4 689 €"],
      ["Plafonnement du quotient familial", "− 1 641 €"],
      ["Total IR", "− 9 297 €"],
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
    expect(simuler({ ...BASE, tauxPS: 0 }).sasu.disponible).toBeCloseTo(76908.48, 1);
    expect(s.sasuPS186.disponible).toBeCloseTo(55670.67, 1);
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
  const REGIMES = ["sasu", "sasuPS186", "eurl", "micro", "sasuIS", "sasuIS_bareme"];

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
    expect(avec.sasu.disponible).toBeCloseTo(40367.66, 1);
  });

  it("sans autres revenus, IR imputé = IR du foyer", () => {
    expect(sans.eurl.irSansActivite).toBe(0);
    expect(sans.eurl.ir).toBe(sans.eurl.irFoyer);
  });

  it("le tableau affiche l'impôt dû aux autres revenus, seulement s'il y en a", () => {
    const ligne = (sim, autresRev) => {
      const cols = construireColonnes(sim, { charges: BASE.charges, salaireBrut: 0, tauxPS: 0.186 });
      return lignesDetail(cols, { ...BASE, autresRev, foyer: sim.foyer, motifs: cols.map(() => null) }).find(l => l.key === "irAutres");
    };
    // Le même montant dans toutes les colonnes : il ne dépend pas du statut
    expect(ligne(avec, 60000).cellules.map(c => c.texte)).toEqual(Array(5).fill(`− ${fmt(calcIR(60000, 1.5))}`));
    expect(ligne(sans, 0)).toBeUndefined();
  });

  it("le net tous revenus compris ajoute les autres revenus et retire leur impôt, sauf en couple", () => {
    const calcule = (saisie, situation) => {
      const sim = simuler({ ...BASE, tauxPS: 0.186, situation, ...saisie });
      return construireColonnes(sim, { charges: BASE.charges, salaireBrut: 0, tauxPS: 0.186 })
        .map(c => [c, netTousRevenus(c, saisie.autresRev, sim.foyer.situation)]);
    };
    for (const situation of ["seul", "isole"]) {
      for (const [c, net] of calcule({ autresRev: 60000, ca: 70000 }, situation)) {
        expect(net).toBeCloseTo(c.comparable + c.r.ir + 60000 - c.r.irFoyer, 6);
        expect(net).toBeGreaterThan(c.comparable);
      }
    }
    const nets = (saisie, situation) => calcule(saisie, situation).map(([, n]) => n);
    expect(nets({ autresRev: 60000 }, "couple")).toEqual(Array(5).fill(null));
    expect(nets({ autresRev: 0 }, "seul")).toEqual(Array(5).fill(null));
    // Sans activité, aucun scénario n'est réalisable
    expect(nets({ autresRev: 60000, ca: 0 }, "seul")).toEqual(Array(5).fill(null));
  });

  it("le détail des tranches aboutit à l'IR imputé", () => {
    const lignes = irTranches(95280, 1.5, 60000).slice(-3).map(l => [l.label, l.value.replace(/\s/g, " ")]);
    expect(lignes.map(l => l[0])).toEqual(["IR du foyer", "IR sans l'activité", "IR dû à l'activité"]);
    expect(lignes[1][1]).toBe("+ 9 297 €");
    expect(irTranches(60000, 1.5).at(-1).label).toBe("Total IR");
  });
});

describe("C2 — trésorerie de la société", () => {
  const lance = s => simuler({ ...BASE, tauxPS: 0.186, ...s });
  const SOCIETES = ["sasu", "sasuPS186", "eurl", "sasuIS", "sasuIS_bareme"];

  it("CA − charges − loyer − CESU − salaire − cotisations", () => {
    const s = lance({ salaireBrut: 40000 });
    const attendu = 106000 - 7000 - 8400 - 1200 - 40000 * 1.45;
    for (const id of ["sasu", "sasuPS186", "sasuIS", "sasuIS_bareme"]) expect(s[id].tresorerie).toBeCloseTo(attendu, 6);
    expect(lance({ salaireBrut: 40000, tauxPS: 0 }).sasu.tresorerie).toBeCloseTo(attendu + 8400, 6); // pas de loyer versé à PS 0 %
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
    expect(classer(r)).toEqual({ sasu: 3, eurl: 2, micro: null, sasuIS: 1 }); // taxe PUMa en SASU IR et IS
    const liste = Object.values(r);
    const { max, gagne } = meilleur(liste, liste.map(x => x.disponible));
    expect(max).toBe(r.sasuIS.disponible); // et non les 69 007 € de la micro
    expect(gagne).toEqual([false, false, false, true]);
  });

  it("dépassement déclaré ponctuel : la micro reste classée, avec le drapeau de dépassement", () => {
    const s = simuler({ ...BASE, ca: 106000, tauxPS: 0.186, depassementPonctuel: true });
    expect(s.micro.depassePlafond).toBe(true);
    expect(motifExclusion(s.micro)).toBeNull();
    const rangs = classer({ sasu: s.sasu, eurl: s.eurl, micro: s.micro, sasuIS: s.sasuIS_best }, 7000);
    expect(rangs.micro).not.toBeNull();
    expect(Object.values(rangs).sort()).toEqual([1, 2, 3, 4]);
  });

  it("dépassement ponctuel sans effet sous le plafond, et exclusion par défaut au-delà", () => {
    expect(motifExclusion(simuler({ ...BASE, ca: 80000, tauxPS: 0.186, depassementPonctuel: true }).micro)).toBeNull();
    expect(motifExclusion(simuler({ ...BASE, ca: 106000, tauxPS: 0.186 }).micro)).toBe("plafond");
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
    expect(simuler({ ...BASE, tauxPS: 0 }).sasu.psFoncier).toBe(0);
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


describe("convention de mise à disposition gratuite (frais d'occupation remboursés)", () => {
  const F = 90.51 * 12;
  const gratuite = simuler({ ...BASE, convention: "gratuite", frais: 90.51, tauxPS: 0.186 });
  const aucune   = simuler({ ...BASE, convention: "aucune", frais: 90.51, tauxPS: 0.186 });

  it("le loyer saisi est ignoré, les frais sont annualisés", () => {
    expect(gratuite.loyerAnnuel).toBe(0);
    expect(gratuite.fraisAnnuel).toBeCloseTo(F, 6);
    expect(gratuite.fraisSasu).toBeCloseTo(F, 6);
  });
  it("frais déductibles pour la société", () => {
    expect(gratuite.eurl.bicBrut).toBeCloseTo(106000 - 7000 - 1200 - F, 6);
    expect(gratuite.sasu.bicFiscal).toBeCloseTo(106000 - 7000 - 1200 - F, 6);
    expect(gratuite.sasuIS.resultatFiscal).toBeCloseTo(106000 - 7000 - 1200 - F, 6);
  });
  it.each(["sasu", "eurl", "sasuIS", "sasuIS_bareme"])("%s : ni revenu foncier ni PS foncier, frais ajoutés au net", id => {
    expect(gratuite[id].loyerImp).toBe(0);
    expect(gratuite[id].psFoncier).toBe(0);
    expect(gratuite[id].disponible).toBeGreaterThan(aucune[id].disponible);
  });
  it("EURL : net = BNC net + CESU + frais − IR", () => {
    const { bicNet, ir, disponible, tresorerie } = gratuite.eurl;
    expect(disponible).toBeCloseTo(bicNet + 1200 + F - ir, 6);
    expect(tresorerie).toBeCloseTo(0, 6);
  });
  it("SASU IR : les frais ne changent pas la trésorerie avant impôt, ils réduisent l'IR et les PS", () => {
    expect(gratuite.sasu.tresoAvantIR).toBeCloseTo(aucune.sasu.tresoAvantIR, 6);
    expect(aucune.sasu.disponible - gratuite.sasu.disponible).toBeLessThan(0);
    expect(gratuite.sasu.ps).toBeCloseTo(aucune.sasu.ps - F * 0.186, 6);
  });
  it("sans convention : ni loyer ni frais, identique à un loyer nul", () => {
    const loyerNul = simuler({ ...BASE, loyer: 0, tauxPS: 0.186 });
    expect(aucune.loyerAnnuel).toBe(0);
    expect(aucune.fraisAnnuel).toBe(0);
    for (const id of ["sasu", "eurl", "micro", "sasuIS", "sasuIS_bareme"]) {
      expect(aucune[id].disponible).toBeCloseTo(loyerNul[id].disponible, 6);
    }
  });
  it("convention avec loyer (par défaut) : les frais saisis sont ignorés", () => {
    const parDefaut = simuler({ ...BASE, tauxPS: 0.186 });
    const avecFrais = simuler({ ...BASE, frais: 90.51, tauxPS: 0.186 });
    expect(avecFrais.fraisAnnuel).toBe(0);
    expect(avecFrais.eurl.disponible).toBeCloseTo(parDefaut.eurl.disponible, 6);
  });
  it("PS 0 % : pas de frais remboursés en SASU IR, le net est le même avec ou sans convention", () => {
    const zero = convention => simuler({ ...BASE, convention, frais: 90.51, tauxPS: 0 });
    expect(zero("gratuite").fraisSasu).toBe(0);
    expect(zero("gratuite").sasu.disponible).toBeCloseTo(zero("aucune").sasu.disponible, 6);
  });
  it("frais négatifs ramenés à 0", () => {
    expect(simuler({ ...BASE, convention: "gratuite", frais: -50, tauxPS: 0.186 }).fraisAnnuel).toBe(0);
  });
  it("tableau : sommes reçues de la société hors salaire (frais + CESU), sans loyer ni micro", () => {
    const cols = Object.fromEntries(construireColonnes(gratuite, { charges: 7000, salaireBrut: 0, tauxPS: 0.186 }).map(c => [c.key, c]));
    expect(cols.eurl.recus.total).toBeCloseTo(F + 1200, 6);
    expect(cols.eurl.recus.lignes.map(l => l.label)).toEqual(["Frais d'occupation remboursés (exonérés)", "CESU (exonérés)"]);
    expect(cols.micro.recus).toEqual({ total: 0, lignes: null });
    expect(cols.eurl.salaireNet).toBeNull();
    expect(cols.sasu.salaireNet).toBe(0);
  });
  it("tableau : frais inclus dans les charges déductibles", () => {
    const cols = Object.fromEntries(construireColonnes(gratuite, { charges: 7000, salaireBrut: 0, tauxPS: 0.186 }).map(c => [c.key, c]));
    expect(cols.sasu.chargesDeductibles).toBeCloseTo(7000 + F + 1200, 6);
    expect(cols.eurl.chargesDeductibles).toBeCloseTo(7000 + F + 1200, 6);
    expect(cols.sasuIS.chargesDeductibles).toBeCloseTo(7000 + F + 1200, 6);
  });
  it("tableau à PS 0 % : ni loyer ni frais en SASU IR", () => {
    const [sasu] = construireColonnes(simuler({ ...BASE, convention: "gratuite", frais: 90.51, tauxPS: 0 }), { charges: 7000, salaireBrut: 0, tauxPS: 0 });
    expect(sasu.recus.total).toBe(1200);
    expect(sasu.chargesDeductibles).toBe(7000 + 1200);
  });
});


describe("H2 — quotient familial plafonné, décote, hauts revenus", () => {
  it("plafonnement : l'avantage d'une demi-part supplémentaire est limité à 1 807 €", () => {
    const d = calcIRDetail(95280, { parts: 1.5, situation: "seul" });
    expect(d.irParts).toBeLessThan(d.brut);
    expect(calcIR(95280, { parts: 1.5, situation: "seul" })).toBeCloseTo(21058.32, 2);
    expect(calcIR(95280, 1) - d.total).toBeCloseTo(1807, 2);
  });
  it("parent isolé : les deux premières demi-parts sont plafonnées ensemble à 4 262 €", () => {
    // 1 enfant = 2 parts : 22 865,32 € (1 part) − 4 262 €
    expect(calcIR(95280, { parts: 2, situation: "isole" })).toBeCloseTo(18603.32, 2);
    // 2 enfants = 3 parts : 4 262 € + 2 demi-parts × 1 807 € = 7 876 € d'avantage maximal
    expect(calcIR(95280, { parts: 3, situation: "isole" })).toBeCloseTo(14989.32, 2);
  });
  it("en couple, seules les parts au-delà de 2 sont plafonnées", () => {
    expect(calcIRDetail(100000, { parts: 2, situation: "couple" }).plafonnement).toBe(0);
    expect(calcIRDetail(100000, { parts: 3, situation: "couple" }).plafonnement).toBeGreaterThan(0);
  });
  it("décote : personne seule et couple", () => {
    const d1 = calcIRDetail(15000, 1);
    expect(d1.brut).toBeCloseTo(374, 2);
    expect(d1.decote).toBeCloseTo(374, 2); // 897 − 45,25 % × 374 > 374 : impôt annulé
    expect(d1.total).toBe(0);
    expect(calcIRDetail(29579, 1).decote).toBeCloseTo(2.1, 2);
    expect(calcIRDetail(35000, { parts: 2, situation: "couple" }).decote).toBeCloseTo(1483 - 0.4525 * 1298, 1);
  });
  it("pas de décote au-delà du seuil", () => {
    expect(calcIRDetail(100000, 1).decote).toBe(0);
  });
  it("contribution sur les hauts revenus : 3 % puis 4 % (seul), seuils doublés en couple", () => {
    expect(calcIRDetail(300000, 1).cehr).toBeCloseTo(1500, 2);
    expect(calcIRDetail(600000, 1).cehr).toBeCloseTo(11500, 2);
    expect(calcIRDetail(600000, { parts: 2, situation: "couple" }).cehr).toBeCloseTo(3000, 2);
    expect(calcIR(300000, 1)).toBeCloseTo(113023.84, 2);
  });
  it("le détail affiché mentionne le plafonnement", () => {
    const lignes = irTranches(95280, { parts: 1.5, situation: "seul" }).map(l => l.label);
    expect(lignes).toContain("Plafonnement du quotient familial");
    expect(lignes.at(-1)).toBe("Total IR");
  });
  it("simuler : la situation est prise en compte et exposée", () => {
    const seul   = simuler({ ...BASE, tauxPS: 0.186, situation: "seul" });
    const isole  = simuler({ ...BASE, tauxPS: 0.186, situation: "isole" });
    expect(seul.foyer).toEqual({ parts: 1.5, situation: "seul", alterneSeule: false });
    expect(isole.eurl.ir).toBeLessThan(seul.eurl.ir);
  });
});

describe("résidence alternée (garde alternée)", () => {
  it("parts : moitié pour les enfants en résidence alternée, rang compté après les enfants en résidence exclusive", () => {
    expect(partsFoyer("isole", 1, 1)).toBe(1.5);    // 1 + 0,25 + case T 0,25
    expect(partsFoyer("isole", 2, 2)).toBe(1.75);   // 1 + 0,25 + 0,25 + case T 0,25
    expect(partsFoyer("isole", 2, 1)).toBe(2.25);   // 1 + 0,5 (exclusif) + 0,25 (alterné, 2e rang) + case T 0,5
    expect(partsFoyer("couple", 1, 1)).toBe(2.25);
    expect(partsFoyer("couple", 3, 1)).toBe(3.5);   // 2 + 0,5 + 0,5 + 0,5 (alterné, 3e rang)
    expect(partsFoyer("couple", 3, 3)).toBe(3);     // 2 + 0,25 + 0,25 + 0,5
    expect(partsFoyer("seul", 1, 1)).toBe(1.25);
  });
  it("parts : plus d'enfants alternés que d'enfants ramené au nombre d'enfants, défaut inchangé", () => {
    expect(partsFoyer("isole", 1, 3)).toBe(1.5);
    expect(partsFoyer("isole", 1)).toBe(2);
  });
  // À 150 000 €, l'avantage des parts dépasse toujours le plafond : impôt = impôt à 1 part − plafond
  const ref = calcIRDetail(150000, { parts: 1, situation: "seul" }).brut;
  const brut = f => calcIRDetail(150000, f).brut;
  it("plafond parent isolé, enfant unique en résidence alternée : 4 262 / 2 = 2 131 €", () => {
    expect(brut({ parts: 1.5, situation: "isole", alterneSeule: true })).toBeCloseTo(ref - 2131, 2);
  });
  it("plafond parent isolé, 2 enfants en résidence alternée : 2 131 + 1 807 / 2", () => {
    expect(brut({ parts: 1.75, situation: "isole", alterneSeule: true })).toBeCloseTo(ref - 2131 - 903.5, 2);
  });
  it("plafond parent isolé, 1 enfant exclusif + 1 alterné : 4 262 + 1 807 / 2", () => {
    expect(brut({ parts: 2.25, situation: "isole" })).toBeCloseTo(ref - 4262 - 903.5, 2);
  });
  it("plafond couple, 1 enfant alterné : 1 807 / 2", () => {
    const refCouple = calcIRDetail(300000, { parts: 2, situation: "couple" }).brut;
    expect(calcIRDetail(300000, { parts: 2.25, situation: "couple" }).brut).toBeCloseTo(refCouple - 903.5, 2);
  });
  it("simuler : la résidence alternée réduit l'avantage fiscal", () => {
    const exclusif = simuler({ ...BASE, parts: 2, situation: "isole", tauxPS: 0.186 });
    const alterne  = simuler({ ...BASE, parts: 1.5, situation: "isole", alterneSeule: true, tauxPS: 0.186 });
    expect(alterne.foyer).toEqual({ parts: 1.5, situation: "isole", alterneSeule: true });
    expect(alterne.eurl.ir).toBeGreaterThan(exclusif.eurl.ir);
  });
  it("persistance : enfants alternés bornés au nombre d'enfants et pris en compte dans les parts", () => {
    const m = new Map(Object.entries({ "income-simulator:situation": "isole", "income-simulator:enfants": "1", "income-simulator:alternes": "3" }));
    const p = chargerParams({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: () => {} });
    expect(p.alternes).toBe(1);
    expect(p.parts).toBe(1.5);
  });
});

describe("persistance (localStorage)", () => {
  const faux = (init = {}) => {
    const m = new Map(Object.entries(init));
    return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m };
  };
  it("lit et écrit avec une clé préfixée", () => {
    const st = faux();
    ecrire("loyer", 900, st);
    expect(st.m.get("income-simulator:loyer")).toBe("900");
    expect(lire("loyer", 700, st)).toBe(900);
  });
  it("valeur par défaut si absent, illisible ou hors bornes", () => {
    const st = faux({ "income-simulator:parts": "0", "income-simulator:loyer": "abc", "income-simulator:autres": "-5", "income-simulator:cesu": "" });
    expect(lire("parts", 1.5, st)).toBe(1.5);   // parts = 0 → division par zéro évitée
    expect(lire("loyer", 700, st)).toBe(700);
    expect(lire("autres", 0, st)).toBe(0);
    expect(lire("cesu", 100, st)).toBe(100);
    expect(lire("charges", 7000, st)).toBe(7000);
  });
  it("valeurs énumérées validées", () => {
    expect(lire("situation", "seul", faux({ "income-simulator:situation": "couple" }))).toBe("couple");
    expect(lire("situation", "seul", faux({ "income-simulator:situation": "autre" }))).toBe("seul");
    expect(lire("convention", "loyer", faux({ "income-simulator:convention": "gratuite" }))).toBe("gratuite");
    expect(lire("convention", "loyer", faux({ "income-simulator:convention": "autre" }))).toBe("loyer");
  });
  it("sans stockage disponible, aucune erreur", () => {
    expect(lire("loyer", 700, null)).toBe(700);
    expect(() => ecrire("loyer", 1, null)).not.toThrow();
  });
  it("chargerParams : CA = TJM × jours quand les deux sont connus", () => {
    const p = chargerParams(faux({ "income-simulator:tjm": "600", "income-simulator:jours": "180" }));
    expect(p.ca).toBe(108000);
    expect(chargerParams(faux()).parts).toBe(1);   // seul, sans enfant
    expect(chargerParams(faux()).convention).toBe("loyer");
    expect(chargerParams(faux()).chargesMois).toBe(600);
    expect(chargerParams(faux()).salaireMois).toBeNull();   // rien de saisi : automatique
    expect(chargerParams(faux({ "income-simulator:salMois": "0" })).salaireMois).toBe(0);
    expect(chargerParams(faux({ "income-simulator:sal": "40000", "income-simulator:salMois": "auto" })).salaireMois).toBeNull();
    expect(chargerParams(faux({ "income-simulator:sal": "40000" })).salaireMois).toBe(3333.33);
    expect(chargerParams(faux({ "income-simulator:sal": "40000", "income-simulator:salMois": "400" })).salaireMois).toBe(400);
    expect(chargerParams(faux()).depassementPonctuel).toBe(false);
    expect(chargerParams(faux({ "income-simulator:depassementPonctuel": "oui" })).depassementPonctuel).toBe(true);
    // reprise de l'ancienne saisie annuelle, puis la saisie mensuelle prime
    expect(chargerParams(faux({ "income-simulator:charges": "7100" })).chargesMois).toBe(591.67);
    expect(chargerParams(faux({ "income-simulator:charges": "7100", "income-simulator:chargesMois": "450" })).chargesMois).toBe(450);
    expect(chargerParams(faux()).frais).toBe(0);
    expect(chargerParams(faux({ "income-simulator:situation": "couple", "income-simulator:enfants": "2" })).parts).toBe(3);
  });
});

describe("abattement de 10 % sur salaire", () => {
  it("borné par un minimum (509 €) et un maximum (14 555 €), sans dépasser le salaire", () => {
    expect(abattementFrais(30800)).toBeCloseTo(3080, 6);
    expect(abattementFrais(1000)).toBe(509);
    expect(abattementFrais(300)).toBe(300);
    expect(abattementFrais(0)).toBe(0);
    expect(abattementFrais(200000)).toBe(14555);
  });
  it("appliqué au revenu fiscal de la SASU IS", () => {
    const r = calcSasuIS(106000, 7000, 0, 0, 1000, 0, 1);
    expect(r.salaireImp).toBeCloseTo(770 - 509, 6); // net 770 €, déduction minimale 509 €
  });
});

describe("colonnes du tableau (structure unique)", () => {
  const sim = simuler({ ...BASE, salaireBrut: 40000, tauxPS: 0.186 });
  const cols = construireColonnes(sim, { charges: 7000, salaireBrut: 40000, tauxPS: 0.186 });
  const col = key => cols.find(c => c.key === key);

  it("cinq régimes, dans l'ordre du tableau, quel que soit le taux de PS", () => {
    expect(cols.map(c => c.key)).toEqual(["sasu", "eurl", "micro", "sasuIS", "eurlIS"]);
  });
  it("charges déductibles : aucune en micro, salaire + cotisations en SASU IS", () => {
    expect(col("sasu").chargesDeductibles).toBe(7000 + 8400 + 1200);
    expect(col("micro").chargesDeductibles).toBeNull();
    expect(col("sasuIS").chargesDeductibles).toBeCloseTo(7000 + 8400 + 1200 + 40000 + 40000 * 0.45, 6);
  });
  it("IS et dividendes seulement dans les statuts à l'IS, libellé selon le mode retenu", () => {
    for (const c of cols.filter(c => !["sasuIS", "eurlIS"].includes(c.key))) { expect(c.is).toBeNull(); expect(c.dividendes).toBeNull(); }
    const d = col("sasuIS").dividendes;
    expect(d.libelle).toBe(sim.baremeGagne ? "PS dividendes (18,6 %)" : "Flat tax (PFU 31,4 %)");
    expect(d.total).toBeCloseTo(sim.baremeGagne ? sim.sasuIS_bareme.psDividendes : sim.sasuIS.pfuDividendes, 6);
    expect(col("sasuIS").is.total).toBeCloseTo(sim.sasuIS_best.is, 6);
  });
  it("cotisations : total = patronales + salariales, détail absent sans salaire", () => {
    expect(col("sasu").cotisations.total).toBeCloseTo(40000 * 0.68, 6);
    const sansSalaire = construireColonnes(simuler({ ...BASE, tauxPS: 0.186 }), { charges: 7000, salaireBrut: 0, tauxPS: 0.186 });
    expect(sansSalaire.find(c => c.key === "sasu").cotisations.lignes).toBeNull();
  });
  it("PS sur BNC : seulement la colonne SASU IR", () => {
    expect(col("sasu").psBnc).toBeGreaterThan(0);
    expect(col("eurl").psBnc).toBe(0);
  });
});


describe("parts fiscales déduites des enfants à charge", () => {
  it("seul : +0,5 part par enfant pour les deux premiers, +1 ensuite", () => {
    expect([0, 1, 2, 3, 4].map(n => partsFoyer("seul", n))).toEqual([1, 1.5, 2, 3, 4]);
  });
  it("en couple : base 2 parts", () => {
    expect([0, 1, 2, 3].map(n => partsFoyer("couple", n))).toEqual([2, 2.5, 3, 4]);
  });
  it("parent isolé : +0,5 part (case T) dès le premier enfant", () => {
    expect([0, 1, 2, 3].map(n => partsFoyer("isole", n))).toEqual([1, 2, 2.5, 3.5]);
  });
  it("nombre d'enfants négatif ou décimal ramené à un entier ≥ 0", () => {
    expect(partsFoyer("seul", -2)).toBe(1);
    expect(partsFoyer("seul", 1.9)).toBe(1.5);
  });
});

describe("synthèse du meilleur choix", () => {
  const colonnes = (s = {}) => {
    const tauxPS = s.tauxPS ?? 0.186;
    const sim = simuler({ ...BASE, ...s, tauxPS });
    return construireColonnes(sim, { charges: BASE.charges, salaireBrut: s.salaireBrut ?? 0, tauxPS });
  };
  it("le gagnant est le meilleur net parmi les scénarios classables, l'écart est avec le suivant", () => {
    const sy = synthetiser(colonnes());
    expect(sy.gagnant.hypothese).toBeFalsy();
    expect(sy.deuxieme.comparable).toBeLessThanOrEqual(sy.gagnant.comparable);
    expect(sy.ecart).toBeCloseTo(sy.gagnant.comparable - sy.deuxieme.comparable, 6);
  });
  it("PS 0 % choisi : la SASU IR est classée, peut gagner, et reste signalée comme hypothèse", () => {
    const sy = synthetiser(colonnes({ tauxPS: 0 }));
    expect(sy.gagnant.key).toBe("sasu");
    expect(sy.gagnant.hypothese).toBe(true);
    expect(nomColonne(sy.gagnant)).toBe("SASU IR PS 0 %");
  });
  it("la micro hors plafond est exclue de la synthèse, avec son motif", () => {
    const sy = synthetiser(colonnes());
    expect(sy.exclus.map(e => [e.colonne.key, e.motif])).toEqual([["micro", "plafond"]]);
  });
  it("aucun scénario classable : pas de gagnant", () => {
    const sy = synthetiser(colonnes({ ca: 0 }));
    expect(sy.gagnant).toBeNull();
    expect(sy.ecart).toBeNull();
    expect(sy.exclus.length).toBe(5);
  });
  it("nomColonne assemble libellé et sous-titre", () => {
    expect(nomColonne({ label: "SASU IR", sub: "PS 0%" })).toBe("SASU IR PS 0%");
    expect(nomColonne({ label: "EURL IR", sub: "" })).toBe("EURL IR");
  });
});


describe("classement sur le net comparable (charges d'exploitation de la micro incluses)", () => {
  // 153 jours à 530 € : sous le plafond micro, avec 7 000 € de charges d'exploitation
  const saisie = { ca: 153 * 530, charges: 7000, loyer: 700, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, situation: "seul", tauxPS: 0.186 };
  const ctx = { charges: 7000, salaireBrut: 0, tauxPS: 0.186 };

  it("la micro n'est pas gagnante grâce à des charges qu'elle ne déduit pas", () => {
    const cols = construireColonnes(simuler(saisie), ctx);
    const micro = cols.find(c => c.key === "micro");
    expect(micro.r.disponible).toBeGreaterThan(cols.find(c => c.key === "sasuIS").r.disponible); // trompeur à lui seul
    expect(micro.comparable).toBeCloseTo(micro.r.disponible - 7000, 6);
    const sy = synthetiser(cols);
    expect(sy.gagnant.key).not.toBe("micro");
    expect(sy.gagnant.key).toBe("sasuIS");
    expect(micro.comparable).toBeLessThan(cols.find(c => c.key === "sasuIS").comparable);
  });
  it("le rang des cartes suit le même classement", () => {
    const sim = simuler(saisie);
    const rangs = classer({ sasu: sim.sasu, eurl: sim.eurl, micro: sim.micro, sasuIS: sim.sasuIS_best }, 7000);
    expect(rangs.micro).toBeGreaterThan(rangs.sasuIS);
  });
  it("sans charges d'exploitation, le net comparable égale le net disponible", () => {
    const cols = construireColonnes(simuler({ ...saisie, charges: 0 }), { ...ctx, charges: 0 });
    for (const c of cols) expect(c.comparable).toBe(c.r.disponible);
  });
});

describe("EURL à l'IS", () => {
  // CA 100 000, charges 10 000, rémunération nette 24 000, capital 10 000
  const eurlIS = (capital, bareme = false, remun = 24000) => calcEurlIS(100000, 10000, 0, 0, remun, capital, 0, 1, bareme);
  const COTIS = 10481.19; // recalculées à part
  const resultat = 100000 - 10000 - 24000 - COTIS;
  const dividendes = resultat - calcIS(resultat);

  it("la rémunération et ses cotisations sont déductibles, l'IS porte sur le reste", () => {
    const r = eurlIS(10000);
    expect(r.cotisRemuneration).toBeCloseTo(COTIS, 2);
    expect(r.resultatFiscal).toBeCloseTo(resultat, 1);
    expect(r.is).toBeCloseTo(calcIS(resultat), 1);
    // imposable : la rémunération et la CSG non déductible (2,9 % de 74 % du revenu avant cotisations)
    expect(r.salaireImp).toBeCloseTo((24000 + (24000 + COTIS) * 0.74 * 0.029) * 0.9, 1);
  });
  it("au-delà de 10 % du capital, les cotisations remplacent les prélèvements sociaux", () => {
    const r = eurlIS(10000);
    expect(r.dividendesSousSeuil).toBeCloseTo(1000, 6);
    expect(r.dividendesAuDela).toBeCloseTo(dividendes - 1000, 1);
    expect(r.psDividendes).toBeCloseTo(1000 * 0.186, 6);
    // le supplément dû quand ils s'ajoutent à la rémunération dans l'assiette
    expect(r.cotisDividendes).toBeCloseTo(cotisationsTNS(24000 + COTIS + dividendes - 1000).total - COTIS, 1);
    expect(r.irForfaitaire).toBeCloseTo(dividendes * 0.128, 1);
    expect(r.disponible).toBeCloseTo(24000 + dividendes - r.cotisDividendes - r.psDividendes - r.irForfaitaire - r.ir, 1);
  });
  it("un capital suffisant ne laisse que des prélèvements sociaux", () => {
    const r = eurlIS(1e7);
    expect(r.cotisDividendes).toBe(0);
    expect(r.psDividendes).toBeCloseTo(dividendes * 0.186, 1);
  });
  it("sans capital, tous les dividendes supportent les cotisations", () => {
    expect(eurlIS(0).psDividendes).toBe(0);
    expect(eurlIS(0).disponible).toBeLessThan(eurlIS(1e7).disponible);
  });
  it("barème : abattement de 40 %, CSG déductible sur la seule part sous le seuil, pas d'impôt forfaitaire", () => {
    const r = eurlIS(10000, true);
    expect(r.irForfaitaire).toBe(0);
    expect(r.dividendesImp).toBeCloseTo(dividendes * 0.6 - 1000 * 0.068, 1);
  });
  it("simuler retient le mode le plus favorable, et exclut une rémunération non finançable", () => {
    const base = { ca: 100000, charges: 10000, loyer: 0, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, tauxPS: 0.186, capital: 10000 };
    const s = simuler({ ...base, remunGerant: 24000 });
    expect(s.eurlIS.disponible).toBeCloseTo(Math.max(eurlIS(10000).disponible, eurlIS(10000, true).disponible), 6);
    expect(motifExclusion(simuler({ ...base, remunGerant: 70000 }).eurlIS)).toBe("tresorerie");
  });
  it("le détail de la colonne redonne le net", () => {
    const s = simuler({ ca: 100000, charges: 10000, loyer: 500, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, tauxPS: 0.186, capital: 10000, remunGerant: 24000 });
    const c = construireColonnes(s, { charges: 10000, salaireBrut: 0, tauxPS: 0.186 }).find(c => c.key === "eurlIS");
    const retraits = 10000 + c.cotisations.total + c.is.total + c.dividendes.total + c.r.ir + c.r.psFoncier;
    expect(100000 - retraits).toBeCloseTo(c.comparable, 6);
  });
});

describe("cotisations minimales du gérant d'EURL", () => {
  const MIN = 1255;
  it("sans revenu, seul le minimum reste dû", () => {
    expect(cotisationsTNS(0).total).toBeCloseTo(MIN, 0);
    expect(cotisationsTNS(0).csg).toBe(0);
    expect(COTIS_MIN_TNS).toBe(MIN);
  });
  it("un CA qui ne paie pas le minimum exclut l'EURL", () => {
    expect(motifExclusion(calcEurl(1000, 0, 0, 0, 0, 1))).toBe("tresorerie");
    expect(motifExclusion(calcEurlIS(1000, 0, 0, 0, 0, 1000, 0, 1))).toBe("tresorerie");
  });
  it("sans chiffre d'affaires, rien n'est compté", () => {
    expect(calcEurl(0, 0, 0, 0, 0, 1).cotisTNS).toBe(0);
    expect(calcEurlIS(0, 0, 0, 0, 0, 1000, 0, 1).cotisRemuneration).toBe(0);
  });
  it("EURL IS sans rémunération : la société paie le minimum, déductible du résultat", () => {
    const r = calcEurlIS(50000, 0, 0, 0, 0, 1e7, 0, 1);
    expect(r.cotisRemuneration).toBeCloseTo(MIN, 0);
    expect(r.resultatFiscal).toBeCloseTo(50000 - r.cotisRemuneration, 6);
    expect(r.salaireImp).toBe(0);
  });
});

describe("cotisations du gérant d'EURL par tranches", () => {
  const PASS = 48060;
  it("additionne les taux Urssaf 2026 sur 74 % du revenu", () => {
    // Assiette d'un plafond exactement : maladie 6 % (aux 4/5 entre 4 et 6,5 %), IJ 0,5 %, retraite 25,97 %, invalidité 1,3 %, CSG-CRDS 9,7 %
    const c = cotisationsTNS(PASS / 0.74);
    expect(c.total).toBeCloseTo(PASS * (0.06 + 0.005 + 0.2597 + 0.013 + 0.097) + 120, 2);
    expect(c.famille).toBe(0);
    expect(c.csgNonDeductible).toBeCloseTo(PASS * 0.029, 6);
  });
  it("au-delà des plafonds : allocations familiales à 3,1 %, retraite de base à 0,72 %, maladie à 6,5 % après 3 plafonds", () => {
    const a = 3.5 * PASS, c = cotisationsTNS(a / 0.74);
    const maladie = 3 * PASS * 0.085 + 0.5 * PASS * 0.065;
    const retraite = PASS * (0.1787 + 0.081) + 2.5 * PASS * (0.0072 + 0.091);
    expect(c.total).toBeCloseTo(maladie + a * (0.005 + 0.031 + 0.097) + retraite + PASS * 0.013 + 120, 2);
  });
  it("croissent avec le revenu, mais moins vite que lui", () => {
    for (let r = 2000; r < 600000; r += 997) {
      const ecart = cotisationsTNS(r + 997).total - cotisationsTNS(r).total;
      expect(ecart, `à ${r}`).toBeGreaterThanOrEqual(0);
      expect(ecart, `à ${r}`).toBeLessThan(997);
    }
  });
  it("tout en rémunération, l'EURL à l'IS paie les mêmes cotisations qu'à l'IR", () => {
    const ir = calcEurl(80000, 0, 0, 0, 0, 1);
    const is = calcEurlIS(80000, 0, 0, 0, ir.bicNet, 1000, 0, 1);
    expect(is.cotisRemuneration).toBeCloseTo(ir.cotisTNS, 3);
    expect(is.tresorerie).toBeCloseTo(0, 3);
  });
});

describe("taxe PUMa", () => {
  it("6,5 % du capital au-delà de 24 030 €, réduite par les revenus d'activité, nulle à 9 612 €", () => {
    expect(calcPuma(24030, 0)).toBe(0);
    expect(calcPuma(100000, 0)).toBeCloseTo(75970 * 0.065, 6);
    expect(calcPuma(100000, 4806)).toBeCloseTo(75970 * 0.065 / 2, 6);
    expect(calcPuma(100000, 3000, { activite: 1806 })).toBeCloseTo(75970 * 0.065 / 2, 6);
    expect(calcPuma(100000, 9612)).toBe(0);
    expect(calcPuma(100000, 0, { exonere: true })).toBe(0);
    expect(calcPuma(1e6, 0)).toBeCloseTo((8 - 0.5) * 48060 * 0.065, 6);
  });
  const base = { ca: 100000, charges: 0, loyer: 0, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, tauxPS: 0.186, capital: 1000, remunGerant: 0 };
  it("déduite en SASU IS sans salaire, pas avec un salaire suffisant ni d'autres revenus d'activité", () => {
    const s = simuler(base), exonere = simuler({ ...base, exonerePuma: true });
    expect(s.sasuIS_best.taxePuma).toBeCloseTo((79250 - 24030) * 0.065, 6);
    expect(exonere.sasuIS_best.disponible - s.sasuIS_best.disponible).toBeCloseTo(s.sasuIS_best.taxePuma, 6);
    expect(simuler({ ...base, revActivite: 9612 }).sasuIS_best.taxePuma).toBe(0);
    expect(simuler({ ...base, salaireBrut: 13000 }).sasuIS_best.taxePuma).toBe(0);
  });
  it("EURL IS : les dividendes soumis aux cotisations comptent comme activité", () => {
    expect(simuler(base).eurlIS.taxePuma).toBe(0);
    expect(simuler({ ...base, capital: 1e7 }).eurlIS.taxePuma).toBeGreaterThan(0);
  });
  it("SASU IR : déduite à 18,6 %, le bénéfice étant un revenu du patrimoine", () => {
    const s = simuler(base);
    expect(s.sasu.taxePuma).toBeCloseTo((100000 - 24030) * 0.065, 6);
    expect(simuler({ ...base, exonerePuma: true }).sasu.disponible - s.sasu.disponible).toBeCloseTo(s.sasu.taxePuma, 6);
    // Aux autres taux, le bénéfice compte comme un revenu d'activité
    expect(simuler({ ...base, tauxPS: 0.097 }).sasu.taxePuma).toBe(0);
    expect(simuler({ ...base, tauxPS: 0 }).sasu.taxePuma).toBe(0);
  });
  it("gérant d'EURL : au moins 450 heures de SMIC de revenus d'activité", () => {
    const { eurlIS } = simuler({ ...base, capital: 1e7, remunGerant: 0 });
    expect(eurlIS.taxePuma).toBeGreaterThan(0);
    expect(eurlIS.taxePuma).toBeCloseTo(calcPuma(eurlIS.dividendesSousSeuil, 5409), 6);
  });
  it("le détail des deux modes la porte", () => {
    const sim = simuler(base);
    const cols = construireColonnes(sim, { charges: 0, salaireBrut: 0, tauxPS: 0.186 });
    const ligne = lignesDetail(cols, { ca: 100000, charges: 0, autresRev: 0, foyer: sim.foyer, motifs: cols.map(() => null) }).find(l => l.key === "puma");
    expect(ligne.cellules.map(c => c.texte)).toEqual([`− ${fmt(sim.sasu.taxePuma)}`, null, null, `− ${fmt(sim.sasuIS_best.taxePuma)}`, null]);
    const sasuIS = cols.find(c => c.key === "sasuIS");
    const { retraits, net } = detailFreelance(sasuIS, 100000, 0);
    expect(100000 - retraits.reduce((t, l) => t + l.montant, 0)).toBeCloseTo(net, 6);
  });
});

describe("contribution sur les hauts revenus et dividendes", () => {
  const sasu = bareme => (bareme ? calcSasuIS_bareme : calcSasuIS)(500000, 0, 0, 0, 0, 0, 1);
  const dividendes = 500000 - calcIS(500000);
  it("compte les dividendes au PFU", () => {
    expect(sasu(false).ir).toBeCloseTo((dividendes - 250000) * 0.03, 6);
  });
  it("au barème, reprend l'abattement de 40 %", () => {
    const r = sasu(true);
    expect(r.ir - calcIR(r.revenuFiscal, 1)).toBeCloseTo((r.revenuFiscal + dividendes * 0.4 - 250000) * 0.03 - Math.max(0, r.revenuFiscal - 250000) * 0.03, 6);
  });
  it("ne change rien en dessous du seuil", () => {
    expect(calcIR(60000, 1, 100000)).toBe(calcIR(60000, 1));
  });
});

describe("rémunération automatique du gérant (EURL à l'IS)", () => {
  const saisie = { ca: 106000, charges: 7200, loyer: 0, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, tauxPS: 0.186, capital: 1000 };
  const meilleurDe = r => Math.max(calcEurlIS(106000, 7200, 0, 0, r, 1000, 0, 1).disponible, calcEurlIS(106000, 7200, 0, 0, r, 1000, 0, 1, true).disponible);

  it("bat toutes les rémunérations d'un balayage, dont 0", () => {
    const { eurlIS } = simuler(saisie);
    expect(eurlIS.auto).toBe(true);
    for (let r = 0; r <= 68000; r += 500) expect(eurlIS.disponible, `à ${r}`).toBeGreaterThanOrEqual(meilleurDe(r) - 1);
    expect(eurlIS.tresorerie).toBeGreaterThanOrEqual(-0.005);
  });
  it("un montant saisi, même 0, la remplace", () => {
    for (const remunGerant of [0, 24000]) {
      const { eurlIS } = simuler({ ...saisie, remunGerant });
      expect(eurlIS).toMatchObject({ auto: false, salaireNet: remunGerant });
    }
  });
  it("la colonne ne la dit automatique que si elle a été choisie et reste classée", () => {
    const colonne = s => construireColonnes(simuler(s), { charges: 7200, salaireBrut: 0, tauxPS: 0.186 }).find(c => c.key === "eurlIS");
    expect(colonne(saisie).remunerationAuto).toBeGreaterThan(0);
    expect(colonne({ ...saisie, remunGerant: 24000 }).remunerationAuto).toBeUndefined();
    expect(colonne({ ...saisie, ca: 0 }).remunerationAuto).toBeUndefined();
  });
  it("le net visé depuis un salaire ne fait que croître avec le CA", () => {
    let precedent = -Infinity;
    for (let ca = 2000; ca <= 200000; ca += 1700) {
      const net = calcEurlIS_optimal(ca, 0, 0, 0, 1000, 0, 1).disponible;
      expect(net, `CA ${ca}`).toBeGreaterThanOrEqual(precedent - 1);
      precedent = net;
    }
  });
  it("champ vide ou « auto » enregistré : pas de montant saisi", () => {
    const store = valeur => ({ getItem: k => (k.endsWith(":remunMois") ? valeur : null), setItem: () => {} });
    expect(chargerParams(store(null)).remunMois).toBeNull();
    expect(chargerParams(store("auto")).remunMois).toBeNull();
    expect(chargerParams(store("0")).remunMois).toBe(0);
    expect(chargerParams(store("2000")).remunMois).toBe(2000);
  });
});

describe("montant mensuel au survol du tableau", () => {
  it("s'ajoute à la décomposition, ou la remplace quand il n'y en a pas", () => {
    expect(infobulle({ detail: null, annuel: 12000 })).toEqual([{ label: "Soit par mois", value: fmt(1000), bold: false }]);
    expect(infobulle({ detail: [{ label: "a", value: "1" }], annuel: -12000 })[1]).toEqual({ label: "Soit par mois", value: `− ${fmt(1000)}`, bold: true });
    expect(infobulle({ detail: null, annuel: null })).toBeNull();
  });
  it("garde le signe du montant affiché", () => {
    // CA trop faible pour les charges : le net d'une société devient négatif
    const saisie = { ca: 2000, charges: 7200, loyer: 0, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, tauxPS: 0.186, capital: 1000 };
    const sim = simuler(saisie);
    const cols = construireColonnes(sim, { charges: 7200, salaireBrut: 0, tauxPS: 0.186 });
    const cellules = lignesDetail(cols, { ...saisie, foyer: sim.foyer, motifs: cols.map(() => null) })
      .flatMap(l => l.cellules ?? []).filter(c => c.annuel);
    expect(cellules.some(c => c.texte.startsWith("-"))).toBe(true);
    for (const c of cellules) expect(infobulle(c).at(-1).value, c.texte).toMatch(/^[-−]/.test(c.texte) ? /^[-−]/ : /^\d/);
  });
});

describe("salaire automatique du président de SASU à l'IS", () => {
  const saisie = { ca: 100000, charges: 0, loyer: 0, cesu: 0, autresRev: 0, parts: 1, situation: "seul", tauxPS: 0.186, convention: "aucune", capital: 1000 };
  const net = salaireBrut => simuler({ ...saisie, salaireBrut }).sasuIS_best.disponible;

  it("sans salaire saisi, retient le meilleur net ; la SASU IR reste sans salaire", () => {
    const sim = simuler({ ...saisie, salaireBrut: null });
    for (let mois = 0; mois <= 6000; mois += 25) expect(sim.sasuIS_best.disponible).toBeGreaterThanOrEqual(net(mois * 12) - 0.01);
    expect(sim.sasuIS_best.salaireBrut).toBeGreaterThan(0);
    expect(sim.sasu.salaireNet).toBe(0);
    const col = construireColonnes(sim, { charges: 0, tauxPS: 0.186 }).find(c => c.key === "sasuIS");
    expect(col.salaireAuto).toBe(sim.sasuIS_best.salaireBrut);
    expect(col.comparable).toBeGreaterThan(sim.eurlIS.disponible);
  });

  it("un montant saisi, 0 compris, est gardé tel quel", () => {
    const sim = simuler({ ...saisie, salaireBrut: 0 });
    expect(sim.sasuIS_best.salaireBrut).toBe(0);
    expect(construireColonnes(sim, { charges: 0, tauxPS: 0.186 }).find(c => c.key === "sasuIS").salaireAuto).toBeUndefined();
  });
});
