import { describe, it, expect } from "vitest";
import { cotisationsSalarie, netCdi, netCdiPour, avantagesAnnuels, joursTravailles, detailFreelance, tjmEquivalents, caPourNet, REGIMES } from "../src/lib/cdi";
import { calcIR, abattementFrais } from "../src/lib/calculs";
import { chargerParams, ecrire, stockageSalaire, lienSimulateur, reprendreDuLien, SANS_EXEMPLE, effacerSaisies, lienPartage, reprendrePartage, navigateur, quitterPartage, estPartagee } from "../src/lib/storage";
import { PLAFOND_MICRO } from "../src/lib/bareme2027";
import { simuler, netComparable, motifExclusion } from "../src/lib/simulation";

// Relevés le 29/12/2026 sur https://mon-entreprise.urssaf.fr/simulateurs/salaire-brut-net
// (non cadre, mutuelle à 0) : [brut annuel, net annuel avant impôt, net imposable mensuel]
const URSSAF = [
  [30000, 23748, 2050.23],
  [40000, 31664, 2733.63],
  [90000, 71617, 6181.77],
  [250000, 199854, 17250.57],
];

const SAISIE = { charges: 7200, loyer: 700, cesu: 100, salaireBrut: 0, autresRev: 0, parts: 1, situation: "seul", tauxPS: 0.186, convention: "loyer" };

describe("netCdi", () => {
  it.each(URSSAF)("retrouve le simulateur Urssaf pour %i € bruts", (brut, net, imposableMois) => {
    const r = netCdi(brut, { foyer: 1 });
    expect(Math.round(r.netAvantIR)).toBe(net);
    expect(r.netImposable / 12).toBeCloseTo(imposableMois, 1);
  });

  it("retire le supplément d'impôt dû au salaire et ajoute les avantages", () => {
    const r = netCdi(40000, { foyer: 1, autresRev: 20000, avantages: 1200 });
    const imposable = r.netImposable - abattementFrais(r.netImposable);
    expect(r.ir).toBeCloseTo(calcIR(imposable + 20000, 1) - calcIR(20000, 1), 6);
    expect(r.net).toBeCloseTo(r.netAvantIR - r.ir + 1200, 6);
  });

  it("tient compte des revenus étrangers pour le taux", () => {
    const r = netCdiPour(45000, { ...SAISIE, revEtrangers: 40000 });
    expect(r.ir).toBeGreaterThan(netCdiPour(45000, SAISIE).ir);
  });

  it("vaut 0 sans salaire", () => {
    expect(cotisationsSalarie(0).total).toBe(0);
    expect(netCdi(0, { foyer: 1 }).net).toBe(0);
  });
});

