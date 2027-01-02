import { useState, useId, useEffect } from "react";
import { PLAFOND_MICRO } from "../lib/calculs";
import { fmt } from "../lib/format";
import { nomColonne, noteRemuneration } from "../lib/colonnes";
import { motifExclusion } from "../lib/simulation";
import { infobulle } from "./lignes.js";
import { estPartagee } from "../lib/storage";

// Rappel, à côté du résultat, que la page montre un lien partagé : il reste visible une fois le bandeau sorti de l'écran
export const EtiquettePartage = ({ mode, texte = "Simulation reçue" }) => (estPartagee(mode) ? (
  <span className="etiquette-partage">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
    {texte}
  </span>
) : null);

// `discret` : pas de soulignement pointillé, pour un montant sans décomposition
export const Tooltip = ({ children, lines, discret }) => {
  const [show, setShow] = useState(false);
  if (!lines || lines.length === 0) return <>{children}</>;
  return (
    <span className={discret ? "tip discret" : "tip"}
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
// `optionnel` : un champ vide vaut null (montant non saisi), distinct de 0
export const NumInput = ({ id, value, onChange, optionnel = false, ...rest }) => {
  const [texte, setTexte] = useState(value === null || (!optionnel && value === 0) ? "" : String(value));
  // si la valeur change de l'extérieur (ex. CA recalculé depuis TJM × jours), on l'affiche
  const lu = optionnel && texte === "" ? null : Number(texte);
  const affiche = lu === value ? texte : String(value ?? "");
  return (
    <input id={id} type="number" inputMode="decimal" min={0} value={affiche} {...rest}
      onChange={e => {
        setTexte(e.target.value);
        const n = Number(e.target.value);
        onChange(optionnel && e.target.value === "" ? null : Number.isFinite(n) ? Math.max(0, n) : 0);
      }} />
  );
};

export const Field = ({ label, hint, value, onChange, highlight, optionnel, prefix = "€", suffix, placeholder = "0" }) => {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}{hint && <span className="hint">{hint}</span>}</label>
      <div className={`input-wrap${highlight ? " input-highlight" : ""}`}>
        <span className="prefix" aria-hidden="true">{prefix}</span>
        <NumInput id={id} value={value} onChange={onChange} placeholder={placeholder} optionnel={optionnel} />
        {suffix && <span className="suffix" aria-hidden="true">{suffix}</span>}
      </div>
    </div>
  );
};

// Signale que la rémunération du gérant a été choisie par le simulateur
export const NoteRemuneration = ({ colonne }) => {
  const note = noteRemuneration(colonne);
  return note && <span className="note-auto">{note}</span>;
};

// Cellule « vs meilleur » ; un scénario exclu n'est pas comparé
export const EcartCell = ({ exclu, gagne, diff }) => {
  if (exclu) return <td>hors classement</td>;
  if (gagne) return <td className="zero">✓ meilleur</td>;
  return <td className="neg"><Tooltip lines={infobulle({ annuel: diff })} discret>− {fmt(Math.abs(diff))}</Tooltip></td>;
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
    <strong>Trésorerie insuffisante.</strong> La société ne peut pas financer {colonnes.map(c => `${nomColonne(c)} (il manque ${fmt(-c.r.tresorerie)})`).join(", ")} : CA − charges − loyer − frais − CESU − salaire ou rémunération − cotisations est négatif. Ce net n'est pas réalisable, le scénario est exclu du classement.
  </div>
);

