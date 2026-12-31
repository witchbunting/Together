import { useRef, useState } from 'react'
import { ArrowDownToLine, CircleCheck, CloudOff, LoaderCircle } from 'lucide-react'
import { version } from '../package.json'
export function Update() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [state, set] = useState<
    'checking' | 'error' | 'ready' | 'current' | 'downloading' | 'started' | 'failed' | 'saved'
  >('checking')
  const [next, offer] = useState('')
  const seq = useRef(0)
  const { mobile, systemPicker, update } = window.together
  const lite = !mobile && systemPicker
  async function run(install = false) {
    const id = ++seq.current
    set(install ? 'downloading' : 'checking')
    dialog.current?.showModal()
    try {
      const result = await update(install ? 'install:' + next : 'check')
      if (id !== seq.current) return
      if (install && (result === 'started' || result === 'saved')) set(result)
      else if (!install && result === 'current') set('current')
      else if (!install && /^\d+\.\d+\.\d+$/.test(result)) {
        offer(result)
        set('ready')
      } else throw Error()
    } catch {
      if (id === seq.current) set(install ? 'failed' : 'error')
    }
  }
  const loading = state === 'checking' || state === 'downloading'
  const message = {
    checking: '正在查询 GitHub 上的最新稳定版…',
    error: '无法获取版本信息。请检查 GitHub 连接，稍后再试。',
    ready: mobile
      ? '下载 APK 并校验后，由安卓系统确认安装。'
      : lite
        ? '新版将保存到当前程序旁并启动，旧文件保留。'
        : '校验后将退出 Together 并打开安装向导。免安装用户将安装到当前用户目录。',
    current: '你正在使用最新稳定版。',
    downloading: '正在下载并校验更新，请保持窗口打开。',
    failed: '下载、校验或启动失败。请检查网络和目录写入权限后重试。',
    started: '已打开安装程序，请按系统提示继续。',
    saved: '已校验并保存到下载目录，请打开 Together 安装包完成更新。',
  }
  return (
    <>
      <button className="quiet" onClick={() => run()}>
        <ArrowDownToLine />
        检查更新
      </button>
      <dialog
        className="updateBox"
        ref={dialog}
        aria-label="软件更新"
        onCancel={(e) => {
          if (state === 'downloading') e.preventDefault()
        }}
        onClose={() => ++seq.current}
      >
        <div className="updateBody">
          <div className="title">
            <h2>软件更新</h2>
            <b>v{version}</b>
          </div>
          <div className="updateMessage" role="status">
            {loading ? (
              <LoaderCircle className="spinning" />
            ) : state === 'error' || state === 'failed' ? (
              <CloudOff />
            ) : (
              <CircleCheck />
            )}
            <div>
              {state === 'ready' && <strong>发现新版本 v{next}</strong>}
              {message[state]}
            </div>
          </div>
          <small>仅限非商业使用 · witchbunting/Together</small>
          <div className="actions">
            <button disabled={state === 'downloading'} onClick={() => dialog.current?.close()}>
              {state === 'ready' ? '稍后再说' : '关闭'}
            </button>
            {state === 'ready' && (
              <button className="primary" onClick={() => run(true)}>
                下载并更新
              </button>
            )}
            {(state === 'error' || state === 'failed') && (
              <button className="primary" onClick={() => run()}>
                重试
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  )
}
