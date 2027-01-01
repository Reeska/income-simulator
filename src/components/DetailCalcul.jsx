// Détail des cotisations et des impôts : le salaire à gauche, un statut freelance au choix à droite
import { useState } from "react";
import { NoteRemuneration } from "./ui.jsx";
import { detailFreelance } from "../lib/cdi";
import { fmt, irTranches, pctFr } from "../lib/format";

const Lignes = ({ lignes }) => (
  <div className="cdi-sous-lignes">
    {lignes.map((l, i) => (
      <span key={i} className={`tip-line${l.sub ? " sub" : ""}${l.bold ? " bold" : ""}`}>
        <span>{l.label}</span><span className="v">{l.value}</span>
      </span>
    ))}
  </div>
);

// Un poste : son montant, et sa décomposition à la demande
const Poste = ({ label, valeur, detail, total }) => {
  const rang = <><span>{label}</span><span className="v">{valeur}</span></>;
  return (
    <li className={total ? "total" : undefined}>
      {detail?.length ? <details><summary>{rang}</summary><Lignes lignes={detail} /></details> : <div className="cdi-rang">{rang}</div>}
    </li>
  );
};

export default function DetailCalcul({ cdi, equivalent, saisie }) {
  const [choix, setChoix] = useState(null);
  const calculables = equivalent.lignes.filter(l => l.colonne);
  const ligne = calculables.find(l => l.key === choix) ?? equivalent.meilleur ?? calculables[0];
  const foyer = { parts: saisie.parts, situation: saisie.situation, alterneSeule: saisie.alterneSeule, etranger: saisie.revEtrangers };
  const tranches = revenu => irTranches(revenu, foyer, saisie.autresRev);
  const moins = n => `− ${fmt(n)}`;
  // Le taux se lit sans déplier : celui de la micro est légal, les autres sont le taux moyen qui en résulte
  const avecTaux = (label, montant, base, nom) => (base > 0 ? `${label} · ${pctFr(montant / base)} ${nom}` : label);

  const freelance = ligne && detailFreelance(ligne.colonne, ligne.ca, saisie.charges);
  const detailDe = label => {
    const c = ligne.colonne;
    if (label === "Cotisations sociales") return c.cotisations.lignes;
    if (label === "Impôt sur les sociétés") return c.is?.lignes;
    if (label === c.dividendes?.libelle) return c.dividendes.lignes;
    if (label === "Impôt sur le revenu") return tranches(c.r.revenuFiscal);
    return null;
  };

  return (
    <details className="cdi-detail">
      <summary>Détail des cotisations et impôts</summary>
      <div className="cdi-colonnes">
        <div>
          <h3>En salarié</h3>
          <ul>
            <Poste label="Salaire brut" valeur={fmt(cdi.brut)} />
            <Poste label={avecTaux("Cotisations salariales", cdi.cotisations.total, cdi.brut, "du brut")} valeur={moins(cdi.cotisations.total)}
              detail={cdi.cotisations.lignes.map(l => ({ label: l.label, value: moins(l.montant) }))} />
            <Poste label="Impôt sur le revenu" valeur={moins(cdi.ir)} detail={cdi.ir > 0 ? tranches(cdi.revenuFiscal) : null} />
            {cdi.avantages > 0 && <Poste label="Avantages perdus et mutuelle" valeur={`+ ${fmt(cdi.avantages)}`} />}
            <Poste label="Net à égaler" valeur={fmt(cdi.net)} total />
          </ul>
        </div>
        {freelance && (
          <div>
            <h3>En freelance</h3>
            <div className="chips" role="group" aria-label="Statut détaillé">
              {calculables.map(l => (
                <button key={l.key} type="button" className={`chip${l === ligne ? " active" : ""}`} aria-pressed={l === ligne}
                  onClick={() => setChoix(l.key)}>{l.nom}</button>
              ))}
            </div>
            <NoteRemuneration colonne={ligne.colonne} />
            <ul>
              <Poste label="Chiffre d'affaires" valeur={fmt(freelance.ca)} />
              {freelance.retraits.map(r => <Poste key={r.label}
                label={r.label === "Cotisations sociales" ? avecTaux(r.label, r.montant, freelance.ca, "du CA") : r.label} valeur={moins(r.montant)} detail={detailDe(r.label)} />)}
              <Poste label="Net" valeur={fmt(freelance.net)} total />
            </ul>
          </div>
        )}
      </div>
      <p className="hint">Touchez une ligne précédée d'un triangle pour voir son calcul. Cotisations patronales de l'employeur non affichées.</p>
    </details>
  );
}
