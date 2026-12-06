const signatureSteps = [
  {
    label: 'Demandeur',
    signatures: [{
      role: 'demandeur',
      name: 'signature_demandeur_base64',
      statusName: 'statut_validation_demandeur',
      signerName: 'nom_demandeur',
      dateName: 'date_signature_demandeur',
    }],
  },
  {
    label: 'Finance',
    signatures: [{
      role: 'finance',
      name: 'signature_finance_base64',
      statusName: 'statut_validation_finance',
      signerName: 'nom_finance',
      dateName: 'date_signature_finance',
    }],
  },
  {
    label: 'RH',
    signatures: [{
      role: 'rh',
      name: 'signature_rh_base64',
      statusName: 'statut_validation_rh',
      signerName: 'nom_rh',
      dateName: 'date_signature_rh',
    }],
  },
  {
    label: 'DG ou DIROP',
    signatures: [
      {
        role: 'dg',
        name: 'signature_dg_base64',
        statusName: 'statut_validation_dg',
        signerName: 'nom_dg',
        dateName: 'date_signature_dg',
      },
      {
        role: 'dirop',
        name: 'signature_dirop_base64',
        statusName: 'statut_validation_dirop',
        signerName: 'nom_dirop',
        dateName: 'date_signature_dirop',
      },
    ],
  },
]

export function getStepSignature(step, fpr) {
  return step.signatures.find((signature) => fpr[signature.name])
}

export function getSignatureSteps(fpr) {
  const finalRole = fpr.validateur_final
  if (finalRole !== 'dg' && finalRole !== 'dirop') return signatureSteps

  const finalStep = signatureSteps[signatureSteps.length - 1]
  return [
    ...signatureSteps.slice(0, -1),
    {
      ...finalStep,
      label: finalRole.toUpperCase(),
      signatures: finalStep.signatures.filter((signature) => signature.role === finalRole),
    },
  ]
}

export function isStepComplete(step, fpr) {
  return step.signatures.some(
    (signature) => fpr[signature.statusName] || fpr[signature.name],
  )
}

export default signatureSteps
