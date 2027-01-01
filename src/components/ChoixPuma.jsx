// Taxe PUMa : autres revenus d'activité et cas d'exonération, communs aux deux modes
import { PUMA } from "../lib/calculs";
import { fmt } from "../lib/format";
import { Field } from "./ui.jsx";

export default function ChoixPuma({ activite, exonere, onActivite, onExonere }) {
  const seuil = fmt(PUMA.seuilActivite);
  return (
    <>
      <Field
        label="Vos autres revenus d'activité en France"
        hint={`Salaire net, micro-entreprise… hors société simulée et hors conjoint · servent seulement à la taxe PUMa, nulle dès ${seuil} · à compter aussi dans les autres revenus imposables`}
        value={activite}
        suffix="€ / an"
        onChange={onActivite}
      />
      <div className="field"><label className="ponctuel">
        <input type="checkbox" checked={exonere} onChange={e => onExonere(e.target.checked)} />
        <span>Exonéré de la taxe PUMa : votre conjoint marié ou pacsé a plus de {seuil} de revenus d'activité par an, ou l'un de vous perçoit une retraite, une rente ou du chômage. Un concubin ne compte pas.</span>
      </label></div>
    </>
  );
}
