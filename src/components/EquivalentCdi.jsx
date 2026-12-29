// Résultat de l'équivalent CDI : le TJM qui donne le même net qu'un salaire, régime par régime.
import { useMemo } from "react";
import { netCdiPour, tjmEquivalents } from "../lib/cdi";
import { PLAFOND_MICRO } from "../lib/calculs";
import { fmt } from "../lib/format";
import { HYPOTHESE_PS0 } from "./ui.jsx";

const MOTIFS_TJM = { plafond: `Hors plafond micro (${fmt(PLAFOND_MICRO)})`, inatteignable: "Cible inatteignable" };

export default function EquivalentCdi({ saisie, jours, tjm, brut, avantages, prime }) {
  const cdi = useMemo(() => netCdiPour(brut, saisie, avantages), [brut, avantages, saisie]);
  const equivalent = useMemo(
    () => (brut > 0 ? tjmEquivalents(saisie, cdi.net, { jours, prime: prime / 100 }) : null),
    [brut, saisie, cdi, jours, prime],
  );
  const meilleur = equivalent?.meilleur;
  const tjmAffiche = v => `${fmt(Math.ceil(v))}`;

  return (
    <section className="panel cdi" aria-labelledby="h-cdi" aria-live="polite">
      <div className="panel-head">
        <h2 id="h-cdi">TJM équivalent</h2>
        <p>À net égal après impôt, par statut</p>
      </div>
      {!equivalent ? (
        <p className="hint">Saisissez un salaire brut pour obtenir le TJM équivalent.</p>
      ) : (
        <>
          <p className="cdi-cible">
            Net à égaler : <strong>{fmt(cdi.net)} / an</strong> ({fmt(cdi.net / 12)} / mois), soit {fmt(brut)} bruts − {fmt(cdi.cotisations.total)} de cotisations − {fmt(cdi.ir)} d'impôt
            {cdi.avantages > 0 && <> + {fmt(cdi.avantages)} d'avantages</>}.
          </p>
          {jours <= 0 && <p className="warn-block">Indiquez un nombre de jours facturés pour obtenir un TJM.</p>}
          <div className="cdi-table-wrap">
            <table className="cdi-table">
              <thead>
                <tr><th scope="col">Statut</th><th scope="col">TJM équivalent</th><th scope="col">CA annuel</th></tr>
              </thead>
              <tbody>
                {equivalent.lignes.map(l => (
                  <tr key={l.key} className={l === meilleur ? "best" : ""}>
                    <th scope="row">
                      {l.nom}
                      {l === meilleur && <small>le plus avantageux</small>}
                      {l.hypothese && <> <span className="hyp-badge" title={HYPOTHESE_PS0}>hypothèse</span></>}
                      {l.statut === "plancher" && <small>CA minimal pour financer la société : rapporte {fmt(l.net)}, plus que visé</small>}
                    </th>
                    {l.ca === null ? (
                      <td colSpan={2} className="cdi-motif">{MOTIFS_TJM[l.statut]}</td>
                    ) : (
                      <>
                        <td className="cdi-tjm">{l.tjm === null ? "—" : tjmAffiche(l.tjm)}</td>
                        <td>{fmt(l.ca)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meilleur?.tjm != null && tjm > 0 && (
            <p className="cdi-cible">
              Votre TJM saisi ({fmt(tjm)}) est {tjm >= meilleur.tjm ? "au-dessus" : "en dessous"} de l'équivalent le plus bas
              {" "}({tjmAffiche(meilleur.tjm)}) : {tjm >= meilleur.tjm ? "+" : "−"} {fmt(Math.abs(tjm - Math.ceil(meilleur.tjm)))} par jour.
            </p>
          )}
          <p className="hint">
            À net égal, le salariat garde des avantages que le freelance n'a pas : congés payés, assurance chômage, retraite et prévoyance, sans intercontrats. Voir « Hypothèses et limites ».
          </p>
        </>
      )}
    </section>
  );
}
