import { useState, useMemo, useRef } from "react";
import "./App.css";
import {
  TAUX_PS_PRO, TAUX_PS_PATRI, TAUX_PS_FONCIER, partsFoyer, COTIS_MICRO, PLAFOND_MICRO, PLAFOND_CESU, PFU, PUMA, SEUIL_DIVIDENDES_TNS, COTIS_MIN_TNS,
} from "./lib/calculs";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "./lib/bareme2027";
import { fmt, pctFr } from "./lib/format";
import { construireColonnes, synthetiser, nomColonne, netTousRevenus, noteRemuneration } from "./lib/colonnes";
import { HYPOTHESES } from "./lib/hypotheses";
import { simuler, motifExclusion, meilleur } from "./lib/simulation";
import { TAUX_PATRONAL, TAUX_SALARIAL } from "./lib/calculs";
import { chargerParams, ecrire } from "./lib/storage";
import {
  Tooltip, Synthese, SyntheseMini, SyntheseCollee, Classement, CardHead, DetailMobile, Field, NumInput, EcartCell, MOTIFS, AlertePlafond, AlerteTresorerie, HYPOTHESE_PS0,
} from "./components/ui.jsx";
import { lignesDetail, infobulle } from "./components/lignes.js";
import Entete from "./components/Entete.jsx";
import ChoixFoyer from "./components/ChoixFoyer.jsx";
import ChoixPuma from "./components/ChoixPuma.jsx";
import Pied from "./components/Pied.jsx";
import Reinitialiser from "./components/Reinitialiser.jsx";
import Partager from "./components/Partager.jsx";
import Simulations, { BandeauPartage } from "./components/Simulations.jsx";

