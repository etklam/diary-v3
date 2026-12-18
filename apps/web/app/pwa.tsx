import { useEffect, useState } from 'react'
import { defineCopy } from './locale-copy'
import { useUi } from './ui'

type InstallPrompt = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const copy = defineCopy(
  { install: '安裝 Diary', later: '稍後' },
  {
    'zh-CN': { install: '安装 Diary', later: '稍后' },
    en: { install: 'Install Diary', later: 'Later' },
  },
)

// A dismissed install prompt stays hidden for a week; the browser re-offers it after that.
const INSTALL_DISMISS_MS = 7 * 24 * 60 * 60 * 1000

function installDismissed() {
  try {
    const at = Number(localStorage.getItem('pwa-install-dismissed-at'))
    return Number.isFinite(at) && at > 0 && Date.now() - at < INSTALL_DISMISS_MS
  } catch {
    return false
  }
}

export function PwaStatus() {
  const { locale } = useUi()
  const text = copy[locale]
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null)

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    let active = true
    const onInstallPrompt = (event: Event) => {
      event.preventDefault()
      if (active && !installDismissed()) setInstallPrompt(event as InstallPrompt)
    }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    let serviceWorker: ServiceWorkerContainer | null = null
    let registration: ServiceWorkerRegistration | null = null
    const onUpdateFound = () => {
      const worker = registration?.installing
      if (!worker) return
      worker.addEventListener('statechange', () => {
        // Silently promote any worker that still waits behind an active controller.
        if (worker.state === 'installed' && serviceWorker?.controller && active) {
          worker.postMessage({ type: 'SKIP_WAITING' })
        }
      })
    }
    try {
      serviceWorker = navigator.serviceWorker
      void Promise.resolve()
        .then(() => serviceWorker?.register('/sw.js', { updateViaCache: 'none' }))
        .then(reg => {
          if (!active || !reg) return
          registration = reg
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' })
          reg.addEventListener('updatefound', onUpdateFound)
        })
        .catch(() => undefined)
    } catch {
      serviceWorker = null
    }
    return () => {
      active = false
      window.removeEventListener('beforeinstallprompt', onInstallPrompt)
      registration?.removeEventListener('updatefound', onUpdateFound)
    }
  }, [])

  async function install() {
    const prompt = installPrompt
    if (!prompt) return
    try {
      await prompt.prompt()
      setInstallPrompt(null)
    } catch {
      /* The browser may withdraw the prompt; keep the control for a retry. */
    }
  }

  function dismissInstall() {
    try {
      localStorage.setItem('pwa-install-dismissed-at', String(Date.now()))
    } catch {
      // Private mode: hiding for this visit only is fine.
    }
    setInstallPrompt(null)
  }

  if (!installPrompt) return null
  return (
    <aside className="pwa-status" aria-label="PWA status" role="status">
      <button type="button" className="secondary" data-testid="pwa-install" onClick={() => void install()}>
        {text.install}
      </button>
      <button type="button" className="secondary" onClick={dismissInstall}>
        {text.later}
      </button>
    </aside>
  )
}
