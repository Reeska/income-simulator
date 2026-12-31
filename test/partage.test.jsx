// Partager dans le bandeau, réinitialiser en bas du formulaire, plus de lien vers l'autre mode
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { envoyerLien } from "../src/lib/partage";
import Entete from "../src/components/Entete.jsx";
import Partager from "../src/components/Partager.jsx";
import Reinitialiser from "../src/components/Reinitialiser.jsx";

const source = chemin => readFileSync(fileURLToPath(new URL(`../src/${chemin}`, import.meta.url)), "utf-8");
const PAGES_MODE = [["App.jsx", "simulateur"], ["components/PageCdi.jsx", "salaire"]];

beforeAll(() => {
  // L'en-tête lit le thème affiché sur <html> : un document minimal suffit au rendu serveur
  globalThis.document ??= { documentElement: { dataset: {} } };
});

describe("bandeau des pages de mode", () => {
  it("place aussi l'action au bout de la ligne de la gélule, pour l'ordinateur", () => {
    const html = renderToStaticMarkup(
      <Entete page="simulateur" bandeau={{ titre: "Titre", action: <Partager mode="simulateur" /> }} />,
    );
    const rangee = html.slice(html.indexOf('class="modes-rangee"'), html.indexOf('class="bandeau"'));
    expect(rangee.indexOf("</nav>")).toBeLessThan(rangee.indexOf('class="modes-action"'));
    expect(rangee).toContain("<span class=\"partager-texte\">Partager</span>");
  });

  it("n'ajoute rien à la ligne de la gélule sans action", () => {
    const html = renderToStaticMarkup(<Entete page="accueil" />);
    expect(html).not.toContain("modes-action");
  });

  it("met l'action dans l'en-tête, pour le mobile, et plus dans le bandeau", () => {
    const html = renderToStaticMarkup(
      <Entete page="simulateur" bandeau={{ titre: "Titre", action: <Partager mode="simulateur" /> }} />,
    );
    const entete = html.slice(html.indexOf('class="topbar-actions"'), html.indexOf("</header>"));
    expect(entete.indexOf('class="entete-action"')).toBeLessThan(entete.indexOf("theme-toggle"));
    expect(html.slice(html.indexOf('class="bandeau"'))).not.toContain("partager");
  });

  it("donne un titre distinct à chaque fenêtre de partage", () => {
    const html = renderToStaticMarkup(
      <Entete page="simulateur" bandeau={{ titre: "Titre", action: <Partager mode="simulateur" /> }} />,
    );
    const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map(m => m[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("n'a plus de lien vers l'autre mode", () => {
    const html = renderToStaticMarkup(<Entete page="cdi" bandeau={{ surtitre: "S", titre: "T" }} />);
    expect(html).not.toContain("bandeau-lien");
    for (const [fichier] of PAGES_MODE) {
      expect(source(fichier)).not.toMatch(/Trouvez le TJM équivalent|Comparez les statuts/);
    }
  });

  it.each(PAGES_MODE)("%s n'a plus de surtitre : la gélule dit déjà où l'on est", fichier => {
    const s = source(fichier);
    expect(s.slice(s.indexOf("<Entete"), s.indexOf("<main"))).not.toContain("surtitre");
  });

  it("n'affiche pas de surtitre vide quand il n'y en a pas", () => {
    const html = renderToStaticMarkup(<Entete page="simulateur" bandeau={{ titre: "Titre" }} />);
    expect(html).not.toContain("bandeau-surtitre");
  });

  it.each(PAGES_MODE)("%s place Partager dans le bandeau et Réinitialiser seul en bas du formulaire", (fichier, mode) => {
    const s = source(fichier);
    const bandeau = s.slice(s.indexOf("<Entete"), s.indexOf("<main"));
    const formulaire = s.slice(s.indexOf("<aside"), s.indexOf("</aside>"));
    expect(bandeau).toContain(`action: <Partager mode="${mode}" />`);
    expect(formulaire).not.toContain("<Partager");
    expect(formulaire.trimEnd().endsWith(`<Reinitialiser mode="${mode}" />`)).toBe(true);
  });
});

describe("bouton partager", () => {
  it("ouvre une fenêtre avec l'avertissement, le lien, « Copier le lien » et un bouton pour fermer", () => {
    const html = renderToStaticMarkup(<Partager mode="salaire" />);
    const fenetre = html.slice(html.indexOf("<dialog"), html.indexOf("</dialog>"));
    expect(html).toContain('aria-haspopup="dialog"');
    expect(fenetre).toContain("<h2");
    expect(fenetre).toContain("toutes les données du formulaire, montants compris");
    expect(fenetre).toContain('readonly=""');
    expect(fenetre).toContain('aria-label="Fermer"');
    expect(fenetre).toContain("Copier le lien");
  });

  it("n'affiche plus la mention en permanence sous le bouton", () => {
    const html = renderToStaticMarkup(<Partager mode="simulateur" />);
    expect(html.slice(0, html.indexOf("<dialog"))).not.toMatch(/données du formulaire/);
    expect(html).not.toContain("partager-mention");
  });
});

describe("envoi du lien", () => {
  const appareil = (surcharge = {}) => ({ partager: vi.fn(async () => {}), tactile: true, copier: vi.fn(async () => {}), ...surcharge });
  const envoyer = a => envoyerLien("https://exemple.test/#x", "Titre", a);
  const echec = name => vi.fn(async () => { throw Object.assign(new Error(name), { name }); });

  it("ouvre le menu du téléphone sur écran tactile", async () => {
    const a = appareil();
    expect(await envoyer(a)).toBe("partage");
    expect(a.partager).toHaveBeenCalledWith({ title: "Titre", url: "https://exemple.test/#x" });
    expect(a.copier).not.toHaveBeenCalled();
  });

  it("copie le lien sur ordinateur, ou sans menu de partage", async () => {
    const a = appareil({ tactile: false });
    expect(await envoyer(a)).toBe("copie");
    expect(a.partager).not.toHaveBeenCalled();
    expect(await envoyer(appareil({ partager: undefined }))).toBe("copie");
  });

  it("ne copie rien si le menu est refermé, mais se rabat sur la copie s'il échoue", async () => {
    const a = appareil({ partager: echec("AbortError") });
    expect(await envoyer(a)).toBe("annule");
    expect(a.copier).not.toHaveBeenCalled();
    expect(await envoyer(appareil({ partager: echec("NotAllowedError") }))).toBe("copie");
    expect(await envoyer(appareil({ partager: undefined, copier: echec("NotAllowedError") }))).toBe("manuel");
  });
});

describe("bouton réinitialiser", () => {
  it("se présente comme un lien discret, la confirmation venant au clic", () => {
    const html = renderToStaticMarkup(<Reinitialiser mode="simulateur" />);
    expect(html).toContain('class="btn-discret"');
    expect(html).toContain("Réinitialiser la simulation");
    expect(html).not.toContain("Oui, effacer");
  });
});
