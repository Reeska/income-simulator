// En vue mobile, le total avec les autres revenus se lit après le net du statut qu'il complète
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DetailMobile } from "../src/components/ui.jsx";
import { lignesDetail } from "../src/components/lignes.js";
import { construireColonnes } from "../src/lib/colonnes";
import { simuler } from "../src/lib/simulation";

const rendu = (autresRev, situation) => {
  const saisie = { ca: 80000, charges: 0, loyer: 0, frais: 0, cesu: 0, salaireBrut: 0, autresRev, revEtrangers: 0, parts: 1, situation, tauxPS: 0.186, convention: "aucune" };
  const sim = simuler(saisie);
  const cols = construireColonnes(sim, { charges: 0, salaireBrut: 0, tauxPS: 0.186 });
  const motifs = cols.map(() => null);
  const lignes = lignesDetail(cols, { ...saisie, foyer: sim.foyer, motifs });
  return renderToStaticMarkup(<DetailMobile cols={cols} principal={cols[1]} motifs={motifs} lignes={lignes} />);
};

describe("détail mobile", () => {
  it("place le net tous revenus compris après le net du statut", () => {
    const html = rendu(30000, "seul");
    expect(html.indexOf("Net / an<")).toBeGreaterThan(-1);
    expect(html.indexOf("Avec vos autres revenus")).toBeGreaterThan(html.indexOf("Net / an<"));
    expect(html.indexOf("Net tous revenus compris / an")).toBeGreaterThan(html.indexOf("Avec vos autres revenus"));
  });

  it("n'ajoute rien après le net en couple", () => {
    expect(rendu(30000, "couple")).not.toContain("Avec vos autres revenus");
  });
});