// Résumé du meilleur choix : grande carte (collée en haut sur ordinateur) et barre compacte sur mobile.
export const SyntheseMini = ({ synthese, variante }) => {
  const principal = synthese.gagnant;
  if (!principal) return null;
  return (
    <div className={`synthese-mini ${variante}`} aria-hidden="true">
      <div>
        <div className="synthese-lbl">Meilleur choix <EtiquettePartage mode="simulateur" texte={variante === "bureau" ? undefined : "Reçue"} /></div>
        <div className="synthese-mini-nom">{nomColonne(principal)}{principal.hypothese && <> <span className="hyp-badge">hypothèse</span></>}</div>
        <NoteRemuneration colonne={principal} />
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
  const { gagnant, deuxieme, ecart, exclus } = synthese;
  return (
    <section className="synthese" aria-label="Synthèse : meilleur choix" aria-live="polite">
      <div className="synthese-main">
        {gagnant ? (
          <>
            <span className="synthese-lbl">Meilleur choix <EtiquettePartage mode="simulateur" /></span>
            <strong className="synthese-nom">{nomColonne(gagnant)}</strong>
            {gagnant.hypothese && <span className="hyp-badge" title={HYPOTHESE_PS0}>Hypothèse contestée</span>}
            <NoteRemuneration colonne={gagnant} />
            <span className="synthese-mois-fort">{fmt(gagnant.comparable / 12)} <small>net / mois</small></span>
            <span className="synthese-val">
              {fmt(gagnant.comparable)} / an
              {ecart !== null && <> · <span className="synthese-ecart">+ {fmt(ecart)}</span> vs {nomColonne(deuxieme)}</>}
            </span>
          </>
        ) : (
          <>
            <span className="synthese-lbl">Meilleur choix</span>
            <strong className="synthese-nom">Aucun scénario classable</strong>
            <span className="synthese-val">CA nul, trésorerie négative ou plafond dépassé : voir les alertes ci-dessous.</span>
          </>
        )}
        {exclus.length > 0 && (
          <p className="synthese-sub">
            Hors classement : {exclus.map(({ colonne, motif }) => `${nomColonne(colonne)} (${MOTIFS[motif].toLowerCase()})`).join(" · ")}
          </p>
        )}
      </div>
    </section>
  );
};

// Classement en barres, du meilleur net au moins bon ; exclus et hypothèses signalés
// (une hypothèse choisie par l'utilisateur est classée comme les autres)
export const Classement = ({ cols, synthese }) => {
  const principal = synthese.gagnant;
  const max = Math.max(...cols.map(c => c.comparable), 1);
  const lignes = [...cols].sort((a, b) => b.comparable - a.comparable).map(c => {
    const motif = motifExclusion(c.r);
    const etat = motif ? "exclu" : c === principal ? "best" : "";
    const mention = [motif ? "hors classement" : c === principal ? "meilleur choix" : null, c.hypothese ? "hypothèse" : null].filter(Boolean).join(" · ");
    const delta = !motif && principal && c !== principal ? c.comparable - principal.comparable : null;
    return { c, etat, mention, delta, largeur: `${Math.max(0, c.comparable / max) * 100}%` };
  });
  return (
    <ol className="classement">
      {lignes.map(({ c, etat, mention, delta, largeur }) => (
        <li key={c.key} className={etat}>
          <span className="cl-nom">{nomColonne(c)}{mention && <small>{mention}</small>}<NoteRemuneration colonne={c} /></span>
          <span className="cl-track" aria-hidden="true"><span className="cl-bar" style={{ width: largeur, display: "block" }} /></span>
          <span className="cl-val">{fmt(c.comparable)}{delta !== null && delta < 0 && <span className="cl-delta">− {fmt(-delta)}</span>}</span>
        </li>
      ))}
    </ol>
  );
};

// Détail du calcul sur mobile : un statut à la fois, choisi par pastilles, au lieu du tableau large
export const DetailMobile = ({ cols, principal, motifs, lignes }) => {
  const [choix, setChoix] = useState(null);
  const c = cols.find(col => col.key === choix) ?? principal ?? cols[0];
  if (!c) return null;
  const i = cols.indexOf(c);
  const ecart = principal && c !== principal && !motifs[i] ? c.comparable - principal.comparable : null;
  const rendre = l => {
    if (l.section) return <li key={l.section} className="dm-section">{l.section}</li>;
    const { texte, detail, classe, annuel } = l.cellules[i];
    if (texte === null) return null;
    const rang = <><span className="dm-label">{l.label}</span><span className={`dm-val${classe === "red" || classe === "deficit" ? " neg" : ""}${/\d/.test(texte) ? "" : " long"}`}>{texte}</span></>;
    return (
      <li key={l.key} className="dm-ligne">
        {detail ? (
          <details key={c.key}>
            <summary className="dm-rang">{rang}</summary>
            <div className="dm-detail">
              {infobulle({ detail, annuel }).map((d, n) => (
                <span key={n} className={`tip-line${d.sub ? " sub" : ""}${d.bold ? " bold" : ""}`}>
                  <span>{d.label}</span><span className={`v${d.red ? " red" : ""}`}>{d.value}</span>
                </span>
              ))}
            </div>
          </details>
        ) : <div className="dm-rang">{rang}</div>}
      </li>
    );
  };
  // Après le net : seulement si le statut affiché y a une valeur, pour ne pas laisser un titre seul
  const apres = lignes.filter(l => l.apresNet);
  const suite = apres.some(l => !l.section && l.cellules[i].texte !== null) ? apres : [];
  return (
    <div className="detail-mobile">
      <div className="chips" role="group" aria-label="Statut affiché">
        {cols.map(col => (
          <button key={col.key} type="button" className={`chip${col === c ? " active" : ""}`} aria-pressed={col === c}
            onClick={() => setChoix(col.key)}>{nomColonne(col)}</button>
        ))}
      </div>
      <NoteRemuneration colonne={c} />
      {(c.hypothese || motifs[i]) && (
        <p className="detail-mobile-note">
          {c.hypothese ? "Hypothèse contestée par l'administration." : `Hors classement : ${MOTIFS[motifs[i]].toLowerCase()}.`}
        </p>
      )}
      <ul>
        {lignes.filter(l => !l.apresNet).map(rendre)}
        <li className="dm-ligne dm-total">
          <div className="dm-rang">
            <span className="dm-label">Net / an<small>≈ {fmt(c.comparable / 12)} / mois</small></span>
            <span className="dm-val">{fmt(c.comparable)}{ecart !== null && <small className={ecart >= 0 ? "pos" : "neg"}>{ecart >= 0 ? "+" : "−"} {fmt(Math.abs(ecart))} vs {nomColonne(principal)}</small>}</span>
          </div>
        </li>
        {suite.map(rendre)}
      </ul>
    </div>
  );
};
