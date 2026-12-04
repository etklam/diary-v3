import { lazy, Suspense } from 'react'
import { Link, type MetaFunction } from 'react-router'
import { useSessionState } from '../session'
import { useUi } from '../ui'
import { Icon } from '../icons'
import { TOOLS } from '../tool-shell'
import '../public.css'

// Public visitors never need the authenticated dashboard chunk.
const Overview = lazy(() => import('../overview'))

export const meta: MetaFunction = () => [
  { title: 'Trade basic — Trading journal & decision log' },
  {
    name: 'description',
    content: 'Log why you took a trade, attach research and executions, and review the call later.',
  },
]

const copy = {
  en: {
    title: 'Write down why you took the trade.',
    intro:
      'Log your thesis, entry notes, and open risks before the market moves. Come back later with actual results and see what held up.',
    primaryCta: 'Start journaling',
    secondaryCta: 'Open the tools',
    heroNote: 'No account needed for calculators or research tools.',
    previewTitle: 'Waiting for demand to turn',
    previewBadge: 'Reviewed',
    trace: [
      [
        '2026-06-18',
        'Initial call',
        'Entered expecting Q3 demand to pick up. If unit volume stays flat, the thesis is dead.',
      ],
      ['2026-08-27', 'Follow-up', 'Q2 unit volume came in flat YoY. Still no sign of recovery in the numbers.'],
      [
        '2026-09-30',
        'Review',
        'Stock bounced, fundamentals did not. Cut half the position and noted what data it takes to add back.',
      ],
    ],
    previewSymbol: 'SYN',
    ledgerLast: 'Last close',
    ledgerLastValue: '110.00',
    ledgerSince: 'Since entry',
    ledgerSinceValue: '+10.00 (+10.00%)',
    previewSynthetic: 'Synthetic example · interface illustration, not a real account or market.',
    previewAlt:
      'Interface illustration: a synthetic trade log tracked across three dates — initial call in June, follow-up in August, and review in September — next to a synthetic quote up 10 percent. Not a real account or market.',
    stepsTitle: 'Three steps, one record',
    steps: [
      ['Log the call', 'Note your thesis, price levels, and what could go wrong while the trade is fresh.'],
      ['Attach the data', 'Keep trades, research notes, and filings tied to the same ticker and date.'],
      ['Review the outcome', 'Check the result against your original call so hindsight does not rewrite it.'],
    ],
    toolsTitle: 'Use the tools right away',
    toolsIntro:
      'Position sizing, FIRE math, ETF metrics, market rotation, and SEC filings all run without an account. Sign in only if you want to save to your journal.',
    use: 'Open',
    closing: 'Log your next trade before hindsight kicks in.',
    register: 'Create account',
  },
  'zh-TW': {
    title: '寫下當下為什麼做這筆交易。',
    intro: '行情還沒走完前，先把進場理由、關鍵數據和風險記下來。事後對照結果，才看得出哪裡判斷對、哪裡只是運氣。',
    primaryCta: '開始寫交易日記',
    secondaryCta: '直接用工具',
    heroNote: '計算與研究工具免登入即可使用。',
    previewTitle: '需求反轉尚未確認',
    previewBadge: '已複盤',
    trace: [
      ['2026-06-18', '當時判斷', '買入前提是第三季需求回溫。如果出貨量還是持平，持倉理由就不成立。'],
      ['2026-08-27', '後續追蹤', '第二季出貨量年增持平，數據還沒看到回溫跡象。'],
      ['2026-09-30', '事後複盤', '股價反彈了，基本面沒跟上。先減倉一半，記下重新加倉需要看到的數據。'],
    ],
    previewSymbol: 'SYN',
    ledgerLast: '最新收盤價',
    ledgerLastValue: '110.00',
    ledgerSince: '自買入以來',
    ledgerSinceValue: '+10.00 (+10.00%)',
    previewSynthetic: '合成範例・介面示意，不代表真實帳戶或市場。',
    previewAlt:
      '介面示意：一筆合成交易紀錄的三個時間點——六月當時判斷、八月後續追蹤、九月事後複盤——旁邊顯示上漲 10% 的合成報價。不代表真實帳戶或市場。',
    stepsTitle: '三步驟記清一筆決策',
    steps: [
      ['記下判斷', '下單前後趁記憶清楚，寫下核心論點、觀察和潛在風險。'],
      ['綁定資料', '把成交明細、研究筆記和財報證據留在同一條決策線上。'],
      ['事後複盤', '回頭對照當時寫的理由與實際結果，不讓事後諸葛改寫記憶。'],
    ],
    toolsTitle: '也可以直接先用工具',
    toolsIntro: '部位計算、財務自由試算、ETF 指標、市場輪動與 SEC 申報都免登入開放；想把結果存進日記時再登入。',
    use: '開啟',
    closing: '從下一筆交易開始，別只靠記憶複盤。',
    register: '建立帳戶',
  },
  'zh-CN': {
    title: '写下当下为什么做这笔交易。',
    intro: '行情还没走完前，先把入场理由、关键数据和风险记下来。事后对照结果，才看得出哪里判断对、哪里只是运气。',
    primaryCta: '开始写交易日记',
    secondaryCta: '直接用工具',
    heroNote: '计算与研究工具免登录即可使用。',
    previewTitle: '需求反转尚未确认',
    previewBadge: '已复盘',
    trace: [
      ['2026-06-18', '当时判断', '买入前提是第三季需求回暖。如果出货量还是持平，持仓理由就不成立。'],
      ['2026-08-27', '后续跟踪', '第二季出货量同比持平，数据还没看到回暖迹象。'],
      ['2026-09-30', '事后复盘', '股价反弹了，基本面没跟上。先减仓一半，记下重新加仓需要看到的数据。'],
    ],
    previewSymbol: 'SYN',
    ledgerLast: '最新收盘价',
    ledgerLastValue: '110.00',
    ledgerSince: '自买入以来',
    ledgerSinceValue: '+10.00 (+10.00%)',
    previewSynthetic: '合成示例・界面示意，不代表真实账户或市场。',
    previewAlt:
      '界面示意：一笔合成交易记录的三个时间点——六月当时判断、八月后续跟踪、九月事后复盘——旁边显示上涨 10% 的合成报价。不代表真实账户或市场。',
    stepsTitle: '三步记清一笔决策',
    steps: [
      ['记下判断', '下单前后趁记忆清楚，写下核心论点、观察和潜在风险。'],
      ['绑定资料', '把成交明细、研究笔记和财报证据留在同一条决策线上。'],
      ['事后复盘', '回头对照当时写的理由与实际结果，不让马后炮改写记忆。'],
    ],
    toolsTitle: '也可以直接先用工具',
    toolsIntro: '仓位计算、财务自由试算、ETF 指标、市场轮动与 SEC 申报都免登录开放；想把结果存进日记时再登录。',
    use: '打开',
    closing: '从下一笔交易开始，别只靠记忆复盘。',
    register: '创建账户',
  },
} as const

