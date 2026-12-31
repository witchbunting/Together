# Together · Android 与 Windows

[签名 APK](https://github.com/witchbunting/Together/releases/download/v0.5.3/Together-0.5.3-android.apk)　[Windows 单文件版](https://github.com/witchbunting/Together/releases/download/v0.5.3/Together-0.5.3-x64.exe)　[网络排查](./使用说明.txt)

仅限非商业使用。见[许可全文](./LICENSE)。

在未连接的首页点击「检查更新」，选择「下载并更新」。只有主动点击时才查询 GitHub Releases。程序按版本号选择稳定版，核对文件大小和 SHA-256 后才启动更新。
Windows 完整版和免安装版会打开安装向导，安装到当前用户目录。要保持免安装方式，请手动下载最新 ZIP 并解压到新目录。轻量版将新版 EXE 保存在原文件旁并启动，请使用新文件或调整快捷方式。安卓端会打开系统安装确认界面，必要时在下载目录打开 APK。自行编译的 APK 需要原签名才能覆盖安装。

## 新版功能

手机使用 B 站官方移动播放器，在通话画面区域显示。手机窄屏的放大和返回按钮只显示图标。手机系统 WebView、网络与平台可播放范围都会影响加载。

记住对方

首次通话接通后，点「记住对方」，让另一端点「确认配对」。双方只保留最近一个配对，应用在各自的本机配置中保存随机配对密钥和对方最近的 IP 候选地址。请只与信任的人配对，并保护本机用户配置。不会保存旧邀请或通话内容。任一端可在首页点「忘记设备」并确认，另一端需自行清除本地记录。

下次双方在一分钟内点「连接已配对设备」，程序会临时监听 TCP 47683，并尝试上次地址的两个连接方向。没有常驻服务，也不会自动接听。至少一个方向的地址和端口需可达，媒体还需要 UDP 连通。热点换地址、双方均不能入站或切换到其他客户端时，请用新链接或手动交换连接，再点「重新配对」。

一起看 B 站

通话中先停止屏幕共享，点「一起看」，粘贴 BV 号或 www.bilibili.com/video/BV… 完整地址。支持分 P 参数 p 和起始秒数 t。手机分享的 b23.tv 短链请先在浏览器展开。另一端点「加入一起看」后，双方通过 B 站官方播放器各自下载和缓存。会消耗两端下行流量，清晰度和可播放范围由 B 站决定。会员、地区限制或不允许外链的视频可能无法播放。

视频直接显示在通话主画面。点击「放大视频」后，对方的摄像头会悬浮在视频上。接收屏幕共享时，普通和放大视图都能使用这个小窗。拖动画面移动，拖动左下角箭头调整大小，双击小窗复位。对方关闭摄像头后小窗自动隐藏。点击「返回通话」恢复布局。Windows 还可按 Esc 返回。主持人可在播放器内拖动和调速，双方都能在 Together 中暂停、恢复或前后跳 10 秒。跟随端请在 Together 中操作，直接拖动本地播放器会被自动校正。缓冲时会尝试等待对方。摄像头和语音可继续使用，建议戴耳机。结束一起看后可继续通话。

## 第一次通话

1. 手机安装 APK，电脑打开 EXE。最低 Android 10，建议使用已更新的系统 WebView。保留系统对安装来源的安全判断。
2. 建议电脑先点「创建链接」并复制，手机在 Together 中粘贴后点「加入通话」。链接只用一次，10 分钟有效。若手机位于移动网络的 NAT 后，优先由有可达 IP 的电脑发起。若 TCP 47683 不可达，仍可点「创建邀请」手动交换邀请和应答。
3. 看到「已连接」后分别开摄像头和麦克风。手机按需授权。切换前后摄像头时，先关闭摄像头，在「设置」里选择设备再开启。设备名由 WebView 提供。
4. 共享手机时点「共享屏幕」，按需勾选媒体声音，选择共享内容后在系统框内确认。系统声音需要录音权限。在 Android 14 以上可选择单应用或整个屏幕。尽量在授权前选定横竖屏方向。切换方向后若画面出现黑边，可停掉再共享。另一端可放大共享，停止后可互换。通话只允许一方共享。
5. 在「连接诊断」查看选中路径、发送和接收速率、解码帧与声音能量。挂断后可导出报告。每次交换信令都会把实际网络地址和临时凭据发给对方，请勿公开。

## 平台限制

- 手机共享采用 [MediaProjection](https://developer.android.com/media/grow/media-projection) 和前台服务。每次新共享都需要用户在系统框内授权。手机端按长边最多 1280 像素、约 10 帧/秒采集。原生端只保留最新 JPEG 帧和短 PCM 缓冲，WebView 合成轨道后由原有 WebRTC 发送。该方式会产生图像转换开销，适合日常展示。
- [Android 回放采集规则](https://developer.android.com/media/platform/av-capture) 限制可捕获的应用。这里只采集允许捕获的媒体、游戏用途，排除 Together 自身 UID。对方关闭系统音频后，授权轨静音并脱离发送端，停止共享后释放。没有在开头授权时，需要重新共享。接收端无声先用普通本地播放器和耳机排查。
- 通话期间保持应用前台和亮屏。系统可限制退后台、锁屏和省电时的摄像头、麦克风或页面刷新。当前没有后台保活承诺。蜂窝网和部分 Wi-Fi 可能只提供内网地址，即使可上网也未必能直连。不会自动引入第三方服务器。

## 构建与签名

在 Windows 上使用 Node.js 24、JDK 17 和 Android SDK Platform 35、Build Tools 35.0.0。设置 JAVA_HOME、ANDROID_HOME，或沿用本地 .sdk/android 下已备好的工具。项目根目录执行 npm ci 和 npm run android，产出 release 下的 APK 和校验文件。构建路径为 Vite、javac、D8、AAPT2、zipalign、apksigner。Android 主机没有外部 Maven 依赖。APK 内含前端及许可文件，复用系统 WebView。

首次构建在项目 .sdk/android/signing 生成本地应用签名密钥及口令，已从 Git 排除。请单独安全备份整个 signing 目录，后续覆盖升级需要同一签名。不要将签名文件与源码包或 APK 一起分发。正式包未设置 debuggable。npm run android:test 用于本地模拟器调试。

## 短测

tests/android.e2e.ts 仅面向本项目专用 Android 15 模拟器 emulator-5584。ADB 转发只控制本机测试页面，应用通话不依赖它。需先启动模拟器、在其上安装测试包并授权模拟摄像头和录音。Windows 轻量版由 npm run lite 生成。测试使用真实 WebRTC 和临时的合成音视频源，测试环境不要显示敏感内容。

```powershell
$env:TEST_ANDROID='1'
$env:FAST_LINK='1'
npx --no-install playwright test android.e2e
$env:USE_ZIP='1'
$env:TOGETHER_EXE=(Resolve-Path '.\release\0.5.3\Together\Together.exe').Path
Remove-Item Env:FAST_LINK
$env:REVERSE='1'
$env:PHONE_SHARE='1'
npx --no-install playwright test android.e2e
```

第二轮验证反向呼叫和共享切换。可选的 PHONE_TONE=1 还需在模拟器媒体库中准备 TogetherProbe.wav，在项目 .sdk/android 下准备 probe.wav，均为 880 Hz 的 8 秒低音量测试信号。测试只保留统计值和合成界面截图。
