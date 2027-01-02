// Page « Équivalent CDI » : le parcours inverse du simulateur, d'un salaire vers un TJM.
// Ses réglages lui sont propres : saisir un TJM dans le simulateur ne change rien ici, et inversement.
import { useMemo, useState } from "react";
import { avantagesAnnuels, joursTravailles } from "../lib/cdi";
import { JOURS_OUVRES, JOURS_CONGES, TITRES_PAR_AN, MUTUELLE_FREELANCE } from "../lib/bareme2027";
import { partsFoyer, PLAFOND_CESU, TAUX_PS_PATRI, TAUX_PS_PRO } from "../lib/calculs";
import { fmt, pctFr } from "../lib/format";
import { HYPOTHESES } from "../lib/hypotheses";
import { chargerParams, ecrire, estSaisi, lienSimulateur, stockageSalaire, CAPITAL_PAR_DEFAUT, SANS_EXEMPLE } from "../lib/storage";
import { CardHead, Field } from "./ui.jsx";
import Entete from "./Entete.jsx";
import ChoixFoyer from "./ChoixFoyer.jsx";
import EquivalentCdi from "./EquivalentCdi.jsx";
import ChoixPuma from "./ChoixPuma.jsx";
import Pied from "./Pied.jsx";
import Reinitialiser from "./Reinitialiser.jsx";
import Partager from "./Partager.jsx";
import Simulations, { BandeauPartage } from "./Simulations.jsx";

const STORE = stockageSalaire();

