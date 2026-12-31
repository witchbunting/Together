import { useRef, useState } from 'react'
import { TvMinimalPlay } from 'lucide-react'
import type { Watch } from './watch'

export function BiliAccount({ watch }: { watch?: Watch }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [state, set] = useState<'loading' | 'guest' | 'signed' | 'cancel' | 'error'>('loading')
  const [note, feedback] = useState('')
  const live = watch?.phase === 'active'
  async function run(op: 'account' | 'login' | 'logout') {
    if (op === 'account') {
      feedback('')
      ref.current?.showModal()
      watch?.place()
    }
    set('loading')
    try {
      const result = await window.together.player(op)
      if (result !== 'guest' && result !== 'signed') throw Error()
      set(result === 'guest' && op === 'login' ? 'cancel' : result)
      if (op === 'account') {
        if (watch) watch.localAccount = result
      } else if (op === 'login' && result === 'signed') {
        feedback('登录成功，已保存在本机')
        watch?.onLocalAccountChange('signed', false)
        if (live) watch?.refresh()
      } else if (op === 'logout' && result === 'guest') {
        feedback('已清除本机登录状态')
        watch?.onLocalAccountChange('guest', true)
        if (live) watch?.refresh()
      }
    } catch {
      set('error')
    }
  }
  const effective =
    state === 'loading' || state === 'error' || state === 'cancel'
      ? state
      : watch && (watch.localAccount === 'signed' || watch.localAccount === 'guest')
        ? watch.localAccount
        : state
  const canRequestSync =
    !!watch &&
    effective === 'guest' &&
    watch.peerAccount === 'signed'
  const syncedBadge = effective === 'signed' && !!watch?.syncedFromPeer
  return (
    <>
      <button
        type="button"
        className="quiet biliEntry"
        aria-label="B 站账号"
        title="B 站登录与画质"
        onClick={() => run('account')}
      >
        <TvMinimalPlay />
        {live
          ? watch.resolution || '画质'
          : watch?.localAccount === 'signed'
            ? 'B 站已登录'
            : 'B 站账号'}
      </button>
      <dialog
        ref={ref}
        className="updateBox accountBox"
        aria-label="B 站登录与画质"
        onClose={() => watch?.place()}
      >
        <div className="updateBody">
          <div className="title">
            <h2>哔哩哔哩</h2>
            <b>
              {effective === 'loading'
                ? '请稍候'
                : effective === 'signed'
                  ? syncedBadge
                    ? '已同步登录'
                    : '已登录'
                  : effective === 'error'
                    ? '未确认'
                    : '未登录'}
            </b>
          </div>
          <div className="accountText" role="status">
            {live && watch.resolution && <strong>本机正在播放 {watch.resolution}</strong>}
            {effective === 'error'
              ? '无法读取登录状态或打开登录页，请检查网络后重试。'
              : effective === 'cancel'
                ? '未完成登录，可继续以游客身份观看。'
                : syncedBadge
                  ? '已同步对方登录态，可看高画质。登录状态已保存在本机。'
                  : note}
            <p>
              在一端登录 B 站官方账号后，通话中可自动通过加密直连通道同步给另一端，双方一起看默认加载高画质页面（最高取决于账号权限与视频源）。
            </p>
            {watch && (
              <label className="shareToggle">
                <input
                  type="checkbox"
                  checked={watch.shareAccount}
                  onChange={(e) => watch.setShareAccount(e.target.checked)}
                />
                <span>通话一起看时自动同步登录态给对方看高画质</span>
              </label>
            )}
            <small>
              登录状态保存在本机隔离配置中，重启应用后仍保留。仅在双方确认直连后点对点传输，不经过任何服务器。
              {live ? '切换账号后将重新加载本机视频。' : ''}
            </small>
          </div>
          <div className="actions">
            <button onClick={() => ref.current?.close()}>返回</button>
            {canRequestSync && (
              <button
                onClick={() => {
                  feedback('已向对方请求同步登录态…')
                  watch?.requestPeerAuth()
                }}
              >
                同步对方登录态
              </button>
            )}
            {effective === 'error' ? (
              <button onClick={() => run('account')}>重试</button>
            ) : effective === 'signed' ? (
              <button onClick={() => run('logout')}>退出本机登录</button>
            ) : (
              <button className="primary" disabled={effective === 'loading'} onClick={() => run('login')}>
                登录 B 站
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  )
}
