import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from './icons'
import { useUi } from './ui'

export type ToolCategory = 'calculator' | 'research'

export type ToolEntry = {
  href: string
  icon: IconName
  category: ToolCategory
  name: { en: string; 'zh-TW': string; 'zh-CN': string }
  purpose: { en: string; 'zh-TW': string; 'zh-CN': string }
}

// One registry feeds the tools index, the home page exploration grid and the
// per-tool breadcrumb, so names and entry points stay in sync.
export const TOOLS: readonly ToolEntry[] = [
  {
    href: '/tools/position-sizing',
    icon: 'target',
    category: 'calculator',
    name: { en: 'Position sizing', 'zh-TW': '部位計算', 'zh-CN': '仓位计算' },
    purpose: {
      en: 'Split a planned buy into whole-share tranches and set cash aside.',
      'zh-TW': '把預計買入的部位拆成整股分批，並保留備用現金。',
      'zh-CN': '把计划买入的仓位拆成整股分批，并预留现金。',
    },
  },
  {
    href: '/tools/financial-freedom',
    icon: 'flame',
    category: 'calculator',
    name: { en: 'Financial freedom', 'zh-TW': '財務自由', 'zh-CN': '财务自由' },
    purpose: {
      en: 'Estimate your target portfolio size and how many years it takes.',
      'zh-TW': '試算目標資產規模，以及達成所需的年數。',
      'zh-CN': '试算目标资产规模，以及达成所需的年数。',
    },
  },
  {
    href: '/tools/relative-value',
    icon: 'scale',
    category: 'research',
    name: { en: 'Relative value', 'zh-TW': '相對價值', 'zh-CN': '相对价值' },
    purpose: {
      en: 'Track the price ratio between two tickers across scenarios and history.',
      'zh-TW': '用價格比率對比兩檔標的，查看情境推算與歷史走勢。',
      'zh-CN': '用价格比率对比两只标的，查看情景推算与历史走势。',
    },
  },
  {
    href: '/tools/seasonality',
    icon: 'calendarRange',
    category: 'research',
    name: { en: 'Seasonality', 'zh-TW': '季節性', 'zh-CN': '季节性' },
    purpose: {
      en: 'S&P 500 monthly average returns since 1950.',
      'zh-TW': 'S&P 500 自 1950 年以來的各月平均報酬參考。',
      'zh-CN': 'S&P 500 自 1950 年以来的各月平均回报参考。',
    },
  },
  {
    href: '/tools/etf',
    icon: 'layers',
    category: 'research',
    name: { en: 'ETF research', 'zh-TW': 'ETF 研究', 'zh-CN': 'ETF 研究' },
    purpose: {
      en: 'Check ETF volatility, drawdown, fundamentals, and relative return.',
      'zh-TW': '查看 ETF 的波動、回撤、基本資料與相對基準表現。',
      'zh-CN': '查看 ETF 的波动、回撤、基本资料与相对基准表现。',
    },
  },
  {
    href: '/tools/market-rotation',
    icon: 'refresh',
    category: 'research',
    name: { en: 'Market rotation', 'zh-TW': '市場輪動', 'zh-CN': '市场轮动' },
    purpose: {
      en: 'See sector, index, and asset-class relative strength at a glance.',
      'zh-TW': '查看各板塊、指數與核心資產的相對強弱排名。',
      'zh-CN': '查看各板块、指数与核心资产的相对强弱排名。',
    },
  },
  {
    href: '/tools/sec-filings',
    icon: 'fileText',
    category: 'research',
    name: { en: 'SEC filings', 'zh-TW': 'SEC 申報', 'zh-CN': 'SEC 申报' },
    purpose: {
      en: 'Look up companies and read or download SEC EDGAR filings.',
      'zh-TW': '搜尋美股公司，瀏覽或下載 SEC 官方申報文件。',
      'zh-CN': '搜索美股公司，浏览或下载 SEC 官方申报文件。',
    },
  },
] as const

const copy = {
  en: { tools: 'Tools', calculator: 'Calculators', research: 'Research', use: 'Use the tool' },
  'zh-TW': { tools: '工具', calculator: '計算工具', research: '研究工具', use: '使用工具' },
  'zh-CN': { tools: '工具', calculator: '计算工具', research: '研究工具', use: '使用工具' },
} as const

export function toolByHref(href: string): ToolEntry {
  const tool = TOOLS.find(entry => entry.href === href)
  if (!tool) throw new Error(`Unknown tool href: ${href}`)
  return tool
}

/** Shared tool page header: breadcrumb, icon tile, title, intro and actions. */
export function ToolShell({
  tool,
  title,
  intro,
  actions,
}: {
  tool: ToolEntry
  title: string
  intro: string
  actions?: ReactNode
}) {
  const { locale } = useUi()
  const c = copy[locale]
  return (
    <header className="tool-header">
      <nav className="tool-breadcrumb" aria-label="Breadcrumb">
        <Link to="/tools">{c.tools}</Link>
        <span aria-hidden="true">/</span>
        <span>{c[tool.category]}</span>
      </nav>
      <div className="tool-title-row">
        <span className="tool-icon">
          <Icon name={tool.icon} size={22} />
        </span>
        <div>
          <h1>{title}</h1>
          <p className="lede">{intro}</p>
        </div>
      </div>
      {actions && <div className="tool-actions">{actions}</div>}
    </header>
  )
}
