# VoiceIdea · 语音灵感记录器

> 说一句灵感 → Whisper 转文字 → DeepSeek 整理成结构化笔记 → 自动在飞书云盘私有文件夹新建文档。

一个开源、隐私优先、可自备 API Key（BYOK）的跨平台应用，支持 **Windows 桌面端 / Web PWA / Android（Capacitor）**，同一套代码未来可扩展到 **macOS**。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/bloodsuckerking/voiceidea/actions/workflows/ci.yml/badge.svg)](https://github.com/bloodsuckerking/voiceidea/actions/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-18-61dafb.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff.svg)](https://vite.dev/)

![VoiceIdea 界面预览](./docs/screenshot.png)

---

## 核心流程

```mermaid
flowchart LR
    A["🎙️ 语音录音"] --> B["Whisper 语音转文字"]
    B --> C["DeepSeek 整理成结构化笔记"]
    C --> D["人工预览 / 微调"]
    D --> E["飞书私有文件夹新建文档"]
```

## 功能特性

- **一键分段录音**：点击麦克风（桌面端支持空格键快捷开始/停止）即可说话，带实时音量波形与计时。
- **长时间头脑风暴录音（支持 1 小时以上）**：使用 Web Audio 16kHz PCM 实时采集，每 90 秒零间隙自动切段编码 WAV 并后台串行调用 Whisper 转写；每段转写结果实时写回本地草稿（防崩溃丢失），停止后自动将完整文本交由 DeepSeek 按主题归纳整理。
- **继续录音追加（续录）**：第一次整理完成后可点击「继续说话（追加补充）」，保留原有内容并将新语音转写自动追加到原文，随后重新整理为完整笔记（不新增重复记录）。
- **多 Whisper 兼容预设**：支持 OpenRouter Whisper（`openai/whisper-large-v3`）、OpenAI Whisper、Groq（极速且性价比高）、硅基流动 SenseVoice、以及任意兼容 `/audio/transcriptions` 的自定义/本地 Whisper 服务。
- **DeepSeek AI 整理**：自动去除口语冗余、纠正同音错别字、提取标题、一句话摘要、标签、结构化 Markdown 正文与下一步行动。同时兼容 OpenAI / 硅基流动 / Ollama / 自定义接口。
- **可编辑预览**：支持在写入前自由编辑标题、摘要、标签、Markdown（带排版预览）和待办项；也支持直接打字/粘贴文字走同一套 AI 整理流程。
- **飞书文档自动归档**：解析云盘文件夹链接，调用飞书开放平台接口每次在该文件夹下**新建一篇独立文档**，并将结构化 Markdown 转为原生飞书文档 Block（标题、正文、加粗/代码、列表、引用块、勾选框、分割线）。
- **本地历史与容错**：所有灵感先保存在本机，支持搜索、导出 JSON 备份、同步失败重试，即使断网或 API 失败也不会丢失灵感。
- **演示模式（Mock）**：未配置任何 API Key 时也能一键体验完整交互流程。
- **跨平台**：同一份前端代码支持浏览器 / PWA、Electron Windows 桌面端、Capacitor Android，以及未来的 macOS。

---

## 快速开始（Windows / Web）

### 1. 环境要求

- Node.js >= 18（推荐 Node 22）
- pnpm（或 npm）
- Git

### 2. 获取代码并启动开发环境

```bash
git clone https://github.com/bloodsuckerking/voiceidea.git
cd voiceidea
pnpm install
pnpm dev
```

打开浏览器访问 <http://localhost:5173>。

> 想先不填 Key 体验完整流程？点击页面右上角的 **「演示模式」**，录音/输入文字后会使用模拟数据完成整理和写入流程。

### 3. 运行测试与构建

```bash
pnpm typecheck   # TypeScript 类型检查
pnpm test        # 运行单元测试（Vitest）
pnpm build       # 生产构建，输出到 dist/
pnpm preview     # 本地预览生产构建
```

---

## 配置 Whisper、DeepSeek 与飞书

有两种配置方式（推荐使用 App 内设置）：

1. **应用内「设置」界面**（推荐）：点击右上角 **设置** 填入并保存，数据仅保存在当前设备本地。
2. **环境变量文件**：复制 `.env.example` 为 `.env.local` 并填入，重启开发服务生效。

> ⚠️ **安全提醒**：`.env.local` 已被 `.gitignore` 忽略。请勿将 API Key、App Secret 或 `user_access_token` 提交到开源仓库或发到公开群聊中。
>
> 📌 **飞书鉴权三种模式**：
> - **本机 lark-cli 模式（仅 Windows/macOS 桌面端）**：直接复用本机已登录的 `lark-cli`（`--as user`）写入文件夹，无需 App Secret 或文件夹共享；必须在 Electron 桌面端使用。
> - **自建应用模式（推荐用于浏览器 / 安卓 / 通用发行）**：App ID + App Secret（`tenant_access_token`）+ 共享文件夹给应用。
> - **User Access Token 模式**：临时个人调试，约 2 小时过期。

### 1) 语音转文字（Whisper）

在「设置 → 语音转文字 (Whisper)」中选择服务商后，**模型名称会变为该服务商的官方模型下拉列表**，同时也支持选择「自定义模型（手动输入）」：

| 服务商 | Base URL | 可选模型示例 | 说明 |
|---|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/whisper-large-v3`、`openai/whisper-large-v3-turbo`、`openai/gpt-transcribe`、`openai/gpt-4o-transcribe`、`qwen/qwen-audio-3.1-asr-flash` 等 37 个官方转写模型 | OpenRouter 聚合接口（Whisper / GPT Transcribe / Qwen / Deepgram / ElevenLabs 等） |
| OpenAI | `https://api.openai.com/v1` | `whisper-1`、`gpt-4o-transcribe`、`gpt-4o-mini-transcribe`、`gpt-transcribe` | 官方语音转写模型 |
| Groq（推荐性价比） | `https://api.groq.com/openai/v1` | `whisper-large-v3-turbo`、`whisper-large-v3`、`distil-whisper-large-v3-en` | 极快且便宜 |
| 硅基流动 | `https://api.siliconflow.cn/v1` | `FunAudioLLM/SenseVoiceSmall`、`TeleAI/TeleASR-V3.2-Ultra`、`TeleAI/TeleASR-Diarize-V3.0`、`Qwen/Qwen3-ASR-1.7B` | 国内直连，中文极速 |
| 自定义 / 本地 Whisper | `http://127.0.0.1:8000/v1` | `whisper-1`、`whisper-large-v3`、`Systran/faster-whisper-large-v3`、`large-v3` 等 | 本地服务免 API Key，也支持手动输入任意模型 ID |

- 识别语言默认填 `zh`（中文）；若需要中英混合自动检测，可留空。
- 填完后点击 **「测试连接」** 验证。

### 2) AI 整理（DeepSeek）

在「设置 → AI 整理 (DeepSeek)」中填写，模型同样支持官方下拉选择与自定义输入：

- **Base URL**：`https://api.deepseek.com`
- **DeepSeek 模型**：`deepseek-flash`（DeepSeek-V4.1-Flash，默认）或 `deepseek-v4-pro`（DeepSeek-V4-Pro）
- **其他服务商模型**：OpenAI（`gpt-6.3-astra`、`gpt-5.4-mini`、`gpt-4o-mini` 等）、硅基流动（`deepseek-ai/DeepSeek-V4.1-Flash`、`zai-org/GLM-5.3`、`moonshotai/Kimi-K2.6`、`Qwen/Qwen3.6-35B-A3B` 等）、Ollama 本地模型（`qwen2.5:7b`、`qwen3:8b`、`deepseek-r1:8b` 等）
- **深度思考**：默认开启 `reasoning_effort: high` 与 `thinking: { type: "enabled" }`（若接口不支持会自动降级重试）
- **API Key**：前往 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 申请后填入

填完后点击 **「测试连接」**。

### 3) 飞书云盘私有文件夹与自建应用

为了让 App 在你指定的飞书云盘私有文件夹中自动新建文档，请按以下 4 步配置（只需一次）：

1. **创建企业自建应用**
   打开 [飞书开放平台](https://open.feishu.cn/app) → 创建企业自建应用 → 在「凭证与基础信息」复制 `App ID` 和 `App Secret`。
2. **开通权限并发布版本**
   进入「权限管理」，开通以下两个权限：
   - `docx:document`（创建及编辑新版文档）
   - `drive:drive`（查看、编辑云空间文件/文件夹）
   然后到「版本管理与发布」创建版本并发布（否则新权限不会生效）。
3. **把目标文件夹共享给自建应用**
   打开飞书云盘里的私有目标文件夹 → 点击「分享」→ 添加刚才创建的应用（或其机器人）→ 授予 **「可编辑」** 权限。
4. **复制文件夹链接填入设置**
   复制该文件夹链接（形如 `https://xxx.feishu.cn/drive/folder/fldcnXXXXXXXXXXXXXXXX`），粘贴到「设置 → 飞书文档」，然后点击 **「测试凭证与文件夹权限」**。

> 应用会自动从文件夹链接中提取 `folder_token` 和你的飞书域名，并调用：
> - `POST /open-apis/auth/v3/tenant_access_token/internal` 获取应用凭证
> - `POST /open-apis/docx/v1/documents` 在目标文件夹新建文档
> - `POST /open-apis/docx/v1/documents/:id/blocks/:id/children` 写入结构化正文块
>
> 🔁 **关于飞书接口跨域（CORS）**：飞书开放平台接口默认不返回浏览器跨域头。本项目已内置三种透明代理：
> - **Electron 桌面端**：自动通过主进程 IPC 转发飞书请求，无跨域问题；
> - **本地浏览器（`pnpm dev` / `pnpm preview`）**：自动通过 Vite 的 `/__feishu/*` 代理转发到 `https://open.feishu.cn/open-apis/*`；
> - **公网静态 PWA 部署**：请在托管平台（Cloudflare Workers / Vercel / Nginx）配置同源重写 `/__feishu/*` → `https://open.feishu.cn/open-apis/*`，或使用桌面端。

#### 常见飞书报错排查

- **`99991672` / `99991679`（权限不足）**：确认已开通 `docx:document` 与 `drive:drive`，并在「版本管理与发布」发布了新版本。
- **`1770032` / `1061004`（无文件夹权限）**：确认已在目标文件夹的「分享」里把自建应用加为可编辑协作者。
- **`1770002` / `1254040`（找不到文件夹）**：确认粘贴的是云盘**文件夹链接**（`/drive/folder/...`），而不是普通文档链接。

---

## 跨平台打包与运行

### Windows 桌面端（Electron）

**方式一：一键双击启动（推荐）**

直接双击项目根目录下的 `start-windows.bat`，会自动打开 VoiceIdea Windows 桌面窗口（首次若缺依赖或构建产物会自动安装/构建）。

**方式二：命令行启动**

```powershell
cd voiceidea

# 加载已构建的 dist/ 运行桌面端（推荐日常使用）
pnpm desktop:start

# 开发模式（自动启动 Vite + 打开 Electron 窗口，支持热更新）
pnpm desktop:dev
```

> 也可右键 `start-windows.bat` → 「发送到 → 桌面快捷方式」，以后直接从桌面双击打开。
>
> **pnpm 10 提示**：pnpm 默认会忽略 `electron` 和 `esbuild` 的安装脚本。如果运行 Electron 时报错找不到 Electron 可执行文件，请先运行：
>
> ```bash
> # 国内网络建议同时设置 Electron 镜像
> ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ pnpm approve-builds
> ```
>
> 勾选 `electron` 和 `esbuild` 后再运行；或者执行：
>
> ```powershell
> # PowerShell (Windows)
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> node node_modules/electron/install.js
> ```

如需打包成 Windows `.exe` 安装包，可引入 `electron-builder`（本仓库已包含 `electron/main.cjs` 入口）：

```bash
pnpm add -D electron-builder
pnpm exec electron-builder --win
```

### 安装为 PWA（Windows / macOS）

- 使用 Chrome / Edge 打开应用（HTTPS 或 `localhost`），点击地址栏右侧「安装应用」即可作为独立桌面 App 运行。
- 也可将 `dist/` 部署到任意静态托管（Cloudflare Pages / Vercel / GitHub Pages / Nginx）。

### Android（Capacitor）

项目已内置完整的 `android/` 原生工程（含麦克风权限声明 `RECORD_AUDIO`、`MODIFY_AUDIO_SETTINGS` 与自定义图标）。

需要本地已安装 **JDK 17** 与 **Android SDK（platform 34 / build-tools 34.0.0）**（可直接安装 Android Studio，或使用 Android Command-line Tools）。

```bash
# 方式一：一键构建 Debug APK
pnpm android:build
# 产物：android/app/build/outputs/apk/debug/app-debug.apk

# 方式二：手动同步并用 Android Studio 打开
pnpm build
pnpm cap:sync
pnpm cap:open:android
```

> **Android 适配说明**：
> - **飞书鉴权**：安卓端请使用「自建应用（App ID / App Secret）」模式（本机 `lark-cli` 仅支持 Windows/macOS 桌面端）；飞书 OpenAPI 请求会自动通过 Capacitor 原生 `CapacitorHttp` 发送，绕过 WebView CORS 限制。
> - **语音录音**：首次点击录音按钮时，Capacitor 会自动向 Android 申请 `RECORD_AUDIO` 麦克风权限；前端使用 Web Audio PCM 采集（每 90 秒自动分段 WAV 转写，长录音不丢内容），无需额外插件。
> - **长录音注意**：安卓端长时间录音请保持 App 在前台且屏幕常亮（系统锁屏或切后台可能暂停 WebView 音频采集）；Windows 桌面端录音期间已自动禁止系统息屏。
> - **密钥提示**：若构建时存在 `.env.local`，其中的 API Key 会被打包进 APK（仅适合个人自用，切勿分发）；若需公开发布开源 APK，请在无 `.env.local` 的环境构建，让用户在 App 设置中自行填入。
> - 发布正式包需自行生成 keystore 并执行 `gradlew assembleRelease`。
> - 国内网络若 `gradlew` 首次下载 Gradle 较慢，可将 `android/gradle/wrapper/gradle-wrapper.properties` 中的 `distributionUrl` 临时改为 `https://mirrors.cloud.tencent.com/gradle/gradle-8.2.1-all.zip`。

### macOS（未来支持）

- 现有 Electron 桌面壳 `electron/main.cjs` 已兼容 macOS，可在 Mac 上运行 `pnpm desktop:start` 或使用 `electron-builder --mac` 打包。
- 也可以直接作为 PWA 安装到 macOS 桌面，或通过 Capacitor 添加 macOS 平台。

---

## 项目结构

```text
voiceidea/
├── android/                  # Capacitor Android 原生工程（含麦克风权限与自定义图标）
├── electron/                 # Electron 桌面端入口、预加载与本机 lark-cli 桥接
│   ├── main.cjs
│   ├── preload.cjs
│   └── larkCli.cjs
├── scripts/
│   ├── start-desktop.mjs     # 一键启动 Vite + Electron 桌面端
│   └── build-android.mjs     # 一键构建 Android Debug APK
├── docs/screenshot.png       # README 界面截图
├── public/                   # PWA manifest 与图标
├── src/
│   ├── components/           # UI 组件（录音、预览、历史、设置、Markdown 预览）
│   ├── lib/
│   │   ├── audio.ts          # Web Audio PCM 长录音采集、90s 分片与 WAV 编码
│   │   ├── format.ts         # Token / URL 解析与格式化工具
│   │   ├── markdownBlocks.ts # Markdown → 飞书 Docx Block 转换器
│   │   └── storage.ts        # 本地设置与灵感记录持久化
│   ├── services/
│   │   ├── stt.ts            # Whisper / OpenAI 兼容语音转文字
│   │   ├── llm.ts            # DeepSeek / OpenAI 兼容 AI 整理（含思考模式）
│   │   ├── feishu.ts         # 飞书开放平台鉴权、建文档、写块与跨域代理
│   │   └── errors.ts         # 统一错误类型与友好错误提示
│   ├── styles/global.css     # 响应式深/浅色主题样式
│   ├── types/index.ts        # 类型定义与预设模板
│   ├── App.tsx
│   └── main.tsx
├── .github/workflows/ci.yml  # GitHub Actions 自动测试与构建
├── start-windows.bat         # Windows 一键启动桌面端脚本
├── capacitor.config.ts       # Capacitor Android 配置
├── .env.example              # 环境变量示例
└── LICENSE                   # MIT 开源协议
```

---

## 贡献与开源

欢迎提交 Issue 与 Pull Request！

1. Fork 本仓库并创建特性分支：`git checkout -b feat/your-feature`
2. 提交前请确保通过：`pnpm typecheck && pnpm test && pnpm build`
3. 请勿在代码、测试或截图中包含任何真实的 API Key、App Secret 或私有飞书文档链接
4. 提交 Pull Request 并描述改动内容

## 开源协议

本项目采用 [MIT License](./LICENSE) 开源。
