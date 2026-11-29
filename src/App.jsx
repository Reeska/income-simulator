import { useState, useMemo } from "react";

// ── Barème IR 2024 ─────────────────────────────────────────────────────────
const TRANCHES = [
  { min: 0,        max: 11294,   taux: 0    },
  { min: 11294,    max: 28797,   taux: 0.11 },
  { min: 28797,    max: 82341,   taux: 0.30 },
  { min: 82341,    max: 177106,  taux: 0.41 },
  { min: 177106,   max: Infinity, taux: 0.45 },
];

function calcIR(revenuImposable, parts) {
  const base = revenuImposable / parts;
  let impot = 0;
  for (const t of TRANCHES) {
    if (base <= t.min) break;
    impot += (Math.min(base, t.max) - t.min) * t.taux;
  }
  return Math.max(0, impot * parts);
}
function getTMI(revenuFiscal, parts) {
  return TRANCHES.slice().reverse().find(t => revenuFiscal / parts > t.min)?.taux ?? 0;
}

// ── SASU à l'IR — assimilé salarié ────────────────────────────────────────
const TAUX_PATRONAL = 0.45;
const TAUX_SALARIAL = 0.23;
const ABATT_FRAIS   = 0.10;
const TAUX_PS_PRO   = 0.097;  // activité professionnelle
const TAUX_PS_PATRI = 0.186;  // patrimoine — LFSS 2026 (ex 17,2%)

// SASU à l'IR : régime transparent
// Le salaire du président n'est PAS déductible du BNC fiscal (réintégré avant imposition)
// Les cotisations sociales restent dues (flux trésorerie réels)
// BNC fiscal = CA - charges - loyer - cesu
// Disponible = CA - charges - cotisPatronales - cotisSalariales + loyer + cesu - IR
function calcSasu(ca, charges, loyer, cesu, salaireBrut, autresRev, parts, tauxPS) {
  const cotisPatronales = salaireBrut * TAUX_PATRONAL;
  const cotisSalariales = salaireBrut * TAUX_SALARIAL;
  const salaireNet      = salaireBrut - cotisSalariales;
  // BNC fiscal : salaire non déductible
  const bicFiscal       = Math.max(0, ca - charges - loyer - cesu);
  // Base IR : BIC + loyer imposable (micro-foncier 70%) + autres revenus
  const loyerImp        = loyerImposable(loyer);
  const revenuFiscal    = Math.max(0, bicFiscal + loyerImp + autresRev);
  const ir              = calcIR(revenuFiscal, parts);
  const ps              = bicFiscal * tauxPS;
  // Trésorerie réelle : on déduit les cotisations sociales (flux cash)
  const tresoAvantIR    = ca - charges - cotisPatronales - cotisSalariales;
  const disponible      = tresoAvantIR - ir - ps;
  // Note : loyer et cesu se neutralisent (charge société = revenu personnel)
  return { cotisPatronales, cotisSalariales, salaireNet, bicFiscal, loyerImp, tresoAvantIR, ps, revenuFiscal, ir, disponible,
           tmi: getTMI(revenuFiscal, parts) };
}

// ── EURL à l'IR — gérant TNS ─────────────────────────────────────────────
// En EURL à l'IR (régime transparent), la rémunération du gérant N'EST PAS
// déductible du BIC. L'intégralité du bénéfice est imposable au nom du gérant.
// Le gérant paie ses cotisations TNS sur ce bénéfice net.
// Cotis TNS ≈ 45 % du net → net = BIC / 1.45 ; cotis = BIC × 0.45/1.45
const TNS_SUR_NET = 0.45;

function calcEurl(ca, charges, loyer, cesu, autresRev, parts) {
  const bicBrut      = Math.max(0, ca - charges - loyer - cesu); // rémunération NON déductible
  const bicNet       = bicBrut / (1 + TNS_SUR_NET);       // net après cotis TNS
  const cotisTNS     = bicBrut - bicNet;
  // loyer reçu = revenu foncier imposable personnellement
  const loyerImp     = loyerImposable(loyer);
  const revenuFiscal = Math.max(0, bicNet + autresRev + loyerImp);
  const ir           = calcIR(revenuFiscal, parts);
  const disponible   = bicNet + loyer + cesu - ir;
  return { cotisTNS, bicBrut, bicNet, loyerImp, revenuFiscal, ir, disponible,
           tmi: getTMI(revenuFiscal, parts) };
}

// ── Micro-entreprise BNC ───────────────────────────────────────────────────
const ABATT_BNC     = 0.34;
const COTIS_MICRO   = 0.246;
const PLAFOND_MICRO = 77700;

// En micro, pas de personne morale distincte → pas de convention de mise à disposition possible
function calcMicro(ca, autresRev, parts) {
  const cotisSociales  = ca * COTIS_MICRO;
  const revenuNet      = ca - cotisSociales;
  const baseIR         = ca * (1 - ABATT_BNC);
  const revenuFiscal   = Math.max(0, baseIR + autresRev);
  const ir             = calcIR(revenuFiscal, parts);
  const disponible     = revenuNet - ir;
  return { cotisSociales, revenuNet, baseIR, revenuFiscal, ir, disponible,
           tmi: getTMI(revenuFiscal, parts), depassePlafond: ca > PLAFOND_MICRO };
}

// ── SASU à l'IS ────────────────────────────────────────────────────────────
// Salaire déductible du résultat → réduit l'assiette IS
// IS : 15% sur les 42 500 premiers €, 25% au-delà
// Dividendes : flat tax 30% (PFU) sur le résultat après IS
// Loyer : charge déductible société, revenu foncier personnel (micro-foncier −30%)
const IS_TAUX_REDUIT  = 0.15;
const IS_TAUX_NORMAL  = 0.25;
const IS_PLAFOND      = 42500;
const PFU             = 0.314;  // flat tax dividendes — LFSS 2026 (ex 30%)

function calcIS(resultat) {
  if (resultat <= 0) return 0;
  const baseReduit = Math.min(resultat, IS_PLAFOND);
  const baseNormal = Math.max(0, resultat - IS_PLAFOND);
  return baseReduit * IS_TAUX_REDUIT + baseNormal * IS_TAUX_NORMAL;
}

function calcSasuIS(ca, charges, loyer, cesu, salaireBrut, autresRev, parts) {
  const cotisPatronales = salaireBrut * TAUX_PATRONAL;
  const cotisSalariales = salaireBrut * TAUX_SALARIAL;
  const salaireNet      = salaireBrut - cotisSalariales;
  // Résultat fiscal : salaire ET cotisations patronales déductibles
  const resultatFiscal  = Math.max(0, ca - charges - loyer - cesu - salaireBrut - cotisPatronales);
  const is              = calcIS(resultatFiscal);
  const resultatApresIS = resultatFiscal - is;
  // Dividendes = résultat après IS distribué en totalité (hypothèse simulateur)
  const dividendesBruts = resultatApresIS;
  const pfuDividendes   = dividendesBruts * PFU;
  const dividendesNets  = dividendesBruts - pfuDividendes;
  // Revenu fiscal IR : salaire net (−10% abattement) + loyer (micro-foncier) + autres
  const salaireImp      = salaireNet * (1 - ABATT_FRAIS);
  const loyerImp        = loyerImposable(loyer);
  const revenuFiscal    = Math.max(0, salaireImp + loyerImp + autresRev);
  const ir              = calcIR(revenuFiscal, parts);
  const disponible      = salaireNet + dividendesNets + loyer + cesu - ir;
  const tmi             = getTMI(revenuFiscal, parts);
  return { cotisPatronales, cotisSalariales, salaireNet, resultatFiscal, is,
           resultatApresIS, dividendesBruts, dividendesNets, pfuDividendes,
           salaireImp, loyerImp, revenuFiscal, ir, disponible, tmi };
}


// ── SASU IS — barème progressif (case 2OP) ────────────────────────────────
// Dividendes : abattement 40% sur base IR, PS 18,6% sur brut
// CSG déductible 6,8% du brut (réduit la base IR — simplification : appliquée directement)
const ABATT_DIV    = 0.40;
const PS_DIV       = TAUX_PS_PATRI;    // 18,6% sur brut
const CSG_DEDUCT   = 0.068;            // partie déductible de la CSG

