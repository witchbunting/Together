import { useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { MoveDiagonal } from 'lucide-react'

type Layout = { x: number; y: number; width: number }
const initial: Layout = { x: 1, y: 0, width: 0 }
const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max))

// Keep the relative position when the stage resizes, including device rotation.
export function cameraBox({ x, y, width }: Layout, w: number, h: number, sharing: boolean) {
  const margin = 8
  const top = sharing ? 60 : margin
  const limit = Math.max(0, Math.min(w * 0.65, ((h - top - margin) * 16) / 9, w - margin * 2))
  const size = Math.round(
    Math.min(limit, Math.max(108, width || Math.min(244, Math.max(136, w * 0.21)))),
  )
  const height = Math.round((size * 9) / 16)
  const dx = Math.max(0, w - margin * 2 - size),
    dy = Math.max(0, h - top - margin - height)
  return {
    left: margin + Math.round(clamp(x, 1) * dx),
    top: top + Math.round(clamp(y, 1) * dy),
    width: size,
    height,
    dx,
    dy,
  }
}
type Gesture = {
  pointer: number
  x: number
  y: number
  resize: boolean
  box: ReturnType<typeof cameraBox>
}
export function FloatingCamera({
  active,
  hidden,
  sharing,
  place,
  children,
}: {
  active: boolean
  hidden: boolean
  sharing: boolean
  place: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState([0, 0])
  const [layout, save] = useState(initial)
  const gesture = useRef<Gesture | null>(null)
  useLayoutEffect(() => {
    if (!active) {
      gesture.current = null
      return
    }
    const stage = ref.current!.closest('.stage')!
    const measure = () => setSize([stage.clientWidth, stage.clientHeight])
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [active])
  const [w, h] = size
  const box = cameraBox(layout, w, h, sharing)
  const { left, top, width, height } = box
  useLayoutEffect(() => {
    if (active) place()
  }, [active, place, left, top, width, height])
  function start(e: PointerEvent<HTMLDivElement>) {
    if (!active || !e.isPrimary || e.button !== 0 || gesture.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    gesture.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      resize: !!(e.target as Element).closest('.grip'),
      box,
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (!g || e.pointerId !== g.pointer) return
    const dX = e.clientX - g.x,
      dY = e.clientY - g.y
    const b = g.box
    if (g.resize) {
      // Anchor the top right. The handle grows toward the left and down.
      const delta = Math.abs(dX) > Math.abs(dY) ? -dX : (dY * 16) / 9
      const next = cameraBox(
        {
          ...layout,
          width: b.width + delta,
        },
        w,
        h,
        sharing,
      )
      save({
        x: clamp((b.left + b.width - next.width - 8) / (next.dx || 1), 1),
        y: clamp((b.top - (sharing ? 60 : 8)) / (next.dy || 1), 1),
        width: next.width,
      })
    } else {
      save({
        x: clamp((b.left - 8 + dX) / (b.dx || 1), 1),
        y: clamp((b.top - (sharing ? 60 : 8) + dY) / (b.dy || 1), 1),
        width: b.width,
      })
    }
  }
  return (
    <div
      ref={ref}
      className={active ? 'floatingCamera' : 'camFeed'}
      hidden={hidden}
      style={active ? { left, top, width, height } : undefined}
      title={active ? '拖动画面移动 · 拖动左下角缩放 · 双击复位' : undefined}
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={() => {
        gesture.current = null
      }}
      onDoubleClick={() => active && save(initial)}
    >
      {children}
      {active && (
        <span className="grip" title="拖动调整小窗大小">
          <MoveDiagonal size={17} />
        </span>
      )}
    </div>
  )
}
