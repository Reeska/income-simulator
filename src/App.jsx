import { useState, useMemo } from "react";
import "./App.css";
import {
  TAUX_PS_PRO, TAUX_PS_PATRI, TAUX_PS_FONCIER, loyerImposable, partsFoyer, abattementFrais, ABATT_BNC, COTIS_MICRO, PLAFOND_MICRO,
  IS_TAUX_REDUIT, IS_TAUX_NORMAL, IS_PLAFOND, PLAFOND_CESU, PFU,
} from "./lib/calculs";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "./lib/bareme2026";
import { fmt, pct, irTranches, pctFr } from "./lib/format";
import { construireColonnes, synthetiser } from "./lib/colonnes";
import { simuler, motifExclusion, classer, meilleur } from "./lib/simulation";
import { TAUX_PATRONAL, TAUX_SALARIAL, TNS_SUR_NET } from "./lib/calculs";
import { chargerParams, ecrire } from "./lib/storage";
import {
  Tooltip, Synthese, Field, NumInput, Row, SectionLbl, DetailBlock, IrRows, EcartCell, MOTIFS,
  AlertePlafond, CompareCard, NetBlock, HYPOTHESE_PS0,
} from "./components/ui.jsx";

const HYPOTHESES = [
  "Les valeurs fiscales (barème, plafonds, taux) sont celles de 2026 sur revenus 2025, relevées sur des sources officielles ; elles ne remplacent pas un avis d'expert-comptable.",
  "SASU IR : ni le salaire du président ni les cotisations patronales et salariales ne sont déductibles du BNC, et le salaire n'est pas imposé une seconde fois (confirmé par un expert-comptable). Le taux de prélèvements sociaux sur le bénéfice (case 5HY) est débattu : l'administration applique 18,6 % au président non rémunéré (réponse ministérielle du 02/06/2026), position contestée ; la colonne à 0 % n'est qu'un scénario de référence.",
  "Taux de cotisations forfaitaires (patronales, salariales, TNS) : pas de minimum TNS, de plafonds de sécurité sociale ni de régimes particuliers.",
  "Prélèvements sociaux des BNC sans CSG déductible ; CFE, frais comptables et réserve légale avant dividendes ignorés.",
  "Déduction de 10 % sur les salaires, avec minimum et plafond légaux.",
  "Micro-foncier : abattement de 30 % jusqu'à 15 000 € de loyer (seuil à apprécier sur l'ensemble des revenus fonciers du foyer) ; au-delà, régime réel supposé sans aucune charge, d'où un effet de seuil.",
  "Convention de mise à disposition gratuite : les frais d'occupation remboursés sont supposés réels et justifiés (quote-part des charges du logement), donc déductibles pour la société et non imposables pour le dirigeant.",
  "CESU : seule la part sous le plafond d'exonération est retenue ; l'excédent, soumis à cotisations et IR, n'est pas modélisé.",
  "Micro-entreprise : au-delà du plafond, la micro est exclue du classement, sauf dépassement déclaré ponctuel (la sortie du régime n'intervient qu'après deux années consécutives de dépassement). Prorata du plafond l'année de création non modélisé.",
  "SASU à l'IS : résultat après IS intégralement distribué en dividendes.",
  "Quotient familial : plafonnement, décote et contribution sur les hauts revenus appliqués ; plafonds spécifiques (invalidité, ancien combattant, veuf…) ignorés.",
  "Enfants à charge : résidence exclusive ou alternée (parts et plafonds divisés par deux, rang compté après les enfants en résidence exclusive) ; parts ajustables à la main. Enfants majeurs rattachés et invalidité non gérés.",
];

