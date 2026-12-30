// Pied de page commun à toutes les pages.
export default function Pied() {
  return (
    <footer className="pied">
      <div className="pied-inner">
        <div>
          <p><strong>Tedori</strong> · <span lang="ja">手取り</span> : en japonais, ce qui reste en main une fois tout payé.</p>
          <p>Simulation indicative, qui ne remplace pas l'avis d'un expert-comptable.</p>
        </div>
        <a href="https://github.com/Reeska/income-simulator">Code sur GitHub</a>
      </div>
    </footer>
  );
}
