import { Link, type MetaFunction } from 'react-router'
import { useUi } from '../ui'
import '../public.css'

export const meta: MetaFunction = () => [
  { title: 'About Trade basic' },
  {
    name: 'description',
    content: 'A trading journal that ties your thesis, research, trades, and post-trade reviews together.',
  },
]

const copy = {
  en: {
    title: 'About Trade basic',
    intro:
      'A trading journal built around one idea: your entry reasoning should still be there when it is time to review.',
    purpose:
      'Every entry ties together your thesis, research evidence, executed trades, reminders, and follow-up review.',
    who: 'Who it is for',
    whoText:
      'Traders and investors who want an honest record of why they acted, instead of reconstructing it from memory months later.',
    distinction: 'Research vs. review',
    distinctionText:
      'Research holds facts about a company or market. Review happens later — checking what actually played out against your original call and noting what to adjust.',
    start: 'Read the guide',
    register: 'Create account',
  },
  'zh-TW': {
    title: '關於 Trade basic',
    intro: '一個圍繞交易日記打造的工具，讓當初下單的理由，在幾個月後複盤時依然清清楚楚。',
    purpose: '以日記為中心，把投資論點、研究證據、成交紀錄、提醒和事後複盤串在一起。',
    who: '適合誰用',
    whoText: '適合不想靠模糊記憶複盤、希望留下真實決策軌跡的交易者與投資人。',
    distinction: '研究和複盤分開處理',
    distinctionText: '研究記的是公司與市場的客觀資料；複盤是事後回來核對結果與當初預期，記下下次該改的地方。',
    start: '看使用說明',
    register: '建立帳戶',
  },
  'zh-CN': {
    title: '关于 Trade basic',
    intro: '一个围绕交易日记打造的工具，让当初下单的理由，在几个月后复盘时依然清清楚楚。',
    purpose: '以日记为中心，把投资论点、研究证据、成交记录、提醒和事后复盘串在一起。',
    who: '适合谁用',
    whoText: '适合不想靠模糊记忆复盘、希望留下真实决策轨迹的交易者与投资人。',
    distinction: '研究和复盘分开处理',
    distinctionText: '研究记的是公司与市场的客观资料；复盘是事后回来核对结果与当初预期，记下下次该改的地方。',
    start: '看使用说明',
    register: '创建账户',
  },
} as const

export default function About() {
  const { locale } = useUi()
  const c = copy[locale]
  return (
    <article className="public-page public-reading">
      <header>
        <h1>{c.title}</h1>
        <p className="lede">{c.intro}</p>
      </header>
      <section className="public-section">
        <h2>{c.purpose}</h2>
      </section>
      <section className="public-section">
        <h2>{c.who}</h2>
        <p>{c.whoText}</p>
      </section>
      <section className="public-section">
        <h2>{c.distinction}</h2>
        <p>{c.distinctionText}</p>
      </section>
      <p className="actions">
        <Link className="button" to="/guide">
          {c.start}
        </Link>
        <Link className="button secondary" to="/register">
          {c.register}
        </Link>
      </p>
    </article>
  )
}
