// The two hosts share one UI, media graph and wire format.
type NativeView = {
  postMessage: (data: unknown) => void
  addEventListener: (event: 'message', fn: (e: MessageEvent) => void) => void
}
declare global {
  interface Window {
    chrome?: { webview?: NativeView }
    together: {
      mobile?: boolean
      update: (command: string) => Promise<string>
      player: (value: string) => Promise<string>
      wire: (op: 'listen' | 'standby' | 'reply' | 'close' | 'exchange', value: string) => Promise<string>
      watch?: (callback: (answer: string) => void) => void
      systemPicker?: boolean
      save: (kind: 'signal' | 'diagnostics', value: string) => Promise<boolean>
      displays: (kind?: 'screen' | 'window') => Promise<{ id: string; name: string }[]>
      select: (id: string) => Promise<void>
      copy: (text: string) => Promise<void>
    }
  }
}
export let answerHandler: ((answer: string) => void) | undefined
export function watchAnswer(handler?: typeof answerHandler) {
  answerHandler = handler
}
export const dispatchAnswer = (answer: string) => answerHandler?.(answer)
globalThis.window?.together?.watch?.(dispatchAnswer)
const view = globalThis.window?.chrome?.webview
if (view && !window.together) {
  let seq = 0
  const pending = new Map<number, (ok: boolean, saved: boolean | string) => void>()
  view.addEventListener('message', ({ data }) => {
    if (data.escape === true) {
      window.dispatchEvent(new Event('watch-escape'))
      return
    }
    if (typeof data.answer === 'string') {
      dispatchAnswer(data.answer)
      return
    }
    pending.get(data.id)?.(data.ok, data.result ?? data.saved)
    pending.delete(data.id)
  })
  const invoke = <T = boolean>(kind: string, value: string) =>
    new Promise<T>((resolve, reject) => {
      const id = ++seq
      pending.set(id, (ok, saved) => (ok ? resolve(saved as T) : reject(new Error('操作未完成'))))
      view.postMessage({ id, kind, value })
    })
  window.together = {
    systemPicker: true,
    update: (command) => invoke<string>('update', command),
    player: (value) => invoke<string>('player', value),
    wire: (op, data) => invoke<string>(op, data),
    save: invoke,
    displays: async (kind = 'screen') => [
      { id: kind + ':system', name: kind === 'window' ? '选择应用窗口' : '选择整个屏幕' },
    ],
    select: async () => {},
    copy: async (value) => {
      await invoke('copy', value)
    },
  }
}
export {}
