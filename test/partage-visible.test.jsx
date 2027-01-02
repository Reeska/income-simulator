// Le lien partagé se voit : bandeau violet au texte court sur mobile, étiquette « Simulation reçue » à côté du résultat
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EtiquettePartage } from "../src/components/ui.jsx";
import { BandeauPartage } from "../src/components/Simulations.jsx";

function memoire(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
const avant = { session: globalThis.sessionStorage, local: globalThis.localStorage };
afterEach(() => { globalThis.sessionStorage = avant.session; globalThis.localStorage = avant.local; });
const partage = mode => { globalThis.sessionStorage = memoire({ [`tedori:partage:${mode}`]: "oui" }); globalThis.localStorage = memoire(); };

describe("lien partagé visible", () => {
  it("n'affiche l'étiquette que sur un lien partagé, et pour la page concernée", () => {
    globalThis.sessionStorage = memoire();
    expect(renderToStaticMarkup(<EtiquettePartage mode="simulateur" />)).toBe("");
    partage("simulateur");
    expect(renderToStaticMarkup(<EtiquettePartage mode="simulateur" />)).toContain("Simulation reçue");
    expect(renderToStaticMarkup(<EtiquettePartage mode="salaire" />)).toBe("");
  });

  it("accepte un libellé court, pour la barre étroite du mobile", () => {
    partage("simulateur");
    const html = renderToStaticMarkup(<EtiquettePartage mode="simulateur" texte="Reçue" />);
    expect(html).toContain("Reçue");
    expect(html).not.toContain("Simulation reçue");
  });

  it("met le titre sur sa ligne et garde la fin du texte pour l'ordinateur", () => {
    partage("simulateur");
    const html = renderToStaticMarkup(<BandeauPartage mode="simulateur" />);
    expect(html).toContain('<p class="bandeau-partage-titre">Simulation reçue par lien</p>');
    expect(html).toContain("Votre saisie est mise de côté, intacte.<span class=\"bandeau-partage-suite\">");
    expect(html).toMatch(/Enregistrer<span class="bandeau-partage-suite"> dans mes simulations<\/span>/);
  });

  it("réserve le violet aux liens partagés, en clair comme en sombre", () => {
    const css = readFileSync(fileURLToPath(new URL("../src/App.css", import.meta.url)), "utf-8");
    expect(css.match(/--partage:/g)).toHaveLength(2);
    const usages = [...css.matchAll(/^([^{}\n]+)\{[^}]*var\(--partage\)/gm)].map(m => m[1].trim());
    expect(usages.every(sel => /bandeau-partage|etiquette-partage/.test(sel))).toBe(true);
  });
});