describe("tjmEquivalents", () => {
  const netDe = (saisie, ca, key) => {
    const sim = simuler({ ...saisie, ca });
    const r = key === "sasuIS" ? sim.sasuIS_best : sim[key];
    return { r, net: netComparable(key, r.disponible, saisie.charges) };
  };

  it.each([
    ["défaut", SAISIE, 45000],
    ["couple, 2 enfants, salaire président", { ...SAISIE, parts: 3, situation: "couple", salaireBrut: 12000, autresRev: 30000 }, 60000],
    ["revenus étrangers", { ...SAISIE, revEtrangers: 40000 }, 90000],
  ])("redonne le net du CDI à 1 € près (%s)", (_, saisie, brut) => {
    const cible = netCdiPour(brut, saisie).net;
    const { lignes } = tjmEquivalents(saisie, cible, { jours: 200 });
    expect(lignes.map(l => l.key)).toEqual([...REGIMES]);
    for (const l of lignes.filter(l => l.statut === "ok")) {
      const { r, net } = netDe(saisie, l.ca, l.key);
      expect(Math.abs(net - cible)).toBeLessThanOrEqual(1);
      expect(motifExclusion(r)).toBeNull();
      expect(l.tjm).toBeCloseTo(l.ca / 200, 6);
    }
    expect(lignes.filter(l => l.statut === "ok").length).toBeGreaterThan(0);
  });

  it("met en avant le CA le plus bas, sans SASU IR à 0 % tant qu'elle n'est pas choisie", () => {
    const { lignes, meilleur } = tjmEquivalents(SAISIE, 40000, { jours: 200 });
    expect(lignes.map(l => l.key)).toEqual(["sasu", "eurl", "micro", "sasuIS", "eurlIS"]);
    expect(lignes.some(l => l.hypothese)).toBe(false);
    expect(meilleur.ca).toBe(Math.min(...lignes.filter(l => l.ca !== null).map(l => l.ca)));

    const zero = tjmEquivalents({ ...SAISIE, tauxPS: 0 }, 40000, { jours: 200 });
    expect(zero.meilleur).toMatchObject({ key: "sasu", hypothese: true });
    expect(zero.meilleur.ca).toBeLessThan(lignes.find(l => l.key === "sasu").ca);
  });

  it("signale la micro hors plafond", () => {
    const { lignes } = tjmEquivalents(SAISIE, 90000, { jours: 200 });
    expect(lignes.find(l => l.key === "micro")).toMatchObject({ statut: "plafond", ca: null, tjm: null });
    expect(caPourNet(SAISIE, 90000, "micro")).toBeGreaterThan(PLAFOND_MICRO);
  });

  it("signale le CA plancher quand le salaire du président dépasse déjà la cible", () => {
    const saisie = { ...SAISIE, salaireBrut: 60000 };
    const sasu = tjmEquivalents(saisie, 20000, { jours: 200 }).lignes.find(l => l.key === "sasuIS");
    expect(sasu.statut).toBe("plancher");
    expect(sasu.net).toBeGreaterThan(20001);
    expect(simuler({ ...saisie, ca: sasu.ca }).sasuIS_best.tresorerie).toBeGreaterThanOrEqual(-0.005);
  });

  it("signale une cible inatteignable", () => {
    const { lignes, meilleur } = tjmEquivalents(SAISIE, 1e8, { jours: 200 });
    expect(lignes.every(l => l.statut === "inatteignable")).toBe(true);
    expect(meilleur).toBeNull();
  });

  it("applique la prime de risque au CA, plafond micro compris", () => {
    const sans = tjmEquivalents(SAISIE, 45000, { jours: 200 });
    const avec = tjmEquivalents(SAISIE, 45000, { jours: 200, prime: 0.5 });
    const de = (r, key) => r.lignes.find(l => l.key === key);
    expect(de(avec, "sasu").ca).toBeCloseTo(de(sans, "sasu").ca * 1.5, 6);
    expect(de(sans, "micro").statut).toBe("ok");
    expect(de(avec, "micro").statut).toBe("plafond");
  });

  it("ne donne pas de TJM sans nombre de jours", () => {
    const { meilleur } = tjmEquivalents(SAISIE, 40000, { jours: 0 });
    expect(meilleur.tjm).toBeNull();
    expect(meilleur.ca).toBeGreaterThan(0);
  });
});

describe("page Équivalent CDI", () => {
  const vide = { getItem: () => null, setItem: () => {} };
  it("ne préremplit que les jours facturés et la mutuelle du freelance", () => {
    expect(chargerParams(vide, SANS_EXEMPLE)).toMatchObject({ tjm: 0, jours: 227, chargesMois: 0, loyer: 0, cesu: 0, frais: 0, salaireMois: null, cdiBrut: 0 });
    expect(chargerParams(vide)).toMatchObject({ tjm: 530, jours: 200, chargesMois: 600, loyer: 700, cesu: 100 });
    expect(chargerParams(undefined, SANS_EXEMPLE).cdiMutuelle).toBe(80);
    expect(chargerParams({ getItem: k => (k.endsWith("cdiMutuelle") ? "0" : null) }, SANS_EXEMPLE).cdiMutuelle).toBe(0);
  });

  it("reprend les montants saisis", () => {
    const saisi = { getItem: k => (k === "income-simulator:loyer" ? "450" : null), setItem: () => {} };
    expect(chargerParams(saisi, SANS_EXEMPLE).loyer).toBe(450);
  });
});

describe("avantagesAnnuels", () => {
  it("ne compte que la part employeur des titres-restaurant, et la mutuelle sur 12 mois", () => {
    expect(avantagesAnnuels({ titreValeur: 10, titrePart: 0.5, mutuelleMois: 100, interessement: 1500, autres: 200 })).toBe(990 + 1200 + 1700);
    expect(avantagesAnnuels({ titreValeur: 10, titrePart: 0.6 })).toBe(1188);
    expect(avantagesAnnuels({})).toBe(0);
  });
});

