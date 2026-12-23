/* Small, dependency-free line icons shared by the collaborator form. */
const glyphs = {
  user: <><circle cx="12" cy="8" r="3.5"/><path d="M4 20v-1.5a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5V20"/></>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M2.5 19v-1a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v1M16 5a3 3 0 0 1 0 6M21.5 19v-1a4.5 4.5 0 0 0-3.5-4.4"/></>,
  badge: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2.3"/><path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 8h3M15 12h3M15 16h3"/></>,
  briefcase: <><rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13a26 26 0 0 0 18 0M10 14h4"/></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M7.5 3v4M16.5 3v4M4 10h16M8 14h2M14 14h2M8 17.5h2"/></>,
  gender: <><circle cx="10" cy="10" r="5"/><path d="M10 15v6m-3-3h6M14 6l6-4m-4 0h4v4"/></>,
  pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  home: <><path d="m3 10 9-7 9 7M5 9v11h14V9M9 20v-7h6v7"/></>,
  globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18Z"/></>,
  heart: <path d="M20.5 5.5a5 5 0 0 0-7.1 0L12 7l-1.4-1.5a5 5 0 0 0-7.1 7.1L12 21l8.5-8.4a5 5 0 0 0 0-7.1Z"/>,
  shield: <><path d="M12 3 4 6v5c0 5.5 3.4 8.7 8 10 4.6-1.3 8-4.5 8-10V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></>,
  baby: <><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5c3 0 3 4 0 4M8.5 12h.1M15.4 12h.1M9 15.5a4 4 0 0 0 6 0"/></>,
  phone: <path d="M7 3H4.5A1.5 1.5 0 0 0 3 4.5C3 13.6 10.4 21 19.5 21a1.5 1.5 0 0 0 1.5-1.5V17l-5-2-2 2a12 12 0 0 1-7-7l2-2-2-5Z"/>,
  wallet: <><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3M3 7h16a2 2 0 0 1 2 2v3"/><rect x="14" y="12" width="8" height="4" rx="1.5"/><path d="M17 14h.1"/></>,
  bus: <><rect x="4" y="3" width="16" height="17" rx="4"/><path d="M4 12h16M12 3v9M7 16h1M16 16h1M7 20v2M17 20v2"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>,
  emergency: <><path d="M10 3h4v6h6v4h-6v6h-4v-6H4V9h6V3Z"/></>,
  cap: <><path d="m2 8 10-5 10 5-10 5L2 8Zm4 3v6c4 3 8 3 12 0v-6M22 8v8"/></>,
  book: <><path d="M12 5.5C9 3 5 3 2.5 4.5v15C6 18 9 18 12 20c3-2 6-2 9.5-.5v-15C19 3 15 3 12 5.5ZM12 5.5V20"/></>,
  language: <><path d="M3 4h13v10H8l-5 4V4ZM7 8h5M7 11h3M17 8h4v12l-4-3h-5v-2"/></>,
  levels: <><path d="M4 20h16M6 16v-4M12 16V8M18 16V4"/><circle cx="6" cy="9" r="1"/><circle cx="12" cy="5" r="1"/></>,
  file: <><path d="M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h5M8 12h6M8 16h6"/></>,
  link: <><path d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(0 -1)"/></>,
  key: <><circle cx="8" cy="9" r="4.5"/><path d="m11.2 12.2 8.8 8.8M16 17l3-3M18 19l3-3"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
  list: <><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h1M12 8h5M8 12h1M12 12h5M8 16h1M12 16h5"/></>,
  save: <><path d="M5 3h12l4 4v13H3V5a2 2 0 0 1 2-2ZM7 3v6h10V3M7 20v-7h10v7"/><path d="M14 5v2"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/></>,
  download: <><path d="M12 4v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
  refresh: <><path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/></>,
}

export function CollaboratorIcon({ name = 'file', className = '' }) {
  return <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{glyphs[name] || glyphs.file}</svg>
}

const fieldIcons = {
  matricule_cnto: ['badge','sky'], matricule_groupe: ['badge','sky'],
  statut: ['briefcase','mint'], nom: ['user','sky'], prenom: ['user','sky'],
  sexe: ['gender','lilac'], date_naissance: ['calendar','sky'],
  lieu_naissance: ['pin','aqua'], cin: ['badge','peach'],
  date_cin: ['calendar','peach'], lieu_delivrance_cin: ['pin','peach'],
  adresse_actuelle: ['home','aqua'], ethnie: ['globe','lilac'],
  situation_matrimoniale: ['heart','rose'], nom_conjoint: ['users','rose'],
  date_mariage: ['calendar','rose'], cnaps: ['shield','mint'],
  numero_perso: ['phone','aqua'], numero_mvola: ['wallet','mint'],
  numero_ramassage: ['bus','sky'], lieu_ramassage: ['pin','sky'],
  mail_perso: ['mail','aqua'], personne_urgence: ['emergency','rose'],
  contact_urgence: ['phone','rose'], autre_domaines: ['book','lilac'],
  dialecte: ['language','lilac'], autre_dialecte: ['language','lilac'],
  niveau_dialecte: ['levels','lilac'], autre_langue: ['language','lilac'],
  niveau_autre_langue: ['levels','lilac'],
  nom_fpr: ['file','aqua'], date_embauche: ['calendar','mint'], formation_necessaire: ['cap','lilac'],
  loginSession: ['key','sky'], login: ['key','lilac'], mailCnto: ['mail','mint'], mailYas: ['mail','lilac'],
  loginYasBesoin: ['key','lilac'], mailYasBesoin: ['mail','lilac'],
}

function fieldIcon(name, kind) {
  if (fieldIcons[name]) return fieldIcons[name]
  if (name?.startsWith('date_naissance_enfant_')) return ['calendar','rose']
  if (name?.startsWith('sexe_enfant_')) return ['gender','rose']
  if (name?.startsWith('enfant_')) return ['baby','rose']
  if (name?.startsWith('diplome_obtenu_')) return ['cap','lilac']
  if (name?.startsWith('domaine_etude_')) return ['book','lilac']
  if (name?.startsWith('niveau_langue_')) return ['levels','lilac']
  if (name?.startsWith('langue_')) return ['language','aqua']
  return [kind === 'date' ? 'calendar' : kind === 'email' ? 'mail' : kind === 'phone' ? 'phone' : 'file','sky']
}

export function CollaboratorIconChip({ icon, tone = 'sky', className = '' }) {
  return <span className={`collaborator-icon-chip ${className}`} data-tone={tone} aria-hidden="true"><CollaboratorIcon name={icon}/></span>
}

export function CollaboratorFieldLabel({ name, kind, required = false, children }) {
  const [icon,tone] = fieldIcon(name,kind)
  return <span className="collaborator-field-label">
    <CollaboratorIconChip icon={icon} tone={tone}/>
    <span className="collaborator-field-caption">{children}{required && <b aria-label="obligatoire"> *</b>}</span>
  </span>
}
