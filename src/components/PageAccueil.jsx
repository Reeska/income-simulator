// Page d'accueil : ce que fait Tedori, un exemple chiffré et les trois façons de commencer
import { useMemo } from "react";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../lib/bareme2027";
import { PLAFOND_MICRO } from "../lib/calculs";
import { exempleTjm, exempleSalaire } from "../lib/exemples";
import { fmt } from "../lib/format";
import Entete, { Icone, ICONES_PAGES } from "./Entete.jsx";

const URL_MCP = "tedori.swinv.com/mcp";
const fleche = <Icone><path d="M5 12h14M13 6l6 6-6 6" /></Icone>;
const coche = <Icone><path d="m5 12 5 5 9-10" /></Icone>;

const MOTIF_COURT = { plafond: "plafond dépassé", tresorerie: "trésorerie insuffisante", activite: "pas d'activité" };

const ExempleResultat = ({ ex }) => {
  const max = Math.max(...ex.statuts.map(s => s.net ?? 0), 1);
  return (
    <figure className="accueil-exemple" aria-label="Exemple de résultat">
      <div className="accueil-exemple-tete">
        <span className="surtitre">Exemple</span>
        <span>{fmt(ex.tjm)} × {ex.jours} jours · seul(e)</span>
      </div>
      {ex.meilleur && <>
        <p className="accueil-exemple-choix">Meilleur choix : <strong>{ex.meilleur.nom}</strong></p>
        <p className="accueil-exemple-net">{fmt(ex.meilleur.netMensuel)}<small> net / mois</small></p>
        {ex.meilleur.ecart !== null && <p className="accueil-exemple-ecart">+ {fmt(ex.meilleur.ecart)} / an vs {ex.meilleur.suivant}</p>}
      </>}
      <ol className="accueil-barres">
        {ex.statuts.map((s, i) => (
          <li key={s.key} className={i === 0 && s.net !== null ? "best" : s.net === null ? "exclu" : ""}>
            <span className="accueil-barres-nom">{s.nom}</span>
            {s.net === null
              ? <span className="accueil-barres-motif">{MOTIF_COURT[s.exclu]}</span>
              : <span className="cl-track" aria-hidden="true"><span className="cl-bar" style={{ width: `${(s.net / max) * 100}%`, display: "block" }} /></span>}
            <span className="accueil-barres-val">{s.net === null ? "—" : fmt(s.net)}</span>
          </li>
        ))}
      </ol>
      <figcaption>Net disponible par an, charges de {fmt(ex.chargesMois)} / mois. Simulation indicative.</figcaption>
    </figure>
  );
};

const CarteMode = ({ id, href, titre, texte, exemple, action }) => (
  <a className="mode-carte" href={href}>
    <span className="card-icon" aria-hidden="true"><Icone taille={22}>{ICONES_PAGES[id]}</Icone></span>
    <span className="mode-carte-texte"><span className="mode-carte-titre">{titre}</span><span>{texte}</span></span>
    <span className="mode-carte-exemple">{exemple}</span>
    <span className="mode-carte-action">{action} {fleche}</span>
  </a>
);

const STATUTS = [
  ["SASU à l'IR", "Bénéfice imposé chez vous, deux taux de prélèvements comparés"],
  ["SASU à l'IS", "Impôt sur les sociétés puis dividendes"],
  ["EURL à l'IR", "Cotisations de travailleur non salarié"],
  ["Micro BNC", `Abattement forfaitaire, plafond de ${fmt(PLAFOND_MICRO)} surveillé`],
];

export default function PageAccueil() {
  const tjm = useMemo(() => exempleTjm(), []);
  const salaire = useMemo(() => exempleSalaire(), []);
  return (
    <div className="app">
      <Entete page="accueil" />
      <main>
        <section className="accueil-hero">
          <div className="accueil-hero-texte">
            <p className="surtitre">Freelance en France · SASU, EURL, micro</p>
            <h1>Combien vous <span className="insecable">restera-t-il,</span> vraiment&#8239;?</h1>
            <p className="accueil-intro">Tedori calcule votre net disponible dans chaque statut, après impôt, cotisations et prélèvements, et vous dit lequel vous laisse le plus.</p>
            <div className="accueil-actions">
              <a className="bouton bouton-principal" href="simulateur.html">Simuler depuis mon TJM {fleche}</a>
              <a className="bouton" href="equivalent-cdi.html">Je suis salarié : quel TJM viser&#8239;?</a>
            </div>
            <ul className="accueil-garanties">
              <li>{coche}Gratuit et sans compte</li>
              <li>{coche}Calculé dans votre navigateur</li>
              <li>{coche}Hypothèses contestées signalées</li>
            </ul>
          </div>
          <ExempleResultat ex={tjm} />
        </section>

        <section className="accueil-modes" aria-labelledby="h-modes">
          <div className="accueil-section">
            <h2 id="h-modes">Trois façons de commencer</h2>
            <p className="accueil-section-intro">Le même moteur de calcul, selon ce que vous connaissez déjà.</p>
            <div className="mode-cartes">
              <CarteMode id="simulateur" href="simulateur.html" titre="Depuis un TJM" action="Ouvrir le simulateur"
                texte="Vous facturez déjà, ou une mission se profile : comparez SASU IR, EURL IR, micro BNC et SASU IS."
                exemple={tjm.meilleur && <><small>{fmt(tjm.tjm)} × {tjm.jours} jours</small>{fmt(tjm.meilleur.netMensuel)} net / mois en {tjm.meilleur.nom}</>} />
              <CarteMode id="cdi" href="equivalent-cdi.html" titre="Depuis un salaire" action="Calculer mon TJM"
                texte="Vous êtes salarié et pensez à vous mettre à votre compte : trouvez le TJM qui vous laisse autant, avantages compris."
                exemple={salaire.meilleur && <><small>{fmt(salaire.brut)} brut par an</small>TJM de {fmt(salaire.meilleur.tjm)} à net égal en {salaire.meilleur.nom}</>} />
              <CarteMode id="assistant" href="assistant.html" titre="Avec votre IA" action="Connecter mon assistant"
                texte="Branchez Tedori à Claude, ChatGPT, Le Chat ou Cursor et posez vos questions en langage courant."
                exemple={<><small>Serveur MCP</small><code>{URL_MCP}</code></>} />
            </div>
          </div>
        </section>

        <section className="accueil-section accueil-compte" aria-labelledby="h-compte">
          <div>
            <h2 id="h-compte">Ce que Tedori compte pour vous</h2>
            <p>Barème de l'impôt {ANNEE_IMPOSITION} sur les revenus {ANNEE_REVENUS}, quotient familial, cotisations sociales, prélèvements sociaux, impôt sur les sociétés et fiscalité des dividendes.</p>
            <p>Et les cas qu'on oublie : loyer du bureau à domicile, CESU préfinancés, salaire du président, revenus étrangers.</p>
          </div>
          <ul className="accueil-statuts">
            {STATUTS.map(([nom, texte]) => <li key={nom}><strong>{nom}</strong><span>{texte}</span></li>)}
          </ul>
        </section>
      </main>
      <footer className="pied">
        <div className="pied-inner">
          <div>
            <p><strong>Tedori</strong> · <span lang="ja">手取り</span> : en japonais, ce qui reste en main une fois tout payé.</p>
            <p>Simulation indicative, qui ne remplace pas l'avis d'un expert-comptable.</p>
          </div>
          <a href="https://github.com/Reeska/income-simulator">Code sur GitHub</a>
        </div>
      </footer>
    </div>
  );
}
