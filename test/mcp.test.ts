// Le serveur est lancé comme le ferait Claude, puis interrogé par un vrai client MCP.
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { simuler } from "../src/lib/simulation";
import { chargerParams, navigateur, reprendrePartage } from "../src/lib/storage";

const chemin = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const client = new Client({ name: "test", version: "1.0.0" });

beforeAll(async () => {
  await client.connect(new StdioClientTransport({ command: chemin("../node_modules/.bin/tsx"), args: [chemin("../mcp/stdio.ts")] }));
}, 30_000);
afterAll(() => client.close());

const appeler = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  const texte = (r.content as { text: string }[])[0]!.text;
  return { erreur: !!r.isError, texte, json: () => JSON.parse(texte) };
};

describe("serveur MCP", () => {
  it("expose les quatre outils", async () => {
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(["balayer", "hypotheses", "simuler", "tjm_equivalent"]);
  });

  it("renvoie les mêmes nets que la bibliothèque, avec les montants mensuels convertis", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 106000, chargesMensuelles: 600, loyerMensuel: 700, cesuMensuel: 100, depassementPonctuel: true })).json();
    const attendu = simuler({ ca: 106000, charges: 7200, loyer: 700, cesu: 100, salaireBrut: null, autresRev: 0, parts: 1, situation: "seul", tauxPS: 0.186, convention: "loyer" });
    const net = (id: string) => r.statuts.find((s: { id: string }) => s.id === id).netAnnuel;
    expect(net("sasu")).toBe(Math.round(attendu.sasu.disponible));
    expect(net("eurl")).toBe(Math.round(attendu.eurl.disponible));
    expect(net("sasuIS")).toBe(Math.round(attendu.sasuIS_best.disponible));
    expect(net("micro")).toBe(Math.round(attendu.micro.disponible - 7200));
  });

  // Ouvre le lien comme le fait le site, dans un navigateur vierge
  const ouvrir = (lien: string) => {
    const m = new Map<string, string>();
    const store = {
      get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k),
    };
    const onglet = new Map<string, string>();
    const temporaire = {
      get length() { return onglet.size; }, key: (i: number) => [...onglet.keys()][i] ?? null,
      getItem: (k: string) => onglet.get(k) ?? null, setItem: (k: string, v: string) => void onglet.set(k, v), removeItem: (k: string) => void onglet.delete(k),
    };
    expect(reprendrePartage("simulateur", new URL(lien).hash, store, temporaire)).toBe(true);
    return chargerParams(navigateur(store, temporaire));
  };

  it("donne un lien que le site rouvre avec la même saisie", async () => {
    const r = (await appeler("simuler", {
      chiffreAffairesAnnuel: 80000.5, chargesMensuelles: 250.75, salaireBrutMensuel: 1500, fraisOccupationMensuels: 120, cesuMensuel: 50,
      autresRevenusAnnuels: 20000, revenusEtrangersAnnuels: 3000, situation: "couple", enfants: 2, enfantsAlternes: 1, parts: 4,
      tauxPrelevementsSociaux: 0.097, depassementPonctuel: true,
    })).json();
    expect(r.lienPartage).toMatch(/^https:\/\/tedori\.reeska\.dev\/depuis-tjm#partage=simulateur&/);
    expect(ouvrir(r.lienPartage)).toMatchObject({
      tjm: 0, jours: 0, ca: 80000.5, chargesMois: 250.75, salaireMois: 1500, loyer: 0, frais: 120, cesu: 50, autresRev: 20000, revEtrangers: 3000,
      situation: "couple", enfants: 2, alternes: 1, parts: 4, convention: "gratuite", tauxPS: 0.097, depassementPonctuel: true,
    });
  });

  it("transmet la rémunération du gérant et le capital de l'EURL à l'IS, jusqu'au lien", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 106000, remunerationGerantMensuelle: 4000, capitalEtCompteCourant: 5000 })).json();
    const attendu = simuler({ ca: 106000, charges: 0, loyer: 0, cesu: 0, salaireBrut: 0, autresRev: 0, parts: 1, situation: "seul", tauxPS: 0.186, convention: "aucune", remunGerant: 48000, capital: 5000 });
    const eurlIS = r.statuts.find((s: { id: string }) => s.id === "eurlIS");
    expect(eurlIS.netAnnuel).toBe(Math.round(attendu.eurlIS.disponible));
    expect(eurlIS.detail.salaireNet).toBe(48000);
    expect(ouvrir(r.lienPartage)).toMatchObject({ remunMois: 4000, capital: 5000 });
  });

  it("choisit la rémunération du gérant quand elle est omise, et le dit", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 106000 })).json();
    const eurlIS = r.statuts.find((s: { id: string }) => s.id === "eurlIS");
    expect(eurlIS.detail.remunerationAutomatique).toBe(true);
    expect(eurlIS.detail.salaireNet).toBeGreaterThan(0);
    expect(r.alertes.join(" ")).toContain("choisie automatiquement");
    expect(ouvrir(r.lienPartage).remunMois).toBeNull();
    const zero = (await appeler("simuler", { chiffreAffairesAnnuel: 106000, remunerationGerantMensuelle: 0 })).json();
    expect(zero.alertes.join(" ")).not.toContain("choisie automatiquement");
    expect(ouvrir(zero.lienPartage).remunMois).toBe(0);
  });

  it("n'y laisse aucune valeur d'exemple du site quand seul le CA est donné", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 50000 })).json();
    expect(ouvrir(r.lienPartage)).toMatchObject({
      tjm: 0, jours: 0, ca: 50000, chargesMois: 0, loyer: 0, cesu: 0, frais: 0, parts: 1, convention: "aucune", tauxPS: 0.186, depassementPonctuel: false,
    });
  });

  it("reporte le TJM et les jours dans le lien, avec le même résultat qu'avec le CA", async () => {
    const r = (await appeler("simuler", { tjm: 600, joursFactures: 200 })).json();
    const parCa = (await appeler("simuler", { chiffreAffairesAnnuel: 120000 })).json();
    expect(r.statuts).toEqual(parCa.statuts);
    expect(r.saisieRetenue).toMatchObject({ tjm: 600, joursFactures: 200, chiffreAffairesAnnuel: 120000 });
    expect(ouvrir(r.lienPartage)).toMatchObject({ tjm: 600, jours: 200, ca: 120000 });
  });

  it("refuse un CA absent, un TJM sans les jours ou un CA qui les contredit", async () => {
    for (const saisie of [{}, { tjm: 600 }, { joursFactures: 200 }, { tjm: 600, joursFactures: 200, chiffreAffairesAnnuel: 90000 }]) {
      expect((await appeler("simuler", saisie)).erreur, JSON.stringify(saisie)).toBe(true);
    }
  });

  it("donne les mêmes totaux que le site quand il y a d'autres revenus, sauf en couple", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 70000, autresRevenusAnnuels: 30000 })).json();
    expect(r.impotSurAutresRevenus).toBeGreaterThan(0);
    for (const s of r.statuts.filter((s: { exclu: string | null }) => !s.exclu)) {
      expect(Math.abs(s.netTousRevenusAnnuel - (s.netAnnuel + 30000 - r.impotSurAutresRevenus)), s.id).toBeLessThanOrEqual(1);
    }
    const couple = (await appeler("simuler", { chiffreAffairesAnnuel: 70000, autresRevenusAnnuels: 30000, situation: "couple" })).json();
    expect(couple.statuts.every((s: object) => !("netTousRevenusAnnuel" in s))).toBe(true);
  });

  it("ne calcule la SASU IR à 0 % que sur demande, et la classe alors avec une alerte", async () => {
    const defaut = (await appeler("simuler", { chiffreAffairesAnnuel: 106000 })).json();
    expect(defaut.statuts.map((s: { id: string }) => s.id)).toEqual(["sasu", "eurl", "micro", "sasuIS", "eurlIS"]);
    expect(defaut.statuts.some((s: { hypothese: boolean }) => s.hypothese)).toBe(false);
    expect(defaut.statuts.find((s: { id: string }) => s.id === "micro")).toMatchObject({ rang: null, exclu: "plafond" });

    const zero = (await appeler("simuler", { chiffreAffairesAnnuel: 106000, tauxPrelevementsSociaux: 0 })).json();
    expect(zero.statuts.find((s: { id: string }) => s.id === "sasu")).toMatchObject({ rang: 1, hypothese: true });
    expect(zero.meilleur.nom).toBe("SASU IR PS 0 %");
    expect(zero.alertes.some((a: string) => a.includes("contestée") && a.includes("ni le loyer"))).toBe(true);
    expect(zero.lienPartage).toContain("tauxPS=0&");
  });

  it("donne le TJM équivalent à un CDI, qui redonne le net visé", async () => {
    const r = (await appeler("tjm_equivalent", { salaireBrutAnnuelCDI: 45000, chargesMensuelles: 600, joursFactures: 210 })).json();
    expect(r.cdi.netAEgaler).toBeGreaterThan(30000);
    expect(r.meilleur.hypothese).toBe(false);
    expect(r.meilleur.tjm).toBe(Math.min(...r.statuts.filter((s: { hypothese: boolean; tjm: number | null }) => !s.hypothese && s.tjm !== null).map((s: { tjm: number }) => s.tjm)));
    const verif = (await appeler("simuler", { chiffreAffairesAnnuel: r.meilleur.chiffreAffairesAnnuel, chargesMensuelles: 600 })).json();
    const net = verif.statuts.find((s: { id: string }) => s.id === r.meilleur.id).netAnnuel;
    expect(Math.abs(net - r.cdi.netAEgaler)).toBeLessThanOrEqual(2); // CA et nets arrondis à l'euro
  });

  it("tjm_equivalent déduit les jours et les avantages du poste actuel", async () => {
    const r = (await appeler("tjm_equivalent", { salaireBrutAnnuelCDI: 45000, joursRTT: 9, titreRestaurantValeur: 10, interessementAnnuel: 500 })).json();
    expect(r.saisieRetenue).toMatchObject({ joursFactures: 218, mutuelleFreelanceMensuelle: 80 });
    expect(r.cdi.avantagesEtMutuelle).toBe(990 + 500 + 960);
    const saisi = (await appeler("tjm_equivalent", { salaireBrutAnnuelCDI: 45000, joursFactures: 200, mutuelleFreelanceMensuelle: 0 })).json();
    expect(saisi.saisieRetenue).toMatchObject({ joursFactures: 200, mutuelleFreelanceMensuelle: 0 });
    expect(saisi.cdi.avantagesEtMutuelle).toBe(0);
  });

  it("signale le plafond CESU dans le TJM équivalent", async () => {
    const r = (await appeler("tjm_equivalent", { salaireBrutAnnuelCDI: 45000, cesuMensuel: 1000 })).json();
    expect(r.alertes.some((x: string) => x.startsWith("CESU au-delà du plafond"))).toBe(true);
  });

  it("déduit les parts du foyer", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 60000, situation: "couple", enfants: 2 })).json();
    expect(r.saisieRetenue.parts).toBe(3);
  });

  it("donne à chaque point balayé la rémunération choisie automatiquement, sauf quand elle est saisie", async () => {
    const auto = (await appeler("balayer", { parametre: "chiffreAffairesAnnuel", de: 0, a: 100000, points: 3 })).json();
    expect(auto.points[0]).not.toHaveProperty("remunerationGerantAutomatiqueAnnuelle"); // CA nul : rien à rémunérer
    const seul = (await appeler("simuler", { chiffreAffairesAnnuel: 100000 })).json();
    expect(auto.points[2].remunerationGerantAutomatiqueAnnuelle).toBe(seul.statuts.find((s: { id: string }) => s.id === "eurlIS").detail.salaireNet);
    const saisie = (await appeler("balayer", { chiffreAffairesAnnuel: 100000, parametre: "remunerationGerantMensuelle", de: 0, a: 4000, points: 3 })).json();
    expect(saisie.points.some((p: object) => "remunerationGerantAutomatiqueAnnuelle" in p)).toBe(false);
  });

  it("balaie un paramètre et signale les changements de meilleur statut", async () => {
    const r = (await appeler("balayer", { parametre: "chiffreAffairesAnnuel", de: 20000, a: 200000, points: 19 })).json();
    expect(r.points).toHaveLength(19);
    expect(r.points.at(-1).netsAnnuels.micro).toBeNull();
    expect(r.changementsDeMeilleur.length).toBeGreaterThan(0);
    expect(r.optimum).toBeNull();
    expect(r.optimumParStatut).toBeNull();
  });

  it("donne l'optimum d'un salaire, global et pour chaque statut", async () => {
    const r = (await appeler("balayer", { chiffreAffairesAnnuel: 106000, parametre: "salaireBrutMensuel", de: 0, a: 8000, points: 9 })).json();
    expect(r.optimum).toMatchObject({ valeur: 0, id: "eurlIS" });
    // un salaire de 1 000 € brut par mois efface presque toute la taxe PUMa
    expect(r.optimumParStatut.sasuIS.valeur).toBe(1000);
    expect(r.optimumParStatut.micro).toBeNull();
  });

  it("transmet les saisies de la taxe PUMa, jusqu'au lien, et signale la taxe", async () => {
    const sasuIS = (r: { statuts: { id: string; detail: { taxePuma: number } }[] }) => r.statuts.find(s => s.id === "sasuIS")!.detail.taxePuma;
    const sans = (await appeler("simuler", { chiffreAffairesAnnuel: 100000, salaireBrutMensuel: 0 })).json();
    expect(sasuIS(sans)).toBe(3589);
    expect(sans.alertes.filter((x: string) => x.includes("PUMa"))).toHaveLength(2);
    const activite = (await appeler("simuler", { chiffreAffairesAnnuel: 100000, autresRevenusActiviteAnnuels: 12000 })).json();
    expect(sasuIS(activite)).toBe(0);
    expect(activite.alertes.some((x: string) => x.includes("PUMa"))).toBe(false);
    expect(ouvrir(activite.lienPartage)).toMatchObject({ revActivite: 12000, exonerePuma: false });
    const exonere = (await appeler("simuler", { chiffreAffairesAnnuel: 100000, exonerationTaxePuma: true })).json();
    expect(sasuIS(exonere)).toBe(0);
    expect(ouvrir(exonere.lienPartage)).toMatchObject({ revActivite: 0, exonerePuma: true });
    // Un lien d'avant ces champs s'ouvre encore, avec leurs valeurs par défaut
    const ancien = sans.lienPartage.replace(/&(activite|exonerePuma)=[^&]*/g, "");
    expect(ouvrir(ancien)).toMatchObject({ ca: 100000, revActivite: 0, exonerePuma: false });
  });

  it("donne dans un balayage la taxe PUMa de chaque point", async () => {
    const r = (await appeler("balayer", { parametre: "chiffreAffairesAnnuel", salaireBrutMensuel: 0, de: 20000, a: 100000, points: 2 })).json();
    expect(r.points[0]).not.toHaveProperty("taxesPuma");
    expect(r.points[1].taxesPuma).toMatchObject({ sasu: 4938, sasuIS: 3589 });
  });

  it("rappelle dans un balayage les valeurs retenues et les alertes", async () => {
    const r = (await appeler("balayer", { chiffreAffairesAnnuel: 106000, parametre: "cesuMensuel", de: 0, a: 1000, points: 3 })).json();
    expect(r.saisieRetenue).toMatchObject({ parts: 1, conventions: ["aucune"] });
    expect(r.saisieRetenue).not.toHaveProperty("salaireBrutMensuel");
    expect(r.saisieRetenue).not.toHaveProperty("cesuMensuel");
    expect(r.alertes.find((x: { message: string }) => x.message.startsWith("CESU")).valeurs).toEqual([500, 1000]);
  });

  it("choisit le salaire en SASU IS quand il est omis, le dit, et le lien garde l'automatique", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 100000 })).json();
    const detail = r.statuts.find((s: { id: string }) => s.id === "sasuIS").detail;
    expect(detail.salaireAutomatique).toBe(true);
    expect(detail.salaireBrut).toBeGreaterThan(0);
    expect(r.alertes.some((x: string) => x.startsWith("SASU IS : le salaire"))).toBe(true);
    expect(ouvrir(r.lienPartage)).toMatchObject({ salaireMois: null });
    const zero = (await appeler("simuler", { chiffreAffairesAnnuel: 100000, salaireBrutMensuel: 0 })).json();
    expect(zero.alertes.some((x: string) => x.startsWith("SASU IS : le salaire"))).toBe(false);
    expect(ouvrir(zero.lienPartage)).toMatchObject({ salaireMois: 0 });
  });

  it("ne donne pas de net pour un scénario exclu", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 50000, salaireBrutMensuel: 10000 })).json();
    expect(r.statuts.find((s: { id: string }) => s.id === "sasuIS"))
      .toMatchObject({ exclu: "tresorerie", netAnnuel: null, netMensuel: null });
  });

  it.each([
    ["sans salaire", 0, true],
    ["avec un salaire", 2000, false],
  ])("gère l'alerte du taux de 9,7 %% %s", async (_, salaireBrutMensuel, attendu) => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 106000, salaireBrutMensuel, tauxPrelevementsSociaux: 0.097 })).json();
    expect(r.alertes.some((x: string) => x.includes("activité professionnelle"))).toBe(attendu);
  });

  it("précise que l'impôt des autres revenus n'est pas déduit", async () => {
    const parle = (a: string) => a.includes("part due à l'activité");
    const sans = (await appeler("simuler", { chiffreAffairesAnnuel: 90000 })).json();
    expect(sans.alertes.some(parle)).toBe(false);
    const avec = (await appeler("simuler", { chiffreAffairesAnnuel: 90000, autresRevenusAnnuels: 60000 })).json();
    expect(avec.alertes.some(parle)).toBe(true);
    const balayage = (await appeler("balayer", { chiffreAffairesAnnuel: 90000, parametre: "autresRevenusAnnuels", de: 0, a: 60000, points: 3 })).json();
    expect(balayage.alertes.find((x: { message: string }) => parle(x.message)).valeurs).toEqual([30000, 60000]);
  });

  it("explique qu'il n'y a rien à classer sans chiffre d'affaires", async () => {
    const r = (await appeler("simuler", { chiffreAffairesAnnuel: 0 })).json();
    expect(r.alertes).toEqual(["Chiffre d'affaires nul : aucun scénario à classer."]);
  });

  it.each([
    ["un nom de paramètre inconnu", "simuler", { chiffreAffairesAnnuel: 50000, loyer: 700 }],
    ["un CA absent", "simuler", {}],
    ["un montant négatif", "simuler", { chiffreAffairesAnnuel: -1 }],
    ["loyer et frais ensemble", "simuler", { chiffreAffairesAnnuel: 50000, loyerMensuel: 1, fraisOccupationMensuels: 1 }],
    ["plus d'enfants alternés que d'enfants", "simuler", { chiffreAffairesAnnuel: 50000, enfantsAlternes: 1 }],
    ["un salaire à égaler nul", "tjm_equivalent", { salaireBrutAnnuelCDI: 0 }],
    ["un balayage sans CA", "balayer", { parametre: "salaireBrutMensuel", de: 0, a: 1000 }],
    ["un balayage hors des bornes du paramètre", "balayer", { chiffreAffairesAnnuel: 50000, parametre: "loyerMensuel", de: 0, a: 2_000_000 }],
  ])("refuse %s", async (_, outil, args) => {
    expect((await appeler(outil, args)).erreur).toBe(true);
  });
});
