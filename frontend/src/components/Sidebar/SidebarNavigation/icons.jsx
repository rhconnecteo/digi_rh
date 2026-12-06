function Icon({ children }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const SOFT = { fill: 'currentColor', fillOpacity: 0.16 }

/* Création FPR : document avec un plus */
export const IconCreationFpr = () => (
  <Icon>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" {...SOFT} />
    <path d="M14 3v5h5" />
    <path d="M12 11.5v5M9.5 14h5" />
  </Icon>
)

/* Recrutement : personne avec un plus */
export const IconRecrutement = () => (
  <Icon>
    <circle cx="9" cy="8" r="3.5" {...SOFT} />
    <path d="M2.5 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1" />
    <path d="M19 8v6M16 11h6" />
  </Icon>
)

/* Collaborateur : badge */
export const IconIdentification = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="2.5" {...SOFT} />
    <circle cx="9" cy="11" r="2" />
    <path d="M5.8 16c.6-1.5 1.8-2.2 3.2-2.2s2.6.7 3.2 2.2" />
    <path d="M15 10h3M15 13.5h3" />
  </Icon>
)

/* Création Outils : clé à molette */
export const IconOutils = () => (
  <Icon>
    <path
      d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
      {...SOFT}
    />
  </Icon>
)

/* Test d'outil et retour : presse-papier validé */
export const IconTest = () => (
  <Icon>
    <rect x="4" y="5" width="16" height="16" rx="2" {...SOFT} stroke="none" />
    <rect x="8" y="3" width="8" height="4" rx="1" />
    <path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" />
    <path d="m9 14 2 2 4-4" />
  </Icon>
)