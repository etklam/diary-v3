import { Link, type MetaFunction } from 'react-router'
import { useUi } from '../ui'
import { useSessionState } from '../session'
import '../public.css'

export const meta: MetaFunction = () => [
  { title: 'Guide — Trade basic' },
  {
    name: 'description',
    content: 'How to log diaries, attach trades, track research, run reviews, and configure your workspace.',
  },
]

const copy = {
  en: {
    title: 'Guide',
    intro: 'Jump in wherever you are in a trade. Private pages ask you to sign in first and send you right back.',
    signIn: 'Sign in',
    tasks: [
      {
        title: 'Write or update a diary',
        body: 'Log your thesis, notes, and open risks while they are fresh. Append to the same entry when new details come in.',
        link: '/diaries/new',
        action: 'Open diary editor',
      },
      {
        title: 'Record trades',
        body: 'Attach buys and sells directly inside the diary entry that explains why you took them.',
        link: '/diaries/new',
        action: 'Open diary editor',
      },
      {
        title: 'Save company research',
        body: 'Keep notes, quotes, and evidence tied to a stock ticker in one place.',
        link: '/stocks',
        action: 'Open company research',
      },
      {
        title: 'Work through reviews',
        body: 'Go through scheduled items in your review queue, check how things played out, and note what to change next time.',
        link: '/reviews',
        action: 'Open review queue',
      },
      {
        title: 'Set preferences',
        body: 'Choose your language, theme, timezone, and default landing page after signing in.',
        link: '/settings',
        action: 'Open preferences',
      },
    ],
    closing: 'Sign in to start logging. Need an account?',
    signedInIntro: 'Jump straight to the workflow you need below.',
    signedInClosing: 'All of these pages are also in the left sidebar.',
    register: 'Create account',
  },
  'zh-TW': {
    title: '使用說明',
    intro: '照自己的交易節奏從任何一步開始即可。需要登入的頁面會在登入後自動帶你回來。',
    signIn: '登入',
    tasks: [
      {
        title: '寫一篇或補充日記',
        body: '趁思路清楚時寫下投資論點、觀察和不確定因素；後續有新看法時，直接補進同一筆紀錄。',
        link: '/diaries/new',
        action: '開啟日記編輯器',
      },
      {
        title: '記錄買賣成交',
        body: '在對應的日記裡直接附上買入或賣出明細，把交易與理由綁在一起。',
        link: '/diaries/new',
        action: '開啟日記編輯器',
      },
      {
        title: '累積公司研究',
        body: '依股票代號整理研究筆記、報價紀錄與相關證據。',
        link: '/stocks',
        action: '開啟公司研究',
      },
      {
        title: '依排程回來複盤',
        body: '打開複盤清單，拿實際結果對照當初預期，記下下次要調整的做法。',
        link: '/reviews',
        action: '開啟複盤清單',
      },
      {
        title: '調整個人設定',
        body: '登入後可設定介面語言、深淺主題、帳戶時區與預設首頁。',
        link: '/settings',
        action: '開啟偏好設定',
      },
    ],
    closing: '登入後即可開始記錄。還沒建立帳戶？',
    signedInIntro: '直接點下方按鈕進入對應功能。',
    signedInClosing: '這些功能平常都可以直接從左側選單進入。',
    register: '建立帳戶',
  },
  'zh-CN': {
    title: '使用说明',
    intro: '照自己的交易节奏从任何一步开始即可。需要登录的页面会在登录后自动带你回来。',
    signIn: '登录',
    tasks: [
      {
        title: '写一篇或补充日记',
        body: '趁思路清楚时写下投资论点、观察和不确定因素；后续有新看法时，直接补进同一条记录。',
        link: '/diaries/new',
        action: '打开日记编辑器',
      },
      {
        title: '记录买卖成交',
        body: '在对应的日记里直接附上买入或卖出明细，把交易与理由绑在一起。',
        link: '/diaries/new',
        action: '打开日记编辑器',
      },
      {
        title: '积累公司研究',
        body: '按股票代码整理研究笔记、报价记录与相关证据。',
        link: '/stocks',
        action: '打开公司研究',
      },
      {
        title: '按排程回来复盘',
        body: '打开复盘列表，拿实际结果对照当初预期，记下下次要调整的做法。',
        link: '/reviews',
        action: '打开复盘列表',
      },
      {
        title: '调整个人设置',
        body: '登录后可设置界面语言、深浅主题、账户时区与默认首页。',
        link: '/settings',
        action: '打开偏好设置',
      },
    ],
    closing: '登录后即可开始记录。还没创建账户？',
    signedInIntro: '直接点下方按钮进入对应功能。',
    signedInClosing: '这些功能平时都可以直接从左侧菜单进入。',
    register: '创建账户',
  },
} as const

export default function Guide() {
  const { locale } = useUi()
  const session = useSessionState()
  const c = copy[locale]
  // Signed in, the sign-in caveat and the create-account closing are noise:
  // the reader is already past both, and this page now renders inside the
  // workspace shell they are being taught to use (ticket 139).
  const signedIn = session.authenticated === true
  return (
    <article className="public-page public-reading">
      <header>
        <h1>{c.title}</h1>
        <p className="lede">{signedIn ? c.signedInIntro : c.intro}</p>
      </header>
      <ol className="public-guide-list">
        {c.tasks.map(task => (
          <li key={task.title}>
            <div>
              <h2>{task.title}</h2>
              <p>{task.body}</p>
            </div>
            <Link className="button secondary" to={task.link}>
              {task.action}
            </Link>
          </li>
        ))}
      </ol>
      <section className="public-closing">
        {signedIn ? (
          <p>{c.signedInClosing}</p>
        ) : (
          <>
            <p>{c.closing}</p>
            <div className="actions">
              <Link className="button secondary" to="/login">
                {c.signIn}
              </Link>
              <Link className="button" to="/register">
                {c.register}
              </Link>
            </div>
          </>
        )}
      </section>
    </article>
  )
}
