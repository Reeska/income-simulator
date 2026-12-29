import { useState, useId, useEffect } from "react";
import { PLAFOND_MICRO } from "../lib/calculs";
import { fmt } from "../lib/format";
import { nomColonne, principalDe } from "../lib/colonnes";
import { motifExclusion } from "../lib/simulation";

export const Tooltip = ({ children, lines }) => {
  const [show, setShow] = useState(false);
  if (!lines || lines.length === 0) return <>{children}</>;
  return (
    <span className="tip"
      tabIndex={0} role="button" aria-expanded={show}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}
      onFocus={() => setShow(true)} onBlur={() => setShow(false)}
      onKeyDown={e => { if (e.key === "Escape") setShow(false); }}>
      {children}
      {show && <span role="tooltip" className="tip-box">
        {lines.map((l, i) => (
          <span key={i} className={`tip-line${l.sub ? " sub" : ""}${l.bold ? " bold" : ""}`}>
            <span>{l.label}</span>
            <span className={`v${l.red ? " red" : ""}`}>{l.value}</span>
          </span>
        ))}
      </span>}
    </span>
  );
};

// En-tête d'une carte de saisie : icône, titre numéroté, rôle de la section
const ICONES = {
  activite: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
  foyer: <><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></>,
  societe: <><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16" /><path d="M15 10h4a1 1 0 0 1 1 1v10" /><path d="M8 8h3M8 12h3M8 16h3" /><path d="M2 21h20" /></>,
};

export const CardHead = ({ icone, numero, titre, children, id, corpsId, ouvert = true, onBasculer, resume }) => (
  <div className={`card-head${ouvert ? "" : " ferme"}`}>
    <span className="card-icon" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONES[icone]}</svg>
    </span>
    <div className="card-head-text">
      <h2 id={id}><span>{numero}.</span> {titre}</h2>
      {children && <p className="card-role">{children}</p>}
      {resume && <p className="card-resume">{resume}</p>}
    </div>
    {onBasculer && (
      <button type="button" className="card-toggle" aria-expanded={ouvert} aria-controls={corpsId}
        aria-label={`${ouvert ? "Replier" : "Déplier"} la section ${titre}`} onClick={onBasculer}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    )}
  </div>
);

// Champ numérique : garde la saisie brute (champ vidable, pas de « 0900 »), borne à ≥ 0
export const NumInput = ({ id, value, onChange, ...rest }) => {
  const [texte, setTexte] = useState(value === 0 ? "" : String(value));
  // si la valeur change de l'extérieur (ex. CA recalculé depuis TJM × jours), on l'affiche
  const affiche = Number(texte) === value ? texte : String(value);
  return (
    <input id={id} type="number" inputMode="decimal" min={0} value={affiche} {...rest}
      onChange={e => {
        setTexte(e.target.value);
        const n = Number(e.target.value);
        onChange(Number.isFinite(n) ? Math.max(0, n) : 0);
      }} />
  );
};

export const Field = ({ label, hint, value, onChange, highlight, prefix = "€", suffix, placeholder = "0" }) => {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}{hint && <span className="hint">{hint}</span>}</label>
      <div className={`input-wrap${highlight ? " input-highlight" : ""}`}>
        <span className="prefix" aria-hidden="true">{prefix}</span>
        <NumInput id={id} value={value} onChange={onChange} placeholder={placeholder} />
        {suffix && <span className="suffix" aria-hidden="true">{suffix}</span>}
      </div>
    </div>
  );
};

// Cellule « vs meilleur » ; un scénario exclu n'est pas comparé
export const EcartCell = ({ exclu, gagne, diff }) => {
  if (exclu) return <td>hors classement</td>;
  if (gagne) return <td className="zero">✓ meilleur</td>;
  // un scénario d'hypothèse peut dépasser le meilleur choix : on montre l'écart sans le classer
  if (diff > 0) return <td className="hyp-diff">+ {fmt(diff)}<span className="col-sub">hypothèse</span></td>;
  return <td className="neg">− {fmt(Math.abs(diff))}</td>;
};

// Infobulle du badge « hypothèse » (colonne SASU IR à 0 % de prélèvements sociaux)
export const HYPOTHESE_PS0 = "0 % de prélèvements sociaux sur le bénéfice : position contestée par l'administration, qui applique 18,6 % au président non rémunéré (réponse ministérielle du 02/06/2026)";

export const MOTIFS = { tresorerie: "Trésorerie négative", plafond: "Plafond dépassé", activite: "Aucune activité" };

export const AlertePlafond = ({ tolere }) => (
  <div className="warn-block">
    {tolere
      ? <><strong>Plafond micro BNC dépassé ({fmt(PLAFOND_MICRO)}), déclaré ponctuel</strong> : la micro reste classée. Le régime n'est conservé que si le chiffre d'affaires repasse sous le plafond l'année suivante ; deux années consécutives au-dessus entraînent la sortie au 1<sup>er</sup> janvier suivant. L'année de création, le plafond est ajusté au prorata du temps d'activité.</>
      : <><strong>Plafond micro BNC dépassé ({fmt(PLAFOND_MICRO)})</strong> : la micro est exclue du classement, car un dépassement chaque année la rend inaccessible. Un dépassement isolé est toléré (sortie seulement après deux années consécutives) : cochez « dépassement ponctuel » pour la classer.</>}
  </div>
);

