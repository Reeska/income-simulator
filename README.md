# Income Simulator

Simulateur de revenu net pour freelance : compare **SASU à l'IR**, **EURL à l'IR**, **micro-entreprise BNC** et **SASU à l'IS** (PFU ou barème progressif, le plus avantageux est choisi automatiquement).

Simulation indicative (barème IR 2026 sur revenus 2025, prélèvements sociaux LFSS 2026). Consulte un expert-comptable pour ta situation réelle.

## Développement

```bash
npm install
npm run dev
```

## Déploiement

Chaque push sur `main` déclenche le workflow GitHub Actions qui publie sur GitHub Pages.
Réglage à faire une fois : Settings → Pages → Source : **GitHub Actions**.
