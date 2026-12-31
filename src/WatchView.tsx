import { BiliAccount } from './BiliAccount'
import { useState } from 'react'
import { Clapperboard, Maximize2, Minimize2, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
import { stamp } from './watch'
import type { Call } from './call'

export function WatchButton({ call }: { call: Call }) {
  const w = call.watch
  const [show, edit] = useState(false)
  const [link, set] = useState('')
  const [error, fail] = useState('')
  const [bv, p, t] = w.video.split(':')
  const busy = !!call.media.owner || call.media.requesting || !call.peerReady
  if (w.phase === 'active') return null
  if (w.phase === 'sent') return <button onClick={() => w.stop()}>取消一起看邀请</button>
  return (
    <>
      <button
        title={busy ? '先停止屏幕共享并确认通话已连接' : '两端各自缓冲视频'}
        disabled={busy}
        onClick={() => {
          edit(true)
          fail('')
        }}
      >
        <Clapperboard />
        一起看
      </button>
      {(show || w.phase === 'asked') && (
        <div className="shade">
          <div role="dialog" className="picker watchPicker" aria-label="一起看">
            <div className="title">
              <h2>{w.phase === 'asked' ? '对方邀请你一起看' : '一起看 B 站'}</h2>
              <button
                aria-label="关闭一起看"
                onClick={() => {
                  edit(false)
                  w.stop()
                }}
              >
                <X />
              </button>
            </div>
            {w.phase === 'asked' ? (
              <div className="episode">
                {bv}　·　第 {p} P　·　{stamp(+t)} 起
              </div>
            ) : (
              <input
                value={link}
                autoFocus
                aria-label="视频链接"
                placeholder="粘贴 B 站视频长链接或 BV 号"
                maxLength={4096}
                onChange={(e) => {
                  set(e.target.value)
                  fail('')
                }}
              />
            )}
            <p>
              双方各自从 B 站加载，按发起人的播放器同步进度。仅分享视频编号、分 P
              和播放状态。使用移动网络会消耗流量。
            </p>
            <BiliAccount watch={w} />
            {error && <p className="stall">{error}</p>}
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                try {
                  if (w.phase === 'asked') w.accept()
                  else w.offer(link)
                  set('')
                  edit(false)
                } catch (e) {
                  fail((e as Error).message)
                }
              }}
            >
              {w.phase === 'asked' ? '加入一起看' : '邀请一起看'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
export function WatchBar({
  call,
  expanded,
  toggle,
}: {
  call: Call
  expanded: boolean
  toggle: () => void
}) {
  const w = call.watch
  if (w.phase !== 'active') return null
  const [bv, p] = w.video.split(':')
  const playing = w.sample?.[2]
  return (
    <section className="watchBar">
      <div>
        <strong>
          {bv} · P{p}
        </strong>
        <p>
          {w.lead ? '你在主持' : '跟随对方'} · {w.status}
        </p>
      </div>
      <span data-testid="position">
        {stamp(w.sample?.[0] || 0)} / {stamp(w.sample?.[4] || 0)}
      </span>
      <BiliAccount watch={w} />
      <div className="actions">
        <button title="后退 10 秒" disabled={!w.sample} onClick={() => w.control('back')}>
          <SkipBack />
        </button>
        <button
          className="primary"
          aria-label={playing ? '同步暂停' : '同步播放'}
          disabled={!w.sample}
          onClick={() => w.control(playing ? 'pause' : 'play')}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button title="快进 10 秒" disabled={!w.sample} onClick={() => w.control('next')}>
          <SkipForward />
        </button>
        <button
          onClick={toggle}
          aria-label={expanded ? '返回通话' : '放大视频'}
          title={expanded ? '返回通话 (Esc)' : '放大视频'}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
          <span>{expanded ? '返回通话' : '放大视频'}</span>
        </button>
        <button onClick={() => w.stop()}>结束一起看</button>
      </div>
    </section>
  )
}
