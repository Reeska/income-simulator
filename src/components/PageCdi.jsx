// Page « Équivalent CDI » : le parcours inverse du simulateur, d'un salaire vers un TJM.
// Les réglages sont partagés avec le simulateur (même localStorage).
import { useMemo, useState } from "react";
import { partsFoyer, PLAFOND_CESU } from "../lib/calculs";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../lib/bareme2027";
import { fmt, pctFr } from "../lib/format";
import { HYPOTHESES } from "../lib/hypotheses";
import { chargerParams, ecrire, SANS_EXEMPLE } from "../lib/storage";
import { CardHead, Field } from "./ui.jsx";
import ChoixFoyer from "./ChoixFoyer.jsx";
import EquivalentCdi from "./EquivalentCdi.jsx";

export default function PageCdi() {
  const [p, setP] = useState(() => chargerParams(undefined, SANS_EXEMPLE));
  // champ de la saisie et clé de stockage
  const maj = (champ, cle = champ) => v => { setP(x => ({ ...x, [champ]: v })); ecrire(cle, v); };
  const majFoyer = (situation, enfants, demandes) => {
    const alternes = Math.min(enfants, demandes);
    const parts = partsFoyer(situation, enfants, alternes);
    setP(x => ({ ...x, situation, enfants, alternes, parts }));
    for (const [cle, v] of Object.entries({ situation, enfants, alternes, parts })) ecrire(cle, v);
  };

  const saisie = useMemo(() => ({
    charges: p.chargesMois * 12, loyer: p.loyer, frais: p.frais, cesu: p.cesu, salaireBrut: p.salaireMois * 12,
    autresRev: p.autresRev, revEtrangers: p.revEtrangers, parts: p.parts, situation: p.situation,
    alterneSeule: p.enfants > 0 && p.alternes === p.enfants, tauxPS: p.tauxPS, convention: p.convention,
  }), [p]);

  // Réglages société saisis dans le simulateur, rappelés seulement quand ils pèsent sur le résultat
  const repris = [
    ...(p.convention === "loyer" && p.loyer > 0 ? [`loyer de bureau ${fmt(p.loyer)} / mois`] : []),
    ...(p.convention === "gratuite" && p.frais > 0 ? [`frais de bureau remboursés ${fmt(p.frais)} / mois`] : []),
    ...(p.cesu > 0 ? [`CESU ${fmt(Math.min(p.cesu, PLAFOND_CESU / 12))} / mois`] : []),
    ...(p.salaireMois > 0 ? [`salaire du président ${fmt(p.salaireMois)} brut / mois`] : []),
    ...(p.revEtrangers > 0 ? [`revenus étrangers ${fmt(p.revEtrangers)} / an`] : []),
  ];

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">€</span>
            <div className="brand-text">
              <h1>Quel TJM pour remplacer votre CDI ?</h1>
              <p>Le tarif journalier freelance qui laisse le même net que votre salaire</p>
            </div>
          </div>
          <div className="topbar-actions">
            <a className="lien-mcp" href="./">← Simulateur de revenu</a>
            <span className="badge">Barème {ANNEE_IMPOSITION} · revenus {ANNEE_REVENUS}</span>
          </div>
        </div>
      </header>

      <main className="layout">
        <aside className="side" aria-label="Vos paramètres">
          <section className="card" aria-labelledby="h-salaire">
            <CardHead icone="activite" numero={1} titre="Votre CDI" id="h-salaire">Ce que vous gagnez aujourd'hui</CardHead>
            <div className="card-body">
              <Field label="Salaire brut annuel" hint="Primes et 13e mois compris" value={p.cdiBrut} suffix="€ / an" placeholder="ex. 45000" onChange={maj("cdiBrut")} />
              <Field label="Avantages" hint="Montant net par an : tickets restaurant, mutuelle, intéressement…" value={p.cdiAvantages} suffix="€ / an" placeholder="ex. 1500" onChange={maj("cdiAvantages")} />
            </div>
          </section>

          <section className="card" aria-labelledby="h-foyer">
            <CardHead icone="foyer" numero={2} titre="Foyer fiscal" id="h-foyer">Pour le calcul de l'impôt</CardHead>
            <div className="card-body">
              <Field label="Autres revenus imposables du foyer" hint="Sans le salaire comparé ci-dessus (ex. salaire du conjoint) · après abattement de 10 %" value={p.autresRev} suffix="€ / an" placeholder="ex. 25000" onChange={maj("autresRev", "autres")} />
              <ChoixFoyer situation={p.situation} enfants={p.enfants} alternes={p.alternes} parts={p.parts} onFoyer={majFoyer} onParts={maj("parts")} />
            </div>
          </section>

          <section className="card" aria-labelledby="h-freelance">
            <CardHead icone="societe" numero={3} titre="En freelance" id="h-freelance">Votre future activité</CardHead>
            <div className="card-body">
              <Field label="Jours facturés par an" hint="Hors congés, fériés, maladie et intercontrats" value={p.jours} prefix="#" suffix="j / an" placeholder="ex. 200" onChange={maj("jours")} />
              <Field label="Charges d'exploitation" hint="Comptable, assurance, mutuelle, logiciels, matériel…" value={p.chargesMois} suffix="€ / mois" placeholder="ex. 300" onChange={maj("chargesMois")} />
              <Field label="Prime de risque" hint="Majoration facultative du TJM : chômage, prévoyance, intercontrats (souvent 10 à 20 %)" value={p.cdiPrime} prefix="+" suffix="%" placeholder="ex. 15" onChange={maj("cdiPrime")} />
              <Field label="TJM envisagé" hint="Facultatif : celui du marché, pour comparer" value={p.tjm} suffix="€ / jour" placeholder="ex. 500" onChange={maj("tjm")} />
              <p className="loyer-note">
                {repris.length > 0 ? `Aussi pris en compte : ${repris.join(", ")}.` : "Ni bureau à domicile, ni CESU, ni salaire du président ne sont comptés."}
                {" "}Prélèvements sociaux en SASU IR : {pctFr(p.tauxPS)}. <a href="./">Régler dans le simulateur</a>.
              </p>
            </div>
          </section>
        </aside>

        <div className="results">
          <EquivalentCdi saisie={saisie} jours={p.jours} tjm={p.tjm} brut={p.cdiBrut} avantages={p.cdiAvantages} prime={p.cdiPrime} />
          <details className="hypotheses">
            <summary>Hypothèses et limites du simulateur</summary>
            <ul>
              {HYPOTHESES.map(h => <li key={h}>{h}</li>)}
            </ul>
          </details>
        </div>
      </main>
    </div>
  );
}
