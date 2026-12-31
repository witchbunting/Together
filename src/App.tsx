import { BiliAccount } from './BiliAccount'
import { Update } from './Update'
import { CameraCheck } from './CameraCheck'
import { QrCode } from './QrCode'
import { QrScanner } from './QrScanner'
import { isDirect } from './direct'
import { useCallback } from 'react'
import { useReducer, useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileUp,
  HeartHandshake,
  LockKeyhole,
  PhoneOff,
  Pencil,
  QrCode as QrCodeIcon,
  Video,
  X,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react'
import { Call } from './call'
import { Evening } from './Evening'
import { MediaView } from './MediaView'
import { Panel } from './Panel'
import './style.css'

function Duration() {
  const [start] = useState(Date.now)
  const [seconds, set] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => set(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [start])
  return (
    <time>
      {[Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .slice(seconds >= 3600 ? 0 : 1)
        .map((x) => String(x).padStart(2, '0'))
        .join(':')}
    </time>
  )
}
export function App() {
  const [, render] = useReducer((x) => x + 1, 0)
  const [call] = useState(() => new Call(render))
  const [checking, check] = useState(false)
  const closeCheck = useCallback(() => check(false), [])
  const [scanning, setScanning] = useState(false)
  const closeScan = useCallback(() => setScanning(false), [])
  const [input, change] = useState('')
  const [forgetId, setForgetId] = useState('')
  const [editingId, setEditingId] = useState('')
  const [editingName, setEditingName] = useState('')
  const [copied, copy] = useState(false)
  useEffect(() => {
    const stop = () => call.close('', true)
    window.addEventListener('beforeunload', stop)
    return () => window.removeEventListener('beforeunload', stop)
  }, [call])
  const idle = call.phase === 'idle',
    live = call.phase === 'online' || call.phase === 'lost'
  const waiting = call.phase === 'waiting'
  const submit = async (text: string) => {
    copy(false)
    if (idle) await call.start(text)
    else await call.accept(text)
    if (!call.error) change('')
  }
  const label = call.fast ? '链接' : call.role === 'offer' ? '邀请' : '应答'
  const send = call.output && (
    <div className="signal">
      {call.fast && <QrCode value={call.output} label={label} />}
      <textarea
        spellCheck={false}
        aria-label="本端信息"
        readOnly
        value={call.output}
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className="actions">
        <button
          className="primary"
          onClick={async () => {
            try {
              await window.together.copy(call.output)
              copy(true)
            } catch {
              call.fail('复制失败，请手动复制。')
            }
          }}
        >
          {copied ? (
            <>
              <Check />
              已复制
            </>
          ) : (
            <>
              <Copy />
              复制{label}
            </>
          )}
        </button>
        {!call.fast && (
          <button
            onClick={() =>
              void window.together
                .save('signal', call.output)
                .catch(() => call.fail('保存失败，请选择可写入的位置。'))
            }
          >
            <Download />
            另存为文件
          </button>
        )}
      </div>
    </div>
  )
  const receive = (
    <div className="signal">
      <textarea
        spellCheck={false}
        aria-label="对方信息"
        placeholder={idle ? '粘贴对方的链接或手动邀请…' : '在这里粘贴应答内容…'}
        onChange={(e) => change(e.target.value)}
        value={input}
      />
      <div className="actions">
        <button
          className={input.trim() ? 'primary' : 'secondary'}
          disabled={!input.trim()}
          onClick={() => void submit(input)}
        >
          {idle ? (isDirect(input) || !input.trim() ? '加入通话' : '生成应答') : '应用应答'}
          <ArrowRight />
        </button>
        {idle && (
          <button type="button" onClick={() => setScanning(true)}>
            <QrCodeIcon />
            扫码加入
          </button>
        )}
        <label className="file">
          <FileUp />
          导入文件
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              if (f.size > 131072) return call.fail('文件过大或无效。')
              try {
                change(await f.text())
              } catch {
                call.fail('无法读取文件。')
              }
            }}
          />
        </label>
      </div>
    </div>
  )

  const brand = (
    <div className="brand">
      <HeartHandshake strokeWidth={2.2} />
      <h1>Together</h1>
    </div>
  )
  const status = (
    <b data-testid="phase" className={call.phase}>
      {
        {
          idle: '未连接',
          gathering: '正在收集候选',
          waiting: call.fast ? '等待加入' : '等待应答',
          connecting: '正在直连',
          online: call.peerReady ? '已连接' : '正在确认',
          lost: '连接中断',
        }[call.phase]
      }
    </b>
  )
  const stop = !idle && (
    <button
      className={live ? 'danger' : 'quiet'}
      onClick={() => {
        change('')
        call.close()
      }}
    >
      {live ? (
        <>
          <PhoneOff />
          挂断
        </>
      ) : (
        <>
          <X />
          取消连接
        </>
      )}
    </button>
  )
  const alert = call.error && (
    <div role="alert">
      <AlertCircle />
      <span>{call.error}</span>
      <button aria-label="关闭提示" onClick={() => call.fail('')}>
        <X />
      </button>
    </div>
  )
  if (live)
    return (
      <main className="in-call">
        <header>
          {brand}
          <div className="status">
            {status}
            <Duration />
          </div>
          {stop}
        </header>
        {alert}
        {call.pair.pending === 'received' && (
          <div className="shade">
            <div className="picker" role="dialog">
              <h2>对方想记住这台设备</h2>
              <p>双方会在本机保存配对密钥和最近网络地址，替换原配对。下次双方点击连接即可尝试重连。</p>
              <button className="primary" onClick={() => call.pair.confirm()}>
                确认配对
              </button>
              <button onClick={() => call.pair.cancel()}>暂不配对</button>
            </div>
          </div>
        )}
        <MediaView call={call} />
        <Panel call={call} />
      </main>
    )
  return (
    <main className="lobby">
      <aside>
        <Evening />
        {brand}
        <div className="caption">
          <ShieldCheck />
          两人直连　·　无需账号
        </div>
      </aside>
      <article>
        <div className="topline">
          {status}
          {idle ? (
            <div className="homeTools">
              <BiliAccount watch={call.watch} />
              <Update />
              <button className="quiet" onClick={() => check(true)}>
                <Video />
                摄像头自检
              </button>
            </div>
          ) : (
            stop
          )}
        </div>
        <section className="entry">
          {checking && (
            <CameraCheck
              initial={call.cameraId}
              close={closeCheck}
              choose={(id, label) => call.selectCamera(id, label)}
            />
          )}
          {scanning && (
            <QrScanner
              title="扫码加入通话"
              close={closeScan}
              onDecoded={(text) => {
                setScanning(false)
                void submit(text)
              }}
              initialCameraId={call.cameraId}
            />
          )}
          {idle && call.incoming && (
            <div className="shade">
              <div className="picker" role="dialog" aria-label="收到连接请求">
                <h2>「{call.incoming.peer.name}」发来连接请求</h2>
                <p>这是你之前保存的设备。接受后会立即建立直连。</p>
                <button className="primary" onClick={() => void call.acceptIncoming()}>
                  接受连接
                </button>
                <button onClick={() => call.rejectIncoming()}>拒绝</button>
              </div>
            </div>
          )}
          <h2>
            {!idle && call.reconnecting
              ? call.ringing
                ? `正在等待「${call.targetPeer?.name || '对方'}」接受连接`
                : `正在连接「${call.targetPeer?.name || '已保存设备'}」`
              : idle
                ? '开始双人通话'
                : waiting
                  ? call.fast
                    ? '把链接发给对方'
                    : '把邀请发给对方'
                  : call.output
                    ? '把应答发回对方'
                    : call.phase === 'gathering'
                      ? call.fast
                        ? '正在准备直连'
                        : '正在准备连接'
                      : '正在尝试直连'}
          </h2>
          <p>
            {!idle && call.reconnecting
              ? call.ringing
                ? '已发送连接请求，等待对方点击「接受连接」（最多 60 秒）。'
                : '已尝试发送连接请求，也可请对方点击连接（最多 60 秒）。'
              : idle
                ? call.pair.saved
                  ? '点击已保存设备可直接发送连接请求，对方同意后立即直连。'
                  : '一人发送链接，另一人粘贴或扫码加入。无需回传应答。'
                : waiting
                  ? call.fast
                    ? '保持窗口打开，对方加入后自动连接。链接仅本次使用，10 分钟内有效。'
                    : '保持窗口打开，等待对方回复。邀请有效期为 10 分钟。'
                  : call.output
                    ? '请立即发送应答，对方应用后会自动进入通话。'
                    : '请保持双方窗口打开。'}
          </p>
          {idle ? (
            <>
              {call.pair.list.length > 0 && (
                <div className="savedList" aria-label="已保存设备">
                  {call.pair.list.map((peer, idx) => (
                    <div key={peer.id} className="savedItem">
                      {editingId === peer.id ? (
                        <div className="renameRow">
                          <input
                            aria-label="设备名称"
                            value={editingName}
                            maxLength={40}
                            autoFocus
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                call.pair.rename(peer.id, editingName)
                                setEditingId('')
                              } else if (e.key === 'Escape') setEditingId('')
                            }}
                          />
                          <button
                            type="button"
                            className="quiet"
                            onClick={() => {
                              call.pair.rename(peer.id, editingName)
                              setEditingId('')
                            }}
                          >
                            保存
                          </button>
                          <button type="button" className="quiet" onClick={() => setEditingId('')}>
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="savedName">
                          <strong>{peer.name}</strong>
                          <button
                            type="button"
                            className="quiet iconBtn"
                            aria-label={`重命名 ${peer.name}`}
                            title="重命名设备"
                            onClick={() => {
                              setEditingId(peer.id)
                              setEditingName(peer.name)
                            }}
                          >
                            <Pencil />
                          </button>
                        </div>
                      )}
                      <div className="savedActions">
                        <button
                          className={idx === 0 ? 'primary' : 'secondary'}
                          onClick={() => {
                            setForgetId('')
                            change('')
                            void call.connectPeer(peer)
                          }}
                        >
                          发送连接请求
                        </button>
                        <button
                          className="quiet"
                          onClick={() => {
                            if (forgetId === peer.id) {
                              call.pair.forget(peer.id)
                              setForgetId('')
                            } else setForgetId(peer.id)
                          }}
                        >
                          {forgetId === peer.id ? '确认忘记' : '忘记'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <button
                className={call.pair.saved ? 'secondary start' : 'primary start'}
                onClick={() => {
                  copy(false)
                  change('')
                  void call.start(undefined, true)
                }}
              >
                <Video />
                创建链接
              </button>
              <div className="legacy">
                <span>旧版或链接不可达时，手动交换</span>
                <button
                  className="quiet"
                  onClick={() => {
                    copy(false)
                    change('')
                    void call.start()
                  }}
                >
                  创建邀请
                </button>
              </div>
            </>
          ) : (
            send || (
              <div className="loading">
                <LoaderCircle />
              </div>
            )
          )}
          {(idle || (waiting && !call.fast)) && (
            <>
              <div className="divider">{idle ? '加入通话' : '收到应答后'}</div>
              {receive}
            </>
          )}
          {alert}
          <p className="privacy">
            <LockKeyhole />
            链接含 IP 和临时密钥，仅发给信任的人。创建时临时监听 TCP 47683。
          </p>
          <Panel call={call} />
        </section>
      </article>
    </main>
  )
}
