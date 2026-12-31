// Loaded by the host into the dedicated Bilibili player only. Input is a fixed
// command or numeric playback tuple. Never pass source code over the bridge.
(function (command) {
 const onMainPage = location.hostname === 'www.bilibili.com' && location.pathname.startsWith('/video/')
 if (onMainPage && !document.getElementById('together-bili-stage')) {
  const style = document.createElement('style')
  style.id = 'together-bili-stage'
  style.textContent =
   'html,body{overflow:hidden!important;background:#000!important;margin:0!important;padding:0!important}' +
   '#bilibili-player,.bpx-player-container{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;z-index:2147483647!important;background:#000!important}' +
   '.bpx-player-sending-area,.bili-mini-mask,.bili-mini-login-wrapper,.login-panel-popover{display:none!important}'
  ;(document.head || document.documentElement).appendChild(style)
 }
 const v = document.querySelector(
  onMainPage ? '#bilibili-player video, .bpx-player-video-wrap video, video' : 'video',
 )
 if (!v || !v.readyState || !Number.isFinite(v.duration)) return null
 if (onMainPage) {
  const root = document.documentElement
  const container = document.querySelector('.bpx-player-container')
  if (container && container.getAttribute('data-screen') !== 'web' && !root.dataset.togetherWeb) {
   const webBtn = document.querySelector('.bpx-player-ctrl-web')
   if (webBtn instanceof HTMLElement) {
    root.dataset.togetherWeb = '1'
    webBtn.click()
   }
  }
  if (!root.dataset.togetherHq && v.videoHeight > 0) {
   if (v.videoHeight >= 1080) {
    root.dataset.togetherHq = '1'
   } else {
    const items = Array.from(document.querySelectorAll('.bpx-player-ctrl-quality-menu-item'))
     .filter((el) => {
      const qn = Number(el.getAttribute('data-value'))
      return (
       qn > 0 &&
       qn <= 80 &&
       !el.querySelector('.bpx-player-ctrl-quality-badge-login,.bpx-player-ctrl-quality-badge-bigvip')
      )
     })
     .sort((a, b) => Number(b.getAttribute('data-value')) - Number(a.getAttribute('data-value')))
    if (items.length) {
     const best = items[0]
     if (best instanceof HTMLElement && !best.classList.contains('bpx-state-active')) best.click()
     root.dataset.togetherHq = '1'
    }
   }
  }
 }
 if (command === 'pause') v.pause()
 if (command === 'play') void v.play().catch(() => {})
 if (command.startsWith('sync:')) {
  const [at, rate, playing] = command.slice(5).split(',').map(Number)
  if (rate >= 0.25 && rate <= 4 && Math.abs(v.playbackRate - rate) > 0.01) v.playbackRate = rate
  if (!v.seeking && Math.abs(v.currentTime - at) > (playing ? 0.55 : 0.18))
   v.currentTime = Math.min(at, v.duration)
  if (!playing && !v.paused) v.pause()
  if (playing && v.paused && !v.ended) void v.play().catch(() => {})
 }
 return [
  v.currentTime,
  v.playbackRate,
  !v.paused && !v.ended,
  v.seeking || (!v.ended && v.readyState < 3),
  v.duration,
  v.videoWidth,
  v.videoHeight,
 ]
})
