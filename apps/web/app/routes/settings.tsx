import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useBlocker, useOutletContext } from 'react-router'
import { ActionButton, api, LoadingBlock, useConfirm, useUi } from '../ui'
import { AccountDataTools } from '../account-data-tools'
import { onFormSubmitShortcut } from '../authoring-controls'
import { apiFailure, FailureNotice, invalidField, type Failure } from '../api-error'
import { defineCopy } from '../locale-copy'
import { signInPath, useSessionState } from '../session'
import type { ShellOutletContext } from '../root'
import './settings.css'

const unsavedCopy = defineCopy(
  {
    discard: '你有尚未儲存的偏好設定變更，確定要捨棄並離開嗎？',
  },
  {
    'zh-CN': {
      discard: '你有尚未保存的偏好设置更改，确定要放弃并离开吗？',
    },
    en: {
      discard: 'You have unsaved preference changes. Discard them?',
    },
  },
)

function sameSettingsForm(a: FormValues, b: FormValues): boolean {
  return (
    a.name === b.name &&
    a.locale === b.locale &&
    a.defaultWorkspacePage === b.defaultWorkspacePage &&
    a.timezone === b.timezone &&
    a.expectedMonthlyTrades === b.expectedMonthlyTrades &&
    a.expectedProfit === b.expectedProfit &&
    a.expectedAvgHolding === b.expectedAvgHolding &&
    a.excludeHolidaysInStats === b.excludeHolidaysInStats
  )
}

const copy = {
  'zh-TW': {
    title: '偏好設定',
    intro: '設定日記使用的語言、日期時區、預設工作頁與投資目標。',
    displayPrefs: '畫面顯示設定',
    displayHint: '立即套用至目前裝置。',
    profile: '個人偏好',
    name: '名稱',
    language: '帳戶語言',
    startPage: '預設工作頁',
    startPageHint: '下次登入且沒有指定返回頁面時，會開啟這個頁面。',
    diaryLibrary: '日記庫',
    timeline: '時間軸',
    calendar: '日曆',
    timezone: '日期時區',
    deviceTimezone: '使用裝置時區',
    timezoneHint: '日記預設日期使用此時區，不會跟隨瀏覽器改變。例如 Asia/Taipei 或 America/New_York。',
    trades: '每月預期交易次數',
    profit: '預期獲利金額',
    holding: '預期平均持倉金額',
    targets: '投資目標',
    holidays: '統計時排除美股休市日',
    holidaysHint:
      '啟用後，日曆覆蓋率會排除週末與美股全日休市日；提前收盤日仍計入。帳戶時區只控制今天與日期顯示，不決定休市日；日記日期仍可使用。',
    save: '儲存設定',
    saved: '設定已儲存。',
    login: '請先登入，再管理個人偏好。',
    exact: '金額會儲存至小數點後兩位。',
    security: '管理密碼與裝置',
  },
  'zh-CN': {
    title: '偏好设置',
    intro: '设置日记使用的语言、日期时区、默认工作页与投资目标。',
    displayPrefs: '界面显示设置',
    displayHint: '立即应用到当前设备。',
    profile: '个人偏好',
    name: '名称',
    language: '账户语言',
    startPage: '默认工作页',
    startPageHint: '下次登录且没有指定返回页面时，会打开此页面。',
    diaryLibrary: '日记库',
    timeline: '时间轴',
    calendar: '日历',
    timezone: '日期时区',
    deviceTimezone: '使用设备时区',
    timezoneHint: '日记默认日期使用此时区，不会跟随浏览器改变。例如 Asia/Taipei 或 America/New_York。',
    trades: '每月预期交易次数',
    profit: '预期盈利金额',
    holding: '预期平均持仓金额',
    targets: '投资目标',
    holidays: '统计时排除美股休市日',
    holidaysHint:
      '启用后，日历覆盖率会排除周末与美股全日休市日；提前收盘日仍计入。账户时区只控制今天与日期显示，不决定休市日；日记日期仍可使用。',
    save: '保存设置',
    saved: '设置已保存。',
    login: '请先登录，再管理个人偏好。',
    exact: '金额会保存至小数点后两位。',
    security: '管理密码与设备',
  },
  en: {
    title: 'Preferences',
    intro: 'Choose your diary language, date timezone, workspace start page, and investment targets.',
    displayPrefs: 'Display preferences',
    displayHint: 'Applies immediately on this device.',
    profile: 'Personal preferences',
    name: 'Name',
    language: 'Account language',
    startPage: 'Start page',
    startPageHint: 'Used after sign-in when no return page is specified.',
    diaryLibrary: 'Diary library',
    timeline: 'Timeline',
    calendar: 'Calendar',
    timezone: 'Date timezone',
    deviceTimezone: 'Use device timezone',
    timezoneHint:
      'New diary dates use this timezone, independently of your browser. For example, Asia/Taipei or America/New_York.',
    trades: 'Expected monthly trades',
    profit: 'Expected profit amount',
    holding: 'Expected average holding amount',
    targets: 'Investment targets',
    holidays: 'Exclude US market closed days from statistics',
    holidaysHint:
      'When enabled, Calendar coverage excludes weekends and full US market closures; early-close half-days remain eligible. Your account timezone controls today and date display, not closure selection; diary dates remain accessible.',
    save: 'Save preferences',
    saved: 'Preferences saved.',
    login: 'Sign in to manage your preferences.',
    exact: 'Amounts are saved to two decimal places.',
    security: 'Manage password and devices',
  },
}
type FormValues = {
  name: string
  locale: 'zh-TW' | 'zh-CN' | 'en'
  defaultWorkspacePage: 'diaries' | 'timeline' | 'calendar'
  timezone: string
  expectedMonthlyTrades: string
  expectedProfit: string
  expectedAvgHolding: string
  excludeHolidaysInStats: boolean
}

