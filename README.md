# Income Simulator

Simulateur de revenu net pour freelance : compare **SASU à l'IR**, **EURL à l'IR**, **micro-entreprise BNC** et **SASU à l'IS** (PFU ou barème progressif, le plus avantageux est choisi automatiquement).

Simulation indicative (barème IR 2026 sur revenus 2025, prélèvements sociaux LFSS 2026). Consulte un expert-comptable pour ta situation réelle.

## Développement

```bash
npm install
npm run dev
```

Contrôles (exécutés aussi par la CI sur chaque PR et avant chaque déploiement) :

```bash
npm run lint
npm run typecheck   # TypeScript sur src/lib
npm test
npm run build
```

Les calculs (`src/lib`) sont en TypeScript ; l'interface (`src/App.jsx`, `src/components`) reste en JSX.
Les paramètres fiscaux de l'année (barème, plafonds, taux) sont centralisés dans `src/lib/bareme2026.js`, avec leur source.

## Déploiement

Chaque push sur `main` déclenche le workflow GitHub Actions qui lance lint et tests, puis publie sur GitHub Pages.
Réglage à faire une fois : Settings → Pages → Source : **GitHub Actions**.
