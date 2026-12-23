import { useSessionState } from '../../../useSessionState'
import { useEffect, useMemo, useState } from 'react'
import { getApiErrorMessage, readJsonResponse } from '../../../api'
import { playSuccessSound } from '../../../uiFeedback'
import { isHroAccountComplete } from './hroRequirements'
import { CollaboratorIcon, CollaboratorIconChip, CollaboratorFieldLabel } from './CollaboratorFieldIcons'
import './Collaborateurs.css'

const malagasyEthnicGroups = [
  'Antaifasy',
  'Antaimoro',
  'Antaisaka',
  'Antakarana',
  'Antambahoaka',
  'Antandroy',
  'Antanosy',
  'Bara',
  'Betsileo',
  'Betsimisaraka',
  'Bezanozano',
  'Merina',
  'Sakalava',
  'Sihanaka',
  'Tanala',
  'Tsimihety',
  'Vezo',
  'Mahafaly',
]
const languages = ['Anglais', 'Français', 'Allemand', 'Espagnol', 'Autre']
const languageLevels = ['Débutant', 'Intermédiaire', 'Avancé']

const sections = [
  { id: 'collaborateur', label: 'Collaborateur', icon: 'user', tone: 'mint' },
  { id: 'hrbp', label: 'Rattachement HRBP', icon: 'link', tone: 'sky' },
  { id: 'hro', label: 'Compte HRO', icon: 'key', tone: 'lilac' },
  { id: 'liste', label: 'Collaborateurs liés', icon: 'users', tone: 'aqua' },
]

const collaboratorSections = [
  { id: 'info', label: 'Informations personnelles', icon: 'badge', tone: 'sky' },
  { id: 'contact', label: 'Coordonnées', icon: 'phone', tone: 'aqua' },
  { id: 'formation', label: 'Formation', icon: 'cap', tone: 'lilac' },
]

const personalGroups = [
  {
    title: 'Identité et état civil',
    icon: 'badge', tone: 'sky', layout: 'identity',
    fields: [
      ['matricule_cnto', 'Matricule', 'matricule', true],
      ['statut', 'Statut', 'status', true],
      ['nom', 'Nom', 'text', true],
      ['prenom', 'Prénom'],
      ['sexe', 'Sexe', 'sex'],
      ['date_naissance', 'Date de naissance', 'date'],
      ['lieu_naissance', 'Lieu de naissance', 'text', true],
      ['ethnie', 'Ethnie', 'ethnicity'],
    ],
  },
  {
    title: 'Documents et protection sociale',
    icon: 'shield', tone: 'peach', layout: 'documents',
    fields: [
      ['cin', 'Numéro CIN', 'text', true],
      ['date_cin', 'Date de délivrance CIN', 'date', true],
      ['lieu_delivrance_cin', 'Lieu de délivrance CIN', 'text', true],
      ['cnaps', 'Numéro CNAPS'],
    ],
  },
  {
    title: 'Adresse et situation familiale',
    icon: 'home', tone: 'rose', layout: 'family',
    fields: [
      ['adresse_actuelle', 'Adresse actuelle', 'text', true],
      ['situation_matrimoniale', 'Situation matrimoniale', 'situation'],
      ['nom_conjoint', 'Nom du conjoint'],
      ['date_mariage', 'Date de mariage', 'date'],
    ],
  },
  {
    title: 'Enfants',
    icon: 'baby', tone: 'rose', layout: 'children',
    fields: Array.from({ length: 6 }, (_, index) => {
      const number = index + 1
      return [
        [`enfant_${number}`, `Nom de l’enfant ${number}`],
        [`date_naissance_enfant_${number}`, 'Date de naissance', 'date'],
        [`sexe_enfant_${number}`, 'Sexe', 'sex'],
      ]
    }).flat(),
  },
]

const contactGroups = [
  {
    title: 'Coordonnées personnelles',
    icon: 'phone', tone: 'aqua', layout: 'contacts',
    fields: [
      ['numero_perso', 'Téléphone personnel', 'phone', true],
      ['numero_mvola', 'Numéro Mvola', 'phone', true],
      ['numero_ramassage', 'Numéro de ramassage', 'phone', true],
      ['lieu_ramassage', 'Lieu de ramassage', 'text', true],
      ['mail_perso', 'E-mail personnel', 'email'],
    ],
  },
  {
    title: "Personne à contacter en cas d'urgence",
    icon: 'emergency', tone: 'rose', layout: 'emergency',
    fields: [
      ['personne_urgence', "Nom du contact d'urgence"],
      ['contact_urgence', "Téléphone du contact d'urgence", 'phone', true],
    ],
  },
]

const trainingGroups = [
  {
    title: 'Diplômes et domaines d’étude',
    icon: 'cap', tone: 'lilac',
    paired: true,
    fields: [
      ['diplome_obtenu_1', 'Type de diplôme 1'],
      ['domaine_etude_1', 'Domaine d’étude 1'],
      ['diplome_obtenu_2', 'Type de diplôme 2'],
      ['domaine_etude_2', 'Domaine d’étude 2'],
      ['autre_domaines', 'Autres domaines d’étude', 'wide'],
    ],
  },
  {
    title: 'Langues',
    icon: 'language', tone: 'aqua',
    paired: true,
    fields: [
      ['langue_1', 'Langue 1', 'language'],
      ['niveau_langue_1', 'Niveau langue 1', 'languageLevel'],
      ['langue_2', 'Langue 2', 'language'],
      ['niveau_langue_2', 'Niveau langue 2', 'languageLevel'],
      ['autre_langue', 'Autre langue'],
      ['niveau_autre_langue', 'Niveau autre langue', 'languageLevel'],
    ],
  },
  {
    title: 'Dialecte',
    icon: 'globe', tone: 'lilac',
    fields: [
      ['dialecte', 'Dialecte', 'dialect'],
      ['autre_dialecte', 'Précisez le dialecte', 'wide'],
      ['niveau_dialecte', 'Niveau du dialecte', 'languageLevel'],
    ],
  },
]

const dataGroups = [...personalGroups, ...contactGroups, ...trainingGroups]
const collaboratorFields = dataGroups.flatMap((group) => group.fields).map(([name]) => name)
const phoneFields = ['numero_perso', 'numero_mvola', 'numero_ramassage', 'contact_urgence']
const requiredCollaboratorFields = [
  'matricule_cnto',
  'statut',
  'nom',
  ...phoneFields,
  'lieu_naissance',
  'adresse_actuelle',
  'lieu_ramassage',
  'cin',
  'date_cin',
  'lieu_delivrance_cin',
]

function emptyForm() {
  return Object.fromEntries(collaboratorFields.map((field) => [field, '']))
}

function formFromCollaborator(collaborator) {
  return Object.fromEntries(
    collaboratorFields.map((field) => [field, collaborator?.[field] ?? '']),
  )
}

function hasValue(value) {
  return String(value ?? '').trim().length > 0
}

function normalizeFprName(value) {
  return String(value ?? '').trim().toLowerCase()
}

function isValidPhone(value) {
  return /^3\d{8}$/.test(value || '')
}

function isValidEmail(value) {
  return !hasValue(value) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function formatDate(value) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR')
}

function fullName(collaborator) {
  return [collaborator.prenom, collaborator.nom].filter(Boolean).join(' ')
}

function normalizeExcelHeader(value) {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function normalizeMatricule(value) {
  return String(value ?? '').replace(/\s/g, '').toUpperCase()
}

function isValidIsoDate(value) {
  const parts = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!parts) return false
  const [, year, month, day] = parts.map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
}

function normalizeExcelDate(value) {
  const dateValue = String(value ?? '').trim()
  if (!dateValue) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return dateValue

  const europeanDate = dateValue.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/)
  if (europeanDate) {
    return `${europeanDate[3]}-${europeanDate[2].padStart(2, '0')}-${europeanDate[1].padStart(2, '0')}`
  }

  if (/^\d+(\.\d+)?$/.test(dateValue)) {
    const excelDays = Math.floor(Number(dateValue))
    const date = new Date(Date.UTC(1899, 11, 30) + excelDays * 86400000)
    if (Number.isFinite(date.getTime())) return date.toISOString().slice(0, 10)
  }
  return dateValue
}

