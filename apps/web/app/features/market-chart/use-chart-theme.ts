import { useEffect, useState } from 'react'
import { resolveChartTheme, type MarketChartTheme } from '../../chart-theme'

/**
 * Track the active market chart theme, including explicit `data-theme` /
 * `data-market-color` switches and the OS dark-mode preference.
 */
export function useChartTheme(): MarketChartTheme {
  const [themeState, setThemeState] = useState<MarketChartTheme>(() => resolveChartTheme())

  useEffect(() => {
    setThemeState(resolveChartTheme())
    if (typeof document === 'undefined') return
    const updateTheme = () => setThemeState(resolveChartTheme())
    const observer = new MutationObserver(updateTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-market-color'],
    })
    const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : null
    media?.addEventListener('change', updateTheme)
    return () => {
      observer.disconnect()
      media?.removeEventListener('change', updateTheme)
    }
  }, [])

  return themeState
}
