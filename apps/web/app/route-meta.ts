import type { MetaDescriptor, MetaFunction } from 'react-router'

/**
 * Titles and descriptions for the public routes that have no loader of their
 * own. Without these every tool, the sign-in page, and the registration page
 * inherit the root title, so search results and shared links all read
 * "Trade basic — Investment decision diary".
 *
 * Copy stays English here, matching the other `meta` exports: it is search and
 * share metadata, not interface copy, and the in-page copy remains translated.
 *
 * The canonical link is relative on purpose. These pages carry transient query
 * state (a symbol, a range, a comparison) that must not fork the indexed URL,
 * and a relative href resolves against the document so no route needs a loader
 * just to learn its own origin.
 */
const PUBLIC_PAGE_META = {
  '/gurus': {
    title: 'Guru portfolios',
    description: 'Track 13F portfolio holdings, quarterly changes, and overlapping positions across top managers.',
  },
  '/tools': {
    title: 'Tools',
    description:
      'Calculators and market research tools: position sizing, FIRE math, ETF metrics, market rotation, relative value, seasonality, and SEC filings.',
  },
  '/tools/etf': {
    title: 'ETF research',
    description: 'Check an ETF’s volatility, drawdown, fund details, and relative return against a benchmark.',
  },
  '/tools/market-rotation': {
    title: 'Market rotation',
    description: 'Follow sector, index, and asset-class rotation using market breadth, trend, and relative strength.',
  },
  '/tools/relative-value': {
    title: 'Relative value',
    description: 'Compare two tickers as a price ratio and check target scenarios against historical closes.',
  },
  '/tools/seasonality': {
    title: 'Seasonality',
    description: 'Monthly seasonal return averages for the S&P 500 since 1950.',
  },
  '/tools/sec-filings': {
    title: 'SEC filings',
    description: 'Search SEC EDGAR filings by company or CIK, inspect document lists, and download source files.',
  },
  '/login': {
    title: 'Sign in',
    description: 'Sign in to your trading journal, trades, research notes, and reviews.',
  },
  '/register': {
    title: 'Create account',
    description: 'Create a Trade basic account to log trades, attach research, and review decisions later.',
  },
} as const satisfies Record<string, { title: string; description: string }>

export type PublicMetaPath = keyof typeof PUBLIC_PAGE_META

export function publicPageMeta(path: PublicMetaPath): MetaFunction {
  const { title, description } = PUBLIC_PAGE_META[path]
  return ({ location }) => {
    const descriptors: MetaDescriptor[] = [
      { title: `${title} — Trade basic` },
      { name: 'description', content: description },
      { property: 'og:title', content: `${title} — Trade basic` },
      { property: 'og:description', content: description },
      { tagName: 'link', rel: 'canonical', href: location.pathname },
    ]
    return descriptors
  }
}

/** Exposed so a test can assert every registered public route is covered. */
export const publicMetaPaths = Object.keys(PUBLIC_PAGE_META) as PublicMetaPath[]
