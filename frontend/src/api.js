const validationFieldLabels = {
  username: 'Nom d’utilisateur',
  email: 'Adresse e-mail',
  display_name: 'Nom affiché',
  role: 'Rôle',
  password: 'Mot de passe',
  poles: 'Pôles autorisés',
  is_active: 'État du compte',
}

function formatValidationMessage(message) {
  if (typeof message !== 'string') return ''
  if (message.startsWith('Value error, ')) return message.slice('Value error, '.length)
  if (message === 'Field required') return 'Ce champ est obligatoire.'
  if (message === 'Input should be a valid string') return 'doit être du texte.'
  if (message === 'Input should be a valid boolean') return 'doit être une valeur valide.'

  const minLength = message.match(/String should have at least (\d+) characters/)
  if (minLength) return `doit contenir au moins ${minLength[1]} caractères.`

  const maxLength = message.match(/String should have at most (\d+) characters/)
  if (maxLength) return `ne peut pas dépasser ${maxLength[1]} caractères.`

  const minItems = message.match(/List should have at least (\d+) item/)
  if (minItems) return `sélectionnez au moins ${minItems[1]} pôle.`

  return message
}

export function getApiErrorMessage(detail, fallback) {
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => {
      if (typeof item === 'string') return item
      if (!item || typeof item !== 'object') return ''

      const location = Array.isArray(item.loc) ? item.loc : []
      const field = [...location].reverse().find(
        (part) => typeof part === 'string' && part !== 'body',
      )
      const label = validationFieldLabels[field] || field
      const message = formatValidationMessage(item.msg)
      if (!message) return ''
      return label ? `${label} : ${message}` : message
    }).filter(Boolean)

    if (messages.length) return messages.join(' ')
  }
  if (detail && typeof detail === 'object' && typeof detail.msg === 'string') {
    return formatValidationMessage(detail.msg) || fallback
  }
  return fallback
}

export async function readJsonResponse(response) {
  const body = await response.text()
  if (!body.trim()) {
    throw new Error(
      `L’API a renvoyé une réponse vide (HTTP ${response.status}). Vérifiez que le backend est démarré.`,
    )
  }

  try {
    return JSON.parse(body)
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        `L’API a renvoyé une réponse invalide (HTTP ${response.status}). Vérifiez les journaux du backend.`,
        { cause: error },
      )
    }
    throw error
  }
}
