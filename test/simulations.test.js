import { describe, it, expect } from "vitest";
import { enregistrerSimulation, etatSimulations, listerSimulations, ouvrirSimulation, renommerSimulation, supprimerSimulation } from "../src/lib/simulations";
import { effacerSaisies, lienPartage } from "../src/lib/storage";

// localStorage en mémoire
function memoire(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  };
}
const noms = (mode, base) => listerSimulations(mode, base).map(s => s.nom);

describe("simulations enregistrées", () => {
  it("enregistre la saisie en cours, puis la remet à la place d'une autre", () => {
    const base = memoire({ "income-simulator:tjm": "500", "income-simulator:cdiBrut": "45000" });
    expect(enregistrerSimulation("simulateur", " À 500 ", base)).toBe(true);
    base.setItem("income-simulator:tjm", "650");
    base.setItem("income-simulator:loyer", "300");
    expect(ouvrirSimulation("simulateur", "À 500", base)).toBe(true);
    expect(base.getItem("income-simulator:tjm")).toBe("500");
    expect(base.getItem("income-simulator:loyer")).toBeNull();
    expect(base.getItem("income-simulator:cdiBrut")).toBe("45000"); // l'autre page n'est pas touchée
  });

  it("tient une liste par page", () => {
    const base = memoire({ "income-simulator:cdiBrut": "45000", "income-simulator:cdi.parts": "2" });
    enregistrerSimulation("salaire", "Poste actuel", base);
    expect(noms("simulateur", base)).toEqual([]);
    base.setItem("income-simulator:cdiBrut", "60000");
    ouvrirSimulation("salaire", "Poste actuel", base);
    expect(base.getItem("income-simulator:cdiBrut")).toBe("45000");
    expect(base.getItem("income-simulator:cdi.parts")).toBe("2");
  });

  it("remplace un nom déjà pris, renomme sans écraser une autre, et supprime", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "A", base);
    enregistrerSimulation("simulateur", "B", base);
    base.setItem("income-simulator:tjm", "700");
    enregistrerSimulation("simulateur", "A", base);
    expect(noms("simulateur", base)).toEqual(["A", "B"]);
    expect(listerSimulations("simulateur", base)[0].saisies).toEqual([["tjm", "700"]]);
    expect(renommerSimulation("simulateur", "A", "B", base)).toBe(false);
    expect(renommerSimulation("simulateur", "A", "  ", base)).toBe(false);
    expect(renommerSimulation("simulateur", "A", "C", base)).toBe(true);
    supprimerSimulation("simulateur", "B", base);
    expect(noms("simulateur", base)).toEqual(["C"]);
  });

  it("reste hors de la réinitialisation et du lien de partage", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "Secret", base);
    expect(lienPartage("simulateur", "https://exemple.test/", base)).not.toContain("Secret");
    effacerSaisies("simulateur", base);
    expect(noms("simulateur", base)).toEqual(["Secret"]);
  });

  it("repère la simulation affichée, et la saisie qui serait perdue", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "A", base);
    // Une valeur égale à celle par défaut ne change rien à ce qui est affiché
    base.setItem("income-simulator:loyer", "700");
    expect(etatSimulations("simulateur", base)).toMatchObject({ affichees: new Set(["A"]), nonEnregistree: false });
    base.setItem("income-simulator:loyer", "300");
    expect(etatSimulations("simulateur", base)).toMatchObject({ affichees: new Set(), nonEnregistree: true });
    effacerSaisies("simulateur", base);
    expect(etatSimulations("simulateur", base).nonEnregistree).toBe(false);
  });

  it("ignore une liste illisible et signale un stockage qui refuse d'écrire", () => {
    expect(noms("simulateur", memoire({ "tedori:simulations:simulateur": "{oups" }))).toEqual([]);
    expect(noms("simulateur", memoire({ "tedori:simulations:simulateur": '[null,{"nom":1},{"nom":"ok","saisies":[]}]' }))).toEqual(["ok"]);
    const plein = { ...memoire(), setItem: () => { throw new Error("quota"); } };
    expect(enregistrerSimulation("simulateur", "A", plein)).toBe(false);
  });
});
