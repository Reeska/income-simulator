import { describe, it, expect } from "vitest";
import { dupliquerSimulation, enregistrerSimulation, etatSimulations, lienSimulation, listerSimulations, mettreAJourSimulation, nomPropose, ouvrirSimulation, renommerSimulation, restaurerSimulation, resumeSimulation, supprimerSimulation } from "../src/lib/simulations";
import { adopterPartage, effacerSaisies, estPartagee, lienPartage, marquerPartageEnregistre, partageModifie, reprendreDuLien, reprendrePartage, retenirCourante, toucheSaisie } from "../src/lib/storage";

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
    expect(enregistrerSimulation("simulateur", " À 500 ", base)).toBe("À 500");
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

  it("numérote un nom déjà pris, met à jour à la demande, renomme sans écraser une autre, et supprime", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "A", base);
    enregistrerSimulation("simulateur", "B", base);
    base.setItem("income-simulator:tjm", "700");
    expect(enregistrerSimulation("simulateur", "A", base)).toBe("A (2)");
    expect(listerSimulations("simulateur", base)[0].saisies).toEqual([["tjm", "500"]]);
    supprimerSimulation("simulateur", "A (2)", base);
    expect(mettreAJourSimulation("simulateur", "A", base)).toBe(true);
    expect(noms("simulateur", base)).toEqual(["A", "B"]);
    expect(listerSimulations("simulateur", base)[0].saisies).toEqual([["tjm", "700"]]);
    expect(mettreAJourSimulation("simulateur", "Z", base)).toBe(false);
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
    expect(enregistrerSimulation("simulateur", "A", plein)).toBeNull();
  });

  it("retient la simulation d'où part la saisie, et la voit modifiée quand la saisie change", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "A", base);
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: "A", modifiee: false });
    base.setItem("income-simulator:tjm", "650");
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: "A", modifiee: true, nonEnregistree: true });
    mettreAJourSimulation("simulateur", "A", base);
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: "A", modifiee: false });
    enregistrerSimulation("simulateur", "B", base);
    ouvrirSimulation("simulateur", "A", base);
    expect(etatSimulations("simulateur", base).courante).toBe("A");
    renommerSimulation("simulateur", "A", "A bis", base);
    expect(etatSimulations("simulateur", base).courante).toBe("A bis");
    supprimerSimulation("simulateur", "A bis", base);
    expect(etatSimulations("simulateur", base).courante).toBeNull();
  });

  it("traite deux noms qui ne diffèrent que par la casse comme le même", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "Essai", base);
    expect(enregistrerSimulation("simulateur", "essai", base)).toBe("essai (2)");
    expect(enregistrerSimulation("simulateur", "Essai (2)", base)).toBe("Essai (3)");
    enregistrerSimulation("simulateur", "Autre", base);
    expect(renommerSimulation("simulateur", "Autre", "ESSAI", base)).toBe(false);
    expect(renommerSimulation("simulateur", "Essai", "ESSAI", base)).toBe(true);
  });

  it("numérote sans dépasser la longueur permise", () => {
    const base = memoire(), long = "x".repeat(60);
    enregistrerSimulation("simulateur", long, base);
    const second = enregistrerSimulation("simulateur", long, base);
    expect(second).toBe(`${"x".repeat(56)} (2)`);
  });

  it("annule une suppression à la même place, et duplique juste après l'original", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    ["A", "B", "C"].forEach(n => enregistrerSimulation("simulateur", n, base));
    const retire = supprimerSimulation("simulateur", "B", base);
    expect(retire?.place).toBe(1);
    expect(restaurerSimulation("simulateur", retire.simulation, retire.place, base)).toBe("B");
    expect(noms("simulateur", base)).toEqual(["A", "B", "C"]);
    expect(supprimerSimulation("simulateur", "Z", base)).toBeNull();
    expect(dupliquerSimulation("simulateur", "A", base)).toBe("A (copie)");
    expect(dupliquerSimulation("simulateur", "A", base)).toBe("A (copie) (2)");
    expect(noms("simulateur", base)).toEqual(["A", "A (copie) (2)", "A (copie)", "B", "C"]);
  });

  it("rend une simulation supprimée même si son nom a été repris", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "A", base);
    const retire = supprimerSimulation("simulateur", "A", base);
    base.setItem("income-simulator:tjm", "600");
    enregistrerSimulation("simulateur", "A", base);
    expect(restaurerSimulation("simulateur", retire.simulation, retire.place, base)).toBe("A (2)");
    expect(listerSimulations("simulateur", base).map(s => [s.nom, s.saisies[0][1]])).toEqual([["A (2)", "500"], ["A", "600"]]);
  });

  it("une copie qui reprend le nom d'une simulation supprimée ne devient pas celle d'où part la saisie", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "X", base);
    dupliquerSimulation("simulateur", "X", base);
    ouvrirSimulation("simulateur", "X (copie)", base);
    base.setItem("income-simulator:tjm", "900");
    supprimerSimulation("simulateur", "X (copie)", base);
    dupliquerSimulation("simulateur", "X", base);
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: null, modifiee: false });
  });

  it("propose un nom et un résumé tirés de la saisie", () => {
    expect(nomPropose("simulateur", [], [["jours", "180"], ["tjm", "700"]])).toBe("TJM 700 € · 180 j");
    expect(nomPropose("simulateur", [{ nom: "tjm 700 € · 180 j", saisies: [] }], [["jours", "180"], ["tjm", "700"]])).toBe("TJM 700 € · 180 j (2)");
    expect(nomPropose("simulateur", [{ nom: "X", saisies: [] }], [])).toBe("Simulation 2");
    expect(nomPropose("salaire", [], [["cdiBrut", "45000"]])).toMatch(/^Salaire 45\s000 €$/);
    expect(resumeSimulation("simulateur", [["jours", "218"], ["tjm", "540"]])).toBe("540 € × 218 j");
    expect(resumeSimulation("simulateur", [])).toBe("Valeurs de départ");
  });

  it("donne le lien d'une simulation enregistrée, comme une sauvegarde", () => {
    const base = memoire({ "income-simulator:tjm": "500" });
    enregistrerSimulation("simulateur", "A", base);
    base.setItem("income-simulator:tjm", "900");
    const lien = lienSimulation("simulateur", "A", "https://exemple.test/", base);
    expect(lien).toContain("partage=simulateur");
    expect(lien).toContain("tjm=500");
    expect(lienSimulation("simulateur", "Z", "https://exemple.test/", base)).toBeNull();
  });
});