async function readExcelRecords(file, columnAliases, optionalColumns = []) {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Le fichier Excel dépasse la limite de 10 Mo.')
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error('Sélectionnez un fichier Excel au format .xlsx.')
  }
  const response = await fetch('/api/identification-collaborateur/import/xlsx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    body: await file.arrayBuffer(),
  })
  const result = await readJsonResponse(response)
  if (!response.ok) {
    throw new Error(getApiErrorMessage(result.detail, 'La lecture du fichier Excel a échoué.'))
  }
  const rows = result.rows
  if (rows.length < 2) throw new Error('Le fichier Excel doit contenir une ligne de titres et au moins une ligne de données.')

  const headers = rows[0].map(normalizeExcelHeader)
  const columns = Object.fromEntries(
    Object.entries(columnAliases).map(([key, aliases]) => {
      const index = headers.findIndex((header) => aliases.some((alias) => normalizeExcelHeader(alias) === header))
      return [key, index]
    }),
  )
  const missingColumns = Object.entries(columns)
    .filter(([key, index]) => index < 0 && !optionalColumns.includes(key))
    .map(([key]) => key)
  if (missingColumns.length) {
    throw new Error(`Colonnes manquantes dans le fichier : ${missingColumns.join(', ')}.`)
  }

  return rows.slice(1)
    .filter((row) => row.some((value) => hasValue(value)))
    .map((row) => Object.fromEntries(
      Object.entries(columns).map(([key, index]) => [
        key,
        index < 0 ? '' : String(row[index] ?? '').trim(),
      ]),
    ))
}

