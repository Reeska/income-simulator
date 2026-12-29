# Income Simulator

Simulateur de revenu net pour freelance : compare **SASU à l'IR**, **EURL à l'IR**, **micro-entreprise BNC** et **SASU à l'IS** (PFU ou barème progressif, le plus avantageux est choisi automatiquement).

Simulation indicative (barème IR 2026 sur revenus 2025, prélèvements sociaux LFSS 2026). Consulte un expert-comptable pour ta situation réelle.

## Ce que l'on peut simuler

- **Activité** : TJM × jours ou CA annuel ; pour la micro au-delà du plafond, une case « dépassement ponctuel » la garde au classement (le régime n'est perdu qu'après deux années consécutives au-dessus).
- **Foyer** : seul, en couple ou parent isolé, enfants en résidence exclusive ou alternée (parts, case T et plafonnement du quotient familial ajustés), parts modifiables à la main, autres revenus imposables.
- **Société** (saisies au mois) : charges d'exploitation récurrentes, salaire brut du président, convention de mise à disposition du bureau à domicile (aucune, gratuite avec frais réels remboursés, ou avec loyer), CESU préfinancés.
- **Prélèvements sociaux en SASU IR** (case 5HY) : 9,7 % ou 18,6 %, avec un scénario de référence à 0 %, contesté par l'administration (réponse ministérielle du 02/06/2026).

## Développement

```bash
npm install
npm run dev
```

Contrôles (exécutés aussi par la CI sur chaque PR et avant chaque déploiement) :

```bash
npm run lint
npm run typecheck   # TypeScript sur src/lib et mcp
npm test
npm run build
```

Les calculs (`src/lib`) sont en TypeScript ; l'interface (`src/App.jsx`, `src/components`) reste en JSX.
Les paramètres fiscaux de l'année (barème, plafonds, taux) sont centralisés dans `src/lib/bareme2026.js`, avec leur source.

## Serveur MCP

Le simulateur peut être interrogé par un assistant compatible MCP. Le serveur local (stdio) réutilise `src/lib` et propose trois outils :

- `simuler` : le net de chaque statut pour une situation ;
- `balayer` : faire varier un paramètre (salaire, CA, loyer…) et repérer quand le meilleur statut change ;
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

Chaque push sur `main` déclenche le workflow GitHub Actions qui lance lint et tests, puis publie sur GitHub Pages.
Réglage à faire une fois : Settings → Pages → Source : **GitHub Actions**.
