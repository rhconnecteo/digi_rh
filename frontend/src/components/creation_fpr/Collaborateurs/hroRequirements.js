const loginRequiredPoles = new Set(['YAS', 'OPEN FIELD', 'MVOLA'])

function normalizeFprName(value) {
  return String(value ?? '').trim().toLowerCase()
}

export function isHroLoginRequired(collaborator, fprs) {
  const pole = fprs.find(
    (fpr) => normalizeFprName(fpr.nom_fpr) === normalizeFprName(collaborator.nom_fpr),
  )?.pole
  return loginRequiredPoles.has(String(pole ?? '').trim().toUpperCase())
}

export function isHroAccountComplete(collaborator, fprs) {
  return Boolean(String(collaborator.mail_cnto ?? '').trim())
    && (!isHroLoginRequired(collaborator, fprs)
      || Boolean(String(collaborator.login ?? '').trim()))
}
