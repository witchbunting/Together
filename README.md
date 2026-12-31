# Together

**源码公开，仅限非商业使用。** [许可全文](./LICENSE) · [最新版下载](https://github.com/witchbunting/Together/releases/latest)

可免费学习、修改及分享，保留版权与许可声明并注明改动。禁止售卖、付费服务、广告变现和集成到商业产品。第三方组件按其原许可使用。

Windows x64 和 Android 双人视频陪伴应用，版本 0.5.5。共享一套 React / TypeScript 界面和 WebRTC 核心。

- [Windows 完整版安装包](https://github.com/witchbunting/Together/releases/download/v0.5.5/Together-0.5.5-Setup-x64.exe) 安装到当前用户的本地应用目录，带桌面、开始菜单快捷方式和卸载入口。
- [Android 安装包](https://github.com/witchbunting/Together/releases/download/v0.5.5/Together-0.5.5-android.apk) 支持 Android 10 及以上，需要可用的系统 WebView。[安卓使用及构建说明](./Android说明.md)
- [单文件轻量版](https://github.com/witchbunting/Together/releases/download/v0.5.5/Together-0.5.5-x64.exe) 内嵌网页、宿主和加载器，复用系统 .NET Framework 和 Microsoft Edge WebView2 运行时。程序在 %LOCALAPPDATA%\\Together\\Lite 下释放带校验的原生加载器并创建运行时配置。单文件指分发方式。系统运行时占用另计。
- [自带运行环境版](https://github.com/witchbunting/Together/releases/download/v0.5.5/Together-0.5.5-win-x64.zip) 包含 Electron 44.3.0。完整解压后启动 Together.exe。
- [使用说明与网络排查](./使用说明.txt)

![Together 主界面](./docs/home.png)

## 获取更新

在未连接的首页点击「检查更新」，选择「下载并更新」。只有主动点击时才查询 GitHub Releases。程序按版本号选择稳定版，核对文件大小和 SHA-256 后才启动更新。
Windows 完整版和免安装版会打开安装向导，安装到当前用户目录。要保持免安装方式，请手动下载最新 ZIP 并解压到新目录。轻量版将新版 EXE 保存在原文件旁并启动，请使用新文件或调整快捷方式。安卓端会打开系统安装确认界面，必要时在下载目录打开 APK。自行编译的 APK 需要原签名才能覆盖安装。

0.5.2 及以前的版本请先从发布页手动升级。0.5.3 的版本检查若遇到 GitHub 匿名接口限流，也请手动升级。0.5.4 起使用最新正式版的 update.json 直链。更新检查不发送通话信息。通话不依赖 GitHub。自行维护分支时，请同步修改 desktop/update.ts、windows/Update.cs 与 android/ReleaseUpdate.java 中的发布地址和签名配置。

## 使用

电脑可以运行安装版、单文件版或解压版。手机安装同一版号的 APK。首次启动不采集摄像头、麦克风或屏幕。无需注册，无遥测，通话无需外部服务器。只有双方主动使用一起看时才会加载 B 站内容。应用不替双方发送邀请。

1. 双方使用 0.5.5。建议有可达公网地址的一方点「创建链接」并复制或出示二维码，私下发给另一方。链接包含地址和随机密钥，持有者可尝试加入，勿公开或粘贴到网页。
2. 另一方在 Together 粘贴一次并点「加入通话」，或直接点「扫码加入」用摄像头扫码（也支持从图片识别或直接 Ctrl+V 粘贴二维码截图）。双方保持窗口打开。若无法取得邀请，可换另一端创建，或改用「创建邀请」通过动态多帧二维码或完整 JSON 手动交换。
3. 摄像头不可用时，先在首页点「摄像头自检」，选择设备并确认有实时画面。关闭自检会释放设备。通话中可在设置切换摄像头，选择保存在本机。自动模式通过名称识别常见虚拟设备，优先使用其余摄像头。切换时先检测新视频首帧，失败时保留原视频。
4. 任一方点「共享屏幕」，Windows 可选择应用窗口或整个屏幕。窗口默认关闭声音，完整版可以另外分享系统声音，包括其他应用。轻量版请在系统对话框中选同一类型，整屏可勾选声音。停止共享后对方可以接手。

信令包含可用网络地址、临时 ICE 凭据和 DTLS 指纹。请使用双方信任的渠道，避免公开分享或误发。应用不会自动清空系统剪贴板或手动另存的文件。对方的身份依赖手动交换渠道。

## 记住对方

首次通话接通后，点「记住对方」，让另一端点「确认配对」。双方只保留最近一个配对，应用在各自的本机配置中保存随机配对密钥和对方最近的 IP 候选地址。请只与信任的人配对，并保护本机用户配置。不会保存旧邀请或通话内容。任一端可在首页点「忘记设备」并确认，另一端需自行清除本地记录。

下次双方在一分钟内点「连接已配对设备」，程序会临时监听 TCP 47683，并尝试上次地址的两个连接方向。没有常驻服务，也不会自动接听。至少一个方向的地址和端口需可达，媒体还需要 UDP 连通。热点换地址、双方均不能入站或切换到其他客户端时，请用新链接或手动交换连接，再点「重新配对」。

## 一起看 B 站

通话中先停止屏幕共享，点「一起看」，粘贴 BV 号或 www.bilibili.com/video/BV… 完整地址。支持分 P 参数 p 和起始秒数 t。手机分享的 b23.tv 短链请先在浏览器展开。另一端点「加入一起看」后，双方各自从 B 站加载和缓存视频。

- **一端登录，两端高画质**：在首页或一起看界面点击「B 站账号」，于官方登录页完成一次登录。登录态保存在本机隔离配置中，重启应用后仍保留。通话时可通过加密 P2P 通道自动同步给未登录的另一端（可在弹窗中开关自动同步，也不会覆盖对方已有的登录账号）。已登录状态自动加载 B 站主站高画质播放器并优先选择 1080P（无大会员限制时），未登录游客继续使用外链轻量播放器避免弹窗干扰。最高可用清晰度取决于账号权限与视频源。
- **画面与同步控制**：视频直接显示在通话主画面。点击「放大视频」后，对方的摄像头会悬浮在视频上。接收屏幕共享时，普通和放大视图都能使用这个小窗。拖动画面移动，拖动左下角箭头调整大小，双击小窗复位。对方关闭摄像头后小窗自动隐藏。点击「返回通话」恢复布局。Windows 还可按 Esc 返回。主持人可在播放器内拖动和调速，双方都能在 Together 中暂停、恢复或前后跳 10 秒。跟随端请在 Together 中操作，直接拖动本地播放器会被自动校正。缓冲时会尝试等待对方。摄像头和语音可继续使用，建议戴耳机。结束一起看后可继续通话。

[官方播放器参数说明](https://player.bilibili.com/)包含 bvid、p、t。动态控制依赖页面中的 HTML 视频元素，页面变更可能影响兼容性。邀请只发送经过验证的 BV 号、分 P 和起始秒数。控制通道同步进度、速率、播放和缓冲状态。仅在受限的独立页面中运行内置播放器适配脚本，网页不接入通话 IPC。

## 二维码扫码交换

- **直连链接**：点击「创建链接」后生成单张静态二维码，对方点击「扫码加入」对准即可直连。
- **手动邀请 / 应答**：点击「创建邀请」或「生成应答」后，应用将信令 JSON 经 DEFLATE 压缩和 Base45 编码后生成多帧动态二维码（支持暂停切换、前后翻帧、点击进度点跳帧）。扫描端支持乱序收集分帧，也可点击「从图片识别」或按 Ctrl+V 粘贴截图完成识别。仍保留完整文本复制和 JSON 文件导入导出。

## 一次粘贴的实现

- 点击创建链接后，本机临时监听 TCP 47683。应用将 SDP 留在本机，用一起分享的随机密钥通过 Web Crypto AES-GCM 封装信令，区分邀请和应答。链接只包含协议版本、创建时间、密钥和本机候选地址，不需要外部服务器。客户端并行尝试最多 6 个 IPv4 或 IPv6 数字地址，使用最先成功取回并验证邀请的地址回送加密应答。
- 邀请使用一次、取消、程序退出或 10 分钟到期后停止接收。每台设备同一时刻只有一个实例可以创建直连链接。邀请方应保持前台。应用不注册浏览器协议、不自动改动防火墙或路由器。IP 不可达、NAT 或防火墙阻断时，TCP 信令可失败。手动模式绕开 TCP 需求，媒体仍需 WebRTC 直达。

## 网络与媒体

- 每次通话使用一个 RTCPeerConnection，固定空 iceServers、all 策略和 max-bundle。等待 ICE 收集完成再交换两次 JSON。只接受 Together 的版本、角色、会话和媒体布局，以及 host 类型的信令候选。标准 ICE 检查会在双方之间直接使用 STUN 报文。
- 不会把路由器内网地址自动转换为公网地址。两端只有私网 IPv4 或链路本地 mDNS 名称时，一般无法跨网。至少一端有可达地址时可以尝试，NAT 映射、UDP 策略和双端防火墙决定能否成功。全局 IPv6 也需要双端实际互通。程序不改防火墙和路由器。
- 本机 Electron 默认提供数字 IP 候选。WebView2 默认测试只有 .local，因此仅在本程序的 WebView2 进程中请求关闭 WebRtcHideLocalIpsWithMdns。界面在交换前提醒真实 IP 披露。受系统策略或其他运行时版本影响时，仍应以诊断面板的实际候选为准。
- 邀请有效期 10 分钟，发出应答后界面最多等待 90 秒，应用应答后最多等待 45 秒。ICE 自身可以提前失败。失联后允许短暂恢复，20 秒仍中断则释放连接。重新邀请会替换上一份诊断数据。
- MID 0 到 3 依次为摄像头、麦克风、屏幕、系统音频。预协商 sendrecv，摄像头与麦克风共用一个流标识，屏幕与系统音共用另一个。挂载和移除通过 replaceTrack 完成。默认均衡档摄像头上限 720p/24，整屏 1080p/15，清晰档最高分别为 720p/30 和 1080p/30。实际帧率受设备、动态内容和带宽影响。
- 可靠 DataChannel 传递就绪、媒体状态、共享权和挂断消息。邀请方仲裁共享权。屏幕选择 60 秒内未确认会释放。共享时通过 Windows loopback 采集系统音并请求 restrictOwnAudio，轻量版需在系统对话框选择整个屏幕并勾选系统音频。关闭系统声音会移除发送轨并禁用采集轨，直到恢复或停止共享。若首次没有授权，请停止后重新共享。请使用耳机减少真实麦克风拾取扬声器播放的声音。
- 主窗口仅加载本地资源。轻量版的 https://together.invalid/ 是 WebView2 在进程内截获的虚拟来源，未启动 HTTP 服务。Electron 开启上下文隔离与沙箱。主进程限制权限、显示器选择和 JSON 保存，渲染进程不接触通用文件系统接口。免安装包未做代码签名。

## 轻量化和界面

参考 [CrossDesk 连接架构](https://github.com/ar1949/crossdesk/blob/main/docs/connection-architecture.md) 和 [会话画质控制](https://github.com/ar1949/crossdesk/blob/main/docs/USER_GUIDE_EN.md)。Together 保留手动信令和浏览器自带的拥塞控制，只在设备开关、共享变化和手动调档时更新发送参数。未引入 CrossDesk 的信令服务、远程控制或原生编解码依赖。每秒采样仅通知诊断面板。

| 档位 | 单独摄像头 kbps | 共享时摄像头 kbps | 屏幕 kbps |
| --- | ---: | ---: | ---: |
| 省流 | 420 | 240 | 850 |
| 均衡 | 1350 | 420 | 2700 |
| 清晰 | 2400 | 900 | 5000 |

表中是发送上限，实际吞吐量可在诊断面板查看。点击「设置」切换，设备不支持约束时界面会提醒。接收方可放大共享并按 Esc 返回。

## 异地双机联测

两台电脑应使用独立网络。人工确认未启用组网隧道、虚拟局域网或系统代理转发。两端保持实际媒体传输至少 31 分钟，话筒有声音、摄像头或共享画面有运动。让一端同时发送共享画面和有声内容，听辨回声和音画同步，逐一开关轨道，停止后让另一端接手。挂断后在创建下一次邀请前导出两端脱敏 JSON。

连接诊断依据活动 RTP 的 transportId 解析 selectedCandidatePairId 及两端候选。成功的 host 或 prflx 组合、已连接的 DTLS 和实际增长的 RTP 字节共同构成直连采样。发现 relay 后保留告警。无媒体、选路信息缺失或路径重新检查时保留「证据不足」。报告最多保留最近 3600 条采样，另存整场采样计数和连接事件。完整 IP、SDP、ICE 密码和音视频内容不写入报告。

在开发电脑上可离线核对两份报告，运行 `npm run verify -- "A.json" "B.json"`。两份文件的先后顺序不限。命令检查会话编号、相反角色、版本、候选、收发增长、解码帧及音频能量。按摄像头、麦克风、屏幕、系统音频的顺序输出各方向证据。

- 返回 0 表示两端均有至少 1800 秒的直连媒体采样，连续有效采样间距不超过 5 秒，未见采样报错、断连、未确认的活动路径或中继，并有双向音视频及同一端发送的屏幕和系统音证据。
- 返回 1 表示发现中继或证据不齐。可查看 relay、unconfirmed、missed、longestSeconds 和各轨道布尔值。ICE 暂时重新检查时，媒体可能仍在传输，应保留原始报告分析。
- 返回 2 表示文件错误或无法配对。报告不能证明物理位置，也不能判断听感、画面内容或两端身份。

## 开发与复现

使用 Windows x64、Node.js 24、npm 和 Windows 自带的 tar.exe。第一次安装依赖及获取 Electron 二进制需要联网或已有缓存。运行免安装版无需 npm 环境。

```powershell
npm ci
npm run dev
npm test
npm run test:e2e
npm run test:pair
# 需要能访问 B 站的网络，实播公开视频
npm run test:watch
npm run build
npm run dist
npm run android
```

开发命令先生产构建再启动，未使用本地 HTTP 服务。lite 命令用 Windows .NET Framework 64 位编译器和固定的 WebView2 SDK 1.0.4191.47 构建单文件程序。首次构建从 NuGet 获取 SDK 并校验 SHA-256。dist 需要 NSIS 3，可指定 MAKENSIS 环境变量为 makensis.exe 绝对路径，也会搜索本机 electron-builder 缓存。生成轻量版 EXE、完整安装程序、便携 ZIP 和对应 SHA-256。用 `npm run test:window` 测试两个 Windows 版本的单窗口共享。主进程与预加载脚本位于 desktop，媒体和连接状态位于 src，脚本和测试独立存放。

常规端到端测试启动多个独立进程，自动在本机交换信令，会短暂采集真实整屏和系统声音、播放较低音量的测试音。请先关闭敏感内容，保持桌面可用。测试只在本机传输，不写入录音录像。虚拟摄像头用例单独禁用 GPU。长测和时差探针单独运行。

```powershell
$env:LITE_TIMING = '1'
npm run test:lite-screen
Remove-Item Env:LITE_TIMING
npm run test:lite-soak
npm run test:soak
$env:TOGETHER_EXE = (Resolve-Path '.\release\0.5.4\Together\Together.exe').Path
$env:VIRTUAL_AV_SECONDS = '900'
npx --no-install playwright test media
Remove-Item Env:VIRTUAL_AV_SECONDS
$env:TOGETHER_TIMING = '1'
npx --no-install playwright test timing
Remove-Item Env:TOGETHER_TIMING
Remove-Item Env:TOGETHER_EXE
```

先构建轻量版，退出已手动运行的测试实例。test:lite-screen 额外控制轻量版原生选择框，仅适用于中文 Windows 单显示器测试环境。测试进程使用独立临时配置和仅供测试的本机调试端口。TOGETHER_EXE 指向已解压的 Electron 可执行文件。30 分钟测试用 Canvas 和 Web Audio 生成媒体，隔离采集设备热拔插。时差探针的 1 模式使用受控测试页面作为视频源，同时采集真实 Windows 系统回放。改用 desktop 会要求测试色块在唯一显示器的整屏捕获中可见。两种探针均读取远端解码结果，不测量扬声器、显示器或麦克风的物理延迟。
## 发布稳定版

1. 使用相同的三段数字版本号更新 package.json、锁文件、Windows 程序集、Android 清单和下载链接。Android 还要递增 versionCode，并保留原来的签名。
2. 依次运行 `npm run dist`、`npm run android`、`npm run manifest`，后者读取四个正式包并逐个比对 SHA-256。
3. 在 GitHub Releases 建立草稿，标签使用 `v主版本.次版本.修订号`。上传四个程序包和 release/版本号 下的 update.json、SHA256SUMS.txt。请勿上传私钥、依赖目录或用户配置。
4. 核对上传后的摘要，将完整的草稿发布为最新稳定版。使用 PowerShell 设置 `$env:TEST_RELEASE='live'` 后运行 `npx --no-install playwright test update.e2e` 检查正式更新入口。