function Collaborateurs({
  fprs: suppliedFprs,
  selectedFprId: suppliedSelectedFprId,
  onSelectFpr: suppliedOnSelectFpr,
  isLoading: suppliedIsLoadingFprs,
  error: suppliedFprError = '',
  onRetry: onRetryFprs,
  pendingTaskRequest = null,
  user,
}) {
  const [loadedFprs, setLoadedFprs] = useState([])
  const [loadedSelectedFprId, setLoadedSelectedFprId] = useState('')
  const [collaborators, setCollaborators] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [savedSection, setActiveSection] = useSessionState(`collaborator-tab:${user?.id}:${suppliedFprs === undefined}`, () => (
    ['hrbp', 'hro'].includes(pendingTaskRequest?.action)
      ? pendingTaskRequest.action
      : suppliedFprs === undefined ? 'collaborateur' : 'liste'
  ))
  const activeSection = user?.role === 'collaborateur' ? 'collaborateur' : ['hrbp','hro'].includes(savedSection) && !['rh','hrbp','hro'].includes(user?.role) ? 'liste' : savedSection
  useEffect(()=>{if(['hrbp','hro'].includes(pendingTaskRequest?.action) && ['rh','hrbp','hro'].includes(user?.role)) setActiveSection(pendingTaskRequest.action)},[pendingTaskRequest,user?.role,setActiveSection])
  const [activeCollaboratorSection, setActiveCollaboratorSection] = useSessionState(`collaborator-detail:${user?.id}`,'info')
  const [hrbpFormation, setHrbpFormation] = useState({})
  const [hrbpSelectedIds, setHrbpSelectedIds] = useState([])
  const [hroSelectedIds, setHroSelectedIds] = useState([])
  const [hrbpGroupValues, setHrbpGroupValues] = useState({})
  const [hrbpHireDateValues, setHrbpHireDateValues] = useState({})
  const [hroAccountValues, setHroAccountValues] = useState({})
  const [hrbpImportRows, setHrbpImportRows] = useState([])
  const [hroImportRows, setHroImportRows] = useState([])
  const [hrbpMode, setHrbpMode] = useState('selection')
  const [hroMode, setHroMode] = useState('manuel')
  const [hrbpFprId, setHrbpFprId] = useState('')
  const [isLoadingFprsLocal, setIsLoadingFprsLocal] = useState(false)
  const [fprLoadError, setFprLoadError] = useState('')
  const [isLoadingCollaborators, setIsLoadingCollaborators] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [closedHiringNames, setClosedHiringNames] = useState([])
  useEffect(() => {
    if (!['rh','hrbp','hro'].includes(user?.role)) return
    const controller = new AbortController()
    fetch('/api/recrutement', {signal:controller.signal, cache:'no-store'})
      .then(async response => {
        if (!response.ok) throw new Error('Impossible de charger les recrutements clôturés.')
        const rows = await response.json()
        setClosedHiringNames(rows.filter(p => !p.annuler && p.phasing?.trim().toLowerCase() === 'embauche' && p.date_cloture).map(p => normalizeFprName(p.nom_fpr)))
      }).catch(error => {if(error.name !== 'AbortError') {setClosedHiringNames([]);setError(error.message)}})
    return () => controller.abort()
  }, [user?.role, reloadKey])
  const fprs = suppliedFprs ?? loadedFprs
  const eligibleFprs = fprs.filter(fpr => closedHiringNames.includes(normalizeFprName(fpr.nom_fpr)))
  const selectedFprId = suppliedSelectedFprId ?? loadedSelectedFprId
  const isStandalone = suppliedFprs === undefined
  const isSelfService = user?.role === 'collaborateur'
  const isRh = ['rh','hrbp','hro'].includes(user?.role)
  const isLoadingFprs = suppliedIsLoadingFprs ?? isLoadingFprsLocal
  const selectedFpr = fprs.find((fpr) => fpr.id === selectedFprId)
  const embeddedFprName = isStandalone ? '' : selectedFpr?.nom_fpr ?? ''

  useEffect(() => {
    if (!isStandalone || isSelfService) return undefined
    const controller = new AbortController()
    async function loadFprs() {
      setIsLoadingFprsLocal(true)
      setFprLoadError('')
      try {
        const response = await fetch('/api/creation-fpr', { signal: controller.signal })
        const result = await readJsonResponse(response)
        if (!response.ok) {
          throw new Error(getApiErrorMessage(result.detail, 'Impossible de charger les FPR.'))
        }
        setLoadedFprs(result)
        setLoadedSelectedFprId((currentId) =>
          result.some((fpr) => fpr.id === currentId) ? currentId : result[0]?.id ?? '',
        )
      } catch (loadError) {
        if (loadError.name !== 'AbortError') {
          setFprLoadError(loadError instanceof Error ? loadError.message : 'Une erreur est survenue.')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingFprsLocal(false)
      }
    }
    loadFprs()
    return () => controller.abort()
  }, [isStandalone, isSelfService, reloadKey])

  useEffect(() => {
    const controller = new AbortController()
    async function loadCollaborators() {
      setIsLoadingCollaborators(true)
      setError('')
      try {
        const endpoint = isSelfService
          ? '/api/identification-collaborateur/me'
          : isStandalone
            ? '/api/identification-collaborateur'
            : embeddedFprName
              ? `/api/identification-collaborateur/liees?nom_fpr=${encodeURIComponent(embeddedFprName)}`
              : '/api/identification-collaborateur/liees'
        const response = await fetch(endpoint, {
          cache: 'no-store',
          signal: controller.signal,
        })
        const result = await readJsonResponse(response)
        if (!response.ok) {
          throw new Error(getApiErrorMessage(
            result.detail,
            'Impossible de charger les collaborateurs.',
          ))
        }
        const loadedCollaborators = isSelfService
          ? result ? [result] : []
          : result
        setCollaborators(loadedCollaborators)
        if (isSelfService) {
          setForm(formFromCollaborator(result))
        }
        setHrbpGroupValues(Object.fromEntries(
          loadedCollaborators
            .filter((item) => hasValue(item.matricule_groupe))
            .map((item) => [item.id, item.matricule_groupe]),
        ))
        setHroAccountValues(Object.fromEntries(
          loadedCollaborators.map((item) => [
            item.id,
            {
              loginYasBesoin: item.login_yas_besoin ?? Boolean(item.login),
               mailYasBesoin: item.mail_yas_besoin ?? Boolean(item.mail_yas),
               loginSession: item.login_session || '',
               login: item.login || '',
              mailYas: item.mail_yas || '',
              mailCnto: item.mail_cnto || '',
            },
          ]),
        ))
      } catch (loadError) {
        if (loadError.name !== 'AbortError') {
          setError(loadError instanceof Error ? loadError.message : 'Une erreur est survenue.')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingCollaborators(false)
      }
    }
    loadCollaborators()
    return () => controller.abort()
  }, [embeddedFprName, isSelfService, isStandalone, reloadKey])

  const linkedCollaborators = useMemo(
    () => collaborators.filter((item) =>
      selectedFpr
        ? normalizeFprName(item.nom_fpr) === normalizeFprName(selectedFpr.nom_fpr)
        : hasValue(item.nom_fpr),
    ),
    [collaborators, selectedFpr],
  )
  const hrbpEligibleCollaborators = useMemo(
    () => collaborators.filter((item) =>
      (!hasValue(item.nom_fpr) || closedHiringNames.includes(normalizeFprName(item.nom_fpr))) && (!hasValue(item.nom_fpr) || !hasValue(item.date_embauche)),
    ),
    [collaborators, closedHiringNames],
  )
  const hroEligibleCollaborators = useMemo(
    () => collaborators.filter((item) => closedHiringNames.includes(normalizeFprName(item.nom_fpr)) && hasValue(item.date_embauche) && (!isHroAccountComplete(item, fprs))),
    [collaborators, fprs, closedHiringNames],
  )
  const selectedHroCollaborators = useMemo(
    () => hroEligibleCollaborators.filter((item) => hroSelectedIds.includes(item.id)),
    [hroEligibleCollaborators, hroSelectedIds],
  )
  const hrbpImportValidRows = useMemo(
    () => hrbpImportRows.filter((row) => !row.errors.length && row.collaborator),
    [hrbpImportRows],
  )
  const selectedHrbpCollaborators = useMemo(
    () => collaborators.filter((item) => hrbpSelectedIds.includes(item.id)),
    [collaborators, hrbpSelectedIds],
  )

  function matchExcelRows(rows, fields) {
    const seenMatricules = new Set()
    return rows.map((row, index) => {
      const matricule = normalizeMatricule(row.matricule)
      const matches = collaborators.filter(
        (item) => normalizeMatricule(item.matricule_cnto) === matricule,
      )
      const errors = []
      if (!matricule) errors.push('Matricule vide.')
      else if (seenMatricules.has(matricule)) errors.push('Matricule en double dans le fichier.')
      else if (!matches.length) errors.push('Matricule absent de la base.')
      else if (matches.length > 1) errors.push('Matricule ambigu dans la base.')
      seenMatricules.add(matricule)
      const additional = fields(row)
      errors.push(...(additional.errors || []))
      return {
        ...row,
        matricule,
        collaborator: matches.length === 1 ? matches[0] : null,
        rowNumber: index + 2,
        ...additional,
        errors,
      }
    })
  }

  async function handleHrbpExcel(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setSuccess('')
    try {
      const rows = await readExcelRecords(file, {
        matricule: ['matricule', 'matricule cnto'],
        matriculeGroupe: ['matricule groupe', 'matricule_groupe'],
        dateEmbauche: ["date d'embauche", 'date embauche', 'date_embauche'],
        formation: ['formation', 'formation necessaire', 'formation_necessaire'],
      })
      const matchedRows = matchExcelRows(rows, (row) => {
        const group = normalizeMatricule(row.matriculeGroupe)
        const dateEmbauche = normalizeExcelDate(row.dateEmbauche)
        if (group && !/^AXG\d{6}$/.test(group)) {
          return { errors: ['Matricule groupe invalide (format AXG000000).'] }
        }
        if (!dateEmbauche) {
          return { errors: ["Date d'embauche obligatoire."] }
        }
        if (!isValidIsoDate(dateEmbauche)) {
          return { errors: ["Date d'embauche invalide (format JJ/MM/AAAA ou AAAA-MM-JJ)."] }
        }
        const formation = String(row.formation ?? "").trim().toLowerCase()
        if (formation && formation !== "x") {
          return { errors: ["Formation : indiquez X ou laissez la cellule vide."] }
        }
        return { dateEmbauche, formationNecessaire: formation === "x" }
      }).map((row) => (
        row.collaborator &&
        !hrbpEligibleCollaborators.some((item) => item.id === row.collaborator.id)
          ? { ...row, errors: [...row.errors, 'Le rattachement HRBP est déjà complet.'] }
          : row
      ))
      setHrbpImportRows(matchedRows)
      setHrbpFormation(Object.fromEntries(matchedRows.filter(row=>row.collaborator).map(row=>[row.collaborator.id,row.formationNecessaire === true])))
      setHrbpMode('excel')
      setHrbpSelectedIds(matchedRows
        .filter((row) => row.collaborator && hrbpEligibleCollaborators.some((item) => item.id === row.collaborator.id) && !row.errors.length)
        .map((row) => row.collaborator.id))
      setHrbpGroupValues(Object.fromEntries(
        matchedRows.filter((row) => row.collaborator).map((row) => [row.collaborator.id, normalizeMatricule(row.matriculeGroupe)]),
      ))
      setHrbpHireDateValues(Object.fromEntries(
        matchedRows.filter((row) => row.collaborator).map((row) => [row.collaborator.id, row.dateEmbauche || '']),
      ))
    } catch (importError) {
      setHrbpImportRows([])
      setError(importError instanceof Error ? importError.message : "Impossible de lire le fichier Excel.")
    } finally {
      event.target.value = ''
    }
  }

  async function handleHroExcel(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setSuccess('')
    try {
      const rows = await readExcelRecords(file, {
        matricule: ['matricule', 'matricule cnto'],
        loginSession: ['login session', 'login_session'],
         loginYasBesoin: ['login_yas_besoin', 'login yas besoin'],
         mailYasBesoin: ['mail_yas_besoin', 'mail yas besoin'],
         login: ['login yas', 'login'],
        mailYas: ['mail yas', 'mail_yas'],
        mailCnto: ['mail cnto', 'mail connecteo', 'mail_cnto'],
      }, ['loginSession', 'login', 'mailYas', 'mailCnto', 'loginYasBesoin', 'mailYasBesoin'])
      const matchedRows = matchExcelRows(rows, (row) => {
        const errors = []
        if (hasValue(row.mailYas) && !/^x$/i.test(String(row.mailYas).trim()) && !isValidEmail(row.mailYas)) errors.push('Mail YAS invalide.')
        if (hasValue(row.mailCnto) && !isValidEmail(row.mailCnto)) errors.push('Mail CNTO invalide.')
        if (![row.loginSession,row.login,row.mailCnto,row.mailYas].some(hasValue)) errors.push('Renseignez au moins une information.')
        return { errors }
      }).map((row) => {
        const errors = [...row.errors]
        if (
          row.collaborator
          && !hroEligibleCollaborators.some((item) => item.id === row.collaborator.id)
        ) {
          errors.push('Le compte HRO est déjà complet.')
        }
        return { ...row, errors }
      })
      setHroImportRows(matchedRows)
      setHroMode('excel')
    } catch (importError) {
      setHroImportRows([])
      setError(importError instanceof Error ? importError.message : "Impossible de lire le fichier Excel.")
    } finally {
      event.target.value = ''
    }
  }

  const sectionStatus = useMemo(() => {
    const personalRequiredFields = [
      'matricule_cnto',
      'statut',
      'nom',
      'lieu_naissance',
      'adresse_actuelle',
    ]
    const contactRequiredFields = [
      'numero_mvola',
      'numero_ramassage',
      'numero_perso',
      'contact_urgence',
      'lieu_ramassage',
    ]
    const personalComplete = personalRequiredFields.every((field) => hasValue(form[field])) &&
      /^(CN|CI)\d{5}$/.test(form.matricule_cnto) &&
      isValidEmail(form.mail_perso)
    const contactComplete = contactRequiredFields.every((field) => hasValue(form[field])) &&
      phoneFields.every((field) => isValidPhone(form[field]))
    const educationFields = trainingGroups.flatMap((group) => group.fields.map(([name]) => name))
    const trainingHasValues = educationFields.some((field) => hasValue(form[field]))
    const requiredDomainsMissing = [1, 2].some((number) => {
      const diploma = form[`diplome_obtenu_${number}`]
      return diploma && diploma !== 'Bacc' && !hasValue(form[`domaine_etude_${number}`])
    })
    const hrbpHasSelection = hrbpMode === 'excel'
      ? hrbpImportValidRows.length > 0 && !hrbpImportRows.some((row) => row.errors.length)
      : hrbpSelectedIds.length > 0
    const selectedForHrbp = hrbpMode === 'excel'
      ? hrbpImportRows.map((row) => row.collaborator).filter(Boolean)
      : selectedHrbpCollaborators
    const hrbpNeedsFpr = selectedForHrbp.some((item) => !hasValue(item.nom_fpr))
    const hrbpDatesComplete = hrbpMode === 'excel'
      ? hrbpImportRows.every((row) => !row.collaborator || hasValue(row.dateEmbauche))
      : selectedHrbpCollaborators.every((item) =>
          hasValue(hrbpHireDateValues[item.id] ?? item.date_embauche),
        )
    const hrbpValid = (
      collaborators.length > 0 && hrbpEligibleCollaborators.length === 0
    ) || Boolean(hrbpHasSelection && hrbpDatesComplete && (!hrbpNeedsFpr || hrbpFprId))
    const hroValid = (
      collaborators.length > 0 && hroEligibleCollaborators.length === 0
    ) || (hroMode === 'excel'
      ? hroImportRows.length > 0 && hroImportRows.every((row) => !row.errors.length)
      : Boolean(selectedHroCollaborators.length && selectedHroCollaborators.every((item) => {
          const account = hroAccountValues[item.id] || {}
          return [account.loginSession,account.login,account.mailCnto,account.mailYas].some(hasValue)
            && (!hasValue(account.mailCnto) || isValidEmail(account.mailCnto))
            && (!hasValue(account.mailYas) || isValidEmail(account.mailYas))
        })))

    return {
      collaborateur: personalComplete && contactComplete ? 'complete' : 'incomplete',
      info: personalComplete ? 'complete' : 'incomplete',
      contact: contactComplete ? 'complete' : 'incomplete',
      formation: requiredDomainsMissing
        ? 'incomplete'
        : trainingHasValues
          ? 'complete'
          : 'optional',
      hrbp: hrbpValid ? 'complete' : 'incomplete',
      hro: hroValid ? 'complete' : 'incomplete',
      liste: linkedCollaborators.length ? 'complete' : 'optional',
    }
  }, [
    form,
    hrbpFprId,
    hrbpImportRows,
    hrbpImportValidRows.length,
    hrbpMode,
    hrbpEligibleCollaborators,
    collaborators.length,
    hrbpSelectedIds.length,
    selectedHrbpCollaborators,
    hroImportRows,
    hroMode,
    hroEligibleCollaborators,
    selectedHroCollaborators,
    hroAccountValues,
    fprs,
    linkedCollaborators.length,
  ])

  function handleFprChange(event) {
    const id = event.target.value
    if (suppliedOnSelectFpr) suppliedOnSelectFpr(id)
    else setLoadedSelectedFprId(id)
  }

  function handleFormChange(event) {
    const { name, value } = event.target
    const normalizedValue = name === 'matricule_cnto' ? value.toUpperCase() : value
    setForm((current) => {
      const next = { ...current, [name]: normalizedValue }
      if (
        ['langue_1', 'langue_2'].includes(name)
        && next.langue_1 !== 'Autre'
        && next.langue_2 !== 'Autre'
      ) {
        next.autre_langue = ''
        next.niveau_autre_langue = ''
      }
      if (name === 'dialecte' && normalizedValue !== 'Autre') {
        next.autre_dialecte = ''
      }
      return next
    })
    setError('')
    setSuccess('')
  }

  function toggleHrbpCollaborator(id) {
    setHrbpSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  async function downloadTemplate(type) {
    const headers = type === 'hrbp'
      ? ['Matricule', 'Date embauche', 'Matricule groupe', 'Formation']
      : ['Matricule', 'Login session', 'Mail CONNECTEO', 'Login_YAS_Besoin', 'Login YAS', 'Mail_YAS_Besoin', 'Mail YAS']
    const blob = new Blob([`\uFEFF${headers.join(';')}\r\n`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = type === 'hrbp' ? 'modele-rattachement-hrbp.csv' : 'modele-comptes-hro.csv'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function renderInput([name, label, kind = 'text', required = false]) {
    const diplomaNumber = name === 'domaine_etude_1' ? 1 : name === 'domaine_etude_2' ? 2 : null
    const diplomaType = diplomaNumber ? form[`diplome_obtenu_${diplomaNumber}`] : ''
    const domainRequired = diplomaNumber !== null && hasValue(diplomaType) && diplomaType !== 'Bacc'
    const matriculeInvalid = kind === 'matricule' &&
      hasValue(form[name]) &&
      !/^(CN|CI)\d{5}$/.test(form[name])
    const inputType = kind === 'date' ? 'date' : kind === 'email' ? 'email' : kind === 'phone' ? 'tel' : 'text'
    const pattern = kind === 'phone'
      ? '3[0-9]{8}'
      : kind === 'matricule'
        ? '(CN|CI)[0-9]{5}'
        : name === 'matricule_groupe'
          ? 'AXG[0-9]{6}'
          : undefined
    const placeholder = kind === 'phone'
      ? '3XXXXXXXX'
      : kind === 'matricule'
        ? 'CN00007 ou CI00007'
        : name === 'matricule_groupe'
          ? 'AXG000000'
          : undefined
    const profileFieldReadOnly = isSelfService
      && collaborators.length > 0
      && ['matricule_cnto', 'statut'].includes(name)
    const customValueRequired = (
      name === 'autre_langue'
      && (form.langue_1 === 'Autre' || form.langue_2 === 'Autre')
    ) || (name === 'autre_dialecte' && form.dialecte === 'Autre')
    const inputRequired = required || domainRequired || customValueRequired
    let input

    if (
      kind === 'status'
      || kind === 'sex'
      || kind === 'situation'
      || kind === 'ethnicity'
      || kind === 'dialect'
      || kind === 'language'
      || kind === 'languageLevel'
      || name.startsWith('diplome_obtenu_')
    ) {
      const options = kind === 'sex'
        ? [['F', 'Féminin'], ['M', 'Masculin']]
        : kind === 'status'
          ? ['CDI', 'CDD', 'STAGIAIRE', 'INT MDJ', 'CONSULTANT'].map((item) => [item, item])
        : kind === 'situation'
          ? ['Célibataire', 'Marié(e)', 'Divorcé(e)', 'Veuf / Veuve', 'Autre'].map((item) => [item, item])
          : kind === 'language'
            ? languages.map((item) => [item, item])
            : kind === 'languageLevel'
              ? languageLevels.map((item) => [item, item])
          : kind === 'ethnicity' || kind === 'dialect'
            ? [...malagasyEthnicGroups, ...(kind === 'dialect' ? ['Autre'] : [])]
              .map((item) => [item, item])
          : ['Bacc', 'BAcc + 2', 'Licence', 'Master 1', 'Master 2'].map((item) => [item, item])
      input = (
        <select
          name={name}
          value={form[name]}
          onChange={handleFormChange}
          required={inputRequired}
          disabled={profileFieldReadOnly}
        >
          <option value="">Sélectionner</option>
          {options.map(([value, optionLabel]) => <option value={value} key={value}>{optionLabel}</option>)}
        </select>
      )
    } else {
      input = (
        <input
          name={name}
          type={inputType}
          value={form[name]}
          onChange={handleFormChange}
          readOnly={profileFieldReadOnly}
          required={inputRequired}
          pattern={pattern}
          inputMode={kind === 'phone' ? 'numeric' : undefined}
          maxLength={kind === 'phone' ? 9 : undefined}
          placeholder={placeholder}
          aria-invalid={kind === 'matricule'
            ? matriculeInvalid
            : kind === 'phone' && hasValue(form[name]) &&
              (form[name][0] !== '3' || (form[name].length === 9 && !isValidPhone(form[name])))}
          title={kind === 'phone'
            ? 'Saisissez 9 chiffres : 3 suivi de 8 chiffres.'
            : kind === 'matricule'
              ? 'Format accepté : CN00007 ou CI00007.'
              : name === 'matricule_groupe'
                ? 'Format attendu : AXG000000.'
              : undefined}
        />
      )
    }

    return (
      <label className={`collaborator-field collaborator-field-${name}${kind === 'wide' ? ' collaborator-field-wide' : ''}`} key={name}>
        <CollaboratorFieldLabel name={name} kind={kind} required={inputRequired}>{label}</CollaboratorFieldLabel>
        {input}
        {kind === 'phone' && hasValue(form[name]) &&
          (form[name][0] !== '3' || (form[name].length === 9 && !isValidPhone(form[name])) ? (
            <small className="collaborator-field-error" role="alert">
              {form[name][0] !== '3'
                ? 'Le numéro doit commencer par 3.'
                : 'Le numéro doit contenir exactement 9 chiffres.'}
            </small>
          ) : null)}
        {matriculeInvalid && (
          <small className="collaborator-field-error" role="alert">
            Le matricule doit suivre le format CN00007 ou CI00007.
          </small>
        )}
      </label>
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (isSubmitting) return
    if (['hrbp', 'hro'].includes(activeSection) && (!isRh || (user?.role === 'hro' && activeSection === 'hrbp'))) {
      setError('Votre rôle ne permet pas de modifier cette étape.')
      return
    }
    if (isSelfService && activeSection !== 'collaborateur') {
      setError('Votre compte peut uniquement modifier votre fiche collaborateur.')
      return
    }
    setIsSubmitting(true)
    setError('')
    setSuccess('')

    try {
      let response
      let successMessage
      let updatedCollaborators
      if (activeSection === 'collaborateur') {
        const missing = requiredCollaboratorFields.filter((field) => !hasValue(form[field]))
        if (missing.length) {
          throw new Error('Renseignez tous les champs obligatoires, notamment les quatre numéros et les trois lieux.')
        }
        const missingDomain = [1, 2].find((number) => {
          const diploma = form[`diplome_obtenu_${number}`]
          return diploma && diploma !== 'Bacc' && !hasValue(form[`domaine_etude_${number}`])
        })
        if (missingDomain) {
          throw new Error(`Le domaine d’étude ${missingDomain} est obligatoire pour ce diplôme.`)
        }
        if (!/^(CN|CI)\d{5}$/.test(form.matricule_cnto)) {
          throw new Error('Le matricule doit suivre le format CN00007 ou CI00007.')
        }
        if (!phoneFields.every((field) => isValidPhone(form[field]))) {
          throw new Error('Tous les numéros doivent commencer par 3 et contenir 9 chiffres.')
        }
        if (!isValidEmail(form.mail_perso)) {
          throw new Error('Saisissez une adresse e-mail personnelle valide.')
        }
        if (
          (form.langue_1 === 'Autre' || form.langue_2 === 'Autre')
          && !hasValue(form.autre_langue)
        ) {
          throw new Error('Précisez la langue sélectionnée « Autre ».')
        }
        if (form.dialecte === 'Autre' && !hasValue(form.autre_dialecte)) {
          throw new Error('Précisez le dialecte sélectionné « Autre ».')
        }
        const payload = Object.fromEntries(
          collaboratorFields.map((key) => [
            key,
            form[key] === '' ? null : form[key],
          ]),
        )
        const hasSelfProfile = isSelfService && collaborators.length > 0
        response = await fetch(
          isSelfService
            ? '/api/identification-collaborateur/me'
            : '/api/identification-collaborateur',
          {
            method: isSelfService && hasSelfProfile ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        )
        successMessage = isSelfService
          ? 'Votre fiche collaborateur a été enregistrée.'
          : 'Les informations du collaborateur ont été enregistrées.'
      } else if (activeSection === 'hrbp') {
        const selectedForHrbp = hrbpMode === 'excel'
          ? hrbpImportRows.map((row) => row.collaborator).filter(Boolean)
          : selectedHrbpCollaborators
        const missingHireDate = hrbpMode === 'excel'
          ? hrbpImportRows.some((row) => row.collaborator && !hasValue(row.dateEmbauche))
          : selectedHrbpCollaborators.some((item) =>
              !hasValue(hrbpHireDateValues[item.id] ?? item.date_embauche),
            )
        if (missingHireDate) {
          throw new Error("La date d'embauche est obligatoire pour chaque collaborateur sélectionné.")
        }
        const needsFpr = selectedForHrbp.some((item) => !hasValue(item.nom_fpr))
        const nomFpr = eligibleFprs.find((fpr) => fpr.id === hrbpFprId)?.nom_fpr || null
        if (needsFpr && !nomFpr) {
          throw new Error('Sélectionnez une FPR pour les collaborateurs qui n’en ont pas encore.')
        }
        const assignments = hrbpMode === 'excel'
          ? hrbpImportRows.map((row) => ({
              matricule: row.matricule,
              matricule_groupe: normalizeMatricule(row.matriculeGroupe) || null,
              date_embauche: row.dateEmbauche || null,
              formation_necessaire: Boolean(hrbpFormation[row.collaborator?.id]),
            }))
          : selectedHrbpCollaborators.map((collaborator) => ({
              matricule: collaborator.matricule_cnto,
              matricule_groupe: normalizeMatricule(hrbpGroupValues[collaborator.id]) || null,
              date_embauche: hrbpHireDateValues[collaborator.id] || collaborator.date_embauche || null,
              formation_necessaire: Boolean(hrbpFormation[collaborator.id]),
            }))
        if (!assignments.length) {
          throw new Error('Sélectionnez au moins un collaborateur ou importez un fichier Excel.')
        }
        const invalidRows = hrbpMode === 'excel'
          ? hrbpImportRows.filter((row) => row.errors.length)
          : []
        if (invalidRows.length) {
          throw new Error(`Corrigez les ${invalidRows.length} ligne(s) en erreur dans le fichier Excel avant validation.`)
        }
        const invalidManual = assignments.some(
          (item) => item.matricule_groupe && !/^AXG\d{6}$/.test(item.matricule_groupe),
        )
        if (invalidManual) {
          throw new Error('Le matricule groupe renseigné doit suivre le format AXG000000.')
        }
        response = await fetch('/api/identification-collaborateur/rattachement/batch', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nom_fpr: needsFpr ? nomFpr : null, collaborateurs: assignments }),
        })
        successMessage = `Le rattachement HRBP a été enregistré pour ${assignments.length} collaborateur(s).`
      } else if (activeSection === 'hro') {
        if (hroMode === 'excel') {
          if (!hroImportRows.length) {
            throw new Error('Importez un fichier Excel contenant au moins une ligne de données.')
          }
          const invalidRows = hroImportRows.filter((row) => row.errors.length)
          if (invalidRows.length) {
            throw new Error(`Corrigez les ${invalidRows.length} ligne(s) en erreur dans le fichier Excel avant validation.`)
          }
          response = await fetch('/api/identification-collaborateur/compte/batch', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              collaborateurs: hroImportRows.map((row) => ({
                matricule: row.matricule,
                login_yas_besoin: /^x$/i.test(String(row.loginYasBesoin || '').trim()) || /^x$/i.test(String(row.login || '').trim()) || hasValue(row.login),
                 mail_yas_besoin: /^x$/i.test(String(row.mailYasBesoin || '').trim()) || hasValue(row.mailYas),
                 login_session: /^x$/i.test(String(row.loginSession || '').trim()) ? null : row.loginSession || null,
                 login: /^x$/i.test(String(row.login || '').trim()) ? null : row.login || null,
                mail_yas: /^x$/i.test(String(row.mailYas || '').trim()) ? null : row.mailYas || null,
                mail_cnto: row.mailCnto,
              })),
            }),
          })
          successMessage = `Les comptes HRO ont été enregistrés pour ${hroImportRows.length} collaborateur(s).`
        } else {
          if (!selectedHroCollaborators.length) {
            throw new Error('Cochez au moins un collaborateur à traiter.')
          }
          const accounts = selectedHroCollaborators.map((item) => ({
            matricule: item.matricule_cnto,
            login_yas_besoin: Boolean(hroAccountValues[item.id]?.loginYasBesoin),
             mail_yas_besoin: Boolean(hroAccountValues[item.id]?.mailYasBesoin),
             login_session: hroAccountValues[item.id]?.loginSession || null,
             login: hroAccountValues[item.id]?.login || null,
            mail_yas: hroAccountValues[item.id]?.mailYas || null,
            mail_cnto: hroAccountValues[item.id]?.mailCnto || '',
          }))
          if (accounts.some((item) =>
            (hasValue(item.mail_yas) && !isValidEmail(item.mail_yas))
            || (hasValue(item.mail_cnto) && !isValidEmail(item.mail_cnto))
            || ![item.login_session,item.login,item.mail_cnto,item.mail_yas].some(hasValue),
          )) {
            throw new Error('Renseignez au moins une information et vérifiez le format des adresses e-mail.')
          }
          response = await fetch('/api/identification-collaborateur/compte/batch', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collaborateurs: accounts }),
          })
          successMessage = `Les comptes HRO ont été enregistrés pour ${accounts.length} collaborateur(s).`
        }
      } else {
        return
      }

      const result = await readJsonResponse(response)
      if (!response.ok) {
        const detail = Array.isArray(result.detail)
          ? result.detail.map((item) => item.msg).join(' ')
          : result.detail
        throw new Error(detail || "L'enregistrement a échoué.")
      }

      if (activeSection === 'collaborateur') {
        setCollaborators((current) => isSelfService
          ? [result]
          : [result, ...current])
        if (isSelfService) {
          window.dispatchEvent(new Event('fpr:collaborator-profile-updated'))
        }
        setHroAccountValues((current) => ({
          ...current,
          [result.id]: {
            loginYasBesoin: result.login_yas_besoin ?? Boolean(result.login),
               mailYasBesoin: result.mail_yas_besoin ?? Boolean(result.mail_yas),
               loginSession: result.login_session || '',
             login: result.login || '',
            mailYas: result.mail_yas || '',
            mailCnto: result.mail_cnto || '',
          },
        }))
        setForm(isSelfService ? formFromCollaborator(result) : emptyForm())
      } else {
        updatedCollaborators = Array.isArray(result) ? result : [result]
        const updatedById = new Map(updatedCollaborators.map((item) => [item.id, item]))
        setCollaborators((current) => current.map((item) => updatedById.get(item.id) || item))
        if (activeSection === 'hrbp') {
          setHrbpSelectedIds([])
          setHrbpImportRows([])
          setHrbpMode('selection')
          setHrbpFprId('')
          setHrbpGroupValues({})
          setHrbpHireDateValues({})
          setHrbpFormation({})
        } else if (activeSection === 'hro') {
          setHroImportRows([])
          setHroMode('manuel')
          setHroSelectedIds([])
          setHroAccountValues((current) => ({
            ...current,
            ...Object.fromEntries(updatedCollaborators.map((item) => [
              item.id,
              {
                loginYasBesoin: item.login_yas_besoin ?? Boolean(item.login),
               mailYasBesoin: item.mail_yas_besoin ?? Boolean(item.mail_yas),
               loginSession: item.login_session || '',
               login: item.login || '',
                mailYas: item.mail_yas || '',
                mailCnto: item.mail_cnto || '',
              },
            ])),
          }))
        }
      }
      playSuccessSound()
      window.dispatchEvent(new Event('fpr:tasks-changed'))
      setSuccess(successMessage)
      // The successful response already updates the local list; avoid a redundant full reload.
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Une erreur est survenue.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const actionLabel = activeSection === 'collaborateur'
    ? 'Enregistrer les informations'
    : activeSection === 'hrbp'
      ? 'Enregistrer le rattachement'
      : activeSection === 'hro'
        ? 'Enregistrer le compte'
        : ''

  return (
    <section className={`linked-collaborators-section${isStandalone ? ' standalone-collaborators' : ''}`}>
      {isStandalone && (
        <div className="workspace-sticky-header collaborator-sticky-header">
          <header className="collaborators-heading">
            <div className="collaborator-heading-identity">
              <CollaboratorIconChip icon="badge" tone="mint" className="collaborator-heading-icon"/>
              <div>
              <h2>{isSelfService ? 'Mon profil collaborateur' : 'Dossier collaborateur'}</h2>
              <p>
                {isSelfService
                  ? 'Complétez vos informations personnelles et professionnelles.'
                  : 'Informations saisies par le collaborateur, le HRBP puis le HRO.'}
              </p>
              </div>
            </div>
            {actionLabel && (
              <button
                className="collaborator-top-save"
                type="submit"
                form="collaborator-workflow-form"
                formNoValidate
                disabled={
                  isSubmitting ||
                  isLoadingCollaborators ||
                  (['hrbp', 'hro'].includes(activeSection) && isLoadingFprs)
                }
              >
                <CollaboratorIcon name="save"/>
                {isSubmitting ? 'Enregistrement…' : actionLabel}
              </button>
            )}
          </header>

          <nav className="collaborator-tabs workspace-section-nav" aria-label="Étapes d’identification" role="tablist">
            {sections
              .filter((section) =>
                (!isSelfService || section.id === 'collaborateur')
                && (isRh || !['hrbp', 'hro'].includes(section.id)) && (user?.role !== 'hro' || section.id !== 'hrbp'),
              )
              .map((section) => {
              const status = sectionStatus[section.id]
              return (
                <button
                  className={`workspace-section-tab collaborator-tab section-${status}${activeSection === section.id ? ' active' : ''}`}
                  id={`collaborator-tab-${section.id}`}
                  type="button"
                  role="tab"
                  aria-selected={activeSection === section.id}
                  aria-controls={`collaborator-panel-${section.id}`}
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                >
                  <CollaboratorIconChip icon={section.icon} tone={section.tone}/>
                  <span className="collaborator-tab-copy">
                    <strong>{section.label}</strong>
                    {section.id !== 'liste' && (
                      <small>{status === 'complete' ? 'Complété' : status === 'incomplete' ? 'À compléter' : 'Optionnel'}</small>
                    )}
                  </span>
                </button>
              )
            })}
          </nav>
        </div>
      )}

      {(error || suppliedFprError || fprLoadError) && (
        <div className="collaborator-feedback collaborator-error" role="alert">
          <span>{error || suppliedFprError || fprLoadError}</span>
          <button type="button" onClick={() => {
            if (suppliedFprError) onRetryFprs?.()
            else setReloadKey((key) => key + 1)
          }}>Réessayer</button>
        </div>
      )}
      {success && <p className="collaborator-feedback collaborator-success" role="status">{success}</p>}

      <form id="collaborator-workflow-form" className="collaborator-form" onSubmit={handleSubmit}>
        <div
          className="collaborator-form-panel"
          id="collaborator-panel-collaborateur"
          role="tabpanel"
          aria-labelledby="collaborator-tab-collaborateur"
          hidden={activeSection !== 'collaborateur'}
        >
          <div className="collaborator-step-help">
            <CollaboratorIcon name="info"/>
            <span>Le collaborateur saisit lui-même ses informations. La FPR sera choisie plus tard par le HRBP.</span>
          </div>
          <nav className="collaborator-detail-tabs" aria-label="Informations du collaborateur" role="tablist">
            {collaboratorSections.map((section) => {
              const status = sectionStatus[section.id]
              return (
                <button
                  className={`collaborator-detail-tab section-${status}${activeCollaboratorSection === section.id ? ' active' : ''}`}
                  id={`collaborator-detail-tab-${section.id}`}
                  type="button"
                  role="tab"
                  aria-selected={activeCollaboratorSection === section.id}
                  aria-controls={`collaborator-detail-panel-${section.id}`}
                  key={section.id}
                  onClick={() => setActiveCollaboratorSection(section.id)}
                >
                  <CollaboratorIconChip icon={section.icon} tone={section.tone}/>
                  <span className="collaborator-tab-copy">
                    <strong>{section.label}</strong>
                    <small>{status === 'complete' ? 'Complété' : status === 'incomplete' ? 'À compléter' : 'Optionnel'}</small>
                  </span>
                </button>
              )
            })}
          </nav>
          {collaboratorSections.map((section) => {
            const groups = section.id === 'info'
              ? personalGroups
              : section.id === 'contact'
                ? contactGroups
                : trainingGroups
            return (
              <div
                className="collaborator-detail-panel"
                id={`collaborator-detail-panel-${section.id}`}
                role="tabpanel"
                aria-labelledby={`collaborator-detail-tab-${section.id}`}
                hidden={activeCollaboratorSection !== section.id}
                key={section.id}
              >
                {groups.map((group) => {
                  const fields = group.fields
                    .filter(([name]) => {
                      if (name === 'autre_langue') {
                        return form.langue_1 === 'Autre' || form.langue_2 === 'Autre' || hasValue(form.autre_langue)
                      }
                      if (name === 'niveau_autre_langue') return hasValue(form.autre_langue)
                      if (name === 'autre_dialecte') return form.dialecte === 'Autre' || hasValue(form.autre_dialecte)
                      return true
                    })
                  const field = ([name, label, kind = 'text', required = false]) =>
                    renderInput([name, label, kind, required || requiredCollaboratorFields.includes(name)])
                  return (
                    <fieldset
                      className={`collaborator-field-group${group.paired ? ' collaborator-field-group-paired' : ''}`}
                      data-tone={group.tone}
                      data-layout={group.layout || 'standard'}
                      key={group.title}
                    >
                      <legend>
                        <span className="collaborator-group-title">
                          <CollaboratorIconChip icon={group.icon} tone={group.tone}/>
                          <span>{group.title}</span>
                        </span>
                      </legend>
                      {group.layout === 'children' ? (
                        <div className="collaborator-children-grid">
                          {Array.from({length:6}, (_,index) => (
                            <div className="collaborator-child-card" key={index}>
                              <div className="collaborator-fields-grid">
                                {fields.slice(index*3,index*3+3).map(field)}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="collaborator-fields-grid">
                          {fields.map(field)}
                        </div>
                      )}
                    </fieldset>
                  )
                })}
              </div>
            )
          })}
          <p className="collaborator-form-note">
            Les quatre numéros et les champs Adresse actuelle, Lieu de naissance et Lieu de ramassage sont obligatoires.
          </p>
        </div>

        <div
          className="collaborator-form-panel"
          id="collaborator-panel-hrbp"
          role="tabpanel"
          aria-labelledby="collaborator-tab-hrbp"
          hidden={activeSection !== 'hrbp'}
        >
          <div className="collaborator-step-help">
            L'import Excel associe automatiquement chaque ligne au collaborateur grâce au matricule. Choisissez une FPR une fois pour les personnes non rattachées. La date d'embauche est obligatoire ; le matricule groupe reste facultatif. Indiquez X ou x dans la colonne Formation si nécessaire.
          </div>
          <div className="collaborator-fields-grid collaborator-workflow-grid collaborator-hrbp-controls">
            <label className="collaborator-field">
              <CollaboratorFieldLabel name="nom_fpr">FPR à attribuer aux collaborateurs sans FPR</CollaboratorFieldLabel>
              <select
                value={hrbpFprId}
                onChange={(event) => setHrbpFprId(event.target.value)}
                disabled={isLoadingFprs}
              >
                <option value="">Aucune sélection nécessaire pour les FPR déjà attribuées</option>
                {eligibleFprs.map((fpr) => <option key={fpr.id} value={fpr.id}>{fpr.nom_fpr}</option>)}
              </select>
            </label>
          </div>
          <div className="collaborator-bulk-toolbar">
            <div className="collaborator-mode-switch" role="group" aria-label="Mode de rattachement">
              <button type="button" className={hrbpMode === 'selection' ? 'active' : ''} onClick={() => {
                setHrbpMode('selection')
                setHrbpImportRows([])
              }}>Sélection manuelle</button>
              <button type="button" className={hrbpMode === 'excel' ? 'active' : ''} onClick={() => setHrbpMode('excel')}>
                Import Excel
              </button>
            </div>
            {hrbpMode === 'selection' ? (
              <div className="collaborator-bulk-actions">
                <button type="button" onClick={() => setHrbpSelectedIds(hrbpEligibleCollaborators.map((item) => item.id))}>
                  Tout sélectionner
                </button>
                <button type="button" onClick={() => setHrbpSelectedIds([])}>Tout désélectionner</button>
                <span>{hrbpSelectedIds.length} sélectionné(s) / {hrbpEligibleCollaborators.length} à traiter</span>
              </div>
            ) : (
              <div className="collaborator-excel-actions">
                <button type="button" onClick={() => downloadTemplate('hrbp')}><CollaboratorIcon name="download"/> Télécharger le modèle CSV pour Excel</button>
                <label className="collaborator-excel-upload">
                  <CollaboratorIcon name="upload"/> Choisir un fichier .xlsx
                  <input type="file" accept=".xlsx" onChange={handleHrbpExcel} />
                </label>
              </div>
            )}
          </div>

          {hrbpMode === 'selection' ? (
            hrbpEligibleCollaborators.length ? (
              <div className="collaborator-bulk-list">
                {hrbpEligibleCollaborators.map((item) => (
                  <div className="collaborator-bulk-row collaborator-hrbp-row" key={item.id}>
                    <label className="collaborator-bulk-check">
                      <input
                        type="checkbox"
                        checked={hrbpSelectedIds.includes(item.id)}
                        onChange={() => toggleHrbpCollaborator(item.id)}
                      />
                      <span><strong>{fullName(item)}</strong><small>{item.matricule_cnto} · {item.nom_fpr || 'Sans FPR'}</small></span>
                    </label>
                    <label className="collaborator-group-matricule">
                      <CollaboratorFieldLabel name="matricule_groupe">Matricule groupe (facultatif)</CollaboratorFieldLabel>
                      <input
                        value={hrbpGroupValues[item.id] || ''}
                        onChange={(event) => {
                          const value = event.target.value.toUpperCase()
                          setHrbpGroupValues((current) => ({
                            ...current,
                            [item.id]: value,
                          }))
                          if (value) {
                            setHrbpSelectedIds((current) =>
                              current.includes(item.id) ? current : [...current, item.id],
                            )
                          }
                          setError('')
                        }}
                        pattern="AXG[0-9]{6}"
                        maxLength={9}
                        placeholder="AXG000000"
                        title="Format attendu : AXG000000."
                      />
                    </label>
                    <label className="collaborator-group-matricule">
                      <CollaboratorFieldLabel name="date_embauche" required>Date d’embauche</CollaboratorFieldLabel>
                      <input
                        type="date"
                        value={hrbpHireDateValues[item.id] ?? item.date_embauche ?? ''}
                        onChange={(event) => {
                          setHrbpHireDateValues((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }))
                          if (event.target.value) {
                            setHrbpSelectedIds((current) =>
                              current.includes(item.id) ? current : [...current, item.id],
                            )
                          }
                          setError('')
                        }}
                      />
                    </label>
                    <label className="collaborator-bulk-check"><input type="checkbox" checked={Boolean(hrbpFormation[item.id])} onChange={event=>{const checked=event.target.checked;setHrbpFormation(current=>({...current,[item.id]:checked}));if(checked)setHrbpSelectedIds(current=>current.includes(item.id)?current:[...current,item.id])}}/><CollaboratorIconChip icon="cap" tone="lilac"/><span>Formation nécessaire</span></label>
                  </div>
                ))}
              </div>
            ) : (
              <p className="collaborator-empty-inline">
                {collaborators.length
                  ? 'Tous les collaborateurs ont déjà une FPR.'
                  : 'Aucun collaborateur à afficher.'}
              </p>
            )
          ) : (
            <div className="collaborator-import-preview">
              <p>
                Colonnes requises : <strong>matricule</strong> et <strong>date embauche</strong>. Les colonnes <strong>matricule groupe</strong> et <strong>Formation</strong> sont facultatives. Indiquez X dans Formation si une formation est nécessaire ; sinon, laissez la cellule vide.
                {' '}Le modèle CSV peut être ouvert dans Excel, puis enregistré au format .xlsx.
                {hrbpImportRows.length > 0 && <> {hrbpImportValidRows.length}/{hrbpImportRows.length} lignes rapprochées.</>}
              </p>
              {hrbpImportRows.length > 0 && (
                <div className="collaborators-table-wrap">
                  <table className="collaborators-table">
                    <thead><tr><th>Ligne</th><th>Matricule</th><th>Collaborateur détecté</th><th>Matricule groupe</th><th>Date d'embauche</th><th>Formation nécessaire</th><th>Résultat</th></tr></thead>
                    <tbody>{hrbpImportRows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.matricule}`}>
                        <td>{row.rowNumber}</td><td>{row.matricule || '—'}</td>
                        <td>{row.collaborator ? fullName(row.collaborator) : '—'}</td>
                        <td>{row.matriculeGroupe || '—'}</td>
                        <td>{row.dateEmbauche || '—'}</td><td><input aria-label="Formation nécessaire" type="checkbox" disabled={!row.collaborator} checked={Boolean(hrbpFormation[row.collaborator?.id])} onChange={event=>{const checked=event.target.checked;setHrbpFormation(current=>({...current,[row.collaborator.id]:checked}))}}/></td>
                        <td className={row.errors.length ? 'import-row-error' : 'import-row-success'}>
                          {row.errors.join(' ') || 'Prêt'}
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="collaborator-form-panel"
          id="collaborator-panel-hro"
          role="tabpanel"
          aria-labelledby="collaborator-tab-hro"
          hidden={activeSection !== 'hro'}
        >
          <div className="collaborator-step-help">
            Login session et Mail CONNECTEO obligatoires pour finaliser. Activez « Nécessaire » uniquement pour les comptes YAS requis. Les comptes en attente peuvent être complétés ultérieurement.
          </div>
          <div className="collaborator-bulk-toolbar">
            <div className="collaborator-mode-switch" role="group" aria-label="Mode de saisie HRO">
              <button type="button" className={hroMode === 'manuel' ? 'active' : ''} onClick={() => {
                setHroMode('manuel')
                setHroImportRows([])
              }}>Saisie manuelle</button>
              <button type="button" className={hroMode === 'excel' ? 'active' : ''} onClick={() => setHroMode('excel')}>
                Import Excel
              </button>
            </div>
            {hroMode === 'excel' ? (
              <div className="collaborator-excel-actions">
                <button type="button" onClick={() => downloadTemplate('hro')}><CollaboratorIcon name="download"/> Télécharger le modèle CSV pour Excel</button>
                <label className="collaborator-excel-upload">
                  <CollaboratorIcon name="upload"/> Choisir un fichier .xlsx
                  <input type="file" accept=".xlsx" onChange={handleHroExcel} />
                </label>
              </div>
            ) : (
              <div className="collaborator-bulk-actions">
                <button type="button" onClick={() => setHroSelectedIds(hroEligibleCollaborators.map((item) => item.id))}>
                  Tout sélectionner
                </button>
                <button type="button" onClick={() => setHroSelectedIds([])}>Tout désélectionner</button>
                <span>{hroSelectedIds.length} sélectionné(s) / {hroEligibleCollaborators.length} à traiter</span>
              </div>
            )}
          </div>
          {hroMode === 'manuel' ? (
            hroEligibleCollaborators.length ? (
              <div className="collaborator-bulk-list">
                {hroEligibleCollaborators.map((item) => {
                  const account = hroAccountValues[item.id] || { loginSession: '', login: '', mailYas: '', mailCnto: '' }
                  const checked = hroSelectedIds.includes(item.id)
                  return (
                    <div className="collaborator-bulk-row collaborator-hro-row" key={item.id}>
                      <div className="hro-person-panel">
                      <label className="collaborator-bulk-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setHroSelectedIds((current) =>
                            current.includes(item.id)
                              ? current.filter((id) => id !== item.id)
                              : [...current, item.id],
                          )}
                        />
                        <span>
                          <strong>{fullName(item)}</strong>
                          <small>{item.matricule_cnto}{item.nom_fpr ? ` · ${item.nom_fpr}` : ' · sans FPR'}</small>
                        </span>
                      </label>
                      <div className="hro-person-needs">
                        <span className="hro-needs-caption">Accès YAS requis</span>
                        {[{key:'loginYasBesoin',label:'Login YAS'},{key:'mailYasBesoin',label:'Mail YAS'}].map(need => (
                          <label key={need.key} className={`hro-need-chip ${account[need.key]?'is-needed':''}`}>
                            <input type="checkbox" checked={Boolean(account[need.key])} onChange={e=>{
                              const checked=e.target.checked
                              setHroAccountValues(current=>({...current,[item.id]:{...account,...current[item.id],[need.key]:checked}}))
                              setHroSelectedIds(current=>current.includes(item.id)?current:[...current,item.id])
                            }} />
                            <CollaboratorIcon name={need.key === 'loginYasBesoin' ? 'key' : 'mail'}/><span>{need.label}</span>
                          </label>
                        ))}
                      </div>
                      </div>
                      {[
                        {key:'loginSession', label:'Login session', required:true, placeholder:'Identifiant session'},
                        {key:'mailCnto', label:'Mail CONNECTEO', required:true, email:true, placeholder:'prenom.nom@connecteo'},
                        {key:'login', label:'Login YAS', need:'loginYasBesoin', placeholder:'Identifiant YAS'},
                        {key:'mailYas', label:'Mail YAS', need:'mailYasBesoin', email:true, placeholder:'Adresse YAS'},
                      ].map(field => {
                        const needed = !field.need || Boolean(account[field.need])
                        const filled = hasValue(account[field.key]) && !/^x$/i.test(String(account[field.key]).trim()) && (!field.email || isValidEmail(account[field.key]))
                        const state = !needed ? 'neutral' : filled ? 'done' : 'pending'
                        const update = (key,value) => {
                          setHroAccountValues(current => ({...current,[item.id]:{...account,...current[item.id],[key]:value}}))
                          setHroSelectedIds(current => current.includes(item.id) ? current : [...current,item.id])
                        }
                        return <div className="hro-compact-field" key={field.key}>
                          <div className="hro-field-heading">
                            <label htmlFor={`hro-${item.id}-${field.key}`}><CollaboratorFieldLabel name={field.key} required={field.required}>{field.label}</CollaboratorFieldLabel></label>
                            
                          </div>
                          <input id={`hro-${item.id}-${field.key}`} type={field.email?'email':'text'} value={account[field.key] || ''} disabled={!needed} placeholder={needed?field.placeholder:'Non nécessaire'} onChange={e=>update(field.key,e.target.value)} />
                          <span className={`hro-field-status hro-status-${state}`}>{!needed?'Non nécessaire':filled?'Renseigné':field.required?'Obligatoire':field.need?'En attente':'À renseigner'}</span>
                        </div>
                      })}
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="collaborator-empty-inline">Tous les comptes HRO sont déjà complets.</p>
            )
          ) : (
            <div className="collaborator-import-preview">
              <p>
                Colonne requise : <strong>matricule</strong>. Les colonnes <strong>mail cnto</strong>, <strong>login session</strong>, <strong>login yas</strong> et <strong>mail yas</strong> peuvent être complétées séparément.
                {' '}Le modèle CSV peut être ouvert dans Excel, puis enregistré au format .xlsx.
                {hroImportRows.length > 0 && <> {hroImportRows.filter((row) => !row.errors.length).length}/{hroImportRows.length} lignes prêtes.</>}
              </p>
              {hroImportRows.length > 0 && (
                <div className="collaborators-table-wrap">
                  <table className="collaborators-table">
                    <thead><tr><th>Ligne</th><th>Matricule</th><th>Collaborateur détecté</th><th>Login session</th><th>Login YAS</th><th>Mail YAS</th><th>Mail CNTO</th><th>Résultat</th></tr></thead>
                    <tbody>{hroImportRows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.matricule}`}>
                        <td>{row.rowNumber}</td><td>{row.matricule || '—'}</td>
                        <td>{row.collaborator ? fullName(row.collaborator) : '—'}</td>
                        <td>{row.loginSession || '—'}</td><td>{row.login || '—'}</td><td>{row.mailYas || '—'}</td><td>{row.mailCnto || '—'}</td>
                        <td className={row.errors.length ? 'import-row-error' : 'import-row-success'}>
                          {row.errors.join(' ') || 'Prêt'}
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="collaborator-form-panel"
          id="collaborator-panel-liste"
          role="tabpanel"
          aria-labelledby="collaborator-tab-liste"
          hidden={activeSection !== 'liste'}
        >
          <div className="collaborator-step-help">
            {selectedFpr
              ? `Collaborateurs rattachés à la FPR ${selectedFpr.nom_fpr}.`
              : 'Collaborateurs rattachés à toutes les FPR accessibles.'}
          </div>
          <div className="collaborator-toolbar">
            <label className="collaborator-fpr-select">
              <CollaboratorFieldLabel name="nom_fpr">Filtrer par FPR</CollaboratorFieldLabel>
              <select value={selectedFprId} onChange={handleFprChange} disabled={isLoadingFprs}>
                <option value="">Toutes les FPR</option>
                {fprs.map((fpr) => <option key={fpr.id} value={fpr.id}>{fpr.nom_fpr}</option>)}
              </select>
            </label>
            <button className="collaborator-refresh" type="button" onClick={() => setReloadKey((key) => key + 1)} disabled={isLoadingCollaborators}>
              <CollaboratorIcon name="refresh"/> Actualiser
            </button>
          {['rh','hrbp'].includes(user?.role)&&<a className="collaborator-refresh" style={{display:'inline-flex',alignItems:'center',gap:7,textDecoration:'none'}} href={'/api/identification-collaborateur/export/xlsx'+(selectedFpr?'?nom_fpr='+encodeURIComponent(selectedFpr.nom_fpr):'')} download="collaborateurs_lies.xlsx"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>Exporter Excel</a>}
          </div>
          <div className="collaborators-table-wrap">
            <table className="collaborators-table">
              <thead>
                <tr>
                  <th>Matricule</th>
                  <th>Matricule Groupe</th>
                  <th>Date d’embauche</th>
                  <th>Nom et prénoms</th>
                  <th>Statut</th>
                  <th>Fonction</th>
                  <th>FPR</th>
                  <th>Login</th>
                  <th>Email Connecteo</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingCollaborators ? (
                  <tr><td className="collaborators-empty" colSpan="9">Chargement des collaborateurs…</td></tr>
                ) : linkedCollaborators.length ? linkedCollaborators.map((collaborator) => (
                  <tr key={collaborator.id}>
                    <td>{collaborator.matricule_cnto || '—'}</td>
                    <td>{collaborator.matricule_groupe || '—'}</td>
                    <td>{formatDate(collaborator.date_embauche)}</td>
                    <td><strong>{fullName(collaborator) || '—'}</strong></td>
                    <td>{collaborator.statut || '—'}</td>
                    <td>{collaborator.fonction || '—'}</td>
                    <td>{collaborator.nom_fpr || '—'}</td>
                    <td>{collaborator.login || '—'}</td>
                    <td>{collaborator.mail_cnto || '—'}</td>
                  </tr>
                )) : (
                  <tr><td className="collaborators-empty" colSpan="9">
                    {selectedFprId ? 'Aucun collaborateur lié à cette FPR.' : 'Aucun collaborateur rattaché à une FPR.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </form>
    </section>
  )
}

export default Collaborateurs
