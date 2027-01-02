// Résultat de l'équivalent CDI : le TJM qui donne le même net qu'un salaire, régime par régime.
import { useMemo } from "react";
import { netCdiPour, tjmEquivalents } from "../lib/cdi";
import DetailCalcul from "./DetailCalcul.jsx";
import { PLAFOND_MICRO, TAUX_PS_PATRI } from "../lib/calculs";
import { fmt, pctFr } from "../lib/format";
import { ANNEE_REVENUS, ANNEE_IMPOSITION } from "../lib/bareme2027";
import { EtiquettePartage, HYPOTHESE_PS0, NoteRemuneration } from "./ui.jsx";

const MOTIFS_TJM = { plafond: `Hors plafond micro (${fmt(PLAFOND_MICRO)})`, inatteignable: "Cible inatteignable" };

export default function EquivalentCdi({ saisie, jours, lien, brut, avantages, horsMutuelle, prime }) {
  const cdi = useMemo(() => netCdiPour(brut, saisie, avantages), [brut, avantages, saisie]);
  const equivalent = useMemo(
    () => (brut > 0 ? tjmEquivalents(saisie, cdi.net, { jours, prime: prime / 100 }) : null),
    [brut, saisie, cdi, jours, prime],
  );
  const meilleur = equivalent?.meilleur;
  const pumaSasuIR = equivalent?.lignes.some(l => l.key === "sasu" && l.colonne?.r.taxePuma > 0);
  // Ce qui n'a pas été renseigné tire le TJM vers le bas : on le dit au-dessus du résultat
  const manques = [
    saisie.charges <= 0 && "aucune charge professionnelle (comptable, assurance, matériel)",
    horsMutuelle <= 0 && "aucun avantage de votre poste (titres-restaurant, intéressement…)",
    jours >= 218 && `${jours} jours facturés : autant qu'un salarié ou plus, sans RTT, maladie ni intercontrat`,
    prime <= 0 && "aucune prime de risque pour le chômage, la retraite et la prévoyance perdus",
  ].filter(Boolean);
  const tjmAffiche = v => `${fmt(Math.ceil(v))}`;

  return (
    <section className="panel cdi" aria-labelledby="h-cdi" aria-live="polite">
      <div className="panel-head">
        <h2 id="h-cdi">TJM équivalent <EtiquettePartage mode="salaire" /></h2>
        <p>À net égal après impôt, par statut · barème {ANNEE_IMPOSITION} (revenus {ANNEE_REVENUS})</p>
      </div>
      {!equivalent ? (
        <p className="hint">Saisissez un salaire brut pour obtenir le TJM équivalent.</p>
      ) : (
        <>
          <p className="cdi-cible">
            Net à égaler : <strong>{fmt(cdi.net)} / an</strong> ({fmt(cdi.net / 12)} / mois), soit {fmt(brut)} bruts − {fmt(cdi.cotisations.total)} de cotisations − {fmt(cdi.ir)} d'impôt
            {cdi.avantages > 0 && <> + {fmt(cdi.avantages)} d'avantages et de mutuelle</>}.
          </p>
          {manques.length > 0 && (
            <div className="warn-block cdi-manques">
              <strong>Ce TJM est un minimum.</strong> Il ne compte pas tout :
              <ul>{manques.map(m => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          {jours <= 0 && <p className="warn-block">Indiquez un nombre de jours facturés pour obtenir un TJM.</p>}
          <div className="cdi-table-wrap">
            <table className="cdi-table">
              <thead>
                <tr><th scope="col">Statut</th><th scope="col">TJM équivalent</th><th scope="col">CA annuel</th><th scope="col">Net / mois</th></tr>
              </thead>
              <tbody>
                {equivalent.lignes.map(l => (
                  <tr key={l.key} className={l === meilleur ? "best" : ""}>
                    <th scope="row">
                      {l.nom}
                      {l === meilleur && <small>le plus avantageux</small>}
                      {l.hypothese && <> <span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span></>}
                      {l.colonne && <NoteRemuneration colonne={l.colonne} />}
                      {l.statut === "plancher" && <small>CA minimal pour financer la société : rapporte {fmt(l.net)}, plus que visé</small>}
                    </th>
                    {l.ca === null ? (
                      <td colSpan={3} className="cdi-motif">{MOTIFS_TJM[l.statut]}</td>
                    ) : (
                      <>
                        <td className="cdi-tjm">
                          {l.tjm === null ? "—" : (
                            <a href={lien(Math.ceil(l.tjm))} aria-label={`Simuler ${tjmAffiche(l.tjm)} par jour (ligne ${l.nom})`}>
                              {tjmAffiche(l.tjm)} <span aria-hidden="true">›</span>
                            </a>
                          )}
                        </td>
                        <td>{fmt(l.ca)}</td>
                        <td>{fmt(l.net / 12)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Net / mois : ce que rapporte le TJM de la ligne, après cotisations et impôt, avant votre mutuelle. Cliquez sur un TJM pour le détailler dans le simulateur « Depuis un TJM » (une confirmation est demandée avant d'y remplacer vos saisies).</p>
          {pumaSasuIR && (
            <p className="info-note">
              <strong>Taxe PUMa en SASU IR</strong> : ce TJM la compte, car à {pctFr(TAUX_PS_PATRI)} le bénéfice est traité comme un revenu du patrimoine. Aucune position de l'administration ne le confirme pour la SASU à l'IR : <strong>à faire confirmer</strong> par un expert-comptable.
            </p>
          )}
          <DetailCalcul cdi={cdi} equivalent={equivalent} saisie={saisie} />
          <p className="hint">
            À net égal, le salariat garde des avantages que le freelance n'a pas : congés payés, assurance chômage, retraite et prévoyance, sans intercontrats. Voir « Hypothèses et limites ».
          </p>
        </>
      )}
    </section>
  );
}