describe("détail du calcul", () => {
  it("décompose les cotisations salariales sans reste", () => {
    for (const brut of [30000, 60000, 250000]) {
      const c = cotisationsSalarie(brut);
      expect(c.lignes.reduce((s, l) => s + l.montant, 0)).toBeCloseTo(c.total, 6);
    }
  });

  it.each([
    ["sans options", SAISIE],
    ["salaire président et autres revenus", { ...SAISIE, salaireBrut: 24000, autresRev: 30000 }],
  ])("va du CA au net sans reste dans chaque statut (%s)", (_, saisie) => {
    const { lignes } = tjmEquivalents(saisie, 40000, { jours: 200 });
    for (const l of lignes.filter(l => l.colonne)) {
      const d = detailFreelance(l.colonne, l.ca, saisie.charges);
      expect(d.ca - d.retraits.reduce((s, r) => s + r.montant, 0)).toBeCloseTo(d.net, -0.5);
    }
  });
});

describe("joursTravailles", () => {
  it("retire les RTT et les congés supplémentaires", () => {
    expect(joursTravailles()).toBe(227);
    expect(joursTravailles({ rtt: 9 })).toBe(218);
    expect(joursTravailles({ rtt: 9, congesSup: 2 })).toBe(216);
    expect(joursTravailles({ rtt: 400 })).toBe(0);
  });
});

describe("ancien total « Avantages »", () => {
  it("n'est pas repris, pour ne pas compter la mutuelle deux fois", () => {
    const ancien = { getItem: k => (k === "income-simulator:cdiAvantages" ? "2500" : null) };
    expect(chargerParams(ancien, SANS_EXEMPLE).cdiAutresAvantages).toBe(0);
  });
});

describe("réglages de la page salaire", () => {
  it("sont séparés de ceux du simulateur", () => {
    const donnees = new Map();
    const base = { getItem: k => donnees.get(k) ?? null, setItem: (k, v) => donnees.set(k, v) };
    const salaire = stockageSalaire(base);

    ecrire("tjm", 540, base);
    ecrire("chargesMois", 300, base);
    expect(chargerParams(salaire, SANS_EXEMPLE)).toMatchObject({ tjm: 0, chargesMois: 0 });

    ecrire("tjm", 400, salaire);
    ecrire("cdiBrut", 45000, salaire);
    expect(chargerParams(base).tjm).toBe(540);
    expect(chargerParams(salaire, SANS_EXEMPLE)).toMatchObject({ tjm: 400, cdiBrut: 45000 });
    expect(donnees.get("income-simulator:cdiBrut")).toBe("45000"); // clé déjà en ligne, conservée
  });
});

describe("lien vers le simulateur", () => {
  const memoire = () => {
    const donnees = new Map();
    return { getItem: k => donnees.get(k) ?? null, setItem: (k, v) => donnees.set(k, v) };
  };

  it("reprend la saisie, zéros compris, à la place des valeurs d'exemple", () => {
    const base = memoire();
    const saisie = chargerParams(stockageSalaire(base), SANS_EXEMPLE);
    const lien = lienSimulateur(saisie, 287, 218);
    expect(chargerParams(base).tjm).toBe(530); // rien n'est écrit avant l'ouverture du lien
    expect(reprendreDuLien(lien.slice(lien.indexOf("#")), () => { throw new Error("aucune confirmation attendue"); }, base)).toBe(true);
    expect(chargerParams(base)).toMatchObject({ tjm: 287, jours: 218, ca: 287 * 218, chargesMois: 0, loyer: 0, cesu: 0 });
  });

  it("ignore un autre fragment d'adresse", () => {
    const base = memoire();
    expect(reprendreDuLien("#h-detail", () => true, base)).toBe(false);
    expect(reprendreDuLien("#tjm=1", () => true, base)).toBe(false);
    expect(chargerParams(base).tjm).toBe(530);
  });
});

describe("lien vers le simulateur quand des saisies existent", () => {
  const memoire = entrees => {
    const d = new Map(entrees);
    return { d, getItem: k => d.get(k) ?? null, setItem: (k, v) => d.set(k, v) };
  };
  const lien = "#depuis=salaire&tjm=287&salMois=0";

  it("ne remplace une saisie différente qu'avec l'accord du visiteur", () => {
    for (const entree of [["income-simulator:tjm", "600"], ["income-simulator:sal", "24000"]]) {
      const base = memoire([entree]);
      expect(reprendreDuLien(lien, () => false, base)).toBe(true);
      expect(Object.fromEntries(base.d)).toEqual(Object.fromEntries([entree]));
      reprendreDuLien(lien, () => true, base);
      expect(base.d.get("income-simulator:tjm")).toBe("287");
    }
  });

  it("ne demande rien quand le lien ne change aucune saisie", () => {
    const base = memoire([["income-simulator:tjm", "287"], ["income-simulator:frais", "50"]]);
    let demandes = 0;
    reprendreDuLien(lien, () => { demandes++; return true; }, base);
    expect(demandes).toBe(0);
  });
});

