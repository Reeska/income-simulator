# Tedori

[tedori.reeska.dev](https://tedori.reeska.dev/) · *手取り, « ce qui reste en main » en japonais.*

Simulateur de revenu net pour freelance : compare **SASU à l'IR**, **EURL à l'IR**, **micro-entreprise BNC** et **SASU à l'IS** (PFU ou barème progressif, le plus avantageux est choisi automatiquement).

Simulation indicative (barème IR 2027 sur revenus 2026, loi de finances adoptée en attente de promulgation, prélèvements sociaux LFSS 2026). Consulte un expert-comptable pour ta situation réelle.

## Ce que l'on peut simuler

- **Activité** : TJM × jours ou CA annuel ; pour la micro au-delà du plafond, une case « dépassement ponctuel » la garde au classement (le régime n'est perdu qu'après deux années consécutives au-dessus).
- **Foyer** : seul, en couple ou parent isolé, enfants en résidence exclusive ou alternée (parts, case T et plafonnement du quotient familial ajustés), parts modifiables à la main, autres revenus imposables, et en cas particulier des revenus étrangers comptés au taux effectif.
- **Société** (saisies au mois) : charges d'exploitation récurrentes, salaire brut du président, convention de mise à disposition du bureau à domicile (aucune, gratuite avec frais réels remboursés, ou avec loyer), CESU préfinancés.
- **Accueil** (`index.html`) : les trois façons de commencer, avec des exemples calculés au barème en vigueur. Le simulateur est sur `simulateur.html` ; un ancien lien arrivé à la racine y est redirigé.
- **Thème clair ou sombre** : celui du système par défaut, puis le choix fait dans l'en-tête, mémorisé dans le navigateur.
- **Équivalent salaire** (page `equivalent-cdi.html`) : à partir d'un salaire brut annuel (et, facultatifs : RTT, congés en plus, titres-restaurant, intéressement, autres avantages, mutuelle payée en freelance), le TJM qui donne le même net dans chaque statut, pour un nombre de jours facturés et avec une prime de risque facultative.
- **Prélèvements sociaux en SASU IR** (case 5HY) : 9,7 % ou 18,6 %, avec un scénario de référence à 0 %, contesté par l'administration (réponse ministérielle du 02/06/2026).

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

- `simuler` : le net de chaque statut pour une situation ;
- `balayer` : faire varier un paramètre (salaire, CA, loyer…) et repérer quand le meilleur statut change ;
- `tjm_equivalent` : le TJM freelance qui donne le même net qu'un salaire brut (CDI, CDD…) ;
- `hypotheses` : année du barème, plafonds et limites du modèle.

Brancher Claude Code, après `npm install` (remplacer `<dépôt>` par le chemin absolu) :

```bash
claude mcp add --scope user income-simulator -- <dépôt>/node_modules/.bin/tsx <dépôt>/mcp/stdio.ts
```

Pour le chat de Claude Desktop, ajouter dans `claude_desktop_config.json` (chemin de Node donné par `which node`, l'application ne lisant pas le `PATH` du terminal) :

```json
{
  "mcpServers": {
    "income-simulator": {
      "command": "<chemin de node>",
      "args": ["<dépôt>/node_modules/tsx/dist/cli.mjs", "<dépôt>/mcp/stdio.ts"]
    }
  }
}
```

Le serveur tourne sur la machine et n'envoie rien en ligne ; les montants saisis dans la conversation sont en revanche vus par l'assistant.

## Déploiement

Chaque push sur `main` déclenche le workflow GitHub Actions (`.github/workflows/deploy.yml`) : lint, typage, tests et build, puis publication du site et du serveur MCP sur Cloudflare Workers (`cf deploy`, configuré par `cloudflare.config.ts`), à l'adresse `tedori.reeska.dev`.

Réglage à faire une fois : les secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` dans Settings → Secrets and variables → Actions. Le jeton doit avoir accès aux zones `reeska.dev` et `swinv.com`.

L'ancienne adresse `tedori.swinv.com` est servie par le même Worker, pour les assistants déjà branchés sur son `/mcp`.

Pour déployer sur Cloudflare à la main : `npx cf auth login`, puis `npm run deploy:cloudflare`.

Le serveur MCP en ligne (`https://tedori.reeska.dev/mcp`) est public et sans authentification : quiconque connaît l'adresse peut l'appeler. Les montants envoyés transitent par Cloudflare ; le Worker ne les enregistre pas et les journaux sont désactivés.

## Licence

[MIT](LICENSE).
