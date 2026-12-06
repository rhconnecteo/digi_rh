let audioContext

function getAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) return null

  audioContext ||= new AudioContextClass()
  return audioContext
}

export function enableUiSound() {
  const context = getAudioContext()
  if (context?.state === 'suspended') {
    void context.resume().catch((error) => {
      console.warn('Le son de l’application n’a pas pu être activé.', error)
    })
  }
}

export function playUiSound() {
  const context = getAudioContext()
  if (!context) return
  const playTone = () => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const now = context.currentTime

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(660, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.12)
  }

  if (context.state === 'suspended') {
    void context.resume().then(playTone).catch((error) => {
      console.warn('Le son de l’application n’a pas pu être activé.', error)
    })
    return
  }

  playTone()
}

export function refreshPendingTaskNotifications() {
  window.dispatchEvent(new Event('fpr:tasks-changed'))
}

export function playSuccessSound() {
  playUiSound()
  refreshPendingTaskNotifications()
}
