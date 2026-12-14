import { useState, useId } from "react";
import { PLAFOND_MICRO } from "../lib/calculs";
import { fmt } from "../lib/format";
import { nomColonne } from "../lib/colonnes";
import { motifExclusion } from "../lib/simulation";

export const Tooltip = ({ children, lines }) => {
  const [show, setShow] = useState(false);
  if (!lines || lines.length === 0) return <>{children}</>;
  return (
    <span style={{position:"relative", cursor:"help", display:"inline-block"}}
      tabIndex={0} role="button" aria-expanded={show}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}
      onFocus={() => setShow(true)} onBlur={() => setShow(false)}
      onKeyDown={e => { if (e.key === "Escape") setShow(false); }}>
      {children}
      {show && <span role="tooltip" style={{
        position:"absolute", bottom:"calc(100% + 8px)", right:"-0.5rem",
        background:"#1e2736", border:"1px solid #c9a96e50",
        borderRadius:"10px", padding:"0.7rem 0.9rem",
        minWidth:"220px", zIndex:200,
        boxShadow:"0 8px 30px #00000080", whiteSpace:"nowrap",
      }}>
        {lines.map((l, i) => (
          <span key={i} style={{
            display:"flex", justifyContent:"space-between", gap:"1.5rem",
            fontSize:"0.76rem", lineHeight:"1.7",
            color: l.sub ? "#8493a8" : "#94a3b8",
            fontWeight: l.bold ? 700 : 400,
            borderTop: l.bold ? "1px solid #30363d" : "none",
            marginTop: l.bold ? "0.3rem" : 0,
            paddingTop: l.bold ? "0.3rem" : 0,
          }}>
            <span>{l.label}</span>
            <span style={{color: l.red ? "#f87171" : l.bold ? "#f8f5ee" : "#e2e8f0"}}>{l.value}</span>
          </span>
        ))}
      </span>}
    </span>
  );
};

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

export const Row = ({ label, value, bold, sub, green, red, blue }) => (
  <div className={["row", bold&&"bold", sub&&"sub", green&&"green", red&&"red", blue&&"blue"].filter(Boolean).join(" ")}>
    <span>{label}</span><span>{value}</span>
  </div>
);

export const SectionLbl = ({ children, mt }) => (
  <div className="section-lbl" style={mt ? { marginTop: mt } : {}}>{children}</div>
);

export const DetailBlock = ({ open, onToggle, children }) => (
  <div className="detail-block">
    <button className="detail-toggle" onClick={onToggle} aria-expanded={open}>
      <span>{open ? "Masquer le détail" : "Voir le détail"}</span>
      <span className={`detail-arrow${open ? " open" : ""}`}>▾</span>
    </button>
    {open && <div className="detail-content">{children}</div>}
  </div>
);

// Ligne IR d'une carte ; avec d'autres revenus, montre le calcul différentiel
export const IrRows = ({ r, parts }) => (
  <>
    {r.irSansActivite > 0 && <>
      <Row label="IR du foyer (autres revenus compris)" value={fmt(r.irFoyer)} sub />
      <Row label="IR sans l'activité" value={`− ${fmt(r.irSansActivite)}`} sub />
    </>}
    <Row label={`${r.irSansActivite > 0 ? "IR dû à l'activité" : "IR"} (${parts} part${parts>1?"s":""})`} value={`− ${fmt(r.ir)}`} red />
  </>
);

// Cellule « vs meilleur » ; un scénario exclu n'est pas comparé
export const EcartCell = ({ exclu, gagne, diff }) => {
  if (exclu) return <td>hors classement</td>;
  return <td className={gagne ? "zero" : "neg"}>{gagne ? "✓ meilleur" : `− ${fmt(Math.abs(diff))}`}</td>;
};

// Infobulle du badge « hypothèse » (colonne SASU IR à 0 % de prélèvements sociaux)
export const HYPOTHESE_PS0 = "0 % de prélèvements sociaux sur le bénéfice : position contestée par l'administration, qui applique 18,6 % au président non rémunéré (réponse ministérielle du 02/06/2026)";

export const MOTIFS = { tresorerie: "Trésorerie négative", plafond: "Plafond dépassé", activite: "Aucune activité" };

