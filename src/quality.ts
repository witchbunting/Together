export const modes = ['省流', '均衡', '清晰'] as const
export type Mode = (typeof modes)[number]
export type VideoSlot = 'camera' | 'screen'
// Width, height, frame rate and maximum RTP payload rate in kbit/s.
// When sharing, reserve most of the video budget for legible screen content.
export function profile(mode: Mode, slot: VideoSlot, sharing = false) {
  const presets = {
    省流: [
      [640, 360, 15, 420],
      [960, 540, 10, 850],
      [480, 270, 12, 240],
    ],
    均衡: [
      [1280, 720, 24, 1350],
      [1920, 1080, 15, 2700],
      [640, 360, 15, 420],
    ],
    清晰: [
      [1280, 720, 30, 2400],
      [1920, 1080, 30, 5000],
      [960, 540, 24, 900],
    ],
  }
  const [width, height, fps, kbps] = presets[mode][slot === 'screen' ? 1 : sharing ? 2 : 0]
  return { width, height, fps, kbps }
}
export function limits(mode: Mode, slot: VideoSlot, sharing: boolean): MediaTrackConstraints {
  const { width, height, fps } = profile(mode, slot, sharing)
  return {
    width: { ideal: width, max: width },
    height: { ideal: height, max: height },
    frameRate: { ideal: fps, max: fps },
  }
}
export async function tune(sender: RTCRtpSender, slot: VideoSlot, mode: Mode, sharing: boolean) {
  const track = sender.track
  if (!track) return
  const params = sender.getParameters()
  const { fps, kbps } = profile(mode, slot, sharing)
  for (const layer of params.encodings) {
    layer.maxBitrate = kbps * 1000
    layer.maxFramerate = fps
  }
  // Each engine can apply either limit independently. Never tear down an active stream on rejection.
  const results = await Promise.allSettled([
    sender.setParameters(params),
    track.applyConstraints({
      ...limits(mode, slot, sharing),
      ...(slot === 'camera' && track.getSettings().deviceId
        ? { deviceId: { exact: track.getSettings().deviceId } }
        : {}),
    }),
  ])
  if (slot === 'camera' && results[1].status === 'rejected' && track.readyState === 'live') {
    const { width, height } = profile(mode, slot, sharing)
    await track
      .applyConstraints({
        width: { ideal: width },
        height: { ideal: height },
        frameRate: { ideal: fps },
      })
      .catch(() => {})
    return results[0].status === 'fulfilled'
  }
  return results.every((r) => r.status === 'fulfilled')
}
