# Tedori

[tedori.reeska.dev](https://tedori.reeska.dev/) · *手取り, « ce qui reste en main » en japonais.*

Simulateur de revenu net pour freelance : compare **SASU à l'IR**, **EURL à l'IR**, **micro-entreprise BNC**, **SASU à l'IS** et **EURL à l'IS** (PFU ou barème progressif, le plus avantageux est choisi automatiquement).

Simulation indicative (barème IR 2027 sur revenus 2026, loi de finances n° 2026-1330 du 30 décembre 2026, prélèvements sociaux LFSS 2026). Consulte un expert-comptable pour ta situation réelle.

## Ce que l'on peut simuler

- **Activité** : TJM × jours ou CA annuel ; pour la micro au-delà du plafond, une case « dépassement ponctuel » la garde au classement (le régime n'est perdu qu'après deux années consécutives au-dessus).
- **Foyer** : seul, en couple ou parent isolé, enfants en résidence exclusive ou alternée (parts, case T et plafonnement du quotient familial ajustés), parts modifiables à la main, autres revenus imposables, et en cas particulier des revenus étrangers comptés au taux effectif.
- **Société** (saisies au mois) : charges d'exploitation récurrentes, salaire brut du président (choisi automatiquement en SASU à l'IS quand il est laissé vide), rémunération et capital du gérant d'EURL à l'IS, convention de mise à disposition du bureau à domicile (aucune, gratuite avec frais réels remboursés, ou avec loyer), CESU préfinancés.
- **Taxe PUMa** : comptée en SASU et EURL à l'IS, et en SASU à l'IR à 18,6 % (interprétation à faire confirmer), selon les revenus d'activité (salaire, rémunération, autres revenus saisis) et les cas d'exonération.
- **Accueil** (`index.html`) : les trois façons de commencer, avec des exemples calculés au barème en vigueur. Le simulateur est sur `depuis-tjm.html` ; un ancien lien arrivé à la racine y est redirigé.
- **Simulations enregistrées** : nommer la saisie en cours, passer de l'une à l'autre, renommer, supprimer, sur « Depuis un TJM » et « Depuis un salaire » (une liste par page). Elles restent dans le navigateur, sans compte ni envoi au serveur. Un lien partagé s'ouvre à part, dans l'onglet, sans remplacer la saisie en cours : on peut l'enregistrer ou revenir à la sienne.
- **Thème clair ou sombre** : celui du système par défaut, puis le choix fait dans l'en-tête, mémorisé dans le navigateur.
- **Équivalent salaire** (page `depuis-salaire.html`) : à partir d'un salaire brut annuel (et, facultatifs : RTT, congés en plus, titres-restaurant, intéressement, autres avantages, mutuelle payée en freelance), le TJM qui donne le même net dans chaque statut, pour un nombre de jours facturés et avec une prime de risque facultative.
- **Prélèvements sociaux en SASU IR** (case 5HY) : 18,6 % par défaut, 9,7 %, ou 0 % si on le choisit, taux contesté par l'administration (réponse ministérielle du 02/06/2026).

## Développement

```bash
npm install
npm run dev
```

Contrôles (exécutés aussi par la CI sur chaque PR et avant chaque déploiement) :

```bash
npm run lint
npm run typecheck   # TypeScript sur src/lib, mcp et worker
npm test
npm run build
```

Les calculs (`src/lib`) sont en TypeScript ; l'interface (`src/App.jsx`, `src/components`) reste en JSX.
Les paramètres fiscaux de l'année (barème, plafonds, taux) sont centralisés dans `src/lib/bareme2027.ts`, avec leur source.

`npm run dev` sert le site sur `/` avec le Worker (`/mcp`), dans le moteur Cloudflare.

## Serveur MCP

Le simulateur peut être interrogé par un assistant compatible MCP. Le serveur local (stdio) réutilise `src/lib` et propose quatre outils :

- `simuler` : le net de chaque statut pour une situation, avec un lien qui rouvre la simulation sur le site (en local, `TEDORI_SITE` change l'adresse de ce lien) ;
- `balayer` : faire varier un paramètre (salaire, CA, loyer…) et repérer quand le meilleur statut change ;
- `tjm_equivalent` : le TJM freelance qui donne le même net qu'un salaire brut (CDI, CDD…) ;
- `hypotheses` : année du barème, plafonds et limites du modèle.

Brancher Claude Code, après `npm install` (remplacer `<dépôt>` par le chemin absolu) :

```bash
claude mcp add --scope user tedori -- <dépôt>/node_modules/.bin/tsx <dépôt>/mcp/stdio.ts
```

Pour le chat de Claude Desktop, ajouter dans `claude_desktop_config.json` (chemin de Node donné par `which node`, l'application ne lisant pas le `PATH` du terminal) :

```json
{
  "mcpServers": {
    "tedori": {
      "command": "<chemin de node>",
      "args": ["<dépôt>/node_modules/tsx/dist/cli.mjs", "<dépôt>/mcp/stdio.ts"]
    }
  }
}
```

Le serveur tourne sur la machine et n'envoie rien en ligne ; les montants saisis dans la conversation sont en revanche vus par l'assistant.

## Déploiement

Chaque push sur `main` déclenche le workflow GitHub Actions (`.github/workflows/deploy.yml`) : lint, typage, tests et build, puis publication du site et du serveur MCP sur Cloudflare Workers (`cf deploy`, configuré par `cloudflare.config.ts`), à l'adresse `tedori.reeska.dev`.

Réglage à faire une fois : les secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` dans Settings → Secrets and variables → Actions. Le jeton doit avoir accès à la zone `reeska.dev`.

Pour déployer sur Cloudflare à la main : `npx cf auth login`, puis `npm run deploy:cloudflare`.

Le serveur MCP en ligne (`https://tedori.reeska.dev/mcp`) est public et sans authentification : quiconque connaît l'adresse peut l'appeler. Les montants envoyés transitent par Cloudflare ; le Worker ne les enregistre pas et les journaux sont désactivés.

## Licence

[MIT](LICENSE).
