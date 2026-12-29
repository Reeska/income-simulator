// Situation et enfants à charge, avec les parts qui s'en déduisent
import { partsFoyer } from "../lib/calculs";

const fr = n => String(n).replace(".", ",");

export default function ChoixFoyer({ situation, enfants, alternes, parts, onFoyer, onParts }) {
  // Détail des parts : base, enfants, case T (réduite de moitié si tous les enfants sont en résidence alternée)
  const partBase  = situation === "couple" ? 2 : 1;
  const partCaseT = situation === "isole" && enfants > 0 ? (alternes === enfants ? 0.25 : 0.5) : 0;
  const partsAuto = partsFoyer(situation, enfants, alternes);
  return (
    <>
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <span className="field-label" id="lbl-situation">Situation du foyer <span className="hint">détermine le plafonnement du quotient familial et la décote</span></span>
                <div className="parts-btns" role="group" aria-labelledby="lbl-situation">
                  {[["seul", "Seul(e)"], ["couple", "En couple"], ["isole", "Parent isolé"]].map(([v, l]) => (
                    <button key={v} className={`parts-btn${situation === v ? " active" : ""}`} aria-pressed={situation === v}
                      onClick={() => onFoyer(v, enfants, alternes)}>{l}</button>
                  ))}
                </div>
              </div>
              <div className="parts-field" style={{ marginTop: "0.75rem" }}>
                <span className="field-label" id="lbl-enfants">Enfants à charge <span className="hint">0,5 part pour chacun des 2 premiers, 1 part ensuite · moitié en résidence alternée</span></span>
                <div className="parts-btns" role="group" aria-labelledby="lbl-enfants">
                  {[0, 1, 2, 3, 4, 5].map(n => (
                    <button key={n} className={`parts-btn${enfants === n ? " active" : ""}`} aria-pressed={enfants === n}
                      onClick={() => onFoyer(situation, n, alternes)}>{n}</button>
                  ))}
                </div>
                {enfants > 0 && (
                  <div style={{ marginTop: "0.6rem" }}>
                    <span className="field-label" id="lbl-alternes">dont en résidence alternée <span className="hint">garde alternée : parts partagées avec l'autre parent</span></span>
                    <div className="parts-btns" role="group" aria-labelledby="lbl-alternes">
                      {Array.from({ length: enfants + 1 }, (_, n) => (
                        <button key={n} className={`parts-btn${alternes === n ? " active" : ""}`} aria-pressed={alternes === n}
                          onClick={() => onFoyer(situation, enfants, n)}>{n}</button>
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
                        onClick={() => onParts(p)}
                      >{p}</button>
                    ))}
                  </div>
                </details>
              </div>
    </>
  );
}
