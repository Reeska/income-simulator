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
  it("met l'action à droite du titre", () => {
    const html = renderToStaticMarkup(
      <Entete page="simulateur" bandeau={{ surtitre: "S", titre: "Titre", action: <Partager mode="simulateur" /> }} />,
    );
    const bandeau = html.slice(html.indexOf('class="bandeau"'));
    expect(bandeau).toContain('class="bandeau-action"');
    expect(bandeau.indexOf("<h1>Titre</h1>")).toBeLessThan(bandeau.indexOf("bandeau-action"));
    expect(bandeau).toContain("Partager<span class=\"partager-suite\"> ma simulation</span>");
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
  it("prévient sous le bouton, avant le clic, que le lien contient les saisies", () => {
    const html = renderToStaticMarkup(<Partager mode="salaire" />);
    expect(html.indexOf("</button>")).toBeLessThan(html.indexOf("Le lien contient les données du formulaire"));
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