// Scénarios que la société ne peut pas financer : le net affiché n'est pas réalisable
export const AlerteTresorerie = ({ colonnes }) => (
  <div className="warn-block">
    <strong>Trésorerie insuffisante.</strong> La société ne peut pas financer {colonnes.map(c => `${nomColonne(c)} (il manque ${fmt(-c.r.tresorerie)})`).join(", ")} : CA − charges − loyer − frais − CESU − salaire − cotisations est négatif. Ce net n'est pas réalisable, le scénario est exclu du classement.
  </div>
);

// Résumé du meilleur choix : grande carte (collée en haut sur ordinateur) et barre compacte sur mobile.
// Si le gagnant repose sur une hypothèse à confirmer, c'est le meilleur choix hors hypothèse qui est mis en avant.
// Même libellé que la grande carte : une hypothèse n'est jamais présentée comme un simple « Meilleur choix »
export const SyntheseMini = ({ synthese, variante }) => {
  const fiable = principalDe(synthese);
  const principal = fiable ?? synthese.gagnant;
  if (!principal) return null;
  const libelle = !fiable ? "Seul scénario classable" : synthese.gagnant.hypothese ? "Meilleur choix hors hypothèse" : "Meilleur choix";
  return (
    <div className={`synthese-mini ${variante}`} aria-hidden="true">
      <div>
        <div className="synthese-lbl">{libelle}</div>
        <div className="synthese-mini-nom">{nomColonne(principal)}{principal.hypothese && <> <span className="hyp-badge">hypothèse</span></>}</div>
      </div>
      <div className="synthese-mini-val">{fmt(principal.comparable / 12)} <small>/ mois</small></div>
    </div>
  );
};

// Sur ordinateur : barre compacte affichée seulement une fois la grande carte sortie de l'écran par le haut
export const SyntheseCollee = ({ synthese, cible }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observateur = new IntersectionObserver(([e]) => setVisible(!e.isIntersecting && e.boundingClientRect.top < 0));
    observateur.observe(cible.current);
    return () => observateur.disconnect();
  }, [cible]);
  return <div className="synthese-collee">{visible && <SyntheseMini synthese={synthese} variante="bureau" />}</div>;
};

export const Synthese = ({ synthese }) => {
  const { gagnant, deuxieme, ecart, gagnantFiable, deuxiemeFiable, ecartFiable, exclus } = synthese;
  const reference = gagnant?.hypothese ? gagnant : null;           // scénario de référence, relégué en second plan
  const principal = reference ? gagnantFiable : gagnant;           // option mise en avant
  const suivant   = reference ? deuxiemeFiable : deuxieme;
  const ecartPrincipal = reference ? ecartFiable : ecart;
  const horsClassement = exclus.length > 0 && (
    <p className="synthese-sub">
      Hors classement : {exclus.map(({ colonne, motif }) => `${nomColonne(colonne)} (${MOTIFS[motif].toLowerCase()})`).join(" · ")}
    </p>
  );
  return (
    <section className="synthese" aria-label="Synthèse : meilleur choix" aria-live="polite">
      <div className="synthese-main">
        {principal ? (
          <>
            <span className="synthese-lbl">{reference ? "Meilleur choix hors hypothèse" : "Meilleur choix"}</span>
            <strong className="synthese-nom">{nomColonne(principal)}</strong>
            <span className="synthese-mois-fort">{fmt(principal.comparable / 12)} <small>net / mois</small></span>
            <span className="synthese-val">
              {fmt(principal.comparable)} / an
              {ecartPrincipal !== null && <> · <span className="synthese-ecart">+ {fmt(ecartPrincipal)}</span> vs {nomColonne(suivant)}</>}
            </span>
          </>
        ) : gagnant ? (
          <>
            <span className="synthese-lbl">Seul scénario classable</span>
            <strong className="synthese-nom">{nomColonne(gagnant)}</strong>
            <span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span>
            <span className="synthese-mois-fort">{fmt(gagnant.comparable / 12)} <small>net / mois</small></span>
            <span className="synthese-val">Il repose sur une hypothèse à confirmer.</span>
          </>
        ) : (
          <>
            <span className="synthese-lbl">Meilleur choix</span>
            <strong className="synthese-nom">Aucun scénario classable</strong>
            <span className="synthese-val">CA nul, trésorerie négative ou plafond dépassé : voir les alertes ci-dessous.</span>
          </>
        )}
        {!reference && horsClassement}
      </div>
      {reference && principal && (
        <div className="synthese-ref">
          <span className="hyp-badge" title={HYPOTHESE_PS0}>Hypothèse contestée</span>
          <span className="synthese-ref-nom">{nomColonne(reference)}</span>
          <span className="synthese-ref-val">{fmt(reference.comparable / 12)} <small>/ mois</small></span>
          <p className="synthese-sub">
            + {fmt(reference.comparable - principal.comparable)} / an si aucun prélèvement social n'est dû sur le bénéfice.
            L'administration applique 18,6 % au président non rémunéré : scénario de référence seulement.
          </p>
          {horsClassement}
        </div>
      )}
    </section>
  );
};