describe("saisie repartie d'ailleurs", () => {
  it("ne propose plus de mettre à jour après une réinitialisation ou une saisie venue du salaire", () => {
    const base = memoire({ "income-simulator:tjm": "900" });
    enregistrerSimulation("simulateur", "A", base);
    effacerSaisies("simulateur", base);
    retenirCourante("simulateur", null, base); // ce que fait « Réinitialiser »
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: null, modifiee: false });
    ouvrirSimulation("simulateur", "A", base);
    reprendreDuLien("#depuis=salaire&tjm=300", () => true, base);
    expect(etatSimulations("simulateur", base).courante).toBeNull();
  });

  it("ne prend pas les zéros d'un chiffre d'affaires saisi directement pour un TJM", () => {
    const saisies = [["ca", "90000"], ["jours", "0"], ["tjm", "0"]];
    expect(resumeSimulation("simulateur", saisies)).toMatch(/^CA 90\s000 € \/ an$/);
    expect(nomPropose("simulateur", [], saisies)).toBe("Simulation 1");
  });
});

describe("nom repris par d'autres saisies", () => {
  it("garde la simulation en cours quand un lien reçu porte son nom", () => {
    const base = memoire({ "income-simulator:tjm": "400" });
    enregistrerSimulation("simulateur", "A", base);
    expect(enregistrerSimulation("simulateur", "a", base, [["tjm", "800"]])).toBe("a (2)");
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: "A", modifiee: false });
  });

  it("ne propose pas de remettre sa saisie par-dessus un lien reçu sous le nom d'une simulation supprimée", () => {
    const base = memoire({ "income-simulator:tjm": "400" });
    enregistrerSimulation("simulateur", "A", base);
    supprimerSimulation("simulateur", "A", base);
    enregistrerSimulation("simulateur", "A", base, [["tjm", "800"]]);
    expect(etatSimulations("simulateur", base)).toMatchObject({ courante: null, modifiee: false });
  });

  it("de même pour le nom d'une simulation supprimée, repris par un lien ou un renommage", () => {
    const base = memoire({ "income-simulator:tjm": "400" });
    enregistrerSimulation("simulateur", "B", base, [["tjm", "800"]]);
    enregistrerSimulation("simulateur", "A", base);
    supprimerSimulation("simulateur", "A", base);
    renommerSimulation("simulateur", "B", "A", base);
    expect(etatSimulations("simulateur", base).courante).toBeNull();
  });
});

describe("autre onglet", () => {
  it("ne signale que les écritures qui changent la saisie du mode", () => {
    expect(toucheSaisie("simulateur", "income-simulator:tjm")).toBe(true);
    expect(toucheSaisie("simulateur", "income-simulator:cdiBrut")).toBe(false);
    expect(toucheSaisie("salaire", "income-simulator:cdi.loyer")).toBe(true);
    expect(toucheSaisie("salaire", "tedori:simulations:salaire")).toBe(false);
    expect(toucheSaisie("salaire", null)).toBe(true);
  });
});

describe("lien partagé ouvert à part", () => {
  it("garde les retouches faites après l'enregistrement", () => {
    const local = memoire(), session = memoire();
    reprendrePartage("simulateur", "#partage=simulateur&tjm=800", local, session);
    session.setItem("income-simulator:tjm", "820");
    marquerPartageEnregistre("simulateur", local, session);
    expect(partageModifie("simulateur", local, session)).toBe(false);
    session.setItem("income-simulator:tjm", "850");
    expect(partageModifie("simulateur", local, session)).toBe(true);
    adopterPartage("simulateur", local, session);
    expect(local.getItem("income-simulator:tjm")).toBe("850");
  });

  it("sait si le visiteur l'a modifié, et peut le garder à la place de sa saisie", () => {
    const local = memoire({ "income-simulator:tjm": "400" });
    const session = memoire();
    reprendrePartage("simulateur", "#partage=simulateur&tjm=800", local, session);
    expect(estPartagee("simulateur", session)).toBe(true);
    expect(partageModifie("simulateur", local, session)).toBe(false);
    session.setItem("income-simulator:tjm", "820");
    expect(partageModifie("simulateur", local, session)).toBe(true);
    expect(local.getItem("income-simulator:tjm")).toBe("400"); // la saisie du visiteur n'a pas bougé
    adopterPartage("simulateur", local, session);
    expect(estPartagee("simulateur", session)).toBe(false);
    expect(local.getItem("income-simulator:tjm")).toBe("820");
    expect(partageModifie("simulateur", local, session)).toBe(false);
  });
});
