import { useState, useId } from "react";
import { PLAFOND_MICRO } from "../lib/calculs.js";
import { fmt } from "../lib/format.js";
import { motifExclusion } from "../lib/simulation.js";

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

export const Field = ({ label, hint, value, onChange, highlight, prefix = "€", placeholder }) => {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}{hint && <span className="hint">{hint}</span>}</label>
      <div className={`input-wrap${highlight ? " input-highlight" : ""}`}>
        <span className="prefix" aria-hidden="true">{prefix}</span>
        <NumInput id={id} value={value} onChange={onChange} placeholder={placeholder} />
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

export const MOTIFS = { tresorerie: "Trésorerie négative", plafond: "Plafond dépassé", activite: "Aucune activité" };
export const pctFr = n => (n * 100).toFixed(1).replace(".", ",").replace(/,0$/, "") + " %";

export const AlertePlafond = () => (
  <div className="warn-block">
    ⚠ Plafond micro BNC dépassé ({fmt(PLAFOND_MICRO)}) : la micro est exclue du classement. La simulation porte sur une seule année : en pratique, la sortie du régime suit un dépassement sur deux années, avec prorata la première année (règle à confirmer).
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

