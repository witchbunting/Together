// Loaded by the host into the dedicated Bilibili player only. Input is a fixed
// command or numeric playback tuple. Never pass source code over the bridge.
(function (command) {
 const v=document.querySelector('video')
 if(!v || !v.readyState || !Number.isFinite(v.duration))return null
 if(command==='pause')v.pause()
 if(command==='play')void v.play().catch(()=>{})
 if(command.startsWith('sync:')){
 const [at,rate,playing]=command.slice(5).split(',').map(Number)
 if(rate>=0.25&&rate<=4&&Math.abs(v.playbackRate-rate)>0.01)v.playbackRate=rate
 if(!v.seeking&&Math.abs(v.currentTime-at)>(playing?0.55:0.18))v.currentTime=Math.min(at,v.duration)
 if(!playing&&!v.paused)v.pause()
 if(playing&&v.paused&&!v.ended)void v.play().catch(()=>{})
 }
 return [v.currentTime,v.playbackRate,!v.paused&&!v.ended,v.seeking||(!v.ended&&v.readyState<3),v.duration]
})