function calcSasuIS_bareme(ca, charges, loyer, cesu, salaireBrut, autresRev, parts) {
  const cotisPatronales = salaireBrut * TAUX_PATRONAL;
  const cotisSalariales = salaireBrut * TAUX_SALARIAL;
  const salaireNet      = salaireBrut - cotisSalariales;
  const resultatFiscal  = Math.max(0, ca - charges - loyer - cesu - salaireBrut - cotisPatronales);
  const is              = calcIS(resultatFiscal);
  const dividendesBruts = resultatFiscal - is;
  // PS sur dividendes bruts (pas d'abattement)
  const psDividendes    = dividendesBruts * PS_DIV;
  // Base IR dividendes : abattement 40% + CSG déductible 6,8%
  const dividendesImp   = dividendesBruts * (1 - ABATT_DIV) - dividendesBruts * CSG_DEDUCT;
  const salaireImp      = salaireNet * (1 - ABATT_FRAIS);
  const loyerImp        = loyerImposable(loyer);
  const revenuFiscal    = Math.max(0, salaireImp + dividendesImp + loyerImp + autresRev);
  const ir              = calcIR(revenuFiscal, parts);
  const dividendesNets  = dividendesBruts - psDividendes;
  const disponible      = salaireNet + dividendesNets + loyer + cesu - ir;
  const tmi             = getTMI(revenuFiscal, parts);
  return { cotisPatronales, cotisSalariales, salaireNet, resultatFiscal, is,
           dividendesBruts, psDividendes, dividendesNets, dividendesImp,
           salaireImp, loyerImp, revenuFiscal, ir, disponible, tmi };
}

// ── CESU préfinancés ──────────────────────────────────────────────────────
// Charge déductible pour la société, exonérée IR + cotisations pour le bénéficiaire
// Plafond exonération 2024 : 1 830 €/an
const PLAFOND_CESU = 1830;

// ── Micro-foncier ─────────────────────────────────────────────────────────
// Abattement 30% si revenus fonciers annuels < 15 000 €
const PLAFOND_MICRO_FONCIER = 15000;
const ABATT_MICRO_FONCIER   = 0.30;

function loyerImposable(loyerAnnuel) {
  if (loyerAnnuel <= 0) return 0;
  if (loyerAnnuel < PLAFOND_MICRO_FONCIER) return loyerAnnuel * (1 - ABATT_MICRO_FONCIER);
  return loyerAnnuel; // régime réel si >= 15 000 €
}

// ── Helpers ────────────────────────────────────────────────────────────────
function fmt(n) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
function pct(n) { return (n * 100).toFixed(1) + " %"; }

function getCookie(key, fallback) {
  try {
    const match = document.cookie.split("; ").find(r => r.startsWith(key + "="));
    const val = match ? Number(decodeURIComponent(match.split("=")[1])) : NaN;
    return isNaN(val) ? fallback : val;
  } catch { return fallback; }
}
function setParam(key, value) {
  try {
    const expires = new Date(Date.now() + 365 * 864e5).toUTCString();
    document.cookie = key + "=" + encodeURIComponent(value) + ";expires=" + expires + ";path=/";
  } catch {}
}
function getParams() {
  const tjm   = getCookie("tjm",   530);
  const jours = getCookie("jours", 200);
  return {
    ca:          (tjm > 0 && jours > 0) ? tjm * jours : getCookie("ca", 95400),
    tjm,
    jours,
    charges:     getCookie("charges", 7000),
    loyer:       getCookie("loyer",   700),
    salaireBrut: getCookie("sal",     0),
    autresRev:   getCookie("autres",  0),
    cesu:        getCookie("cesu",    100),
    parts:       getCookie("parts",   1.5),
  };
}


function irTranches(revenu, parts) {
  const f = n => new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
  const base = revenu / parts;
  const TRS = [
    { min:0,      max:11294,   taux:0,    label:"0%"  },
    { min:11294,  max:28797,   taux:0.11, label:"11%" },
    { min:28797,  max:82341,   taux:0.30, label:"30%" },
    { min:82341,  max:177106,  taux:0.41, label:"41%" },
    { min:177106, max:Infinity,taux:0.45, label:"45%" },
  ];
  const lines = [{ label: `Base imposable`, value: f(revenu) }, { label: `÷ ${parts} parts`, value: f(base), sub: true }];
  let total = 0;
  for (const t of TRS) {
    if (base <= t.min) break;
    const m = Math.min(base, t.max) - t.min;
    const imp = m * t.taux * parts;
    total += imp;
    if (t.taux > 0) lines.push({ label: `Tranche ${t.label} × ${f(m)}`, value: `− ${f(imp)}`, sub: true });
  }
  lines.push({ label: "Total IR", value: `− ${f(total)}`, bold: true, red: true });
  return lines;
}

