// Hypothèses et limites du modèle, affichées par le site et renvoyées par le serveur MCP
export const HYPOTHESES: readonly string[] = [
  "Les valeurs fiscales (barème, plafonds, taux) sont celles de 2027 sur revenus 2026, relevées sur des sources officielles (loi de finances 2027 adoptée, en attente de promulgation ; minimum et plafond de la déduction de 10 % calculés) ; elles ne remplacent pas un avis d'expert-comptable.",
  "SASU IR : ni le salaire du président ni les cotisations patronales et salariales ne sont déductibles du BNC, et le salaire n'est pas imposé une seconde fois (confirmé par un expert-comptable). Le taux de prélèvements sociaux sur le bénéfice (case 5HY) est débattu : l'administration applique 18,6 % au président non rémunéré (réponse ministérielle du 02/06/2026), position contestée ; la colonne à 0 % n'est qu'un scénario de référence.",
  "Taux de cotisations forfaitaires (patronales, salariales, TNS) : pas de minimum TNS, de plafonds de sécurité sociale ni de régimes particuliers.",
  "Prélèvements sociaux des BNC sans CSG déductible ; CFE, frais comptables et réserve légale avant dividendes ignorés.",
  "Déduction de 10 % sur les salaires, avec minimum et plafond légaux.",
  "Micro-foncier : abattement de 30 % jusqu'à 15 000 € de loyer (seuil à apprécier sur l'ensemble des revenus fonciers du foyer) ; au-delà, régime réel supposé sans aucune charge, d'où un effet de seuil.",
  "Convention de mise à disposition gratuite : les frais d'occupation remboursés sont supposés réels et justifiés (quote-part des charges du logement), donc déductibles pour la société et non imposables pour le dirigeant.",
  "CESU : seule la part sous le plafond d'exonération est retenue ; l'excédent, soumis à cotisations et IR, n'est pas modélisé.",
  "Micro-entreprise : au-delà du plafond, la micro est exclue du classement, sauf dépassement déclaré ponctuel (la sortie du régime n'intervient qu'après deux années consécutives de dépassement). Prorata du plafond l'année de création non modélisé.",
  "SASU à l'IS : résultat après IS intégralement distribué en dividendes.",
  "Quotient familial : plafonnement, décote et contribution sur les hauts revenus appliqués ; plafonds spécifiques (invalidité, ancien combattant, veuf…) ignorés.",
  "Enfants à charge : résidence exclusive ou alternée (parts et plafonds divisés par deux, rang compté après les enfants en résidence exclusive) ; parts ajustables à la main. Enfants majeurs rattachés et invalidité non gérés.",
  "Revenus étrangers au taux effectif : réservé aux revenus qui ouvrent droit à un crédit d'impôt égal à l'impôt français (ex. quote-part de bénéfices d'une LLP britannique effectivement imposée au Royaume-Uni). Ils augmentent le taux sans être imposés en France ; le crédit est la part de l'impôt avant décote, contribution sur les hauts revenus comprise, dans la limite de l'impôt restant après décote. Les dividendes, dont le crédit se limite à l'impôt réellement payé à l'étranger, et les prélèvements sociaux sur ces revenus ne sont pas modélisés.",
];
