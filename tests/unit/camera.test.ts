import { it, expect } from 'vitest'
import { chooseCamera, isVirtual, cameraOptions } from '../../src/camera'
const cameras = ['OBS Virtual Camera', 'Integrated Webcam', '虚拟摄像头', 'USB Camera'].map(
  (label, i) => ({ deviceId: 'cam' + i, label, kind: 'videoinput' }) as MediaDeviceInfo,
)
it('prefers the real camera before a virtual default while honoring explicit choices', () => {
  expect(chooseCamera(cameras, '')).toBe('cam1')
  expect(cameraOptions(cameras).map((d) => d.deviceId)).toEqual(['cam1', 'cam3', 'cam0', 'cam2'])
  expect(chooseCamera(cameras, 'cam0')).toBe('cam0')
  expect(chooseCamera(cameras, 'cam3')).toBe('cam3')
  expect(isVirtual('OBS Virtual Camera')).toBe(true)
  expect(isVirtual('USB Camera')).toBe(false)
  expect(chooseCamera(cameras, 'missing')).toBe('missing')
})
