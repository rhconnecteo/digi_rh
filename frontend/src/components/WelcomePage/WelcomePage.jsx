import './WelcomePage.css'

const descriptions = {
  'Création FPR': 'Initiez une nouvelle FPR en quelques instants.',
  Recrutement: 'Suivez et pilotez vos recrutements en cours.',
  Collaborateur: 'Retrouvez et identifiez les collaborateurs concernés.',
  'Création Outils': 'Concevez de nouveaux outils pour vos équipes.',
  "Test d'outil et retour": 'Testez les outils et partagez vos retours.',
}

function getGreeting() {
  const hour = new Date().getHours()
  return hour >= 5 && hour < 18 ? 'Bonjour' : 'Bonsoir'
}

function WelcomePage({ activeItem }) {
  const today = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  const description =
    descriptions[activeItem] ?? 'Sélectionnez une action dans le menu pour commencer.'

  return (
    <main className="main-content">
      <div className="top-accent" />
      <div className="page-decoration page-decoration-left" />
      <div className="page-decoration page-decoration-right" />
      <span className="page-blob page-blob-a" />
      <span className="page-blob page-blob-b" />

      <section className="welcome-panel" aria-live="polite">
        <div className="welcome-content" key={activeItem}>
          <div className="breadcrumb">
            <span className="crumb-root">Espace Recruteo</span>
            <span className="crumb-sep">/</span>
            <span className="crumb-current">
              <i className="crumb-dot" />
              {activeItem}
            </span>
          </div>

          <h1>
            {getGreeting()}
            <br />
            <strong>{activeItem}</strong>
          </h1>

          <p className="welcome-description">{description}</p>
          <div className="welcome-line" />
        </div>

        <div className="welcome-meta">
          <span className="meta-item">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
              <path d="M3.5 10h17M8 3v4M16 3v4" />
            </svg>
            <span className="welcome-date">{today}</span>
          </span>
          <span className="meta-sep" aria-hidden="true" />
          <span className="meta-item">
            Astuce <kbd>Ctrl</kbd>
            <kbd>B</kbd> réduit le menu
          </span>
        </div>
      </section>
    </main>
  )
}

export default WelcomePage