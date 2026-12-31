// Page d'accueil, navigation et thème
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { exempleTjm, exempleSalaire, EXEMPLE_TJM, EXEMPLE_SALAIRE } from "../src/lib/exemples";
import { PAGES, redirectionAncienLien } from "../src/lib/navigation";
import { themeInitial, themeSuivant, appliquerTheme, CLE_THEME, COULEURS_NAVIGATEUR } from "../src/lib/theme";
import { lienSimulateur, chargerParams, SANS_EXEMPLE } from "../src/lib/storage";
import { outilSimuler, outilTjmEquivalent, schemaSimuler, schemaTjmEquivalent } from "../mcp/simulateur";

describe("exemples de l'accueil", () => {
  it("donnent le même meilleur choix que le serveur MCP depuis un TJM", () => {
    const ex = exempleTjm();
    const mcp = outilSimuler(schemaSimuler.parse({
      chiffreAffairesAnnuel: EXEMPLE_TJM.tjm * EXEMPLE_TJM.jours, chargesMensuelles: EXEMPLE_TJM.chargesMois,
    }));
    expect(ex.meilleur).not.toBeNull();
    expect(mcp.meilleur!.nom.startsWith(ex.meilleur!.nom)).toBe(true);
    expect(ex.meilleur!.netAnnuel).toBe(mcp.meilleur!.netAnnuel);
    expect(ex.meilleur!.netMensuel).toBe(mcp.meilleur!.netMensuel);
    const ecartsMcp = mcp.statuts.filter(s => s.rang !== null && s.rang > 1).map(s => -s.ecartAvecMeilleur!);
    expect(ex.meilleur!.ecart).toBe(Math.min(...ecartsMcp));
  });

  it("classent les statuts du meilleur au moins bon, exclus en dernier et sans hypothèse", () => {
    const { statuts, meilleur } = exempleTjm();
    expect(statuts.some(s => s.key === "sasuPS0")).toBe(false);
    expect(statuts[0]!.nom).toBe(meilleur!.nom);
    const nets = statuts.map(s => s.net);
    const classes = nets.filter(n => n !== null) as number[];
    expect(classes).toEqual([...classes].sort((a, b) => b - a));
    expect(nets.slice(classes.length).every(n => n === null)).toBe(true);
    expect(Math.abs(meilleur!.ecart! - (meilleur!.netAnnuel - classes[1]!))).toBeLessThanOrEqual(1);
  });

  it("signale la micro comme exclue au-delà du plafond", () => {
    const micro = exempleTjm().statuts.find(s => s.key === "micro")!;
    expect(micro).toMatchObject({ exclu: "plafond", net: null });
  });

  it("donnent le même TJM que le serveur MCP depuis un salaire", () => {
    const ex = exempleSalaire();
    const mcp = outilTjmEquivalent(schemaTjmEquivalent.parse({
      salaireBrutAnnuelCDI: EXEMPLE_SALAIRE.brut, chargesMensuelles: EXEMPLE_SALAIRE.chargesMois, joursFactures: EXEMPLE_SALAIRE.jours,
    }));
    expect(ex.meilleur!.tjm).toBe(mcp.meilleur!.tjm);
    expect(mcp.meilleur!.nom.startsWith(ex.meilleur!.nom)).toBe(true);
  });
});

describe("navigation", () => {
  it("relie les trois modes, le simulateur hors de la racine", () => {
    expect(PAGES.map(p => p.href)).toEqual(["depuis-tjm.html", "depuis-salaire.html", "assistant.html"]);
  });

  it("envoie vers le simulateur le lien de la page salaire", () => {
    const lien = lienSimulateur(chargerParams(undefined, SANS_EXEMPLE), 300, 200);
    expect(lien.startsWith("depuis-tjm.html#depuis=salaire&")).toBe(true);
  });

  it("redirige vers le simulateur un ancien lien arrivé à la racine", () => {
    expect(redirectionAncienLien("#depuis=salaire&tjm=300")).toBe("depuis-tjm.html#depuis=salaire&tjm=300");
    expect(redirectionAncienLien("")).toBeNull();
    expect(redirectionAncienLien("#h-modes")).toBeNull();
  });
});

describe("thème", () => {
  it("suit le système tant que rien n'est choisi", () => {
    expect(themeInitial(null, true)).toBe("sombre");
    expect(themeInitial(null, false)).toBe("clair");
    expect(themeInitial("inconnu", true)).toBe("sombre");
  });

  it("garde le choix enregistré, quel que soit le système", () => {
    expect(themeInitial("clair", true)).toBe("clair");
    expect(themeInitial("sombre", false)).toBe("sombre");
  });

  it("alterne et mémorise le choix", () => {
    expect(themeSuivant("clair")).toBe("sombre");
    expect(themeSuivant("sombre")).toBe("clair");
    const doc = { documentElement: { dataset: {} as Record<string, string> } } as unknown as Document;
    const enregistre = new Map<string, string>();
    appliquerTheme("sombre", doc, { setItem: (k, v) => enregistre.set(k, v) });
    expect(doc.documentElement.dataset.theme).toBe("sombre");
    expect(enregistre.get(CLE_THEME)).toBe("sombre");
  });

  it("accorde la couleur du navigateur au thème choisi", () => {
    let couleur = "";
    const doc = {
      documentElement: { dataset: {} },
      querySelector: () => ({ setAttribute: (_: string, v: string) => { couleur = v; } }),
    } as unknown as Document;
    appliquerTheme("sombre", doc, { setItem: () => {} });
    expect(couleur).toBe(COULEURS_NAVIGATEUR.sombre);
    appliquerTheme("clair", doc, { setItem: () => {} });
    expect(couleur).toBe(COULEURS_NAVIGATEUR.clair);
  });
});

describe("polices", () => {
  const lire = (p: string) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), "utf-8");

  it.each(["index.html", "depuis-tjm.html", "assistant.html", "depuis-salaire.html"])("sont hébergées et préchargées sur %s", page => {
    const html = lire(page);
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)/);
    const fichiers = [...html.matchAll(/rel="preload" href="\/([^"]+\.woff2)"/g)].map(m => m[1]!);
    expect(fichiers).toHaveLength(2);
    for (const f of fichiers) expect(existsSync(fileURLToPath(new URL(`../${f}`, import.meta.url)))).toBe(true);
  });
});

describe("anciennes adresses", () => {
  const regles = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8").split("\n").filter(l => l.startsWith("/"));

  it.each([["/simulateur", "/depuis-tjm"], ["/equivalent-cdi", "/depuis-salaire"]])("redirigent %s vers %s, avec ou sans .html", (avant, apres) => {
    expect(regles).toContain(`${avant} ${apres} 301`);
    expect(regles).toContain(`${avant}.html ${apres} 301`);
  });
});