// Classement en barres, du meilleur net au moins bon ; exclus et hypothèses signalés
export const Classement = ({ cols, synthese }) => {
  const principal = principalDe(synthese);
  const max = Math.max(...cols.map(c => c.comparable), 1);
  const lignes = [...cols].sort((a, b) => b.comparable - a.comparable).map(c => {
    const motif = motifExclusion(c.r);
    const etat = motif ? "exclu" : c.hypothese ? "hyp" : c === principal ? "best" : "";
    const mention = motif ? "hors classement" : c.hypothese ? "hypothèse" : c === principal ? "meilleur choix" : null;
    const delta = !motif && !c.hypothese && principal && c !== principal ? c.comparable - principal.comparable : null;
    return { c, etat, mention, delta, largeur: `${Math.max(0, c.comparable / max) * 100}%` };
  });
  return (
    <ol className="classement">
      {lignes.map(({ c, etat, mention, delta, largeur }) => (
        <li key={c.key} className={etat}>
          <span className="cl-nom">{nomColonne(c)}{mention && <small>{mention}</small>}</span>
          <span className="cl-track" aria-hidden="true"><span className="cl-bar" style={{ width: largeur, display: "block" }} /></span>
          <span className="cl-val">{fmt(c.comparable)}{delta !== null && delta < 0 && <span className="cl-delta">− {fmt(-delta)}</span>}</span>
        </li>
      ))}
    </ol>
  );
};

// Détail du calcul sur mobile : un statut à la fois, choisi par pastilles, au lieu du tableau large
export const DetailMobile = ({ cols, principal, motifs, lignes, autresRev }) => {
  const [choix, setChoix] = useState(null);
  const c = cols.find(col => col.key === choix) ?? principal ?? cols[0];
  if (!c) return null;
  const i = cols.indexOf(c);
  const ecart = principal && c !== principal && !motifs[i] ? c.comparable - principal.comparable : null;
  return (
    <div className="detail-mobile">
      <div className="chips" role="group" aria-label="Statut affiché">
        {cols.map(col => (
          <button key={col.key} type="button" className={`chip${col === c ? " active" : ""}`} aria-pressed={col === c}
            onClick={() => setChoix(col.key)}>{nomColonne(col)}</button>
        ))}
      </div>
      {(c.hypothese || motifs[i]) && (
        <p className="detail-mobile-note">
          {c.hypothese ? "Scénario de référence : hypothèse contestée par l'administration." : `Hors classement : ${MOTIFS[motifs[i]].toLowerCase()}.`}
        </p>
      )}
      <ul>
        {lignes.map(l => {
          if (l.section) return <li key={l.section} className="dm-section">{l.section}</li>;
          const { texte, detail, classe } = l.cellules[i];
          if (texte === null) return null;
          const rang = <><span className="dm-label">{l.label}</span><span className={`dm-val${classe === "red" || classe === "deficit" ? " neg" : ""}${/\d/.test(texte) ? "" : " long"}`}>{texte}</span></>;
          return (
            <li key={l.key} className="dm-ligne">
              {detail ? (
                <details key={c.key}>
                  <summary className="dm-rang">{rang}</summary>
                  <div className="dm-detail">
                    {detail.map((d, n) => (
                      <span key={n} className={`tip-line${d.sub ? " sub" : ""}${d.bold ? " bold" : ""}`}>
                        <span>{d.label}</span><span className={`v${d.red ? " red" : ""}`}>{d.value}</span>
                      </span>
                    ))}
                  </div>
                </details>
              ) : <div className="dm-rang">{rang}</div>}
            </li>
          );
        })}
        {autresRev > 0 && (
          <li className="dm-ligne">
            <div className="dm-rang">
              <span className="dm-label">Net après impôt total du foyer<small style={{ display: "block" }}>≈ {fmt(c.netFoyer / 12)} / mois</small></span>
              <span className="dm-val">{fmt(c.netFoyer)}</span>
            </div>
          </li>
        )}
        <li className="dm-ligne dm-total">
          <div className="dm-rang">
            <span className="dm-label">Net / an<small>≈ {fmt(c.comparable / 12)} / mois</small></span>
            <span className="dm-val">{fmt(c.comparable)}{ecart !== null && <small className={ecart >= 0 ? "pos" : "neg"}>{ecart >= 0 ? "+" : "−"} {fmt(Math.abs(ecart))} vs {nomColonne(principal)}</small>}</span>
          </div>
        </li>
      </ul>
    </div>
  );
};