// Loyer reçu et son abattement : micro-foncier jusqu'à 15 000 €, régime réel supposé sans charge au-delà
const LoyerRows = ({ loyer }) => {
  if (!(loyer > 0)) return null;
  const abattement = loyer - loyerImposable(loyer);
  return (<>
    <Row label="Loyer reçu (revenu foncier brut)" value={`+ ${fmt(loyer)}`} />
    {abattement > 0
      ? <Row label="Abattement micro-foncier −30%" value={`− ${fmt(abattement)}`} sub />
      : <Row label="Régime réel (loyer > 15 000 €), sans charge déduite" value="—" sub />}
  </>);
};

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
  const salaireBrut = salaireMois * 12; // brut annuel, utilisé par les calculs
  const [autresRev, setAutres] = useState(init.autresRev);
  const [cesu, setCesu]        = useState(init.cesu);
  const [parts, setParts]      = useState(init.parts);
  const [enfants, setEnfants]  = useState(init.enfants);
  const [alternes, setAlternes] = useState(init.alternes);
  const [situation, setSituation] = useState(init.situation);
  const [tauxPS, setTauxPS]    = useState(init.tauxPS);
  const [openDetail, setOpenDetail] = useState({ sasu: false, eurl: false, micro: false, sasuIS: false });
  const toggleDetail = id => setOpenDetail(p => ({ ...p, [id]: !p[id] }));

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
  const choisirSituation = v => majFoyer(v, enfants, alternes);
  const choisirEnfants = n => majFoyer(situation, n, alternes);
  const choisirAlternes = n => majFoyer(situation, enfants, n);
  // Détail des parts : base, enfants, case T (réduite de moitié si tous les enfants sont en résidence alternée)
  const alterneSeule = enfants > 0 && alternes === enfants;
  const partBase  = situation === "couple" ? 2 : 1;
  const partCaseT = situation === "isole" && enfants > 0 ? (alterneSeule ? 0.25 : 0.5) : 0;
  const partsAuto = partsFoyer(situation, enfants, alternes);
  const fr = n => String(n).replace(".", ",");

  const updateTjm = v => { setTjm(v); ecrire("tjm", v); if (v > 0 && jours > 0) { const newCa = v * jours; setCa(newCa); ecrire("ca", newCa); } };
  const updateJours = v => { setJours(v); ecrire("jours", v); if (tjm > 0 && v > 0) { const newCa = tjm * v; setCa(newCa); ecrire("ca", newCa); } };

  const sim = useMemo(
    () => simuler({ ca, charges, loyer, cesu, salaireBrut, autresRev, parts, situation, alterneSeule, tauxPS, convention, frais, depassementPonctuel }),
    [ca, charges, loyer, cesu, salaireBrut, autresRev, parts, situation, alterneSeule, tauxPS, convention, frais, depassementPonctuel],
  );
  const {
    foyer, loyerAnnuel, fraisAnnuel, cesuAnnuel, cesuSaisi, loyerSasu, fraisSasu, depasseCesu,
    sasu, eurl, micro, sasuIS_best, baremeGagne,
  } = sim;

  const [viewMode, setViewMode] = useState("table"); // "cards" | "table"
  const [detail, setDetail] = useState(false);       // détail du calcul replié par défaut

  const sasuIS_label  = baremeGagne ? "Barème 2OP" : `PFU ${pctFr(PFU)}`;

  const rangs = classer({ sasu, eurl, micro, sasuIS: sasuIS_best }, charges);
  const cols = useMemo(() => construireColonnes(sim, { charges, salaireBrut, tauxPS }), [sim, charges, salaireBrut, tauxPS]);
  const synthese = useMemo(() => synthetiser(cols), [cols]);

  return (
    <>

      <div className="app">
        <div className="header">
          <div className="badge">Simulateur fiscal {ANNEE_IMPOSITION}</div>
          <h1>SASU IR · EURL IR · Micro BNC · SASU IS</h1>
          <p>Comparez les quatre statuts sur votre situation réelle</p>
        </div>

        <main className="page">
          <Synthese synthese={synthese} />
          {/* ── Inputs ── */}
          <div className="inputs-row">
            <div className="inputs-col">
              <div className="card">
                <div className="card-title">📊 Activité</div>
              {/* TJM + jours */}
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0.75rem" }}>
                <div className="field">
                  <label htmlFor="tjm">TJM<span className="hint">Taux journalier moyen</span></label>
                  <div className="input-wrap">
                    <span className="prefix">€</span>
                    <NumInput id="tjm" value={tjm} placeholder="ex. 550" onChange={updateTjm} />
                    <span className="suffix" aria-hidden="true">€ / jour</span>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="jours">Jours facturés<span className="hint">Par an</span></label>
                  <div className="input-wrap">
                    <span className="prefix">j</span>
                    <NumInput id="jours" value={jours} placeholder="ex. 180" onChange={updateJours} />
                    <span className="suffix" aria-hidden="true">j / an</span>
                  </div>
                </div>
              </div>
              <div className="field">
                <label htmlFor="ca">Chiffre d'affaires annuel
                  {tjm > 0 && jours > 0 && <span className="hint" style={{color:"#4ade80"}}>✓ calculé depuis TJM × jours</span>}
                </label>
                <div className="input-wrap" style={tjm > 0 && jours > 0 ? {borderColor:"#4ade8030"} : {}}>
                  <span className="prefix" style={tjm > 0 && jours > 0 ? {color:"#4ade80"} : {}}>€</span>
                  <NumInput id="ca" value={ca}
                    onChange={v => { setCa(v); ecrire("ca", v); setTjm(0); setJours(0); ecrire("tjm",0); ecrire("jours",0); }} />
                  <span className="suffix" aria-hidden="true">€ / an</span>
                </div>
                {ca > PLAFOND_MICRO && (
                  <label className="hint" style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start", marginTop: "0.5rem", cursor: "pointer" }}>
                    <input type="checkbox" checked={depassementPonctuel} onChange={e => choisirDepassement(e.target.checked)} style={{ marginTop: "0.15rem" }} />
                    <span>Dépassement ponctuel du plafond micro ({fmt(PLAFOND_MICRO)}) : 1<sup>re</sup> année ou année exceptionnelle. La micro reste alors classée, le régime n'étant perdu qu'après deux années consécutives au-dessus.</span>
                  </label>
                )}
              </div>
              </div>

              <div className="card">
                <div className="card-title">👤 Situation personnelle</div>
              <Field
                label={situation === "couple" ? "Autres revenus du foyer (conjoint inclus)" : "Autres revenus imposables"}
                hint={`Salaires, revenus fonciers hors loyer bureau… · y compris ceux d'un enfant rattaché`}
                value={autresRev}
                suffix="€ / an"
                onChange={update(setAutres, "autres")}
              />
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <span className="field-label" id="lbl-situation">Situation du foyer <span className="hint">détermine le plafonnement du quotient familial et la décote</span></span>
                <div className="parts-btns" role="group" aria-labelledby="lbl-situation">
                  {[["seul", "Seul(e)"], ["couple", "En couple"], ["isole", "Parent isolé"]].map(([v, l]) => (
                    <button key={v} className={`parts-btn${situation === v ? " active" : ""}`} aria-pressed={situation === v}
                      onClick={() => choisirSituation(v)}>{l}</button>
                  ))}
                </div>
              </div>
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <span className="field-label" id="lbl-enfants">Enfants à charge <span className="hint">0,5 part pour chacun des 2 premiers, 1 part ensuite · moitié en résidence alternée</span></span>
                <div className="parts-btns" role="group" aria-labelledby="lbl-enfants">
                  {[0, 1, 2, 3, 4, 5].map(n => (
                    <button key={n} className={`parts-btn${enfants === n ? " active" : ""}`} aria-pressed={enfants === n}
                      onClick={() => choisirEnfants(n)}>{n}</button>
                  ))}
                </div>
                {enfants > 0 && (
                  <div style={{ marginTop: "0.6rem" }}>
                    <span className="field-label" id="lbl-alternes">dont en résidence alternée <span className="hint">garde alternée : parts partagées avec l'autre parent</span></span>
                    <div className="parts-btns" role="group" aria-labelledby="lbl-alternes">
                      {Array.from({ length: enfants + 1 }, (_, n) => (
                        <button key={n} className={`parts-btn${alternes === n ? " active" : ""}`} aria-pressed={alternes === n}
                          onClick={() => choisirAlternes(n)}>{n}</button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="enfants-total" aria-live="polite">= <strong>{fr(parts)} part{parts > 1 ? "s" : ""} fiscale{parts > 1 ? "s" : ""}</strong>
                  {" "}({situation === "couple" ? "couple : 2" : "1"}
                  {enfants > 0 ? ` + ${fr(partsAuto - partBase - partCaseT)} pour les enfants` : ""}
                  {partCaseT > 0 ? ` + ${fr(partCaseT)} case T` : ""})
                  {parts !== partsAuto && " · ajusté à la main"}
                </p>
                <details className="parts-manuel">
                  <summary>Ajuster les parts à la main</summary>
                  <div className="parts-btns" role="group" aria-label="Nombre de parts fiscales">
                    {[1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4, 5, 6].map(p => (
                      <button
                        key={p}
                        className={`parts-btn${parts === p ? " active" : ""}`}
                        aria-pressed={parts === p}
                        onClick={() => { setParts(p); ecrire("parts", p); }}
                      >{p}</button>
                    ))}
                  </div>
                </details>
              </div>
              </div>
            </div>

            <div className="card card-societe">
              <div className="card-title">🏢 Société — SASU & EURL</div>
              <div className="group-note">Options sans effet sur la micro-entreprise.</div>
              <Field
                label="Charges d'exploitation"
                hint="Dépenses récurrentes (repas, logiciels, assurance, comptable…), matériel au prorata de son amortissement · hors rémunération, CESU et bureau à domicile · multipliées par 12 automatiquement · déductibles SASU & EURL"
                value={chargesMois}
                suffix="€ / mois"
                onChange={update(setChargesMois, "chargesMois")}
              />
              <Field
                label="Salaire brut président (SASU uniquement)"
                hint="Brut mensuel · assimilé salarié · déductible du résultat SASU · sans effet sur EURL · multiplié par 12 automatiquement"
                value={salaireMois}
                suffix="€ / mois"
                onChange={update(setSalaireMois, "salMois")}
              />

              {/* Convention de mise à disposition */}
              <div className="loyer-card">
                <div className="loyer-card-title" id="lbl-convention">🏠 Convention de mise à disposition — bureau à domicile</div>
                <div className="parts-btns" role="group" aria-labelledby="lbl-convention" style={{ marginBottom: "0.75rem" }}>
                  {[["aucune", "Aucune"], ["gratuite", "Gratuite", "frais remboursés"], ["loyer", "Avec loyer"]].map(([v, titre, detail]) => (
                    <button key={v} className={`parts-btn${convention === v ? " active" : ""}`} aria-pressed={convention === v}
                      onClick={() => choisirConvention(v)}
                    >{titre}{detail && <span style={{fontSize:"0.65rem", display:"block", opacity:1}}>{detail}</span>}</button>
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
              <div className="loyer-card" style={{ marginTop: "0.75rem", borderColor: "#2d4a2d" }}>
                <div className="loyer-card-title" style={{ color: "#86efac" }}>🎟️ Chèques CESU préfinancés (SASU & EURL)</div>
                <Field
                  label="Montant mensuel"
                  hint={`Multiplié par 12 automatiquement · plafond exonération ${fmt(PLAFOND_CESU)}/an`}
                  value={cesu}
                  suffix="€ / mois"
                  onChange={update(setCesu, "cesu")}
                  highlight
                />
                {depasseCesu && (
                  <div className="loyer-note" style={{ color: "#fb923c" }}>
                    ⚠ Le plafond annuel de {fmt(PLAFOND_CESU)} est dépassé. L'excédent ({fmt(cesuSaisi - PLAFOND_CESU)}) serait soumis à cotisations et à l'IR : il n'est pas pris en compte ici, les calculs retiennent {fmt(PLAFOND_CESU)}.
                  </div>
                )}
                <div className="loyer-note">
                  Charge déductible pour la société · <strong>exonérée IR et cotisations</strong> pour le dirigeant (dans la limite du plafond).
                </div>
              </div>

              <div className="societe-sep" />
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <span className="field-label" id="lbl-ps">Prélèvements sociaux sur BNC <span className="hint">SASU IR : 2e colonne du tableau et carte</span></span>
                <div className="parts-btns" role="group" aria-labelledby="lbl-ps">
                  <button
                    className={`parts-btn${tauxPS === TAUX_PS_PATRI ? " active" : ""}`} aria-pressed={tauxPS === TAUX_PS_PATRI}
                    onClick={() => choisirPS(TAUX_PS_PATRI)}
                  >{pctFr(TAUX_PS_PATRI)} <span style={{fontSize:"0.65rem", display:"block", opacity:1}}>Patrimoine</span></button>
                  <button
                    className={`parts-btn${tauxPS === TAUX_PS_PRO ? " active" : ""}`} aria-pressed={tauxPS === TAUX_PS_PRO}
                    onClick={() => choisirPS(TAUX_PS_PRO)}
                  >{pctFr(TAUX_PS_PRO)} <span style={{fontSize:"0.65rem", display:"block", opacity:1}}>Activité pro</span></button>
                </div>
                <div className="hint" style={{marginTop:"0.4rem"}}>9,7 % si le bénéfice relève d'une activité professionnelle · 18,6 % sinon (LFSS 2026). Pour l'administration, un président non rémunéré relève du 18,6 % (réponse ministérielle du 02/06/2026). La colonne « PS 0 % » reste affichée comme scénario de référence, contesté.</div>
              </div>
            </div>
          </div>

          {autresRev > 0 && (
            <div className="info-note ir-note">
              ℹ️ IR affiché = impôt <strong>dû à l'activité</strong> : IR avec autres revenus et activité, moins IR sur les seuls autres revenus ({fmt(autresRev)}). La TMI reste celle du foyer.
            </div>
          )}

          {/* ── Comparaison 3 colonnes ── */}
          {/* ── Toggle vue ── */}
          <div className="view-toggle">
            <button className={`view-btn${viewMode === "cards" ? " active" : ""}`} onClick={() => setViewMode("cards")}>📊 Détail par statut</button>
            <button className={`view-btn${viewMode === "table" ? " active" : ""}`} onClick={() => setViewMode("table")}>⚡ Tableau comparatif</button>
          </div>

          {/* ── Tableau comparatif ── */}
          {viewMode === "table" && (() => {
            const dividendes = cols.find(c => c.dividendes)?.dividendes;
            const motifs = cols.map(c => motifExclusion(c.r));
            const { max: bestNet, gagne } = meilleur(cols.map(c => c.r), cols.map(c => c.comparable));
            const classesExclues = motifs.map((m, i) => m ? `excl-${i}` : "").filter(Boolean).join(" ");
            return (
              <div className="comp-table-wrap">
                <table className={`comp-table ${classesExclues}`}>
                  <thead>
                    <tr>
                      <th scope="col"><span className="sr-only">Poste</span></th>
                      {cols.map((c, i) => (
                        <th scope="col" key={c.key} className={gagne[i] ? "best-col" : ""}>
                          {c.label}{c.sub && <><br /><span style={{fontSize:"0.85rem", opacity:0.75}}>{c.sub}</span></>}
                          {c.hypothese && <><br /><span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span></>}
                          {motifs[i] && <><br /><span className="warn-badge">⚠ {MOTIFS[motifs[i]]}</span></>}
                          {!motifs[i] && c.r.depassePlafond && <><br /><span className="warn-badge" title="Dépassement déclaré ponctuel : toléré une année">⚠ Plafond dépassé (ponctuel)</span></>}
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
                    {detail && (<>
                    <tr className="section-row"><td colSpan={cols.length + 1}>Charges d'exploitation</td></tr>
                    <tr>
                      <td>Charges d'exploitation ({fmt(charges)})</td>
                      {cols.map(c => <td key={c.key} className={c.key === "micro" ? "red" : undefined}>
                        {c.key === "micro" ? `− ${fmt(charges)} sur le net` : "payées par la société"}
                      </td>)}
                    </tr>
                    <tr><td>Net disponible avant charges d'exploitation</td>
                      {cols.map(c => <td key={c.key}>{fmt(c.r.disponible)}</td>)}
                    </tr>
                    <tr className="section-row"><td colSpan={cols.length + 1}>Revenus</td></tr>
                    <tr><td>CA</td>{cols.map(c => <td key={c.key}>{fmt(ca)}</td>)}</tr>
                    <tr><td>Charges déductibles</td>
                      {cols.map(c => <td key={c.key}>{c.chargesDeductibles === null ? "—" : fmt(c.chargesDeductibles)}</td>)}
                    </tr>
                    <tr className="section-row"><td colSpan={cols.length + 1}>Prélèvements</td></tr>
                    {cols.some(c => c.cotisations.total > 0) && (                    <tr><td>Cotisations sociales</td>
                      {cols.map(c => (
                        <td key={c.key} className="red">
                          {c.cotisations.total > 0
                            ? <Tooltip lines={c.cotisations.lignes}>− {fmt(c.cotisations.total)}</Tooltip>
                            : "—"}
                        </td>
                      ))}
                    </tr>)}
                    {cols.some(c => c.psBnc > 0) && (                    <tr><td>Prélèvements sociaux (BNC)</td>
                      {cols.map(c => <td key={c.key} className={c.psBnc > 0 ? "red" : undefined}>{c.psBnc > 0 ? `− ${fmt(c.psBnc)}` : "—"}</td>)}
                    </tr>)}
                    {cols.some(c => c.is) && (                    <tr><td>IS</td>
                      {cols.map(c => <td key={c.key} className={c.is ? "red" : undefined}>
                        {c.is ? <Tooltip lines={c.is.lignes}>− {fmt(c.is.total)}</Tooltip> : "—"}
                      </td>)}
                    </tr>)}
                    {dividendes && (                    <tr><td>{dividendes?.libelle}</td>
                      {cols.map(c => <td key={c.key} className={c.dividendes ? "red" : undefined}>
                        {c.dividendes ? <Tooltip lines={c.dividendes.lignes}>− {fmt(c.dividendes.total)}</Tooltip> : "—"}
                      </td>)}
                    </tr>)}
                    <tr><td>{autresRev > 0 ? "IR dû à l'activité" : "Impôt sur le revenu (IR)"}</td>
                      {cols.map(c => <td key={c.key} className="red">
                        {c.r.ir > 0
                          ? <Tooltip lines={irTranches(c.r.revenuFiscal, foyer, autresRev)}>− {fmt(c.r.ir)}</Tooltip>
                          : "—"}
                      </td>)}
                    </tr>
                    {cols.some(c => c.r.psFoncier > 0) && <tr><td>{`PS sur revenus fonciers (${pctFr(TAUX_PS_FONCIER)})`}</td>
                      {cols.map(c => <td key={c.key} className="red">{c.r.psFoncier > 0 ? `− ${fmt(c.r.psFoncier)}` : "—"}</td>)}
                    </tr>}
                    <tr style={{fontStyle:"italic"}}>
                      <td style={{color:"#8493a8",fontSize:"0.85rem"}}>Net avant impôt personnel</td>
                      {cols.map(c => <td key={c.key} style={{textAlign:"right",color:"#94a3b8"}}>{fmt(c.r.disponible + c.r.ir + (c.psBnc || 0) + (c.r.psFoncier || 0))}</td>)}
                    </tr>
                    {motifs.includes("tresorerie") && <tr><td>Trésorerie société</td>
                      {cols.map((c, i) => motifs[i] === "tresorerie"
                        ? <td key={c.key} className="deficit">− {fmt(-c.r.tresorerie)}</td>
                        : <td key={c.key}>—</td>)}
                    </tr>}
                    <tr><td>TMI</td>
                      {cols.map(c => <td key={c.key} className="gold">{pct(c.r.tmi)}</td>)}
                    </tr>
                    </>)}
                  </tbody>
                </table>
                {micro.depassePlafond && <AlertePlafond tolere={depassementPonctuel} />}
              </div>
            );
          })()}

          {/* ── Cards ── */}
          {viewMode === "cards" && <div className="podium-strip">

            {/* SASU IR */}
            <CompareCard icon="🏢" title="SASU à l'IR" rang={rangs.sasu} r={sasu}>
              <div className="kpi-big">
                <div className="val">{fmt(sasu.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(sasu.disponible / 12)} / mois</div>
              </div>
              {loyerAnnuel + fraisAnnuel > 0 && tauxPS === 0 && <div className="info-note" style={{marginBottom:"0.5rem"}}>⚠️ {loyerAnnuel > 0 ? "Loyer non déduit" : "Frais d'occupation non remboursés"} : la convention de mise à disposition n'est pas applicable sans activité professionnelle (PS = 0%).</div>}
              <DetailBlock open={openDetail.sasu} onToggle={() => toggleDetail("sasu")}>
              <SectionLbl>① Base imposable IR (BNC fiscal)</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges d'exploitation" value={`− ${fmt(charges)}`} sub />
              {loyerSasu > 0 && <Row label="Loyer bureau (charge déductible)" value={`− ${fmt(loyerSasu)}`} sub />}
              {fraisSasu > 0 && <Row label="Frais d'occupation remboursés (déductibles)" value={`− ${fmt(fraisSasu)}`} sub />}
              {cesuAnnuel > 0 && <Row label="CESU (charge déductible)" value={`− ${fmt(cesuAnnuel)}`} sub />}
              <Row label="BNC imposable" value={fmt(sasu.bicFiscal)} bold />
              <LoyerRows loyer={loyerSasu} />
              <Row label="Revenu fiscal de référence" value={fmt(sasu.revenuFiscal)} bold />
              <Row label={`Prélèvements sociaux (${(tauxPS*100).toFixed(1)}% BNC)`} value={`− ${fmt(sasu.ps)}`} red />
              <IrRows r={sasu} parts={parts} />
              {sasu.psFoncier > 0 && <Row label={`PS sur revenus fonciers ({pctFr(TAUX_PS_FONCIER)})`} value={`− ${fmt(sasu.psFoncier)}`} red />}
              <Row label="TMI" value={pct(sasu.tmi)} />
              <SectionLbl mt="0.75rem">② Cotisations sociales (sur salaire brut {fmt(salaireBrut)})</SectionLbl>
              <Row label={`Cotisations patronales (~${pctFr(TAUX_PATRONAL)} du brut)`} value={`− ${fmt(sasu.cotisPatronales)}`} />
              <Row label={`Cotisations salariales (~${pctFr(TAUX_SALARIAL)} du brut)`} value={`− ${fmt(sasu.cotisSalariales)}`} />
              <Row label="Salaire net versé" value={fmt(sasu.salaireNet)} bold />
              <div className="info-note">ℹ️ Le salaire ne modifie pas le BNC fiscal ni l'IR — il détermine uniquement les cotisations sociales (retraite, maladie, prévoyance).</div>
              <SectionLbl mt="0.75rem">③ Trésorerie</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges + cotisations sociales" value={`− ${fmt(charges + sasu.cotisPatronales + sasu.cotisSalariales)}`} sub />
              </DetailBlock>
              <NetBlock rows={[
                { label: "Trésorerie avant impôts", value: fmt(sasu.tresoAvantIR) },
                { label: `Prélèvements sociaux (${(tauxPS*100).toFixed(1)}% du BNC)`, value: `− ${fmt(sasu.ps)}`, red: true },
                ...(sasu.psFoncier > 0 ? [{ label: "PS sur revenus fonciers", value: `− ${fmt(sasu.psFoncier)}`, red: true }] : []),
                { label: autresRev > 0 ? "IR dû à l'activité" : "Impôt IR", value: `− ${fmt(sasu.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(sasu.disponible), total: true },
              ]} />
            </CompareCard>

            {/* SEP 1 */}
            <div className="sep-col">
              <div className="vs-circle">VS</div>
              <div className="delta-pill">Écart<br /><strong>{fmt(Math.abs(sasu.disponible - eurl.disponible))}</strong></div>
            </div>

            {/* EURL IR */}
            <CompareCard icon="🏛️" title="EURL à l'IR" rang={rangs.eurl} r={eurl}>
              <div className="kpi-big">
                <div className="val">{fmt(eurl.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(eurl.disponible / 12)} / mois</div>
              </div>
              <DetailBlock open={openDetail.eurl} onToggle={() => toggleDetail("eurl")}>
              <SectionLbl>① Résultat société</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges d'exploitation" value={`− ${fmt(charges)}`} sub />
              {loyerAnnuel > 0 && <Row label="Loyer bureau (charge société)" value={`− ${fmt(loyerAnnuel)}`} sub />}
              {fraisAnnuel > 0 && <Row label="Frais d'occupation remboursés (charge société)" value={`− ${fmt(fraisAnnuel)}`} sub />}
              {cesuAnnuel > 0 && <Row label="CESU préfinancés (charge société)" value={`− ${fmt(cesuAnnuel)}`} sub />}
              <Row label="BNC brut" value={fmt(eurl.bicBrut)} bold />
              <Row label={`Cotisations TNS (~${pctFr(TNS_SUR_NET)} du net)`} value={`− ${fmt(eurl.cotisTNS)}`} sub />
              <Row label="BNC net" value={fmt(eurl.bicNet)} bold />
              <SectionLbl mt="0.75rem">② Base imposable IR</SectionLbl>
              <Row label="BNC net" value={fmt(eurl.bicNet)} />
              <Row label="Pas d'abattement 10% (TNS)" value="—" sub />
              <LoyerRows loyer={loyerAnnuel} />
              <Row label="Revenu fiscal de référence" value={fmt(eurl.revenuFiscal)} bold />
              <IrRows r={eurl} parts={parts} />
              {eurl.psFoncier > 0 && <Row label={`PS sur revenus fonciers ({pctFr(TAUX_PS_FONCIER)})`} value={`− ${fmt(eurl.psFoncier)}`} red />}
              <Row label="TMI" value={pct(eurl.tmi)} />
              </DetailBlock>
              <NetBlock rows={[
                { label: "BNC net", value: fmt(eurl.bicNet) },
                ...(loyerAnnuel > 0 ? [{ label: "Loyer reçu (trésorerie)", value: `+ ${fmt(loyerAnnuel)}`, blue: true }] : []),
                ...(fraisAnnuel > 0 ? [{ label: "Frais d'occupation remboursés (exonérés)", value: `+ ${fmt(fraisAnnuel)}`, green: true }] : []),
                ...(cesuAnnuel > 0 ? [{ label: "CESU reçus (exonérés)", value: `+ ${fmt(cesuAnnuel)}`, green: true }] : []),
                ...(eurl.psFoncier > 0 ? [{ label: "PS sur revenus fonciers", value: `− ${fmt(eurl.psFoncier)}`, red: true }] : []),
                { label: autresRev > 0 ? "IR dû à l'activité" : "Impôt IR", value: `− ${fmt(eurl.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(eurl.disponible), total: true },
              ]} />
            </CompareCard>

            {/* SEP 2 */}
            <div className="sep-col">
              <div className="vs-circle">VS</div>
              <div className="delta-pill">Écart<br /><strong>{fmt(Math.abs(eurl.disponible - micro.disponible))}</strong></div>
            </div>

            {/* Micro BNC */}
            <CompareCard icon="🧾" title="Micro BNC" rang={rangs.micro} r={micro}>
              <div className="kpi-big">
                <div className="val">{fmt(micro.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(micro.disponible / 12)} / mois</div>
              </div>
              <DetailBlock open={openDetail.micro} onToggle={() => toggleDetail("micro")}>
              <SectionLbl>Cotisations sociales</SectionLbl>
              <Row label="CA (= revenu brut)" value={fmt(ca)} />
              <Row label={`Cotisations URSSAF (${(COTIS_MICRO*100).toFixed(1)} %)`} value={`− ${fmt(micro.cotisSociales)}`} sub />
              <Row label="Revenu net encaissé" value={fmt(micro.revenuNet)} bold />
              <SectionLbl mt="0.75rem">Impôt sur le revenu</SectionLbl>
              <Row label={`Abattement forfaitaire −${(ABATT_BNC*100).toFixed(0)} %`} value={`− ${fmt(ca * ABATT_BNC)}`} sub />
              <Row label="Revenu fiscal" value={fmt(micro.revenuFiscal)} bold />
              <IrRows r={micro} parts={parts} />
              <Row label="TMI" value={pct(micro.tmi)} />
              </DetailBlock>
              <NetBlock rows={[
                { label: "Revenu net encaissé", value: fmt(micro.revenuNet) },
                { label: autresRev > 0 ? "IR dû à l'activité" : "Impôt IR", value: `− ${fmt(micro.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(micro.disponible), total: true },
              ]} />
              {micro.depassePlafond && <AlertePlafond tolere={depassementPonctuel} />}
            </CompareCard>
            {/* SEP 3 */}
            <div className="sep-col">
              <div className="vs-circle">VS</div>
              <div className="delta-pill">Écart<br /><strong>{fmt(Math.abs(micro.disponible - sasuIS_best.disponible))}</strong></div>
            </div>

            {/* SASU IS */}
            <CompareCard icon="💼" title="SASU à l'IS" rang={rangs.sasuIS} r={sasuIS_best}>
              <div className="kpi-big">
                <div className="val">{fmt(sasuIS_best.disponible)}</div>
                <div className="lbl">Net disponible / an · {sasuIS_label}</div>
                <div className="monthly">≈ {fmt(sasuIS_best.disponible / 12)} / mois</div>
              </div>
              <DetailBlock open={openDetail.sasuIS} onToggle={() => toggleDetail("sasuIS")}>
              <SectionLbl>① Résultat fiscal société</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges d'exploitation" value={`− ${fmt(charges)}`} sub />
              {loyerAnnuel > 0 && <Row label="Loyer bureau (déductible)" value={`− ${fmt(loyerAnnuel)}`} sub />}
              {fraisAnnuel > 0 && <Row label="Frais d'occupation remboursés (déductibles)" value={`− ${fmt(fraisAnnuel)}`} sub />}
              {cesuAnnuel > 0 && <Row label="CESU (déductible)" value={`− ${fmt(cesuAnnuel)}`} sub />}
              <Row label="Salaire brut président (déductible)" value={`− ${fmt(salaireBrut)}`} sub />
              <Row label={`Cotisations patronales (~${pctFr(TAUX_PATRONAL)})`} value={`− ${fmt(sasuIS_best.cotisPatronales)}`} sub />
              <Row label="Résultat fiscal" value={fmt(sasuIS_best.resultatFiscal)} bold />
              <SectionLbl mt="0.75rem">② Impôt sur les sociétés (IS)</SectionLbl>
              <Row label={`IS 15% sur les ${fmt(IS_PLAFOND)} premiers €`} value={`− ${fmt(Math.min(sasuIS_best.resultatFiscal, IS_PLAFOND) * IS_TAUX_REDUIT)}`} sub />
              {sasuIS_best.resultatFiscal > IS_PLAFOND && <Row label="IS 25% au-delà" value={`− ${fmt((sasuIS_best.resultatFiscal - IS_PLAFOND) * IS_TAUX_NORMAL)}`} sub />}
              <Row label="IS total" value={`− ${fmt(sasuIS_best.is)}`} red />
              <Row label="Résultat après IS (= dividendes)" value={fmt(sasuIS_best.dividendesBruts)} bold />
              <SectionLbl mt="0.75rem">③ IR personnel</SectionLbl>
              <Row label="Salaire net (−23% cotis. sal.)" value={fmt(sasuIS_best.salaireNet)} />
              <Row label="Abattement frais pros (10 %, min. 509 €, max. 14 555 €)" value={`− ${fmt(abattementFrais(sasuIS_best.salaireNet))}`} sub />
              {baremeGagne && <>
                <Row label="Dividendes bruts" value={`+ ${fmt(sasuIS_best.dividendesBruts)}`} />
                <Row label="Abattement 40 % et CSG déductible 6,8 %" value={`− ${fmt(sasuIS_best.dividendesBruts - sasuIS_best.dividendesImp)}`} sub />
              </>}
              <LoyerRows loyer={loyerAnnuel} />
              <Row label="Revenu fiscal de référence" value={fmt(sasuIS_best.revenuFiscal)} bold />
              <IrRows r={sasuIS_best} parts={parts} />
              {sasuIS_best.psFoncier > 0 && <Row label={`PS sur revenus fonciers ({pctFr(TAUX_PS_FONCIER)})`} value={`− ${fmt(sasuIS_best.psFoncier)}`} red />}
              <Row label="TMI" value={pct(sasuIS_best.tmi)} />
              {baremeGagne ? <>
                <SectionLbl mt="0.75rem">④ Dividendes (barème progressif, option 2OP)</SectionLbl>
                <Row label="Dividendes bruts (résultat après IS)" value={fmt(sasuIS_best.dividendesBruts)} />
                <Row label={`Prélèvements sociaux ${pctFr(TAUX_PS_PATRI)}`} value={`− ${fmt(sasuIS_best.psDividendes)}`} red />
                <Row label="Dividendes nets (avant IR)" value={fmt(sasuIS_best.dividendesNets)} bold />
              </> : <>
                <SectionLbl mt="0.75rem">④ Dividendes (flat tax {pctFr(PFU)})</SectionLbl>
                <Row label="Dividendes bruts (résultat après IS)" value={fmt(sasuIS_best.dividendesBruts)} />
                <Row label={`Flat tax PFU ${pctFr(PFU)}`} value={`− ${fmt(sasuIS_best.pfuDividendes)}`} red />
                <Row label="Dividendes nets" value={fmt(sasuIS_best.dividendesNets)} bold />
              </>}
              </DetailBlock>
              <NetBlock rows={[
                { label: "Salaire net", value: fmt(sasuIS_best.salaireNet) },
                { label: baremeGagne ? "Dividendes nets (après PS)" : "Dividendes nets (après PFU)", value: `+ ${fmt(sasuIS_best.dividendesNets)}` },
                ...(loyerAnnuel > 0 ? [{ label: "Loyer reçu (trésorerie)", value: `+ ${fmt(loyerAnnuel)}`, blue: true }] : []),
                ...(fraisAnnuel > 0 ? [{ label: "Frais d'occupation remboursés (exonérés)", value: `+ ${fmt(fraisAnnuel)}`, green: true }] : []),
                ...(cesuAnnuel > 0 ? [{ label: "CESU reçus (exonérés)", value: `+ ${fmt(cesuAnnuel)}`, green: true }] : []),
                ...(sasuIS_best.psFoncier > 0 ? [{ label: "PS sur revenus fonciers", value: `− ${fmt(sasuIS_best.psFoncier)}`, red: true }] : []),
                { label: autresRev > 0 ? "IR dû à l'activité" : "IR personnel", value: `− ${fmt(sasuIS_best.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(sasuIS_best.disponible), total: true },
              ]} />
            </CompareCard>

          </div>}
          {viewMode === "cards" && (
          <p style={{fontSize:"0.72rem", color:"#7a889c", marginTop:"0.5rem", textAlign:"center"}}>
            ℹ️ <strong>Net comparable</strong> : en SASU/EURL/IS, les charges d'exploitation (repas, logiciels, etc.) sont payées par la société avant impôt — elles s'ajoutent au pouvoir d'achat réel. En micro, elles sortent du net disponible personnel (ligne « Net comparable » du tableau).
          </p>
          )}

          <p className="disclaimer">
            Simulation indicative — barème IR {ANNEE_IMPOSITION} (revenus {ANNEE_REVENUS}).<br />
            L'IR déduit est le supplément d'impôt dû à l'activité, au-delà de celui des autres revenus du foyer.<br />
            <strong>SASU IR</strong> : assimilé salarié, ~{pctFr(TAUX_PATRONAL)} patronales, ~{pctFr(TAUX_SALARIAL)} salariales, abattement 10% frais pros sur salaire.<br />
            <strong>EURL IR</strong> : gérant TNS, cotisations ~{pctFr(TNS_SUR_NET)} de la rémunération nette, pas d'abattement 10%.<br />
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
        </main>
      </div>
    </>
  );
}