export default function Home() {
  const { locale } = useUi()
  const session = useSessionState()
  if (session.authenticated === true)
    return (
      <Suspense fallback={<p role="status">{locale === 'en' ? 'Loading…' : '載入中…'}</p>}>
        <Overview />
      </Suspense>
    )
  const c = copy[locale]
  return (
    <section className="public-page public-home">
      <header className="home-hero">
        <div className="home-hero-intro">
          <h1>{c.title}</h1>
          <p className="lede">{c.intro}</p>
          <div className="actions">
            <Link className="button" to="/register">
              {c.primaryCta}
            </Link>
            <Link className="button secondary" to="/tools">
              {c.secondaryCta}
            </Link>
          </div>
          <p className="home-hero-note">{c.heroNote}</p>
        </div>
        {/* The product's claim is that one decision stays readable over months, so
          the illustration is a date axis carrying the same decision three times
          — not a screenshot of a dashboard. `role="img"` keeps assistive tech
          from reading synthetic figures as a real account; the label describes
          what the illustration shows instead. */}
        <figure className="home-preview">
          <div className="home-preview-window" role="img" aria-label={c.previewAlt}>
            <div className="home-preview-head">
              <strong>{c.previewTitle}</strong>
              <span className="badge">{c.previewBadge}</span>
            </div>
            <ol className="home-trace">
              {c.trace.map(([date, label, body]) => (
                <li key={date}>
                  <time dateTime={date}>{date}</time>
                  <span className="home-trace-label">{label}</span>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
            <div className="ledger home-preview-ledger">
              <div className="ledger-row">
                <span>
                  {c.previewSymbol} · {c.ledgerLast}
                </span>
                <span>{c.ledgerLastValue}</span>
              </div>
              <div className="ledger-row">
                <span>{c.ledgerSince}</span>
                <span className="market-up">{c.ledgerSinceValue}</span>
              </div>
            </div>
          </div>
          <figcaption className="home-preview-note">{c.previewSynthetic}</figcaption>
        </figure>
      </header>
      <section className="public-section" aria-labelledby="public-steps-title">
        <h2 id="public-steps-title">{c.stepsTitle}</h2>
        <ol className="public-steps">
          {c.steps.map(([title, body]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="public-section" aria-labelledby="home-tools-title">
        <h2 id="home-tools-title">{c.toolsTitle}</h2>
        <p className="lede home-tools-intro">{c.toolsIntro}</p>
        <div className="home-tools">
          {TOOLS.map(tool => (
            <Link className="tool-card" key={tool.href} to={tool.href}>
              <span className="tool-card-icon">
                <Icon name={tool.icon} size={20} />
              </span>
              <h3>{tool.name[locale]}</h3>
              <p>{tool.purpose[locale]}</p>
              <span className="tool-card-go">
                {c.use} <Icon name="chevronRight" size={14} />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <section className="public-closing">
        <p>{c.closing}</p>
        <Link className="button" to="/register">
          {c.register}
        </Link>
      </section>
    </section>
  )
}
