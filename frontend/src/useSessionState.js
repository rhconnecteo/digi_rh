import { useEffect, useState } from 'react'
export function useSessionState(key, initial) {
  const [value, setValue] = useState(() => {
    const fallback = typeof initial === 'function' ? initial() : initial
    try {
      const saved = sessionStorage.getItem('welcome-nav:' + key)
      return saved === null ? fallback : JSON.parse(saved)
    } catch { return fallback }
  })
  useEffect(() => {
    try { sessionStorage.setItem('welcome-nav:' + key, JSON.stringify(value)) } catch {}
  }, [key, value])
  return [value, setValue]
}
