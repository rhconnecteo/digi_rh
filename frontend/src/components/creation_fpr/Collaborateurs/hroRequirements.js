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
  return Boolean(String(collaborator.mail_cnto ?? "").trim())
    && Boolean(String(collaborator.login_session ?? "").trim())
    && !/^x$/i.test(String(collaborator.login_session ?? "").trim())
    && collaborator.login_yas_besoin != null && collaborator.mail_yas_besoin != null
    && (!collaborator.login_yas_besoin || (Boolean(String(collaborator.login ?? "").trim()) && !/^x$/i.test(String(collaborator.login ?? "").trim())))
    && (!collaborator.mail_yas_besoin || (Boolean(String(collaborator.mail_yas ?? "").trim()) && !/^x$/i.test(String(collaborator.mail_yas ?? "").trim())))
}