const Tooltip = ({ children, lines }) => {
  const [show, setShow] = useState(false);
  if (!lines || lines.length === 0) return <>{children}</>;
  return (
    <span style={{position:"relative", cursor:"help", display:"inline-block"}}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      {children}
      {show && <span style={{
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
            color: l.sub ? "#64748b" : "#94a3b8",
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

const FIELD = ({ label, hint, value, onChange, highlight }) => (
  <div className="field">
    <label>{label}{hint && <span className="hint">{hint}</span>}</label>
    <div className={`input-wrap${highlight ? " input-highlight" : ""}`}>
      <span className="prefix">€</span>
      <input type="number" min={0} value={value} onChange={e => onChange(Number(e.target.value))} />
    </div>
  </div>
);

const Row = ({ label, value, bold, sub, green, red, blue }) => (
  <div className={["row", bold&&"bold", sub&&"sub", green&&"green", red&&"red", blue&&"blue"].filter(Boolean).join(" ")}>
    <span>{label}</span><span>{value}</span>
  </div>
);

const SectionLbl = ({ children, mt }) => (
  <div className="section-lbl" style={mt ? { marginTop: mt } : {}}>{children}</div>
);

const DetailBlock = ({ id, open, onToggle, children }) => (
  <div className="detail-block">
    <button className="detail-toggle" onClick={onToggle}>
      <span>{open ? "Masquer le détail" : "Voir le détail"}</span>
      <span className={`detail-arrow${open ? " open" : ""}`}>▾</span>
    </button>
    {open && <div className="detail-content">{children}</div>}
  </div>
);

const NetBlock = ({ rows }) => (
  <div className="net-block">
    <div className="net-block-title">③ Net disponible</div>
    {rows.map((r, i) => (
      <div key={i} className={["row", r.total&&"total", r.sub&&"sub", r.red&&"red", r.blue&&"blue"].filter(Boolean).join(" ")}>
        <span>{r.label}</span><span>{r.value}</span>
      </div>
    ))}
  </div>
);

export default function Simulator() {
  const init = getParams();
  const [ca, setCa]            = useState(init.ca);
  const [tjm, setTjm]          = useState(init.tjm);
  const [jours, setJours]      = useState(init.jours);
  const [charges, setCharges]  = useState(init.charges);
  const [loyer, setLoyer]      = useState(init.loyer);
  const [salaireBrut, setSal]  = useState(init.salaireBrut);
  const [autresRev, setAutres] = useState(init.autresRev);
  const [cesu, setCesu]        = useState(init.cesu);
  const [parts, setParts]      = useState(init.parts);
  const [tauxPS, setTauxPS]    = useState(TAUX_PS_PATRI);
  const [openDetail, setOpenDetail] = useState({ sasu: false, eurl: false, micro: false, sasuIS: false });
  const toggleDetail = id => setOpenDetail(p => ({ ...p, [id]: !p[id] }));

  const update = (setter, key) => v => { setter(v); setParam(key, v); };

  const updateTjm = v => { setTjm(v); setParam("tjm", v); if (v > 0 && jours > 0) { const newCa = v * jours; setCa(newCa); setParam("ca", newCa); } };
  const updateJours = v => { setJours(v); setParam("jours", v); if (tjm > 0 && v > 0) { const newCa = tjm * v; setCa(newCa); setParam("ca", newCa); } };

  const loyerAnnuel = loyer * 12;
  const cesuAnnuel  = cesu * 12;
  const loyerSasu   = tauxPS > 0 ? loyerAnnuel : 0; // loyer non déductible si PS = 0%
  const depasseCesu = cesuAnnuel > PLAFOND_CESU;
  const sasu  = useMemo(() => calcSasu(ca, charges, loyerSasu, cesuAnnuel, salaireBrut, autresRev, parts, tauxPS),  [ca, charges, loyerSasu, cesuAnnuel, salaireBrut, autresRev, parts, tauxPS]);
  const eurl  = useMemo(() => calcEurl(ca, charges, loyerAnnuel, cesuAnnuel, autresRev, parts),  [ca, charges, loyerAnnuel, cesuAnnuel, autresRev, parts]);
  const micro  = useMemo(() => calcMicro(ca, autresRev, parts),                                                  [ca, autresRev, parts]);
  const sasuIS        = useMemo(() => calcSasuIS(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts),         [ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts]);
  const sasuIS_bareme = useMemo(() => calcSasuIS_bareme(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts), [ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts]);

  // Calculs fixes pour le tableau comparatif
  const sasuPS0   = useMemo(() => calcSasu(ca, charges, 0,           cesuAnnuel, salaireBrut, autresRev, parts, 0),           [ca, charges, cesuAnnuel, salaireBrut, autresRev, parts]);
  const sasuPS186 = useMemo(() => calcSasu(ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts, TAUX_PS_PATRI),[ca, charges, loyerAnnuel, cesuAnnuel, salaireBrut, autresRev, parts]);

  const [viewMode, setViewMode] = useState("table"); // "cards" | "table"

  // Choisir automatiquement le meilleur régime SASU IS
  const baremeGagne   = sasuIS_bareme.disponible > sasuIS.disponible;
  const sasuIS_best   = baremeGagne ? sasuIS_bareme : sasuIS;
  const sasuIS_label  = baremeGagne ? "Barème 2OP" : "PFU 31,4%";

  const scores = { sasu: sasu.disponible, eurl: eurl.disponible, micro: micro.disponible, sasuIS: sasuIS_best.disponible };
  const rankOf = id => Object.entries(scores).sort((a,b) => b[1]-a[1]).findIndex(([k])=>k===id) + 1;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@300;400;500;600&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #0d1117; }

        .app {
          min-height: 100vh; background: #0d1117; color: #e2e8f0;
          font-family: 'DM Sans', sans-serif; padding: 2rem 1rem 4rem;
        }

        .header { text-align: center; margin-bottom: 2.5rem; }
        .header h1 {
          font-family: 'DM Serif Display', serif;
          font-size: clamp(1.4rem, 3vw, 2rem); color: #f8f5ee; letter-spacing: -0.02em;
        }
        .header p { color: #94a3b8; font-size: 0.875rem; margin-top: 0.4rem; }
        .badge {
          display: inline-block;
          background: linear-gradient(135deg, #c9a96e, #e8c98a);
          color: #1a0f00; font-size: 0.7rem; font-weight: 600;
          letter-spacing: 0.08em; text-transform: uppercase;
          padding: 0.25rem 0.75rem; border-radius: 100px; margin-bottom: 0.75rem;
        }

        .page { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 1.5rem; }

        .inputs-row { display: grid; grid-template-columns: 1fr 1fr; gap: 1.5rem; align-items: start; }
        .inputs-col { display: flex; flex-direction: column; gap: 1.5rem; }
        .group-note { font-size: 0.75rem; color: #64748b; margin: -0.6rem 0 1.1rem; }
        .card-societe { border-color: #c9a96e30; }
        .societe-sep { border-top: 1px solid #21262d; margin: 1.1rem 0 0.25rem; }
        @media (max-width: 640px) { .inputs-row { grid-template-columns: 1fr; } }

        .card {
          background: #161b22; border: 1px solid #21262d;
          border-radius: 16px; padding: 1.5rem;
        }
        .card-title {
          font-family: 'DM Serif Display', serif; font-size: 1.05rem;
          color: #c9a96e; margin-bottom: 1.25rem;
          padding-bottom: 0.75rem; border-bottom: 1px solid #21262d;
        }

        .loyer-card {
          background: #0f1922; border: 1px solid #1e3a52;
          border-radius: 12px; padding: 1rem 1.25rem; margin-top: 0.75rem;
        }
        .loyer-card-title {
          font-size: 0.78rem; font-weight: 600; color: #60a5fa;
          margin-bottom: 0.75rem; display: flex; align-items: center; gap: 0.4rem;
        }
        .loyer-note {
          font-size: 0.7rem; color: #475569; line-height: 1.5; margin-top: 0.5rem;
        }
        .loyer-note strong { color: #60a5fa80; }

        .field { margin-bottom: 1.1rem; }
        .field:last-child { margin-bottom: 0; }
        .field label { display: block; font-size: 0.8rem; color: #94a3b8; margin-bottom: 0.4rem; font-weight: 500; }
        .hint { display: block; font-size: 0.7rem; color: #475569; margin-top: 0.1rem; font-weight: 400; }
        .input-wrap {
          display: flex; align-items: center;
          background: #0d1117; border: 1px solid #30363d;
          border-radius: 8px; overflow: hidden; transition: border-color 0.2s;
        }
        .input-wrap:focus-within { border-color: #c9a96e; }
        .input-highlight { border-color: #1e3a52 !important; }
        .input-highlight:focus-within { border-color: #60a5fa !important; }
        .input-highlight .prefix { color: #60a5fa; border-right-color: #1e3a52; background: #0f1922; }
        .prefix {
          padding: 0 0.75rem; color: #c9a96e; font-size: 0.9rem; font-weight: 600;
          background: #161b22; border-right: 1px solid #30363d;
          display: flex; align-items: center; min-height: 2.5rem;
        }
        input[type=number] {
          background: transparent; border: none; outline: none; color: #e2e8f0;
          font-family: 'DM Sans', sans-serif; font-size: 0.95rem;
          padding: 0.6rem 0.75rem; width: 100%; -moz-appearance: textfield;
        }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
        input::placeholder { color: #475569; font-size: 0.85rem; }

        .parts-field label { font-size: 0.8rem; color: #94a3b8; font-weight: 500; display: block; margin-bottom: 0.4rem; }
        .parts-btns { display: flex; gap: 0.4rem; flex-wrap: wrap; }
        .parts-btn {
          flex: 1; min-width: 2.6rem; padding: 0.45rem 0.2rem;
          border-radius: 8px; border: 1px solid #30363d;
          background: #0d1117; color: #94a3b8; font-size: 0.78rem;
          cursor: pointer; font-family: 'DM Sans', sans-serif; transition: all 0.15s; text-align: center;
        }
        .parts-btn.active { background: #c9a96e20; border-color: #c9a96e; color: #c9a96e; font-weight: 600; }

        /* ── podium ── */
        .podium-strip {
          display: grid;
          grid-template-columns: 1fr 44px 1fr 44px 1fr 44px 1fr;
          align-items: start;
        }
        @media (max-width: 760px) {
          .podium-strip { grid-template-columns: 1fr; }
          .sep-col { display: none; }
        }

        .compare-card {
          background: #161b22; border: 1px solid #21262d;
          border-radius: 16px; padding: 1.5rem; transition: all 0.3s;
        }
        .compare-card.rank1 { border-color: #4ade8050; background: linear-gradient(160deg, #0d1f14 0%, #161b22 100%); }
        .compare-card.rank2 { border-color: #c9a96e30; }
        .compare-card.rank3 { opacity: 0.75; }
        .compare-card.rank4 { opacity: 0.5; }

        .compare-header {
          display: flex; align-items: center; gap: 0.5rem;
          margin-bottom: 1.25rem; padding-bottom: 0.75rem; border-bottom: 1px solid #21262d; flex-wrap: wrap;
        }
        .compare-header h2 { font-family: 'DM Serif Display', serif; font-size: 1rem; color: #f8f5ee; }

        .rank-badge {
          margin-left: auto; font-size: 0.65rem; font-weight: 700; letter-spacing: 0.05em;
          text-transform: uppercase; padding: 0.2rem 0.6rem; border-radius: 100px;
        }
        .rank-badge.r1 { background: #4ade8020; color: #4ade80; border: 1px solid #4ade8040; }
        .rank-badge.r2 { background: #c9a96e15; color: #c9a96e; border: 1px solid #c9a96e30; }
        .rank-badge.r3 { background: #47556920; color: #64748b; border: 1px solid #47556940; }
        .rank-badge.r4 { background: #1e293b; color: #475569; border: 1px solid #30363d; }

        .warn-badge {
          font-size: 0.65rem; font-weight: 600; padding: 0.2rem 0.6rem;
          border-radius: 100px; background: #f8731520; color: #fb923c; border: 1px solid #f8731540;
        }

        .kpi-big {
          text-align: center; padding: 1rem;
          background: #0d1117; border: 1px solid #21262d; border-radius: 12px; margin-bottom: 1rem;
        }
        .kpi-big .val { font-family: 'DM Serif Display', serif; font-size: 1.8rem; color: #f8f5ee; }
        .kpi-big .lbl { font-size: 0.7rem; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 0.2rem; }
        .kpi-big .monthly { font-size: 0.85rem; color: #94a3b8; margin-top: 0.3rem; font-weight: 500; }
        .compare-card.rank1 .kpi-big .val { color: #4ade80; }
        .compare-card.rank2 .kpi-big .val { color: #c9a96e; }

        .section-lbl {
          font-size: 0.72rem; font-weight: 600; letter-spacing: 0.03em;
          color: #94a3b8; margin-bottom: 0.5rem; margin-top: 0.2rem;
          padding: 0.35rem 0.6rem;
          background: #1e2736;
          border-left: 2px solid #c9a96e;
          border-radius: 0 6px 6px 0;
        }

        .row {
          display: flex; justify-content: space-between; align-items: center;
          padding: 0.36rem 0; font-size: 0.8rem; color: #94a3b8;
          border-bottom: 1px solid #1a2030;
        }
        .row.bold { font-weight: 600; color: #e2e8f0; border-top: 1px solid #30363d; margin-top: 0.2rem; padding-top: 0.4rem; }
        .row.sub  { font-size: 0.73rem; color: #64748b; padding-left: 0.65rem; }
        .row.green { color: #4ade80; font-weight: 600; }
        .row.red   { color: #f87171; font-weight: 600; }
        .row.blue  { color: #60a5fa; font-weight: 500; }
        .row span:last-child { font-weight: 500; }

        .sep-col {
          display: flex; flex-direction: column; align-items: center;
          padding-top: 3.5rem; gap: 0.6rem;
        }
        .vs-circle {
          width: 2.2rem; height: 2.2rem; border-radius: 50%;
          background: #21262d; border: 1px solid #30363d;
          display: flex; align-items: center; justify-content: center;
          font-size: 0.68rem; font-weight: 700; color: #64748b;
        }
        .delta-pill {
          background: #c9a96e10; border: 1px solid #c9a96e25;
          color: #94a3b8; font-size: 0.66rem; font-weight: 500;
          padding: 0.3rem 0.5rem; border-radius: 100px; text-align: center; line-height: 1.5;
          white-space: nowrap;
        }
        .delta-pill strong { color: #c9a96e; }

        .net-block {
          margin-top: 1rem;
          background: #0d1117;
          border: 1px solid #30363d;
          border-radius: 10px;
          padding: 0.75rem 0.9rem;
        }
        .net-block .row { border-bottom-color: #21262d; }
        .net-block .row:last-child { border-bottom: none; }
        .net-block-title {
          font-size: 0.67rem; text-transform: uppercase; letter-spacing: 0.1em;
          color: #475569; margin-bottom: 0.5rem;
        }
        .row.total {
          font-weight: 700; color: #f8f5ee;
          border-top: 1px solid #30363d; margin-top: 0.2rem; padding-top: 0.5rem;
          font-size: 0.88rem;
        }
        .compare-card.rank1 .row.total span:last-child { color: #4ade80; }
        .compare-card.rank2 .row.total span:last-child { color: #c9a96e; }

        .info-note {
          margin: 0.5rem 0; padding: 0.5rem 0.7rem;
          background: #1e3a5215; border: 1px solid #1e3a5230;
          border-radius: 8px; font-size: 0.7rem; color: #60a5fa80; line-height: 1.5;
        }
        .detail-block { margin-top: 0.75rem; }
        .detail-toggle {
          width: 100%; display: flex; justify-content: space-between; align-items: center;
          background: #1e2736; border: 1px solid #30363d; border-radius: 8px;
          padding: 0.5rem 0.75rem; cursor: pointer; color: #94a3b8;
          font-family: 'DM Sans', sans-serif; font-size: 0.78rem; font-weight: 500;
          transition: all 0.15s;
        }
        .detail-toggle:hover { border-color: #c9a96e50; color: #e2e8f0; }
        .detail-arrow { transition: transform 0.2s; display: inline-block; }
        .detail-arrow.open { transform: rotate(180deg); }
        .detail-content { margin-top: 0.5rem; }

        .warn-block {
          margin-top: 0.75rem; padding: 0.6rem 0.75rem;
          background: #f8731510; border: 1px solid #f8731530;
          border-radius: 8px; font-size: 0.71rem; color: #fb923c; line-height: 1.5;
        }

        /* ── Mode toggle ── */
        .view-toggle {
          display: flex; gap: 0.5rem; justify-content: center;
        }
        .view-btn {
          padding: 0.45rem 1.1rem; border-radius: 8px; border: 1px solid #30363d;
          background: #0d1117; color: #64748b; font-family: 'DM Sans', sans-serif;
          font-size: 0.8rem; cursor: pointer; transition: all 0.15s;
        }
        .view-btn.active { background: #c9a96e20; border-color: #c9a96e; color: #c9a96e; font-weight: 600; }

        /* ── Tableau comparatif ── */
        .comp-table-wrap { overflow-x: auto; }
        .comp-table {
          width: 100%; border-collapse: collapse;
          font-size: 0.9rem;
        }
        .comp-table th {
          padding: 0.7rem 0.9rem; text-align: right;
          font-family: 'DM Serif Display', serif; font-size: 1.05rem;
          font-weight: 400; color: #f8f5ee;
          background: #161b22; border-bottom: 2px solid #c9a96e40;
          white-space: nowrap;
        }
        .comp-table th:first-child { text-align: left; color: #475569; font-family: 'DM Sans', sans-serif; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.08em; }
        .comp-table td {
          padding: 0.55rem 0.9rem; text-align: right;
          border-bottom: 1px solid #1a2030; color: #94a3b8;
        }
        .comp-table td:first-child { text-align: left; color: #64748b; font-size: 0.85rem; }
        .comp-table tr.section-row td { 
          background: #1e2736; color: #c9a96e; font-size: 0.75rem;
          text-transform: uppercase; letter-spacing: 0.08em;
          padding: 0.35rem 0.9rem; border-left: 2px solid #c9a96e;
        }
        .comp-table tr.total-row td {
          font-weight: 700; color: #f8f5ee; border-top: 1px solid #30363d;
          font-size: 0.9rem;
        }
        .comp-table tr.diff-row td {
          font-size: 0.92rem; font-weight: 600; color: #475569; background: #0d1117;
          border-bottom: 1px solid #1a2030;
        }
        .comp-table tr.diff-row td.neg { color: #f87171; }
        .comp-table tr.diff-row td.zero { color: #4ade80; font-weight: 700; }
        .comp-table tr.monthly-row td {
          font-size: 0.82rem; color: #475569; border-bottom: 2px solid #21262d;
        }
        .comp-table td.best { color: #4ade80; font-weight: 700; }
        .comp-table td.red  { color: #f87171; }
        .comp-table td.gold { color: #c9a96e; }
        .comp-table th.best-col { color: #4ade80 !important; }

        .disclaimer {
          font-size: 0.7rem; color: #475569; text-align: center; line-height: 1.7;
        }
      `}</style>

      <div className="app">
        <div className="header">
          <div className="badge">Simulateur fiscal 2026</div>
          <h1>SASU IR · EURL IR · Micro BNC</h1>
          <p>Comparez les trois statuts sur votre situation réelle</p>
        </div>

        <div className="page">
          {/* ── Inputs ── */}
          <div className="inputs-row">
            <div className="inputs-col">
              <div className="card">
                <div className="card-title">📊 Activité</div>
              {/* TJM + jours */}
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0.75rem" }}>
                <div className="field">
                  <label>TJM<span className="hint">Taux journalier moyen</span></label>
                  <div className="input-wrap">
                    <span className="prefix">€</span>
                    <input type="number" min={0} value={tjm || ""} placeholder="ex. 550"
                      onChange={e => updateTjm(Number(e.target.value))} />
                  </div>
                </div>
                <div className="field">
                  <label>Jours facturés<span className="hint">Par an</span></label>
                  <div className="input-wrap">
                    <span className="prefix">j</span>
                    <input type="number" min={0} value={jours || ""} placeholder="ex. 180"
                      onChange={e => updateJours(Number(e.target.value))} />
                  </div>
                </div>
              </div>
              <div className="field">
                <label>Chiffre d'affaires annuel
                  {tjm > 0 && jours > 0 && <span className="hint" style={{color:"#4ade8080"}}>✓ calculé depuis TJM × jours</span>}
                </label>
                <div className="input-wrap" style={tjm > 0 && jours > 0 ? {borderColor:"#4ade8030"} : {}}>
                  <span className="prefix" style={tjm > 0 && jours > 0 ? {color:"#4ade80"} : {}}>€</span>
                  <input type="number" min={0} value={ca}
                    onChange={e => { setCa(Number(e.target.value)); setParam("ca", Number(e.target.value)); setTjm(0); setJours(0); setParam("tjm",0); setParam("jours",0); }} />
                </div>
              </div>
              </div>

              <div className="card">
                <div className="card-title">👤 Situation personnelle</div>
              <FIELD
                label="Autres revenus du foyer"
                hint="Salaires, revenus fonciers hors loyer bureau…"
                value={autresRev}
                onChange={update(setAutres, "autres")}
              />
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <label>Nombre de parts fiscales</label>
                <div className="parts-btns">
                  {[1, 1.25, 1.5, 2, 2.5, 3].map(p => (
                    <button
                      key={p}
                      className={`parts-btn${parts === p ? " active" : ""}`}
                      onClick={() => { setParts(p); setParam("parts", p); }}
                    >{p}</button>
                  ))}
                </div>
              </div>
              </div>
            </div>

            <div className="card card-societe">
              <div className="card-title">🏢 Société — SASU & EURL</div>
              <div className="group-note">Options sans effet sur la micro-entreprise.</div>
              <FIELD
                label="Charges d'exploitation"
                hint="Hors rémunération et loyer bureau — déductibles SASU & EURL"
                value={charges}
                onChange={update(setCharges, "charges")}
              />
              <FIELD
                label="Salaire brut président (SASU uniquement)"
                hint="Assimilé salarié · déductible du résultat SASU · sans effet sur EURL"
                value={salaireBrut}
                onChange={update(setSal, "sal")}
              />

              {/* Convention de mise à disposition */}
              <div className="loyer-card">
                <div className="loyer-card-title">🏠 Convention de mise à disposition — bureau à domicile</div>
                <FIELD
                  label="Loyer mensuel versé par la société"
                  hint="Surface bureau ÷ surface totale × loyer mensuel · multiplié par 12 automatiquement"
                  value={loyer}
                  onChange={update(setLoyer, "loyer")}
                  highlight
                />
                <div className="loyer-note">
                  Ce loyer est une <strong>charge déductible</strong> pour la société (SASU & EURL) et un <strong>revenu foncier imposable</strong> pour vous personnellement — dans les trois cas.
                </div>
              </div>

              {/* CESU */}
              <div className="loyer-card" style={{ marginTop: "0.75rem", borderColor: "#2d4a2d" }}>
                <div className="loyer-card-title" style={{ color: "#86efac" }}>🎟️ Chèques CESU préfinancés (SASU & EURL)</div>
                <FIELD
                  label="Montant mensuel"
                  hint={`Multiplié par 12 automatiquement · plafond exonération ${fmt(PLAFOND_CESU)}/an`}
                  value={cesu}
                  onChange={update(setCesu, "cesu")}
                  highlight
                />
                {depasseCesu && (
                  <div className="loyer-note" style={{ color: "#fb923c" }}>
                    ⚠ Le plafond annuel de {fmt(PLAFOND_CESU)} est dépassé. La part excédentaire ({fmt(cesuAnnuel - PLAFOND_CESU)}) est soumise à cotisations et IR.
                  </div>
                )}
                <div className="loyer-note">
                  Charge déductible pour la société · <strong>exonérée IR et cotisations</strong> pour le dirigeant (dans la limite du plafond).
                </div>
              </div>

              <div className="societe-sep" />
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <label>Prélèvements sociaux sur BNC <span className="hint">SASU IR uniquement</span></label>
                <div className="parts-btns">
                  <button
                    className={`parts-btn${tauxPS === TAUX_PS_PATRI ? " active" : ""}`}
                    onClick={() => setTauxPS(TAUX_PS_PATRI)}
                  >18,6% <span style={{fontSize:"0.65rem", display:"block", opacity:0.7}}>Patrimoine</span></button>
                  <button
                    className={`parts-btn${tauxPS === TAUX_PS_PRO ? " active" : ""}`}
                    onClick={() => setTauxPS(TAUX_PS_PRO)}
                  >9,7% <span style={{fontSize:"0.65rem", display:"block", opacity:0.7}}>Activité pro</span></button>
                  <button
                    className={`parts-btn${tauxPS === 0 ? " active" : ""}`}
                    onClick={() => setTauxPS(0)}
                  >0% <span style={{fontSize:"0.65rem", display:"block", opacity:0.7}}>Aucun</span></button>
                </div>
                <div className="hint" style={{marginTop:"0.4rem"}}>9,7% si activité exercée à titre professionnel · 18,6% sinon (LFSS 2026)</div>
              </div>
            </div>
          </div>

          {/* ── Comparaison 3 colonnes ── */}
          {/* ── Toggle vue ── */}
          <div className="view-toggle">
            <button className={`view-btn${viewMode === "cards" ? " active" : ""}`} onClick={() => setViewMode("cards")}>📊 Détail par statut</button>
            <button className={`view-btn${viewMode === "table" ? " active" : ""}`} onClick={() => setViewMode("table")}>⚡ Tableau comparatif</button>
          </div>

          {/* ── Tableau comparatif ── */}
          {viewMode === "table" && (() => {
            const cols = [
              { key: "sasuPS0",   label: "SASU IR",     sub: "PS 0%",     r: sasuPS0 },
              { key: "sasuPS186", label: "SASU IR",     sub: "PS 18,6%",  r: sasuPS186 },
              { key: "eurl",      label: "EURL IR",     sub: "",          r: eurl },
              { key: "micro",     label: "Micro BNC",   sub: "",          r: micro },
              { key: "sasuIS", label: "SASU IS", sub: sasuIS_label, r: sasuIS_best },
            ];
            const bestDisp = Math.max(...cols.map(c => c.r.disponible));
            return (
              <div className="comp-table-wrap">
                <table className="comp-table">
                  <thead>
                    <tr>
                      <th></th>
                      {cols.map(c => (
                        <th key={c.key} className={c.r.disponible === bestDisp ? "best-col" : ""}>
                          {c.label}{c.sub && <><br /><span style={{fontSize:"0.85rem", opacity:0.75}}>{c.sub}</span></>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="section-row"><td colSpan={6}>Revenus</td></tr>
<tr><td>CA</td>{cols.map(c => <td key={c.key}>{fmt(ca)}</td>)}</tr>
                    <tr><td>Charges déductibles</td>
                      <td>{fmt(charges + cesuAnnuel)}</td>
                      <td>{fmt(charges + loyerAnnuel + cesuAnnuel)}</td>
                      <td>{fmt(charges + loyerAnnuel + cesuAnnuel)}</td>
                      <td>—</td>
                      <td>{fmt(charges + loyerAnnuel + cesuAnnuel + salaireBrut + sasuIS_best.cotisPatronales)}</td>
                    </tr>
                    <tr className="section-row"><td colSpan={6}>Prélèvements</td></tr>
                    <tr><td>Cotisations sociales</td>
                      {[
                        { total: sasuPS0.cotisPatronales+sasuPS0.cotisSalariales,   lines: sasuPS0.cotisPatronales+sasuPS0.cotisSalariales > 0 ? [{label:"Patronales ~45%",value:`− ${fmt(sasuPS0.cotisPatronales)}`,sub:true},{label:"Salariales ~23%",value:`− ${fmt(sasuPS0.cotisSalariales)}`,sub:true},{label:"Total",value:`− ${fmt(sasuPS0.cotisPatronales+sasuPS0.cotisSalariales)}`,bold:true,red:true}] : null },
                        { total: sasuPS186.cotisPatronales+sasuPS186.cotisSalariales, lines: sasuPS186.cotisPatronales+sasuPS186.cotisSalariales > 0 ? [{label:"Patronales ~45%",value:`− ${fmt(sasuPS186.cotisPatronales)}`,sub:true},{label:"Salariales ~23%",value:`− ${fmt(sasuPS186.cotisSalariales)}`,sub:true},{label:"Total",value:`− ${fmt(sasuPS186.cotisPatronales+sasuPS186.cotisSalariales)}`,bold:true,red:true}] : null },
                        { total: eurl.cotisTNS,   lines: [{label:"Cotisations TNS (45% du net)",value:`− ${fmt(eurl.cotisTNS)}`,bold:true,red:true}] },
                        { total: micro.cotisSociales, lines: [{label:`URSSAF ${(COTIS_MICRO*100).toFixed(1)}% du CA`,value:`− ${fmt(micro.cotisSociales)}`,bold:true,red:true}] },
                        { total: sasuIS_best.cotisPatronales+sasuIS_best.cotisSalariales, lines: sasuIS_best.cotisPatronales+sasuIS_best.cotisSalariales > 0 ? [{label:"Patronales ~45%",value:`− ${fmt(sasuIS_best.cotisPatronales)}`,sub:true},{label:"Salariales ~23%",value:`− ${fmt(sasuIS_best.cotisSalariales)}`,sub:true},{label:"Total",value:`− ${fmt(sasuIS_best.cotisPatronales+sasuIS_best.cotisSalariales)}`,bold:true,red:true}] : null },
                      ].map((col, i) => (
                        <td key={i} className="red">
                          {col.total > 0
                            ? <Tooltip lines={col.lines}>− {fmt(col.total)}</Tooltip>
                            : "—"}
                        </td>
                      ))}
                    </tr>
                    <tr><td>Prélèvements sociaux (BNC)</td>
                      <td>—</td>
                      <td className="red">− {fmt(sasuPS186.ps)}</td>
                      <td>—</td><td>—</td><td>—</td>
                    </tr>
                    <tr><td>IS</td>
                      <td>—</td><td>—</td><td>—</td><td>—</td>
                      <td className="red"><Tooltip lines={[
                        { label: `15% sur ${fmt(Math.min(sasuIS_best.resultatFiscal, IS_PLAFOND))}`, value: `− ${fmt(Math.min(sasuIS_best.resultatFiscal, IS_PLAFOND) * IS_TAUX_REDUIT)}`, sub: true },
                        ...(sasuIS_best.resultatFiscal > IS_PLAFOND ? [{ label: `25% sur ${fmt(sasuIS_best.resultatFiscal - IS_PLAFOND)}`, value: `− ${fmt((sasuIS_best.resultatFiscal - IS_PLAFOND) * IS_TAUX_NORMAL)}`, sub: true }] : []),
                        { label: "IS total", value: `− ${fmt(sasuIS_best.is)}`, bold: true, red: true },
                      ]}>− {fmt(sasuIS_best.is)}</Tooltip></td>
                    </tr>
                    <tr><td>{baremeGagne ? "PS dividendes (18,6%)" : "Flat tax (PFU 31,4%)"}</td>
                      <td>—</td><td>—</td><td>—</td><td>—</td>
                      <td className="red"><Tooltip lines={baremeGagne ? [
                        { label: "Dividendes bruts", value: fmt(sasuIS_bareme.dividendesBruts) },
                        { label: "PS 18,6%", value: `− ${fmt(sasuIS_bareme.psDividendes)}`, sub: true },
                        { label: "Abattement IR 40%", value: "−40% base IR", sub: true },
                        { label: "CSG déductible 6,8%", value: "−6,8% base IR", sub: true },
                        { label: "Dividendes nets", value: fmt(sasuIS_bareme.dividendesNets), bold: true },
                      ] : [
                        { label: "Dividendes bruts", value: fmt(sasuIS.dividendesBruts) },
                        { label: "IR forfaitaire 12,8%", value: `− ${fmt(sasuIS.dividendesBruts * 0.128)}`, sub: true },
                        { label: "PS 18,6%", value: `− ${fmt(sasuIS.dividendesBruts * 0.186)}`, sub: true },
                        { label: "Dividendes nets", value: fmt(sasuIS.dividendesNets), bold: true },
                      ]}>− {fmt(baremeGagne ? sasuIS_bareme.psDividendes : sasuIS.pfuDividendes)}</Tooltip></td>
                    </tr>
                    <tr><td>Impôt sur le revenu (IR)</td>
                      {cols.map(c => <td key={c.key} className="red">
                        {c.r.ir > 0
                          ? <Tooltip lines={irTranches(c.r.revenuFiscal, parts)}>− {fmt(c.r.ir)}</Tooltip>
                          : "—"}
                      </td>)}
                    </tr>
                    <tr className="section-row"><td colSpan={6}>Résultat</td></tr>
                    <tr style={{fontStyle:"italic"}}>
                      <td style={{color:"#64748b",fontSize:"0.85rem"}}>Bénéfice brut (avant IR & PS)</td>
                      <td style={{textAlign:"right",color:"#94a3b8"}}>{fmt(sasuPS0.disponible + sasuPS0.ir + sasuPS0.ps)}</td>
                      <td style={{textAlign:"right",color:"#94a3b8"}}>{fmt(sasuPS186.disponible + sasuPS186.ir + sasuPS186.ps)}</td>
                      <td style={{textAlign:"right",color:"#94a3b8"}}>{fmt(eurl.disponible + eurl.ir)}</td>
                      <td style={{textAlign:"right",color:"#94a3b8"}}>{fmt(micro.disponible + micro.ir)}</td>
                      <td style={{textAlign:"right",color:"#94a3b8"}}>{fmt(sasuIS_best.disponible + sasuIS_best.ir)}</td>
                    </tr>
                    <tr><td>TMI</td>
                      {cols.map(c => <td key={c.key} className="gold">{pct(c.r.tmi)}</td>)}
                    </tr>
                    <tr className="total-row">
                      <td>Net disponible / an</td>
                      {cols.map(c => <td key={c.key} className={c.r.disponible === bestDisp ? "best" : ""}>{fmt(c.r.disponible)}</td>)}
                    </tr>
                    <tr className="monthly-row">
                      <td>≈ par mois</td>
                      {cols.map(c => <td key={c.key}>{fmt(c.r.disponible / 12)}</td>)}
                    </tr>
                    <tr className="diff-row">
                      <td>vs meilleur</td>
                      {cols.map(c => {
                        const diff = c.r.disponible - bestDisp;
                        return <td key={c.key} className={diff === 0 ? "zero" : "neg"}>
                          {diff === 0 ? "✓ meilleur" : `− ${fmt(Math.abs(diff))}`}
                        </td>;
                      })}
                    </tr>
                    <tr className="section-row"><td colSpan={6}>Pouvoir d'achat réel</td></tr>
                    <tr style={{fontSize:"0.78rem", color:"#64748b"}}>
                      <td style={{color:"#64748b", fontSize:"0.82rem"}}>Charges payées hors poche</td>
                      {cols.map(c => <td key={c.key} style={{textAlign:"right", color: c.key === "micro" ? "#f87171" : "#4ade8060"}}>
                        {c.key === "micro" ? `− ${fmt(charges)}` : `+ ${fmt(charges)}`}
                      </td>)}
                    </tr>
                    {(() => {
                      const netComparables = cols.map(c => c.key === "micro" ? c.r.disponible - charges : c.r.disponible);
                      const bestNet = Math.max(...netComparables);
                      return (<>
                        <tr className="total-row">
                          <td>Net comparable / an</td>
                          {cols.map((c, i) => <td key={c.key} className={netComparables[i] === bestNet ? "best" : ""}>{fmt(netComparables[i])}</td>)}
                        </tr>
                        <tr className="monthly-row">
                          <td>≈ par mois</td>
                          {cols.map((c, i) => <td key={c.key}>{fmt(netComparables[i] / 12)}</td>)}
                        </tr>
                        <tr className="diff-row">
                          <td>vs meilleur</td>
                          {cols.map((c, i) => {
                            const diff = netComparables[i] - bestNet;
                            return <td key={c.key} className={diff === 0 ? "zero" : "neg"}>
                              {diff === 0 ? "✓ meilleur" : `− ${fmt(Math.abs(diff))}`}
                            </td>;
                          })}
                        </tr>
                      </>);
                    })()}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* ── Cards ── */}
          {viewMode === "cards" && <div className="podium-strip">

            {/* SASU IR */}
            <div className={`compare-card rank${rankOf("sasu")}`}>
              <div className="compare-header">
                <span>🏢</span><h2>SASU à l'IR</h2>
                <span className={`rank-badge r${rankOf("sasu")}`}>#{rankOf("sasu")}</span>
              </div>
              <div className="kpi-big">
                <div className="val">{fmt(sasu.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(sasu.disponible / 12)} / mois</div>
              </div>
              {loyerAnnuel > 0 && tauxPS === 0 && <div className="info-note" style={{marginBottom:"0.5rem"}}>⚠️ Loyer non déduit : la convention de mise à disposition n'est pas applicable sans activité professionnelle (PS = 0%).</div>}
              <DetailBlock id="sasu" open={openDetail.sasu} onToggle={() => toggleDetail("sasu")}>
              <SectionLbl>① Base imposable IR (BNC fiscal)</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges d'exploitation" value={`− ${fmt(charges)}`} sub />
              {loyerSasu > 0 && <Row label="Loyer bureau (charge déductible)" value={`− ${fmt(loyerSasu)}`} sub />}
              {cesuAnnuel > 0 && <Row label="CESU (charge déductible)" value={`− ${fmt(cesuAnnuel)}`} sub />}
              <Row label="BNC imposable" value={fmt(sasu.bicFiscal)} bold />
              {loyerSasu > 0 && <>
                <Row label="Loyer reçu (revenu foncier brut)" value={`+ ${fmt(loyerSasu)}`} />
                <Row label="Abattement micro-foncier −30%" value={`− ${fmt(loyerSasu * 0.3)}`} sub />
              </>}
              <Row label="Revenu fiscal de référence" value={fmt(sasu.revenuFiscal)} bold />
              <Row label={`Prélèvements sociaux (${(tauxPS*100).toFixed(1)}% BNC)`} value={`− ${fmt(sasu.ps)}`} red />
              <Row label={`IR (${parts} part${parts>1?"s":""})`} value={`− ${fmt(sasu.ir)}`} red />
              <Row label="TMI" value={pct(sasu.tmi)} />
              <SectionLbl mt="0.75rem">② Cotisations sociales (sur salaire brut {fmt(salaireBrut)})</SectionLbl>
              <Row label="Cotisations patronales (~45% du brut)" value={`− ${fmt(sasu.cotisPatronales)}`} />
              <Row label="Cotisations salariales (~23% du brut)" value={`− ${fmt(sasu.cotisSalariales)}`} />
              <Row label="Salaire net versé" value={fmt(sasu.salaireNet)} bold />
              <div className="info-note">ℹ️ Le salaire ne modifie pas le BNC fiscal ni l'IR — il détermine uniquement les cotisations sociales (retraite, maladie, prévoyance).</div>
              <SectionLbl mt="0.75rem">③ Trésorerie</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges + cotisations sociales" value={`− ${fmt(charges + sasu.cotisPatronales + sasu.cotisSalariales)}`} sub />
              </DetailBlock>
              <NetBlock rows={[
                { label: "Trésorerie avant impôts", value: fmt(sasu.tresoAvantIR) },
                { label: `Prélèvements sociaux (${(tauxPS*100).toFixed(1)}% du BNC)`, value: `− ${fmt(sasu.ps)}`, red: true },
                { label: "Impôt IR", value: `− ${fmt(sasu.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(sasu.disponible), total: true },
              ]} />
            </div>

            {/* SEP 1 */}
            <div className="sep-col">
              <div className="vs-circle">VS</div>
              <div className="delta-pill">Écart<br /><strong>{fmt(Math.abs(sasu.disponible - eurl.disponible))}</strong></div>
            </div>

            {/* EURL IR */}
            <div className={`compare-card rank${rankOf("eurl")}`}>
              <div className="compare-header">
                <span>🏛️</span><h2>EURL à l'IR</h2>
                <span className={`rank-badge r${rankOf("eurl")}`}>#{rankOf("eurl")}</span>
              </div>
              <div className="kpi-big">
                <div className="val">{fmt(eurl.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(eurl.disponible / 12)} / mois</div>
              </div>
              <DetailBlock id="eurl" open={openDetail.eurl} onToggle={() => toggleDetail("eurl")}>
              <SectionLbl>① Résultat société</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges d'exploitation" value={`− ${fmt(charges)}`} sub />
              {loyerAnnuel > 0 && <Row label="Loyer bureau (charge société)" value={`− ${fmt(loyerAnnuel)}`} sub />}
              {cesuAnnuel > 0 && <Row label="CESU préfinancés (charge société)" value={`− ${fmt(cesuAnnuel)}`} sub />}
              <Row label="BNC brut" value={fmt(eurl.bicBrut)} bold />
              <Row label="Cotisations TNS (~45% du net)" value={`− ${fmt(eurl.cotisTNS)}`} sub />
              <Row label="BNC net" value={fmt(eurl.bicNet)} bold />
              <SectionLbl mt="0.75rem">② Base imposable IR</SectionLbl>
              <Row label="BNC net" value={fmt(eurl.bicNet)} />
              <Row label="Pas d'abattement 10% (TNS)" value="—" sub />
              {loyerAnnuel > 0 && <>
                <Row label="Loyer reçu (revenu foncier brut)" value={`+ ${fmt(loyerAnnuel)}`} />
                <Row label="Abattement micro-foncier −30%" value={`− ${fmt(loyerAnnuel * 0.3)}`} sub />
              </>}
              <Row label="Revenu fiscal de référence" value={fmt(eurl.revenuFiscal)} bold />
              <Row label={`IR (${parts} part${parts>1?"s":""})`} value={`− ${fmt(eurl.ir)}`} red />
              <Row label="TMI" value={pct(eurl.tmi)} />
              </DetailBlock>
              <NetBlock rows={[
                { label: "BNC net", value: fmt(eurl.bicNet) },
                ...(loyerAnnuel > 0 ? [{ label: "Loyer reçu (trésorerie)", value: `+ ${fmt(loyerAnnuel)}`, blue: true }] : []),
                ...(cesuAnnuel > 0 ? [{ label: "CESU reçus (exonérés)", value: `+ ${fmt(cesuAnnuel)}`, green: true }] : []),
                { label: "Impôt IR", value: `− ${fmt(eurl.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(eurl.disponible), total: true },
              ]} />
            </div>

            {/* SEP 2 */}
            <div className="sep-col">
              <div className="vs-circle">VS</div>
              <div className="delta-pill">Écart<br /><strong>{fmt(Math.abs(eurl.disponible - micro.disponible))}</strong></div>
            </div>

            {/* Micro BNC */}
            <div className={`compare-card rank${rankOf("micro")}`}>
              <div className="compare-header">
                <span>🧾</span><h2>Micro BNC</h2>
                <span className={`rank-badge r${rankOf("micro")}`}>#{rankOf("micro")}</span>
                {micro.depassePlafond && <span className="warn-badge">⚠ Plafond</span>}
              </div>
              <div className="kpi-big">
                <div className="val">{fmt(micro.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(micro.disponible / 12)} / mois</div>
              </div>
              <DetailBlock id="micro" open={openDetail.micro} onToggle={() => toggleDetail("micro")}>
              <SectionLbl>Cotisations sociales</SectionLbl>
              <Row label="CA (= revenu brut)" value={fmt(ca)} />
              <Row label={`Cotisations URSSAF (${(COTIS_MICRO*100).toFixed(1)} %)`} value={`− ${fmt(micro.cotisSociales)}`} sub />
              <Row label="Revenu net encaissé" value={fmt(micro.revenuNet)} bold />
              <SectionLbl mt="0.75rem">Impôt sur le revenu</SectionLbl>
              <Row label={`Abattement forfaitaire −${(ABATT_BNC*100).toFixed(0)} %`} value={`− ${fmt(ca * ABATT_BNC)}`} sub />
              <Row label="Revenu fiscal" value={fmt(micro.revenuFiscal)} bold />
              <Row label={`IR (${parts} part${parts>1?"s":""})`} value={`− ${fmt(micro.ir)}`} red />
              <Row label="TMI" value={pct(micro.tmi)} />
              </DetailBlock>
              <NetBlock rows={[
                { label: "Revenu net encaissé", value: fmt(micro.revenuNet) },
                { label: "Impôt IR", value: `− ${fmt(micro.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(micro.disponible), total: true },
              ]} />
              {loyer > 0 && (
                <div className="micro-loyer-note">
                </div>
              )}
              {micro.depassePlafond && (
                <div className="warn-block">
                  ⚠ Plafond micro BNC dépassé ({fmt(PLAFOND_MICRO)} en 2024). La micro-entreprise n'est plus applicable au-delà.
                </div>
              )}
            </div>
            {/* SEP 3 */}
            <div className="sep-col">
              <div className="vs-circle">VS</div>
              <div className="delta-pill">Écart<br /><strong>{fmt(Math.abs(micro.disponible - sasuIS.disponible))}</strong></div>
            </div>

            {/* SASU IS */}
            <div className={`compare-card rank${rankOf("sasuIS")}`}>
              <div className="compare-header">
                <span>💼</span><h2>SASU à l'IS</h2>
                <span className={`rank-badge r${rankOf("sasuIS")}`}>#{rankOf("sasuIS")}</span>
              </div>
              <div className="kpi-big">
                <div className="val">{fmt(sasuIS.disponible)}</div>
                <div className="lbl">Net disponible / an</div>
                <div className="monthly">≈ {fmt(sasuIS.disponible / 12)} / mois</div>
              </div>
              <DetailBlock id="sasuIS" open={openDetail.sasuIS} onToggle={() => toggleDetail("sasuIS")}>
              <SectionLbl>① Résultat fiscal société</SectionLbl>
              <Row label="CA" value={fmt(ca)} />
              <Row label="Charges d'exploitation" value={`− ${fmt(charges)}`} sub />
              {loyerAnnuel > 0 && <Row label="Loyer bureau (déductible)" value={`− ${fmt(loyerAnnuel)}`} sub />}
              {cesuAnnuel > 0 && <Row label="CESU (déductible)" value={`− ${fmt(cesuAnnuel)}`} sub />}
              <Row label="Salaire brut président (déductible)" value={`− ${fmt(salaireBrut)}`} sub />
              <Row label="Cotisations patronales (~45%)" value={`− ${fmt(sasuIS.cotisPatronales)}`} sub />
              <Row label="Résultat fiscal" value={fmt(sasuIS.resultatFiscal)} bold />
              <SectionLbl mt="0.75rem">② Impôt sur les sociétés (IS)</SectionLbl>
              <Row label={`IS 15% sur les ${fmt(IS_PLAFOND)} premiers €`} value={`− ${fmt(Math.min(sasuIS.resultatFiscal, IS_PLAFOND) * IS_TAUX_REDUIT)}`} sub />
              {sasuIS.resultatFiscal > IS_PLAFOND && <Row label="IS 25% au-delà" value={`− ${fmt((sasuIS.resultatFiscal - IS_PLAFOND) * IS_TAUX_NORMAL)}`} sub />}
              <Row label="IS total" value={`− ${fmt(sasuIS.is)}`} red />
              <Row label="Résultat après IS (= dividendes)" value={fmt(sasuIS.resultatApresIS)} bold />
              <SectionLbl mt="0.75rem">③ IR personnel</SectionLbl>
              <Row label="Salaire net (−23% cotis. sal.)" value={fmt(sasuIS.salaireNet)} />
              <Row label="Abattement frais pros −10%" value={`− ${fmt(sasuIS.salaireNet * ABATT_FRAIS)}`} sub />
              {loyerAnnuel > 0 && <>
                <Row label="Loyer reçu (revenu foncier brut)" value={`+ ${fmt(loyerAnnuel)}`} />
                <Row label="Abattement micro-foncier −30%" value={`− ${fmt(loyerAnnuel * 0.3)}`} sub />
              </>}
              <Row label="Revenu fiscal de référence" value={fmt(sasuIS.revenuFiscal)} bold />
              <Row label={`IR (${parts} part${parts>1?"s":""})`} value={`− ${fmt(sasuIS.ir)}`} red />
              <Row label="TMI" value={pct(sasuIS.tmi)} />
              <SectionLbl mt="0.75rem">④ Dividendes (flat tax 30%)</SectionLbl>
              <Row label="Dividendes bruts (résultat après IS)" value={fmt(sasuIS.dividendesBruts)} />
              <Row label="Flat tax PFU 30%" value={`− ${fmt(sasuIS.pfuDividendes)}`} red />
              <Row label="Dividendes nets" value={fmt(sasuIS.dividendesNets)} bold />
              </DetailBlock>
              <NetBlock rows={[
                { label: "Salaire net", value: fmt(sasuIS.salaireNet) },
                { label: "Dividendes nets (après PFU)", value: `+ ${fmt(sasuIS.dividendesNets)}` },
                ...(loyerAnnuel > 0 ? [{ label: "Loyer reçu (trésorerie)", value: `+ ${fmt(loyerAnnuel)}`, blue: true }] : []),
                ...(cesuAnnuel > 0 ? [{ label: "CESU reçus (exonérés)", value: `+ ${fmt(cesuAnnuel)}`, green: true }] : []),
                { label: "IR personnel", value: `− ${fmt(sasuIS.ir)}`, red: true },
                { label: "= Net disponible", value: fmt(sasuIS.disponible), total: true },
              ]} />
            </div>
          <p style={{fontSize:"0.72rem", color:"#475569", marginTop:"0.5rem", textAlign:"center"}}>
            ℹ️ <strong>Net comparable</strong> : en SASU/EURL/IS, les charges d'exploitation (repas, logiciels, etc.) sont payées par la société avant impôt — elles s'ajoutent au pouvoir d'achat réel. En micro, elles sortent du net disponible personnel.
          </p>
          </div>}

          <p className="disclaimer">
            Simulation indicative — barème IR 2024.<br />
            <strong>SASU IR</strong> : assimilé salarié, ~45% patronales, ~23% salariales, abattement 10% frais pros sur salaire.<br />
            <strong>EURL IR</strong> : gérant TNS, cotisations ~45% de la rémunération nette, pas d'abattement 10%.<br />
            <strong>Micro BNC</strong> : abattement forfaitaire 34%, cotisations URSSAF ~24,6% du CA, plafond 77 700 €/an.<br />
            <strong>SASU IS</strong> : salaire déductible, IS 15% jusqu'à 42 500 € puis 25%, dividendes soumis à la flat tax 31,4% (PFU 2026). Hypothèse : résultat après IS distribué en totalité.<br />
            Convention de mise à disposition : loyer déductible en SASU/EURL — non applicable en micro (pas de personne morale distincte).<br />            Consultez un expert-comptable pour une analyse personnalisée.
          </p>
        </div>
      </div>
    </>
  );
}