export const AlertePlafond = ({ tolere }) => (
  <div className="warn-block">
    {tolere
      ? <>⚠ Plafond micro BNC dépassé ({fmt(PLAFOND_MICRO)}), déclaré ponctuel : la micro reste classée. Le régime n'est conservé que si le chiffre d'affaires repasse sous le plafond l'année suivante ; deux années consécutives au-dessus entraînent la sortie au 1<sup>er</sup> janvier suivant. L'année de création, le plafond est ajusté au prorata du temps d'activité.</>
      : <>⚠ Plafond micro BNC dépassé ({fmt(PLAFOND_MICRO)}) : la micro est exclue du classement, car un dépassement chaque année la rend inaccessible. Un dépassement isolé est toléré (sortie seulement après deux années consécutives) : cochez « dépassement ponctuel » pour la classer.</>}
  </div>
);

export const CompareCard = ({ icon, title, rang, r, children }) => {
  const motif = motifExclusion(r);
  return (
    <div className={`compare-card ${motif ? "excluded" : `rank${rang}`}`}>
      <div className="compare-header">
        <span>{icon}</span><h2>{title}</h2>
        {motif
          ? <><span className="rank-badge r4">Hors classement</span><span className="warn-badge">⚠ {MOTIFS[motif]}</span></>
          : <span className={`rank-badge r${rang}`}>#{rang}</span>}
        {!motif && r.depassePlafond && <span className="warn-badge" title="Dépassement déclaré ponctuel : toléré une année">⚠ Plafond dépassé (ponctuel)</span>}
      </div>
      {motif === "tresorerie" && <div className="warn-block card-warn">
        ⚠ La société ne peut pas financer ce scénario : il manque <strong>{fmt(-r.tresorerie)}</strong> (CA − charges − loyer − CESU − salaire − cotisations). Le net ci-dessous n'est pas réalisable.
      </div>}
      {children}
    </div>
  );
};

export const NetBlock = ({ rows }) => (
  <div className="net-block">
    <div className="net-block-title">③ Net disponible</div>
    {rows.map((r, i) => (
      <div key={i} className={["row", r.total&&"total", r.sub&&"sub", r.red&&"red", r.blue&&"blue"].filter(Boolean).join(" ")}>
        <span>{r.label}</span><span>{r.value}</span>
      </div>
    ))}
  </div>
);


// Résumé flottant : le meilleur choix reste visible pendant la saisie.
// Si le gagnant repose sur une hypothèse à confirmer, c'est le meilleur choix hors hypothèse qui est mis en avant.
export const Synthese = ({ synthese }) => {
  const { gagnant, deuxieme, ecart, gagnantFiable, deuxiemeFiable, ecartFiable, exclus } = synthese;
  const reference = gagnant?.hypothese ? gagnant : null;           // scénario de référence, relégué en second plan
  const principal = reference ? gagnantFiable : gagnant;           // option mise en avant
  const suivant   = reference ? deuxiemeFiable : deuxieme;
  const ecartPrincipal = reference ? ecartFiable : ecart;
  return (
    <section className="synthese" aria-label="Synthèse : meilleur choix" aria-live="polite">
      {principal ? (
        <>
          <div className="synthese-main">
            <span className="synthese-lbl">{reference ? "Meilleur choix hors hypothèse" : "Meilleur net"}</span>
            <strong className="synthese-nom">{nomColonne(principal)}</strong>
            <span className="synthese-mois-fort">{fmt(principal.comparable / 12)} / mois</span>
            <span className="synthese-val">{fmt(principal.comparable)} / an</span>
            {ecartPrincipal !== null && <span className="synthese-ecart">+ {fmt(ecartPrincipal)} vs {nomColonne(suivant)}</span>}
          </div>
          {reference && (
            <div className="synthese-sub">
              Scénario de référence <span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span>{" "}
              <strong>{nomColonne(reference)}</strong> : {fmt(reference.comparable / 12)} / mois · {fmt(reference.comparable)} / an
              {" "}(+ {fmt(reference.comparable - principal.comparable)}, hypothèse contestée par l'administration)
            </div>
          )}
        </>
      ) : (
        <div className="synthese-main">
          <strong className="synthese-nom">{gagnant ? nomColonne(gagnant) : "Aucun scénario classable"}</strong>
          {gagnant ? (
            <>
              <span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span>
              <span className="synthese-mois-fort">{fmt(gagnant.comparable / 12)} / mois</span>
              <span className="synthese-ecart">Seul scénario classable, et il repose sur une hypothèse à confirmer.</span>
            </>
          ) : (
            <span className="synthese-ecart">CA nul, trésorerie négative ou plafond dépassé : voir les alertes ci-dessous.</span>
          )}
        </div>
      )}
      {exclus.length > 0 && (
        <div className="synthese-sub">
          Hors classement : {exclus.map(({ colonne, motif }) => `${nomColonne(colonne)} (${MOTIFS[motif].toLowerCase()})`).join(" · ")}
        </div>
      )}
    </section>
  );
};