describe("réinitialisation des saisies", () => {
  const stockage = () => {
    const d = new Map([["income-simulator:tjm", "600"], ["income-simulator:sal", "1000"], ["income-simulator:cdiBrut", "45000"], ["income-simulator:cdi.loyer", "500"], ["tedori-theme", "sombre"]]);
    return { d, get length() { return d.size; }, key: i => [...d.keys()][i] ?? null, removeItem: k => d.delete(k) };
  };

  it("n'efface que le mode demandé et garde le thème", () => {
    const simulateur = stockage();
    effacerSaisies("simulateur", simulateur);
    expect([...simulateur.d.keys()]).toEqual(["income-simulator:cdiBrut", "income-simulator:cdi.loyer", "tedori-theme"]);

    const salaire = stockage();
    effacerSaisies("salaire", salaire);
    expect([...salaire.d.keys()]).toEqual(["income-simulator:tjm", "income-simulator:sal", "tedori-theme"]);
  });
});

describe("partage d'une simulation", () => {
  const stockage = (entrees = []) => {
    const d = new Map(entrees);
    return { d, get length() { return d.size; }, key: i => [...d.keys()][i] ?? null, getItem: k => d.get(k) ?? null, setItem: (k, v) => d.set(k, v), removeItem: k => d.delete(k) };
  };
  const auteur = () => stockage([["income-simulator:cdiBrut", "45000"], ["income-simulator:cdi.loyer", "500"], ["income-simulator:tjm", "600"]]);
  const fragment = mode => new URL(lienPartage(mode, "https://exemple.test/page", auteur())).hash;

  const restitue = onglet => Object.fromEntries([...onglet.d].filter(([k]) => k.startsWith("income-simulator:")));

  it("ne porte que les saisies du mode et les restitue à l'identique", () => {
    expect(fragment("simulateur")).toBe("#partage=simulateur&tjm=600");
    const visiteur = stockage(), onglet = stockage();
    expect(reprendrePartage("salaire", fragment("salaire"), visiteur, onglet)).toBe(true);
    expect(restitue(onglet)).toEqual({ "income-simulator:cdiBrut": "45000", "income-simulator:cdi.loyer": "500" });
  });

  it("ouvre le lien à part, sans toucher à la saisie du visiteur, qui revient quand il quitte", () => {
    const saisie = [["income-simulator:tjm", "400"], ["income-simulator:loyer", "900"], ["income-simulator:cdiBrut", "30000"]];
    const visiteur = stockage(saisie), onglet = stockage();
    const page = navigateur(visiteur, onglet);
    reprendrePartage("simulateur", fragment("simulateur"), visiteur, onglet);
    expect(estPartagee("simulateur", onglet)).toBe(true);
    expect(page.getItem("income-simulator:tjm")).toBe("600");
    expect(page.getItem("income-simulator:loyer")).toBeNull();
    expect(page.getItem("income-simulator:cdiBrut")).toBe("30000"); // l'autre mode reste celui du visiteur
    page.setItem("income-simulator:tjm", "650"); // une retouche reste dans l'onglet
    expect(lienPartage("simulateur", "https://exemple.test/", page)).toContain("tjm=650");
    expect(Object.fromEntries(visiteur.d)).toEqual(Object.fromEntries(saisie));

    quitterPartage("simulateur", onglet);
    expect(page.getItem("income-simulator:tjm")).toBe("400");
    expect(onglet.d.size).toBe(0);
  });

  it("ignore les autres fragments et les clés inconnues", () => {
    const visiteur = stockage(), onglet = stockage();
    expect(reprendrePartage("salaire", fragment("simulateur"), visiteur, onglet)).toBe(false);
    reprendrePartage("simulateur", "#partage=simulateur&autre=1&cdiBrut=2&constructor=3", visiteur, onglet);
    expect(restitue(onglet)).toEqual({});
    expect(visiteur.d.size).toBe(0);
  });
});