export default function Simulator() {
  const [init] = useState(chargerParams);
  const [ca, setCa]            = useState(init.ca);
  const [tjm, setTjm]          = useState(init.tjm);
  const [jours, setJours]      = useState(init.jours);
  const [chargesMois, setChargesMois] = useState(init.chargesMois);
  const charges = chargesMois * 12; // les calculs travaillent à l'année
  const [convention, setConvention] = useState(init.convention);
  const [depassementPonctuel, setDepassementPonctuel] = useState(init.depassementPonctuel);
  const choisirDepassement = v => { setDepassementPonctuel(v); ecrire("depassementPonctuel", v ? "oui" : "non"); };
  const [loyer, setLoyer]      = useState(init.loyer);
  const [frais, setFrais]      = useState(init.frais);
  const [salaireMois, setSalaireMois] = useState(init.salaireMois);
  const salaireBrut = salaireMois === null ? null : salaireMois * 12; // brut annuel ; null : automatique en SASU IS
  const [remunMois, setRemunMois] = useState(init.remunMois);
  const remunGerant = remunMois === null ? null : remunMois * 12;
  const [capital, setCapital]  = useState(init.capital);
  const [autresRev, setAutres] = useState(init.autresRev);
  const [revEtrangers, setEtrangers] = useState(init.revEtrangers);
  const [revActivite, setActivite] = useState(init.revActivite);
  const [exonerePuma, setExonerePuma] = useState(init.exonerePuma);
  const [cesu, setCesu]        = useState(init.cesu);
  const [parts, setParts]      = useState(init.parts);
  const [enfants, setEnfants]  = useState(init.enfants);
  const [alternes, setAlternes] = useState(init.alternes);
  const [situation, setSituation] = useState(init.situation);
  const [tauxPS, setTauxPS]    = useState(init.tauxPS);

  const update = (setter, key) => v => { setter(v); ecrire(key, v); };
  const choisirPS = v => { setTauxPS(v); ecrire("tauxPS", v); };
  const choisirConvention = v => { setConvention(v); ecrire("convention", v); };
  // Les parts se déduisent de la situation et des enfants à charge ; elles restent ajustables à la main
  const majFoyer = (nouvelleSituation, nouveauxEnfants, nouveauxAlternes) => {
    const alt = Math.min(nouveauxEnfants, nouveauxAlternes);
    const p = partsFoyer(nouvelleSituation, nouveauxEnfants, alt);
    setSituation(nouvelleSituation); ecrire("situation", nouvelleSituation);
    setEnfants(nouveauxEnfants); ecrire("enfants", nouveauxEnfants);
    setAlternes(alt); ecrire("alternes", alt);
    setParts(p); ecrire("parts", p);
  };
  const alterneSeule = enfants > 0 && alternes === enfants;
  const fr = n => String(n).replace(".", ",");

  const updateTjm = v => { setTjm(v); ecrire("tjm", v); if (v > 0 && jours > 0) { const newCa = v * jours; setCa(newCa); ecrire("ca", newCa); } };
  const updateJours = v => { setJours(v); ecrire("jours", v); if (tjm > 0 && v > 0) { const newCa = tjm * v; setCa(newCa); ecrire("ca", newCa); } };

  const sim = useMemo(
    () => simuler({ ca, charges, loyer, cesu, salaireBrut, autresRev, revEtrangers, parts, situation, alterneSeule, tauxPS, convention, frais, depassementPonctuel, remunGerant, capital, revActivite, exonerePuma }),
    [ca, charges, loyer, cesu, salaireBrut, autresRev, revEtrangers, parts, situation, alterneSeule, tauxPS, convention, frais, depassementPonctuel, remunGerant, capital, revActivite, exonerePuma],
  );
  const {
    foyer, cesuSaisi, depasseCesu, micro,
  } = sim;

  const [detail, setDetail] = useState(false);       // détail du calcul replié par défaut
  const carte = useRef(null);                        // grande carte « Meilleur choix »

  const cols = useMemo(() => construireColonnes(sim, { charges, tauxPS }), [sim, charges, tauxPS]);
  // Même règle que la colonne : rien si le scénario est hors classement
  const noteEurlIS = noteRemuneration(cols.find(c => c.key === "eurlIS"));
  const noteSasuIS = noteRemuneration(cols.find(c => c.key === "sasuIS"));
  const pumaComptee = cols.filter(c => c.r.taxePuma > 0 && !motifExclusion(c.r));
  const synthese = useMemo(() => synthetiser(cols), [cols]);
  const principal = synthese.gagnant;       // référence de la ligne « vs meilleur »

  const netComplet = principal && netTousRevenus(principal, autresRev, foyer.situation);

  // Sur mobile, les sections du formulaire se replient ; seule « Activité » est ouverte au départ
  const [ouvert, setOuvert] = useState({ activite: true, foyer: false, societe: false });
  const basculer = cle => () => setOuvert(o => ({ ...o, [cle]: !o[cle] }));
  const corps = cle => `card-body${ouvert[cle] ? "" : " replie"}`;
  const libelleSituation = { seul: "Seul(e)", couple: "En couple", isole: "Parent isolé" }[situation];
  const resumeActivite = tjm > 0 && jours > 0 ? `${fmt(tjm)} × ${jours} j = ${fmt(ca)}` : `CA ${fmt(ca)} / an`;
  const resumeFoyer = `${libelleSituation} · ${enfants} enfant${enfants > 1 ? "s" : ""} · ${fr(parts)} part${parts > 1 ? "s" : ""}`;
  const resumeSociete = `Charges ${fmt(chargesMois)} · salaire ${salaireMois === null ? "auto" : `${fmt(salaireMois)} / mois`} · gérant ${remunMois === null ? "auto" : `${fmt(remunMois)} / mois`}`;

  return (
    <>

      <div className="app">
        <Entete page="simulateur" bandeau={{
          titre: "Quel statut vous laisse le plus\u202f?",
          description: "Indiquez votre chiffre d'affaires, votre situation familiale et vos charges pour comparer votre net en SASU, EURL et micro.",
          action: <Partager mode="simulateur" />,
        }} />
        <SyntheseMini synthese={synthese} variante="mobile" />

        <BandeauPartage mode="simulateur" />
        <main className="layout">
          {/* ── Paramètres ── */}
          <aside className="side" aria-label="Vos paramètres">
              <Simulations mode="simulateur" />
              <section className="card" aria-labelledby="h-activite">
                <CardHead icone="activite" numero={1} titre="Activité" id="h-activite" corpsId="corps-activite"
                  ouvert={ouvert.activite} onBasculer={basculer("activite")} resume={resumeActivite}>Ce que vous facturez</CardHead>
                <div id="corps-activite" className={corps("activite")}>
              {/* TJM + jours */}
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0.75rem" }}>
                <div className="field">
                  <label htmlFor="tjm">TJM<span className="hint">Taux journalier moyen</span></label>
                  <div className="input-wrap">
                    <NumInput id="tjm" value={tjm} placeholder="ex. 550" onChange={updateTjm} />
                    <span className="suffix" aria-hidden="true">€ / jour</span>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="jours">Jours facturés<span className="hint">Par an</span></label>
                  <div className="input-wrap">
                    <NumInput id="jours" value={jours} placeholder="ex. 180" onChange={updateJours} />
                    <span className="suffix" aria-hidden="true">j / an</span>
                  </div>
                </div>
              </div>
              <div className="field">
                <label htmlFor="ca">Chiffre d'affaires annuel
                  {tjm > 0 && jours > 0 && <span className="hint ok">Calculé depuis TJM × jours</span>}
                </label>
                <div className={`input-wrap${tjm > 0 && jours > 0 ? " computed" : ""}`}>
                  <span className="prefix" aria-hidden="true">€</span>
                  <NumInput id="ca" value={ca}
                    onChange={v => { setCa(v); ecrire("ca", v); setTjm(0); setJours(0); ecrire("tjm",0); ecrire("jours",0); }} />
                  <span className="suffix" aria-hidden="true">€ / an</span>
                </div>
                {ca > PLAFOND_MICRO && (
                  <label className="ponctuel">
                    <input type="checkbox" checked={depassementPonctuel} onChange={e => choisirDepassement(e.target.checked)} />
                    <span>Dépassement ponctuel du plafond micro ({fmt(PLAFOND_MICRO)}) : 1<sup>re</sup> année ou année exceptionnelle. La micro reste alors classée, le régime n'étant perdu qu'après deux années consécutives au-dessus.</span>
                  </label>
                )}
              </div>
                </div>
              </section>

              <section className="card" aria-labelledby="h-foyer">
                <CardHead icone="foyer" numero={2} titre="Foyer fiscal" id="h-foyer" corpsId="corps-foyer"
                  ouvert={ouvert.foyer} onBasculer={basculer("foyer")} resume={resumeFoyer}>Pour le calcul de l'impôt</CardHead>
                <div id="corps-foyer" className={corps("foyer")}>
              <Field
                label={situation === "couple" ? "Autres revenus du foyer (conjoint inclus)" : "Autres revenus imposables"}
                hint={`Salaires, revenus fonciers hors loyer bureau… · y compris ceux d'un enfant rattaché · après abattement : pour un salaire, net imposable moins 10 %`}
                value={autresRev}
                suffix="€ / an"
                onChange={update(setAutres, "autres")}
              />
              {/* Cas particulier : replié tant qu'il n'est pas utilisé */}
              <details className="parts-manuel" open={init.revEtrangers > 0 || undefined}>
                <summary>Revenus imposés à l'étranger (cas particulier)</summary>
                <Field
                  label="Revenus étrangers au taux effectif"
                  hint="Crédit d'impôt égal à l'impôt français (ex. quote-part d'une LLP britannique imposée au Royaume-Uni) · montant avant impôt étranger · comptent pour le taux sans être imposés en France · pas pour des dividendes"
                  value={revEtrangers}
                  suffix="€ / an"
                  onChange={update(setEtrangers, "etrangers")}
                />
              </details>
              <details className="parts-manuel" open={init.revActivite > 0 || init.exonerePuma || undefined}>
                <summary>Taxe PUMa : autres revenus d'activité</summary>
                <ChoixPuma activite={revActivite} exonere={exonerePuma} onActivite={update(setActivite, "activite")}
                  onExonere={v => { setExonerePuma(v); ecrire("exonerePuma", v ? "oui" : "non"); }} />
              </details>
              <ChoixFoyer situation={situation} enfants={enfants} alternes={alternes} parts={parts}
                onFoyer={majFoyer} onParts={p => { setParts(p); ecrire("parts", p); }} />
                </div>
              </section>

            <section className="card" aria-labelledby="h-societe">
              <CardHead icone="societe" numero={3} titre="Société" id="h-societe" corpsId="corps-societe"
                ouvert={ouvert.societe} onBasculer={basculer("societe")} resume={resumeSociete}>Options SASU &amp; EURL, sans effet en micro</CardHead>
              <div id="corps-societe" className={corps("societe")}>
              <Field
                label="Charges d'exploitation"
                hint="Dépenses récurrentes (repas, logiciels, assurance, comptable…), matériel au prorata de son amortissement · hors rémunération, CESU et bureau à domicile · multipliées par 12 automatiquement · déductibles SASU & EURL"
                value={chargesMois}
                suffix="€ / mois"
                onChange={update(setChargesMois, "chargesMois")}
              />
              <Field
                label="Salaire brut président (SASU uniquement)"
                hint="Laissez vide : en SASU à l'IS, le simulateur choisit celui qui donne le meilleur net ; en SASU à l'IR, aucun salaire · brut mensuel, déductible en SASU à l'IS · sans effet sur EURL"
                value={salaireMois}
                optionnel
                placeholder="Automatique"
                suffix="€ / mois"
                onChange={v => { setSalaireMois(v); ecrire("salMois", v ?? "auto"); }}
              />
              {salaireMois === null
                ? noteSasuIS && <p className="note-auto">SASU IS · {noteSasuIS}</p>
                : <button type="button" className="lien-auto" onClick={() => { setSalaireMois(null); ecrire("salMois", "auto"); }}>Revenir au salaire automatique</button>}

              <Field
                label="Rémunération nette du gérant (EURL à l'IS)"
                hint={`Laissez vide : le simulateur choisit celle qui donne le meilleur net. Nette de cotisations, qui s'ajoutent`}
                value={remunMois}
                optionnel
                placeholder="Automatique"
                suffix="€ / mois"
                onChange={v => { setRemunMois(v); ecrire("remunMois", v ?? "auto"); }}
              />
              {remunMois === null
                ? noteEurlIS && <p className="note-auto">{noteEurlIS}</p>
                : <button type="button" className="lien-auto" onClick={() => { setRemunMois(null); ecrire("remunMois", "auto"); }}>Revenir à la rémunération automatique</button>}
              <Field
                label="Capital et compte courant (EURL à l'IS)"
                hint={`Capital social, primes d'émission et solde moyen du compte courant d'associé · les dividendes au-delà de ${pctFr(SEUIL_DIVIDENDES_TNS)} de ce total supportent les cotisations TNS`}
                value={capital}
                onChange={update(setCapital, "capital")}
              />

              {/* Convention de mise à disposition */}
              <div className="loyer-card">
                <div className="loyer-card-title" id="lbl-convention">Bureau à domicile : convention de mise à disposition</div>
                <div className="parts-btns" role="group" aria-labelledby="lbl-convention" style={{ marginBottom: "0.75rem" }}>
                  {[["aucune", "Aucune"], ["gratuite", "Gratuite", "frais remboursés"], ["loyer", "Avec loyer"]].map(([v, titre, detail]) => (
                    <button key={v} className={`parts-btn${convention === v ? " active" : ""}`} aria-pressed={convention === v}
                      onClick={() => choisirConvention(v)}
                    >{titre}{detail && <small>{detail}</small>}</button>
                  ))}
                </div>
                {convention === "loyer" && <>
                  <Field
                    label="Loyer mensuel versé par la société"
                    hint="Surface bureau ÷ surface totale × loyer mensuel · multiplié par 12 automatiquement"
                    value={loyer}
                    suffix="€ / mois"
                    onChange={update(setLoyer, "loyer")}
                    highlight
                  />
                  <div className="loyer-note">
                    Ce loyer est une <strong>charge déductible</strong> pour la société (SASU & EURL) et un <strong>revenu foncier imposable</strong> pour vous personnellement — en SASU IR, EURL et SASU IS (pas en micro).
                  </div>
                </>}
                {convention === "gratuite" && <>
                  <Field
                    label="Frais d'occupation remboursés par la société"
                    hint="Quote-part bureau des charges réelles (énergie, internet, assurance…) · multipliée par 12 automatiquement"
                    value={frais}
                    suffix="€ / mois"
                    onChange={update(setFrais, "frais")}
                    highlight
                  />
                  <div className="loyer-note">
                    Bureau mis à disposition sans loyer : la société rembourse les <strong>frais réels</strong> sur justificatifs. Charge déductible pour la société, <strong>non imposable</strong> pour vous (ni revenu foncier, ni prélèvements sociaux).
                  </div>
                </>}
                {convention === "aucune" && (
                  <div className="loyer-note">La société ne prend en charge aucun frais lié au bureau à domicile.</div>
                )}
              </div>

              {/* CESU */}
              <div className="loyer-card">
                <div className="loyer-card-title">Chèques CESU préfinancés</div>
                <Field
                  label="Montant mensuel"
                  hint={`Multiplié par 12 automatiquement · plafond exonération ${fmt(PLAFOND_CESU)}/an`}
                  value={cesu}
                  suffix="€ / mois"
                  onChange={update(setCesu, "cesu")}
                  highlight
                />
                {depasseCesu && (
                  <div className="loyer-note warn">
                    Le plafond annuel de {fmt(PLAFOND_CESU)} est dépassé. L'excédent ({fmt(cesuSaisi - PLAFOND_CESU)}) serait soumis à cotisations et à l'IR : il n'est pas pris en compte ici, les calculs retiennent {fmt(PLAFOND_CESU)}.
                  </div>
                )}
                <div className="loyer-note">
                  Charge déductible pour la société · <strong>exonérée IR et cotisations</strong> pour le dirigeant (dans la limite du plafond).
                </div>
              </div>

              <div className="societe-sep" />
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <span className="field-label" id="lbl-ps">Prélèvements sociaux sur BNC <span className="hint">SASU IR : 1re colonne du tableau</span></span>
                <div className="parts-btns" role="group" aria-labelledby="lbl-ps">
                  <button
                    className={`parts-btn${tauxPS === TAUX_PS_PATRI ? " active" : ""}`} aria-pressed={tauxPS === TAUX_PS_PATRI}
                    onClick={() => choisirPS(TAUX_PS_PATRI)}
                  >{pctFr(TAUX_PS_PATRI)} <small>Patrimoine</small></button>
                  <button
                    className={`parts-btn${tauxPS === TAUX_PS_PRO ? " active" : ""}`} aria-pressed={tauxPS === TAUX_PS_PRO}
                    onClick={() => choisirPS(TAUX_PS_PRO)}
                  >{pctFr(TAUX_PS_PRO)} <small>Activité pro</small></button>
                  <button
                    className={`parts-btn${tauxPS === 0 ? " active" : ""}`} aria-pressed={tauxPS === 0}
                    onClick={() => choisirPS(0)}
                  >0 % <small>Contesté</small></button>
                </div>
                <div className="hint" style={{marginTop:"0.4rem"}}>9,7 % si le bénéfice relève d'une activité professionnelle · 18,6 % sinon (LFSS 2026). Pour l'administration, un président non rémunéré relève du 18,6 % (réponse ministérielle du 02/06/2026). Le 0 % est contesté par l'administration : à ne choisir qu'en connaissance de cause. Il ne compte ni loyer ni frais de bureau en SASU IR.</div>
              </div>
              </div>
            </section>
            <Reinitialiser mode="simulateur" />
          </aside>

          {/* ── Résultats ── */}
          <div className="results">
          <SyntheseCollee synthese={synthese} cible={carte} />
          <div ref={carte}><Synthese synthese={synthese} /></div>

          <section className="panel" aria-labelledby="h-classement">
            <div className="panel-head">
              <h2 id="h-classement">Classement des statuts</h2>
              <p>Net disponible par an, après impôts et cotisations</p>
            </div>
            <Classement cols={cols} synthese={synthese} />
          </section>

          {pumaComptee.length > 0 && (
            <div className="info-note">
              <strong>Taxe PUMa</strong> : elle vise les revenus du capital quand les revenus d'activité n'atteignent pas {fmt(PUMA.seuilActivite)} par an.
              {" "}Déduite ici en {pumaComptee.map(c => `${c.label} (${fmt(c.r.taxePuma)})`).join(" et ")}.
              {pumaComptee.some(c => c.key === "sasu") && <> En SASU IR, elle découle du taux de {pctFr(TAUX_PS_PATRI)} (bénéfice traité comme un revenu du patrimoine) : <strong>à faire confirmer</strong> par un expert-comptable.</>}
              {" "}Un autre revenu d'activité ou celui d'un conjoint marié ou pacsé peut la supprimer : voir « Foyer fiscal ».
            </div>
          )}

          {revEtrangers > 0 && (
            <div className="info-note">
              Vos revenus étrangers ({fmt(revEtrangers)}) augmentent le <strong>taux</strong> d'imposition sans être imposés en France, au titre du crédit d'impôt égal à l'impôt français. Le net affiché ne les inclut pas.
            </div>
          )}

          {autresRev > 0 && (
            <div className="info-note">
              {netComplet !== null && <><strong>Net tous revenus compris : {fmt(netComplet)} / an</strong> ({fmt(netComplet / 12)} / mois) en {nomColonne(principal)}, avec vos {fmt(autresRev)} d'autres revenus.<br /></>}
              <strong>Impôt sur vos autres revenus : {fmt(sim.sasu.irSansActivite)} / an</strong>{netComplet === null ? ", non déduit du net affiché" : ", déduit de ce total mais pas des nets par statut"}. L'impôt affiché par statut est celui <strong>dû à l'activité</strong> ; la TMI reste celle du foyer.
              {" "}Prélèvements sociaux et crédits d'impôt sur ces revenus ne sont pas comptés{netComplet !== null && ", et leur montant est celui saisi, après abattement"}.
              {netComplet !== null && revEtrangers > 0 && " Vos revenus étrangers ne sont pas dans ce total, faute de connaître l'impôt payé à l'étranger."}
            </div>
          )}

          {/* ── Tableau comparatif ── */}
          <section className="panel" aria-labelledby="h-detail">
            <div className="panel-head">
              <h2 id="h-detail">Détail du calcul</h2>
              <p className="desktop-only">Survolez un montant pour sa décomposition</p>
            </div>
          {(() => {
            const motifs = cols.map(c => motifExclusion(c.r));
            const classement = meilleur(cols.map(c => c.r), cols.map(c => c.comparable));
            // Référence : le meilleur choix (comme la synthèse)
            const gagne   = principal ? cols.map(c => c === principal) : classement.gagne;
            const bestNet = principal ? principal.comparable : classement.max;
            const classesExclues = motifs.map((m, i) => m ? `excl-${i}` : "").filter(Boolean).join(" ");
            const lignes = lignesDetail(cols, { ca, charges, autresRev, foyer, motifs });
            return (
              <>
              <DetailMobile cols={cols} principal={principal ?? cols.find((_, i) => classement.gagne[i])} motifs={motifs} lignes={lignes} />
              <div className="comp-table-wrap">
                <table className={`comp-table ${classesExclues}`}>
                  <thead>
                    <tr>
                      <th scope="col"><span className="sr-only">Poste</span></th>
                      {cols.map((c, i) => (
                        <th scope="col" key={c.key} className={gagne[i] ? "best-col" : ""}>
                          {c.label}{c.sub && <span className="col-sub">{c.sub}</span>}
                          {noteRemuneration(c) && <><br /><span className="note-auto" title={noteRemuneration(c)}>{c.salaireAuto === undefined ? "rémunération auto" : "salaire auto"}</span></>}
                          {c.hypothese && <><br /><span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span></>}
                          {motifs[i] && <><br /><span className="warn-badge">{MOTIFS[motifs[i]]}</span></>}
                          {!motifs[i] && c.r.depassePlafond && <><br /><span className="warn-badge" title="Dépassement déclaré ponctuel : toléré une année">Plafond dépassé (ponctuel)</span></>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="section-row"><td colSpan={cols.length + 1}>Résultat</td></tr>
                    <tr className="total-row">
                      <td>Net comparable / an</td>
                      {cols.map((c, i) => <td key={c.key} className={gagne[i] ? "best" : ""}>{fmt(c.comparable)}</td>)}
                    </tr>
                    <tr className="monthly-row">
                      <td>≈ par mois</td>
                      {cols.map(c => <td key={c.key}>{fmt(c.comparable / 12)}</td>)}
                    </tr>
                    <tr className="diff-row">
                      <td>vs meilleur</td>
                      {cols.map((c, i) => <EcartCell key={c.key} exclu={motifs[i]} gagne={gagne[i]} diff={c.comparable - bestNet} />)}
                    </tr>
                    <tr className="toggle-row"><td colSpan={cols.length + 1}>
                      <button type="button" className="toggle-detail" aria-expanded={detail} onClick={() => setDetail(d => !d)}>
                        {detail ? "▾ Masquer le détail du calcul" : "▸ Voir le détail du calcul (revenus, prélèvements, TMI)"}
                      </button>
                    </td></tr>
                    {detail && lignes.map(l => l.section ? (
                      <tr className="section-row" key={l.section}><td colSpan={cols.length + 1}>{l.section}</td></tr>
                    ) : (
                      <tr className={l.secondaire ? "secondary" : undefined} key={l.key}>
                        <td>{l.label}</td>
                        {l.cellules.map((cellule, i) => (
                          <td key={cols[i].key} className={cellule.classe}>
                            {cellule.detail || cellule.annuel
                              ? <Tooltip lines={infobulle(cellule)} discret={!cellule.detail}>{cellule.texte}</Tooltip>
                              : cellule.texte ?? "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {micro.depassePlafond && <AlertePlafond tolere={depassementPonctuel} />}
                {motifs.includes("tresorerie") && <AlerteTresorerie colonnes={cols.filter((_, i) => motifs[i] === "tresorerie")} />}
              </div>
              </>
            );
          })()}
          </section>

          <p className="disclaimer">
            Simulation indicative — barème IR {ANNEE_IMPOSITION} (revenus {ANNEE_REVENUS}).<br />
            L'IR déduit est le supplément d'impôt dû à l'activité, au-delà de celui des autres revenus du foyer.<br />
            <strong>SASU IR</strong> : assimilé salarié, ~{pctFr(TAUX_PATRONAL)} patronales, ~{pctFr(TAUX_SALARIAL)} salariales, abattement 10% frais pros sur salaire.<br />
            <strong>EURL IR</strong> : gérant TNS, pas d'abattement 10%.<br />
            <strong>EURL IR et IS</strong> : cotisations par tranches aux taux Urssaf, d'au moins {fmt(COTIS_MIN_TNS)} par an.<br />
            <strong>EURL IS</strong> : rémunération du gérant (choisie automatiquement si rien n'est saisi) et cotisations déductibles, abattement 10%, IS comme en SASU, dividendes au-delà de {pctFr(SEUIL_DIVIDENDES_TNS)} du capital soumis aux cotisations TNS, PFU ou barème selon le plus favorable.<br />
            <strong>Micro BNC</strong> : abattement forfaitaire 34%, cotisations URSSAF ~{pctFr(COTIS_MICRO)} du CA, plafond {fmt(PLAFOND_MICRO)}/an.<br />
            <strong>SASU IS</strong> : salaire déductible, IS 15% jusqu'à 42 500 € puis 25%, dividendes soumis à la flat tax {pctFr(PFU)} (PFU 2026) ou au barème selon le plus favorable. Hypothèse : résultat après IS distribué en totalité.<br />
            Loyer perçu : micro-foncier −30 %, puis prélèvements sociaux de {pctFr(TAUX_PS_FONCIER)} (location nue) sur le net imposable ; sans effet en micro.<br />
            Convention de mise à disposition : loyer ou frais réels remboursés déductibles en SASU/EURL — non applicable en micro (pas de personne morale distincte).<br />            Consultez un expert-comptable pour une analyse personnalisée.
          </p>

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
    </>
  );
}