export default function Settings() {
  const { locale, t, applyLocale, theme, setTheme, marketColor, setMarketColor } = useUi()
  const { refreshViewer } = useOutletContext<ShellOutletContext>()
  const text = copy[locale]
  const confirm = useConfirm()
  const session = useSessionState()
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api
      .GET('/api/auth/me', { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setIsAdmin(result.data?.data.role === 'ADMIN')
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  const [form, setForm] = useState<FormValues | null>(null)
  const [baseline, setBaseline] = useState<FormValues | null>(null)
  const [auth, setAuth] = useState<'loading' | 'ready' | 'unauthorized' | 'error'>('loading')
  const [failure, setFailure] = useState<Failure | null>(null)
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  const settingsLoad = useRef<AbortController | null>(null)
  const dirty = useMemo(() => Boolean(form && baseline && !sameSettingsForm(form, baseline)), [form, baseline])
  const blocker = useBlocker(() => dirty && session.authenticated !== false && auth === 'ready')
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    void confirm({ title: unsavedCopy[locale].discard, confirm: t('discard') }).then(ok => {
      if (ok) blocker.proceed()
      else blocker.reset()
    })
  }, [blocker, confirm, locale, t])
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])
  async function load() {
    settingsLoad.current?.abort()
    const controller = new AbortController()
    settingsLoad.current = controller
    setAuth('loading')
    try {
      const result = await api.GET('/api/user/settings', { signal: controller.signal })
      if (controller.signal.aborted) return
      if (result.response.ok && result.data) {
        const settings = result.data.settings
        const initialValues: FormValues = {
          ...settings,
          name: settings.name ?? '',
          expectedMonthlyTrades: String(settings.expectedMonthlyTrades),
        }
        setForm(initialValues)
        setBaseline(initialValues)
        setAuth('ready')
      } else setAuth(result.response.status === 401 ? 'unauthorized' : 'error')
    } catch {
      if (!controller.signal.aborted) setAuth('error')
    }
  }
  useEffect(() => {
    void load()
    return () => {
      settingsLoad.current?.abort()
    }
  }, [])
  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setForm(current => (current ? { ...current, [key]: value } : current))
    setSaved(false)
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form) return
    setPending(true)
    setFailure(null)
    setSaved(false)
    try {
      const result = await api.PUT('/api/user/settings', {
        body: { ...form, expectedMonthlyTrades: Number(form.expectedMonthlyTrades) },
      })
      if (result.response.ok && result.data) {
        const settings = result.data.settings
        const nextValues: FormValues = {
          ...settings,
          name: settings.name ?? '',
          expectedMonthlyTrades: String(settings.expectedMonthlyTrades),
        }
        setForm(nextValues)
        setBaseline(nextValues)
        applyLocale(settings.locale)
        // The shell holds the account timezone now and only re-reads it at
        // session boundaries, so a save here has to tell it (ticket 136).
        refreshViewer()
        setSaved(true)
      } else setFailure(apiFailure(result.error, t('failed')))
    } catch {
      setFailure(apiFailure(null, t('connection')))
    } finally {
      setPending(false)
    }
  }
  return (
    <section className="settings-page">
      <h1>{text.title}</h1>
      <p className="lede">{text.intro}</p>
      {session.authenticated === false || auth === 'unauthorized' ? (
        <>
          <p>{text.login}</p>
          <Link className="button" to={signInPath('/settings')}>
            {t('login')}
          </Link>
        </>
      ) : auth === 'loading' ? (
        <LoadingBlock label={t('loading')} variant="reading" lines={5} />
      ) : auth === 'error' ? (
        <>
          <p role="alert">{t('connection')}</p>
          <button onClick={() => void load()}>{t('retry')}</button>
        </>
      ) : (
        form && (
          <form onSubmit={save} onKeyDown={event => onFormSubmitShortcut(event, pending)} aria-busy={pending}>
            <fieldset disabled={pending}>
              <legend>{text.profile}</legend>
              <label>
                {text.name}
                <input
                  name="name"
                  autoComplete="name"
                  maxLength={100}
                  value={form.name}
                  onChange={e => update('name', e.target.value)}
                  aria-invalid={invalidField(failure, 'name')}
                  aria-describedby={failure ? 'settings-error' : undefined}
                />
              </label>
              <label>
                {text.language}
                <select
                  name="locale"
                  value={form.locale}
                  onChange={e => update('locale', e.target.value as FormValues['locale'])}
                >
                  <option value="zh-TW">繁體中文</option>
                  <option value="zh-CN">简体中文</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label>
                {text.startPage}
                <select
                  name="defaultWorkspacePage"
                  aria-describedby="start-page-hint"
                  value={form.defaultWorkspacePage}
                  onChange={e => update('defaultWorkspacePage', e.target.value as FormValues['defaultWorkspacePage'])}
                >
                  <option value="timeline">{text.timeline}</option>
                  <option value="diaries">{text.diaryLibrary}</option>
                  <option value="calendar">{text.calendar}</option>
                </select>
              </label>
              <p className="muted" id="start-page-hint">
                {text.startPageHint}
              </p>
              <label>
                {text.timezone}
                <input
                  name="timezone"
                  list="timezone-options"
                  required
                  maxLength={50}
                  value={form.timezone}
                  onChange={e => update('timezone', e.target.value)}
                  aria-invalid={invalidField(failure, 'timezone')}
                  aria-describedby={`timezone-hint${failure ? ' settings-error' : ''}`}
                />
              </label>
              <datalist id="timezone-options">
                {[
                  'Asia/Taipei',
                  'Asia/Hong_Kong',
                  'Asia/Shanghai',
                  'Asia/Tokyo',
                  'America/New_York',
                  'America/Los_Angeles',
                  'Europe/London',
                  'UTC',
                ].map(zone => (
                  <option key={zone} value={zone} />
                ))}
              </datalist>
              <button
                type="button"
                className="secondary device-timezone"
                onClick={() => update('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone)}
              >
                {text.deviceTimezone}
              </button>
              <p className="muted" id="timezone-hint">
                {text.timezoneHint}
              </p>
            </fieldset>
            <fieldset disabled={pending}>
              <legend>{text.targets}</legend>
              <label>
                {text.trades}
                <input
                  name="expectedMonthlyTrades"
                  type="number"
                  min={0}
                  max={2147483647}
                  step={1}
                  required
                  value={form.expectedMonthlyTrades}
                  onChange={e => update('expectedMonthlyTrades', e.target.value)}
                  aria-invalid={invalidField(failure, 'expectedMonthlyTrades')}
                  aria-describedby={failure ? 'settings-error' : undefined}
                />
              </label>
              <label>
                {text.profit}
                <input
                  name="expectedProfit"
                  inputMode="decimal"
                  required
                  value={form.expectedProfit}
                  onChange={e => update('expectedProfit', e.target.value)}
                  aria-invalid={invalidField(failure, 'expectedProfit')}
                  aria-describedby={`amount-hint${failure ? ' settings-error' : ''}`}
                />
              </label>
              <label>
                {text.holding}
                <input
                  name="expectedAvgHolding"
                  inputMode="decimal"
                  required
                  value={form.expectedAvgHolding}
                  onChange={e => update('expectedAvgHolding', e.target.value)}
                  aria-invalid={invalidField(failure, 'expectedAvgHolding')}
                  aria-describedby={`amount-hint${failure ? ' settings-error' : ''}`}
                />
              </label>
              <p className="muted" id="amount-hint">
                {text.exact}
              </p>
              <label className="holiday-option">
                <input
                  name="excludeHolidaysInStats"
                  type="checkbox"
                  checked={form.excludeHolidaysInStats}
                  onChange={e => update('excludeHolidaysInStats', e.target.checked)}
                  aria-describedby="holiday-hint"
                />
                {text.holidays}
              </label>
              <p className="muted" id="holiday-hint">
                {text.holidaysHint}
              </p>
            </fieldset>
            <FailureNotice failure={failure} id="settings-error" />
            <div className="settings-actions">
              <ActionButton type="submit" pending={pending}>
                {text.save}
              </ActionButton>
              <p role="status">{saved ? text.saved : pending ? t('pending') : ''}</p>
            </div>
          </form>
        )
      )}
      <section className="settings-display" aria-labelledby="display-prefs-title">
        <h2 id="display-prefs-title">{text.displayPrefs}</h2>
        <p className="muted">{text.displayHint}</p>
        <label>
          {t('theme')}
          <select
            aria-label={t('theme')}
            value={theme}
            onChange={e => setTheme(e.target.value as 'light' | 'dark' | 'system')}
          >
            <option value="system">{t('system')}</option>
            <option value="light">{t('light')}</option>
            <option value="dark">{t('dark')}</option>
          </select>
        </label>
        <label>
          {t('marketColor')}
          <select
            aria-label={t('marketColor')}
            value={marketColor}
            onChange={e => setMarketColor(e.target.value as 'standard' | 'cn' | 'cb')}
          >
            <option value="standard">{t('marketStandard')}</option>
            <option value="cn">{t('marketCn')}</option>
            <option value="cb">{t('marketCb')}</option>
          </select>
        </label>
      </section>
      <AccountDataTools />
      <p className="settings-security">
        {isAdmin && (
          <>
            <Link to="/admin/etf">
              {locale === 'en' ? 'Manage ETF catalog' : locale === 'zh-CN' ? '管理 ETF 目录' : '管理 ETF 目錄'}
            </Link>{' '}
            ·{' '}
          </>
        )}
        <Link to="/settings/api-keys">
          {locale === 'en' ? 'Manage API keys' : locale === 'zh-CN' ? '管理 API 密钥' : '管理 API 金鑰'}
        </Link>{' '}
        · <Link to="/settings/security">{text.security}</Link>
      </p>
    </section>
  )
}
