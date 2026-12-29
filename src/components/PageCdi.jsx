// Page « Équivalent CDI » : le parcours inverse du simulateur, d'un salaire vers un TJM.
// Les réglages sont partagés avec le simulateur (même localStorage).
import { useMemo, useState } from "react";
import { partsFoyer, PLAFOND_CESU, TAUX_PS_PATRI, TAUX_PS_PRO } from "../lib/calculs";
import { fmt, pctFr } from "../lib/format";
import { HYPOTHESES } from "../lib/hypotheses";
import { chargerParams, ecrire, SANS_EXEMPLE } from "../lib/storage";
import { CardHead, Field } from "./ui.jsx";
import Entete from "./Entete.jsx";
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

  // Ouverte d'emblée si une option pèse déjà sur le résultat (saisie dans le simulateur) : rien n'est compté à l'insu du visiteur
  const [avanceOuvert] = useState(() => (p.convention === "loyer" && p.loyer > 0) || (p.convention === "gratuite" && p.frais > 0)
    || p.cesu > 0 || p.salaireMois > 0 || p.revEtrangers > 0);

  return (
    <div className="app">
      <Entete page="cdi" sousTitre="Quel TJM pour remplacer votre salaire ? CDI, CDD… à net égal" />

      <main className="layout">
        <aside className="side" aria-label="Vos paramètres">
          <section className="card" aria-labelledby="h-salaire">
            <CardHead icone="activite" numero={1} titre="Votre salaire" id="h-salaire">Ce que vous gagnez aujourd'hui</CardHead>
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
              <details className="parts-manuel cdi-avance" open={avanceOuvert || undefined}>
                <summary>Options avancées</summary>
                <p className="loyer-note">Rien n'est compté tant que ces champs sont vides. Utiles si vous connaissez déjà la société de freelance.</p>
                <div className="parts-field">
                  <span className="field-label" id="lbl-bureau">Bureau à domicile</span>
                  <div className="parts-btns" role="group" aria-labelledby="lbl-bureau">
                    {[["loyer", "Loyer versé par la société"], ["gratuite", "Frais remboursés"], ["aucune", "Aucun"]].map(([v, titre]) => (
                      <button key={v} type="button" className={`parts-btn${p.convention === v ? " active" : ""}`} aria-pressed={p.convention === v}
                        onClick={() => maj("convention")(v)}>{titre}</button>
                    ))}
                  </div>
                </div>
                {p.convention === "loyer" && <Field label="Loyer du bureau" value={p.loyer} suffix="€ / mois" placeholder="ex. 300" onChange={maj("loyer")} />}
                {p.convention === "gratuite" && <Field label="Frais d'occupation remboursés" value={p.frais} suffix="€ / mois" placeholder="ex. 80" onChange={maj("frais")} />}
                <Field label="CESU préfinancés" hint={`Plafond d'exonération ${fmt(PLAFOND_CESU)} par an`} value={p.cesu} suffix="€ / mois" placeholder="ex. 100" onChange={maj("cesu")} />
                {p.cesu * 12 > PLAFOND_CESU && (
                  <p className="loyer-note warn">
                    Le plafond annuel de {fmt(PLAFOND_CESU)} est dépassé : l'excédent ({fmt(p.cesu * 12 - PLAFOND_CESU)}) n'est pas pris en compte.
                  </p>
                )}
                <Field label="Salaire brut du président" hint="SASU uniquement" value={p.salaireMois} suffix="€ / mois" placeholder="ex. 2000" onChange={maj("salaireMois", "salMois")} />
                <Field label="Revenus étrangers au taux effectif" hint="Cas particulier : revenus ouvrant droit à un crédit d'impôt égal à l'impôt français" value={p.revEtrangers} suffix="€ / an" onChange={maj("revEtrangers", "etrangers")} />
                <div className="parts-field">
                  <span className="field-label" id="lbl-ps">Prélèvements sociaux en SASU IR</span>
                  <div className="parts-btns" role="group" aria-labelledby="lbl-ps">
                    {[[TAUX_PS_PATRI, "Patrimoine"], [TAUX_PS_PRO, "Activité pro"]].map(([taux, titre]) => (
                      <button key={taux} type="button" className={`parts-btn${p.tauxPS === taux ? " active" : ""}`} aria-pressed={p.tauxPS === taux}
                        onClick={() => maj("tauxPS")(taux)}>{pctFr(taux)} <small>{titre}</small></button>
                    ))}
                  </div>
                </div>
              </details>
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
