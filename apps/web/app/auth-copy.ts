import { defineCopy } from './locale-copy'
/**
 * The statement that sits beside every authentication form.
 *
 * The three steps are the product's own sequence, worded as the public home
 * page words them: a guest who arrives at `/register` from a shared link never
 * sees the home page, so the argument has to reach the page where the decision
 * to sign up is actually made. It is a statement of what the product does, not
 * a sales pitch — these pages stay forms first.
 */
export const authAsideCopy = defineCopy(
  {
    title: '三步驟記清一筆決策',
    points: [
      ['記下判斷', '下單前後趁記憶清楚，寫下核心論點、價位和風險。'],
      ['綁定資料', '把成交紀錄、研究筆記和公告證據留在同一筆脈絡裡。'],
      ['事後複盤', '對照實際結果與當初預期，不讓事後諸葛改寫記憶。'],
    ],
    signIn: '接著上次的紀錄繼續寫，過去寫下的內容都原封不動。',
    register: '給交易者用的決策日記：記下理由、綁定交易與研究，到期回來複盤。',
    recovery: '重設密碼只會恢復登入權限，不會影響任何既有紀錄。',
  },
  {
    'zh-CN': {
      title: '三步记清一笔决策',
      points: [
        ['记下判断', '下单前后趁记忆清楚，写下核心论点、价位和风险。'],
        ['绑定资料', '把成交记录、研究笔记和公告证据留在同一条脉络里。'],
        ['事后复盘', '对照实际结果与当初预期，不让马后炮改写记忆。'],
      ],
      signIn: '接着上次的记录继续写，过去写下的内容都原封不动。',
      register: '给交易者用的决策日记：记下理由、绑定交易与研究，到期回来复盘。',
      recovery: '重置密码只会恢复登录权限，不会影响任何既有记录。',
    },
    en: {
      title: 'Three steps, one record',
      points: [
        ['Log the call', 'Note your thesis, levels, and risks while the reasoning is fresh.'],
        ['Attach the data', 'Keep trades, research notes, and filings beside the entry they belong to.'],
        ['Review the outcome', 'Compare what happened with what you expected before hindsight takes over.'],
      ],
      signIn: 'Pick up right where you left off. Your past entries stay untouched.',
      register: 'A straightforward trading journal: log the thesis, link trades and research, and review later.',
      recovery: 'Resetting your password only restores access. Your records stay intact.',
    },
  },
)