export default function PageCdi() {
  const [p, setP] = useState(() => chargerParams(STORE, SANS_EXEMPLE));
  // Le capital par défaut sert au calcul sans préremplir le champ
  const [capitalSaisi, setCapitalSaisi] = useState(() => estSaisi("capital", STORE));
  // champ de la saisie et clé de stockage
  const maj = (champ, cle = champ) => v => { setP(x => ({ ...x, [champ]: v })); ecrire(cle, v, STORE); };
  const majFoyer = (situation, enfants, demandes) => {
    const alternes = Math.min(enfants, demandes);
    const parts = partsFoyer(situation, enfants, alternes);
    setP(x => ({ ...x, situation, enfants, alternes, parts }));
    for (const [cle, v] of Object.entries({ situation, enfants, alternes, parts })) ecrire(cle, v, STORE);
  };

  // Tant que rien n'est saisi, les jours facturés se déduisent du temps de travail actuel
  const joursCalcules = joursTravailles({ rtt: p.cdiRtt, congesSup: p.cdiConges });
  const jours = p.cdiJours < 0 ? joursCalcules : p.cdiJours;

  const saisie = useMemo(() => ({
    charges: p.chargesMois * 12, loyer: p.loyer, frais: p.frais, cesu: p.cesu, salaireBrut: p.salaireMois === null ? null : p.salaireMois * 12,
    remunGerant: p.remunMois === null ? null : p.remunMois * 12, capital: p.capital,
    autresRev: p.autresRev, revEtrangers: p.revEtrangers, parts: p.parts, situation: p.situation,
    alterneSeule: p.enfants > 0 && p.alternes === p.enfants, tauxPS: p.tauxPS, convention: p.convention,
    revActivite: p.revActivite, exonerePuma: p.exonerePuma,
  }), [p]);

  // Ouverte d'emblée si une option pèse déjà sur le résultat (saisie dans le simulateur) : rien n'est compté à l'insu du visiteur
  const [avanceOuvert] = useState(() => (p.convention === "loyer" && p.loyer > 0) || (p.convention === "gratuite" && p.frais > 0)
    || p.cesu > 0 || p.salaireMois !== null || p.remunMois !== null || p.capital !== CAPITAL_PAR_DEFAUT || p.revEtrangers > 0 || p.revActivite > 0 || p.exonerePuma);

  return (
    <div className="app">
      <Entete page="cdi" bandeau={{
        titre: "Quel TJM pour remplacer votre salaire\u202f?",
        description: "CDI, CDD…\u00a0: le TJM qui vous laisse le même net après impôt, avantages compris.",
        action: <Partager mode="salaire" />,
      }} />

      <BandeauPartage mode="salaire" />
      <main className="layout">
        <aside className="side" aria-label="Vos paramètres">
          <Simulations mode="salaire" />
          <section className="card" aria-labelledby="h-salaire">
            <CardHead icone="activite" numero={1} titre="Votre poste actuel" id="h-salaire">Salaire, temps de travail et avantages</CardHead>
            <div className="card-body">
              <Field label="Salaire brut annuel" hint="Primes et 13e mois compris : le cumul brut de la fiche de paie de décembre" value={p.cdiBrut} suffix="€ / an" placeholder="ex. 45000" onChange={maj("cdiBrut")} />
              <Field label="Jours de RTT" hint="Par an" value={p.cdiRtt} prefix="#" suffix="j / an" placeholder="ex. 9" onChange={maj("cdiRtt")} />
              <Field label="Congés en plus des 5 semaines" hint="Ancienneté, convention collective…" value={p.cdiConges} prefix="#" suffix="j / an" placeholder="ex. 2" onChange={maj("cdiConges")} />
              <p className="loyer-note cdi-intro">Ce que votre employeur paie en plus du salaire, et que vous n'aurez plus :</p>
              <Field label="Titre-restaurant : valeur d'un titre" hint="Le montant inscrit sur le titre ou la carte" value={p.cdiTitreValeur} suffix="€ / titre" placeholder="ex. 10" onChange={maj("cdiTitreValeur")} />
              {p.cdiTitreValeur > 0 && (
                <div className="parts-field">
                  <span className="field-label" id="lbl-titres">Part payée par l'employeur</span>
                  <div className="parts-btns" role="group" aria-labelledby="lbl-titres">
                    {[0.5, 0.55, 0.6].map(part => (
                      <button key={part} type="button" className={`parts-btn${p.cdiTitrePart === part ? " active" : ""}`} aria-pressed={p.cdiTitrePart === part}
                        onClick={() => maj("cdiTitrePart")(part)}>{pctFr(part)}</button>
                    ))}
                  </div>
                  <p className="loyer-note cdi-intro">Soit {fmt(avantagesAnnuels({ titreValeur: p.cdiTitreValeur, titrePart: p.cdiTitrePart }))} par an, pour {TITRES_PAR_AN} titres (18 par mois sur 11 mois).</p>
                </div>
              )}
              <Field label="Intéressement et participation" hint="Ce qu'il vous en reste après impôt" value={p.cdiInteressement} suffix="€ / an" placeholder="ex. 1500" onChange={maj("cdiInteressement")} />
              <Field label="Autres avantages" hint="Comité d'entreprise, transport, véhicule… en montant net" value={p.cdiAutresAvantages} suffix="€ / an" onChange={maj("cdiAutresAvantages")} />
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
              <Field label="Jours facturés par an" value={jours} prefix="#" suffix="j / an" placeholder="ex. 200" onChange={maj("cdiJours")}
                hint={`${JOURS_OUVRES} jours ouvrés − ${JOURS_CONGES} de congés − vos RTT et congés en plus = ${joursCalcules}. Retirez-en la maladie, la prospection et les intercontrats que vous prévoyez`} />
              {p.cdiJours >= 0 && p.cdiJours !== joursCalcules && (
                <button type="button" className="lien cdi-intro" onClick={() => maj("cdiJours")(-1)}>Revenir à {joursCalcules} jours</button>
              )}
              <Field label="Charges d'exploitation" hint="Comptable, assurance, logiciels, matériel… sans la mutuelle, comptée à part" value={p.chargesMois} suffix="€ / mois" placeholder="ex. 300" onChange={maj("chargesMois")} />
              <Field label="Mutuelle santé en freelance" hint={`Celle que vous paierez vous-même. Prérempli à ${MUTUELLE_FREELANCE} €, une moyenne pour une personne seule`} value={p.cdiMutuelle} suffix="€ / mois" placeholder={`ex. ${MUTUELLE_FREELANCE}`} onChange={maj("cdiMutuelle")} />
              <Field label="Prime de risque" hint="Majoration facultative du TJM : chômage, prévoyance, intercontrats (souvent 10 à 20 %)" value={p.cdiPrime} prefix="+" suffix="%" placeholder="ex. 15" onChange={maj("cdiPrime")} />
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
                <Field label="Salaire brut du président" hint="SASU uniquement · laissez vide : choisi automatiquement en SASU à l'IS, aucun en SASU à l'IR" value={p.salaireMois} optionnel suffix="€ / mois" placeholder="Automatique"
                  onChange={v => { setP(x => ({ ...x, salaireMois: v })); ecrire("salMois", v ?? "auto", STORE); }} />
                <Field label="Rémunération nette du gérant" hint="EURL à l'IS uniquement. Laissez vide : elle est choisie automatiquement pour le meilleur net" value={p.remunMois} optionnel suffix="€ / mois" placeholder="Automatique"
                  onChange={v => { setP(x => ({ ...x, remunMois: v })); ecrire("remunMois", v ?? "auto", STORE); }} />
                <Field label="Capital et compte courant" hint="EURL à l'IS : capital social, primes d'émission et compte courant d'associé" value={capitalSaisi ? p.capital : 0} placeholder={capitalSaisi ? "0" : `${CAPITAL_PAR_DEFAUT} par défaut`} onChange={v => { setCapitalSaisi(true); maj("capital")(v); }} />
                <Field label="Revenus étrangers au taux effectif" hint="Cas particulier : revenus ouvrant droit à un crédit d'impôt égal à l'impôt français" value={p.revEtrangers} suffix="€ / an" onChange={maj("revEtrangers", "etrangers")} />
                <ChoixPuma activite={p.revActivite} exonere={p.exonerePuma} onActivite={maj("revActivite", "activite")}
                  onExonere={v => { setP(x => ({ ...x, exonerePuma: v })); ecrire("exonerePuma", v ? "oui" : "non", STORE); }} />
                <div className="parts-field">
                  <span className="field-label" id="lbl-ps">Prélèvements sociaux en SASU IR</span>
                  <div className="parts-btns" role="group" aria-labelledby="lbl-ps">
                    {[[TAUX_PS_PATRI, "Patrimoine"], [TAUX_PS_PRO, "Activité pro"], [0, "Contesté"]].map(([taux, titre]) => (
                      <button key={taux} type="button" className={`parts-btn${p.tauxPS === taux ? " active" : ""}`} aria-pressed={p.tauxPS === taux}
                        onClick={() => maj("tauxPS")(taux)}>{pctFr(taux)} <small>{titre}</small></button>
                    ))}
                  </div>
                  {p.tauxPS === 0 && <div className="hint" style={{ marginTop: "0.4rem" }}>Le 0 % est contesté par l'administration, qui applique 18,6 % au président non rémunéré. En SASU IR, ni le loyer ni les frais de bureau ne sont alors comptés.</div>}
                </div>
              </details>
            </div>
          </section>
          <Reinitialiser mode="salaire" />
        </aside>

        <div className="results">
          <EquivalentCdi saisie={saisie} jours={jours} lien={tjm => lienSimulateur(p, tjm, jours)} brut={p.cdiBrut} avantages={avantagesAnnuels({ titreValeur: p.cdiTitreValeur, titrePart: p.cdiTitrePart, mutuelleMois: p.cdiMutuelle, interessement: p.cdiInteressement, autres: p.cdiAutresAvantages })} horsMutuelle={avantagesAnnuels({ titreValeur: p.cdiTitreValeur, titrePart: p.cdiTitrePart, interessement: p.cdiInteressement, autres: p.cdiAutresAvantages })} prime={p.cdiPrime} />
          <details className="hypotheses">
            <summary>Hypothèses et limites du simulateur</summary>
            <ul>
              {HYPOTHESES.map(h => <li key={h}>{h}</li>)}
            </ul>
          </details>
        </div>
      </main>
      <Pied />
    </div>
  );
}
