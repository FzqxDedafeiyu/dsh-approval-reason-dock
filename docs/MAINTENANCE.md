# 交付与维护手册（dsh-approval-reason-dock）

> 版本：0.4.11 · 归档日期：2026-12-29 · 维护者：主人 / DSH 智能体
> 这份文档记录**做了什么、放在哪、怎么改、怎么发、出问题怎么查**，供以后维护直接查阅。

## 一、项目概览

| 项 | 内容 |
|---|---|
| 名称 | `dsh-approval-reason-dock` |
| 定位 | DeepSeek Harness Web 客户端的**新增层**插件：审批卡出现时提供可选的「说明」——拒绝时是理由、允许时是附言；说明先作为 steering 用户消息进入当前对话，再把审批答成 `rejected` / `allowed-once`；允许前还有一次面板内二次确认；0.3.0 起允许说明送达后给出可配置时长的「已送达」提醒（默认开、3 秒），并新增本机审批日志（默认关）与更新检查（默认关）；0.4.0 起再加「完整审批日志」——右侧栏停靠页 + 只读宿主 GET 路由，读本机会话日志（默认关，设置页共七项设置） |
| 边界 | **不替换**内置审批卡、**不改**审批协议/审计事件、不动 `app.asar`；插件只负责送说明、**不改变授权范围**；渲染失败时静默隐藏，内置卡照常工作（fail-soft）；拒绝带理由始终可用、不受设置开关影响 |
| 技术栈 | 纯 JavaScript（无构建链）· `shell.overlay` + `settings.section` + `sidebar.right.pane.tab` 槽 · React · `--dsw-*` 主题 token · zh/en locale · localStorage · 0.4.0 起宿主半（只读 GET 路由）+ `node:zlib` zstd · localStorage（七字段设置 + 本机审批日志） |
| 兼容 | `engines.dsh: >=0.2.2-rc.1 <0.5.0`（0.4.10 起；0.4.8 起为 `<0.4.0`，此前为 `<0.3.0`）；**版本匹配**：DSH `0.4.0-rc.2` ↔ 插件 `0.4.11`（已验证：审批契约、插槽 `shell.overlay` / `settings.section` / `sidebar.right.pane.tab`、侧栏/日志接口、WebServer 默认 `required` 准入、`session.v4.jsonl.zstd` 与日志 DOM 锚点均未变；当前会话绑定优先公开的 `uiSession.adapter.current`，旧版回退 `uiSession.current`），DSH `0.4.0-rc.1` ↔ 插件 `0.4.10`（已验证：插槽、`sidebarRight` / `sidebarRightTabs` / `uiSession` / `uiWorkspace` / `remote.session`、`SessionPromptRequest` 与 `answer(outcome)` 均未变，日志宿主路由仍靠 WebServer 准入），DSH `0.3.0-rc.1` ↔ 插件 `0.4.9`（已验证），DSH `0.2.1-rc.2` ↔ 插件 `0.1.0`（已验证稳定），DSH `0.2.2-rc.1` ↔ 插件 `0.1.1` / `0.1.2`（已验证），DSH `0.2.2` 线 ↔ 插件 `0.2.0`（允许并说明 + 允许二次确认）/ `0.3.0`（+ 送达提醒、本机审批日志、更新检查）/ `0.4.0`（+ 右侧栏完整审批日志，只读宿主半）；`dsh.client.inject` 在 0.4.0 增加 `-ui-workspace` / `-ui-sidebar-right` |

### 为什么要做

Harness 审批结果只有封闭枚举（`allowed-once / rejected / cancelled / unavailable`），拒绝时没有理由通道；模型只能收到「the user rejected tool X」。允许时同样没地方带交代（「只改 docs/ 下的文件」「先 --dry-run 试一遍」），而放行本身会立即执行、更需要一次确认。本插件在 UI 层补一个说明输入：用 `remote.session.prompt` 把说明以 `mode: "steer"` 送进当前轮（不可用时降级 `queue`），说明送达后才回答审批（`rejected` / `allowed-once`）；允许前先进入面板内二次确认（风险说明 + 部分同意提示），说明投递失败则阻塞本次决定。设置页里允许侧的两个开关（默认开启）可分别关闭「允许时带话」与「允许二次确认」，拒绝带理由不受影响；送达提醒、本机审批日志与更新检查见下段。

0.3.0 在不改变这条投递/作答路径的前提下补三件事：① 允许说明送达且审批作答后显示「已送达」提示（默认开，1–10 秒可配，最多 2 条内存队列；`queue` 降级用 warn 色 + `⚠️ ` 前缀，文案带「steer 降级」）；② 本机审批日志（默认关，记录插件可见的审批，localStorage 环形存储，可查看/过滤/导出/清空，内置卡决定记为「结果未知」）；③ 更新检查（默认关，只查 npm registry 的版本号并提示更新命令，不自动安装）。

## 二、产物与链接

| 产物 | 位置 |
|---|---|
| GitHub 仓库 | https://github.com/FzqxDedafeiyu/dsh-approval-reason-dock （公开，MIT） |
| npm 包 | https://www.npmjs.com/package/dsh-approval-reason-dock （当前已发布 `0.4.11`，dist-tag `latest`） |
| GitHub Release | https://github.com/FzqxDedafeiyu/dsh-approval-reason-dock/releases/tag/v0.4.11 |
| 仓库工作副本 | `<repo working copy>` |
| 本机已安装插件 | `$DSH_HOME/plugins/<plugin-dir>`（profile 通过 bundle 机制引用） |
| 本机旧版备份 | `<plugin-dir>.bak-<timestamp>`（旧 DOM 实现） |
| 分析与原型产物 | `<analysis dir>`（app.asar 解析脚本、原型、截图等） |
| 预览图 | 仓库 `docs/preview.png`（英文，默认/npm 用）+ `docs/preview-zh.png`（中文），源文件 `preview.html` / `preview-zh.html`；0.4.0 样张展示「七项设置 + 时长输入」「送达提醒（steer + queue 降级）」「右侧栏完整审批日志（会话树 / 搜索 / 导出）」「更新状态行」，底部标注快捷键（Enter 换行、Ctrl+Y 允许、Ctrl+Enter 拒绝）；PNG 需用真实 Chrome headless 重渲后替换（沙箱内 Chrome 起不来，渲染要一次性 `danger-full-access`） |

## 三、仓库结构

```
package.json            # 官方 bundle 清单：dsh.bundle.patch / dsh.client / engines / exports / files
cordis.patch.yml        # 插入 Loader 行：id=approval-reason-dock, name=dsh-approval-reason-dock
index.js                # 宿主半：export function apply() {}（空实现，只为能被 Loader 挂载）
client.js               # 浏览器半：window.__ModuleLoader__.load({id, factory}) 单文件 bundle
locale/en.json          # 插件页展示元数据 meta.title / meta.description（英文）
locale/zh.json          # 同上（中文）
icon.svg                # 原创图标（<256 KiB，包内路径）
README.md / README.zh.md# 双语说明（含 badges、预览、安装、兼容性）
CHANGELOG.md            # Keep a Changelog 格式
LICENSE                 # MIT
docs/preview.html/.png        # 英文 README 预览图（默认，npm 页用）
docs/preview-zh.html/.png     # 中文 README 预览图
test/harness.mjs        # 沙箱测试（manifest/打包/逻辑/SSR 渲染/槽注册）
.github/workflows/ci.yml       # Node 20/22/24 跑 npm ci + npm test + npm pack --dry-run
.github/workflows/release.yml  # tag 触发；有 NPM_TOKEN 时 npm publish，否则跳过并说明
```

## 四、技术实现要点

### 客户端（client.js）

| 点 | 说明 |
|---|---|
| 注册 | `ctx.slots.inject("shell.overlay", () => ctx.slots.register({ name:"shell.overlay", id:"approval-reason-dock", order:20, locale:NS, inject:()=>({ remote: ctx.remote, uiSession: ctx.uiSession }) }, ApprovalReasonDock))` |
| 当前会话 | `ctx.uiSession.current` 是 binding source：`getSnapshot().key` 即主视图正在显示的会话 id。0.2.1 与 0.2.2 的 `publishMain`/`watchMainRetention` 逐字节一致，切换会话可靠更新（已真机验证） |
| 状态 | 窄订阅：`useSessionStatus((map) => map.get(currentSessionId))`，再用 `approvalFromStatus()` 取 `kind==="approval" && answerable!==false` 的交互；其他会话的状态变化不会重渲染面板 |
| 会话名 | `useSessions((s) => sessionTitleOf(s, approval.sessionId))`，显式标题避免多会话认错 |
| 作答 | `answerApproval(target, remote, prefix, reason, outcome)`：`reason !== ""` 时先 `await deliverReason(...)`，失败直接返回 `{answered:false, delivery}`、**不 answer**（阻塞策略）；成功才 `await target.pending.answer(outcome)`（与内置卡同一对象）。`rejectApproval` = outcome `rejected` 包装（旧 harness 断言继续可用），`allowApproval` = outcome `allowed-once` 包装；**顺序硬要求：prompt 先于 answer**；提交成功后仅允许侧（`allowNotice` 开启且确有送达）入送达通知队列，拒绝侧不入队、代码与行为同 0.2.0 |
| 投递通道 | 拒绝与允许共用 `deliverReason`：`remote.session.prompt({requestId, sessionId, content:[{type:"text", text: prefix+reason}], mode:"steer", clientTimeZone})`；当前轮不再接受 steering 时自动降级 `mode:"queue"`；两种都失败才视为 `failed`（阻塞） |
| 说明前缀 | `deliverReason(remote, sessionId, prefix, reason)` 已 parameterize：允许用 `allowPrefix`（zh `（审批同意说明）` / en `(approval allow note) `），拒绝用 `reasonPrefix`（zh `（审批拒绝理由）` / en `(approval rejection reason) `，英文尾随空格保留）；`MAX_REASON_CHARS = 500`，`normalizeReason` 空白折叠 + trim + 截断 |
| 视图状态机 | 0.2.0 起 `view: "input" \| "confirm-allow"` + `submittingRef`（同步防重）：点允许只 `setView("confirm-allow")`（**不发 prompt、不 answer、不清草稿**）；确认视图含 `confirmTitle` / `confirmBody` / `partialAgreementHint`（warn 色）/ 非空草稿时 `confirmNote` 预览 / `confirmAllow`（warn 底深字）+ `cancel`（ghost）；取消回 input 且保留草稿，重复点击只提交一次；0.3.0 另增内存队列 `delivered: [{id, mode}]` 与 `deliveredTimer`（见「送达提醒队列」行），浮层改为单个 fixed 列（审批卡 → 结果提示 → 送达通知） |
| 按钮文案 | 随草稿切换：空输入 `allowPlain` / `rejectPlain`（原生、不发消息）；非空 `allowWithNote` / `rejectWithNote`；旧键 `send` / `plain` 已删除 |
| 失败阻塞 | 说明投递 `mode === "failed"` → 不 answer、回 input 视图、保留草稿、`notice = deliveryFailed(error)`；审批已被别处处理（answered false 且无 failed delivery）→ `notice=null` 并清草稿 |
| 键盘 | input 视图（0.4.0 起）：`Enter`（无修饰键）= 换行——**不会**作答；`Ctrl+Enter` = 拒绝并说明；`Ctrl+Y` = 允许（开启二次确认时先开确认视图）；`event.repeat` 与 IME 组词（`isComposing` / `keyCode 229`）一律忽略。confirm 视图：`Enter` = 确认允许、`Esc` = 取消并回 input（光标回末尾）；全局 `keydown` 在 view 变化时清理监听，存在性守卫 |
| 说明到达时机（真机） | 说明消息先于审批结果写入事件流（`prompt` seq < `answer` seq），但模型侧在**本步骤工具结果之后**才读到（steering 语义）：说明不阻止本次已批准调用，用于约束后续步骤 |
| 草稿 | `draftsByKey: Map<approvalKey, text>`：多会话/多审批切换保留各自文本；作答成功后清草稿 + `rememberDraft("")`；浮层是否继续显示由送达提醒决定（开启时通知队列保留到计时结束，关闭时立即收起） |
| 文案 | `ctx.locale.register("approval-reason-dock", { zh, en })` + 槽 `locale: NS` 提供的 `t` 席位 |
| 样式 | 全部 inline style + `var(--dsw-* , fallback)` 主题 token；0.3.0 起由单个 fixed 容器 `noticeLayer`（`right:24px; top:112px; width:344px`，纵向 flex，`pointerEvents:none`）承载：审批卡/结果提示/送达通知依次堆叠，子项 `pointerEvents:auto`；卡片本身 `width:100%`、折叠 pill 右对齐；不写 `document.body`、不依赖 primitives |
| 生命周期 | 全部注册在 `ctx.effect` 内并返回清理；React 组件内状态随卸载清理 |
| 测试钩子 | `exports.__internals` 暴露纯逻辑与各 store（供 harness 使用）。0.1/0.2 既有：normalizeReason / errorText / deliverReason / firstApproval / approvalFromStatus / rejectApproval / answerApproval / allowApproval / sessionTitleOf / recallDraft / rememberDraft / SETTINGS_KEY / DEFAULT_SETTINGS / getSettings / updateSettings / subscribe / readStoredSettings / syncSettingsFromStorage / handleStorageEvent / SettingsSection / settingsNavLabel / ApprovalReasonDock / zh / en。0.3.0 新增：normalizeNoticeMs / NOTICE_MAX / NOTICE_WARN_ICON / pushNotice / noticeTextKey / deliveredNoticeBlock；LOG_KEY / LOG_SCHEMA_VERSION / LOG_MAX_TOTAL / LOG_MAX_PER_SESSION / LOG_MAX_TEXT / readStoredLog / getLogEntries / subscribeLog / recordLogAsked / recordLogDecided / recordLogSessionTitle / clearLog / handleLogStorageEvent / filterLogEntries / formatLogExport / formatLogTime；PLUGIN_VERSION / UPDATE_REGISTRY_URL / UPDATE_COMMAND / UPDATE_AUTO_INTERVAL_MS / parseSemver / compareSemver / semverGt / checkForUpdate / runUpdateCheck / getCachedUpdate；truncateText |
| 设置区注册 | `ctx.slots.inject("settings.section", () => ctx.slots.register({ name:"settings.section", id: NS, order: 60, label: () => <本地化 settingsNav>, locale: NS, inject: () => ({}) }, SettingsSection))`；`label` 用 `ctx.locale.bind(NS)`（bind 不存在时回落 key 名） |
| 设置存储 | localStorage key 不变 `dsh-approval-reason-dock:settings`；0.4.0 起值含七个字段：`{"allowNote":true,"confirmAllow":true,"allowNotice":true,"allowNoticeMs":3000,"approvalLog":false,"updateCheck":false,"hostLog":false}`（0.2.0 两项与送达提醒默认开，日志、更新检查与完整审批日志默认关）。`allowNoticeMs` 存 ms，读取/写入都过 `normalizeNoticeMs(value)`：非 number / 非有限数 → 3000；否则 `Math.round(ms/1000)` 后夹取 [1,10] 再乘 1000（如 `20000→10000`、`500→1000`、`2500→3000`、`"3000"→3000`）。旧 0.2.0 存储缺字段逐字段回落默认、已有选择保留；非法 JSON / 非对象 → 全默认，额外字段忽略。模块内 store：`getSettings()` / `updateSettings(patch)` / `subscribe(listener)`，更新即写 localStorage 并通知订阅者；写入失败（隐私模式等）只影响持久化、内存值仍生效。`storage` 事件按七字段比较同步其它窗口 |
| 设置 UI | `SettingsSection`：标题 settingsTitle + 说明 settingsIntro；七项控件——0.2.0 两个开关、完整审批日志开关（hostLog，默认关）、送达提醒开关 + 时长数字输入（`type=number`，1–10，`disabled` 随提醒开关联动）、审批日志开关、更新检查开关；每项含 label、desc、原生 checkbox + 风险块（RiskOn / RiskOff 两行同时展示）；`approvalLog` 开启时渲染日志查看器（计数、四个过滤按钮、最新在前最多 50 条、导出/清空、logHint），`updateCheck` 开启时渲染「立即检查」+ 状态行（关闭时显示 updateDisabledHint）；底部 settingsDefaultNote；checkbox 用 `accentColor: var(--dsw-alias-state-warn-primary, #e0a45e)`，aria-label 用 `settingsToggleAria`；宽度自适应设置页 |
| 行为矩阵 | 设 `allowNote` / `confirmAllow`（默认 true/true）：允许按钮文案 `allowNote && 草稿非空` → `allowWithNote`，否则 `allowPlain`；点允许时 `confirmAllow === true` → 进确认视图（确认后 `submit("allowed-once", allowNote && 草稿非空)`），`false` → 直接 `submit`（无确认视图）；确认视图里的说明预览仅当 `allowNote && 草稿非空`，`allowNote === false` 时显示 `allowNoteDisabledHint`（warn 色）；拒绝按钮/拒绝流程/空输入原生行为完全不受开关影响；`view === "confirm-allow"` 时若 `confirmAllow` 被关闭，effect 自动回 `input`；浮层订阅 settings store，设置变更后下一次渲染生效 |
| 送达提醒队列 | 触发条件：`allowNotice === true`、本次是允许（`allowed-once`）、确实投递了说明（`delivery.mode` 为 `steer` 或 `queue`）且 `answer` 成功；无说明允许、拒绝、投递失败都不入队。内存 state `delivered: [{id, mode}]`（组件卸载不持久化）；每次入队 `pushNotice` 取 `slice(-2)`（最多 2 条，超出丢最旧），并清除旧 timer 后 `setTimeout(clear, allowNoticeMs)` 从本次入队时刻重新计时。不清空队列的时机：新审批卡出现、会话切换、审批 key 变化、重渲染；只有三种清空：定时器到期、`allowNotice` 关闭、组件卸载（清理用不显示）。`allowNoticeMs` 变化且队列非空时按新时长从当前时刻重新计时。渲染在浮层列（审批卡/结果提示之后）下方，steer 用 ok 色 `--dsw-alias-state-success-primary`，queue 用 warn 色 `--dsw-alias-state-warn-label` + 文本前缀 `⚠️ `，`role="status"` |
| 审批日志 | 存储 key `dsh-approval-reason-dock:log:v1`，值 `{"schema":1,"entries":[...]}`；条目 schema v1：`v` / `id`（日志条目 id = 审批 key + 挂载实例后缀；DSH 重启后审批 key 从 1 重数，靠后缀避免跨重启合并）/ `sessionId` / `sessionTitle?` / `toolName` / `reason?` / `note?` / `noteMode?` / `askedAt` / `decidedAt?` / `latencyMs?` / `outcome`（`allowed-once` / `rejected` / `unknown`）/ `via`（`panel` / `unknown`）/ `source: "client-overlay"` / `fidelity: "partial"`。上限总量 **200**、每会话 **100**，FIFO 丢最旧；主键 `id` 重复写入合并而非新增；文本字段（reason/note）截断 **500**、sessionTitle 200。写入时机（`approvalLog` 开启时）：首次看到可作答审批 → `recordLogAsked`（outcome 先 unknown）；插件成功作答（允许/拒绝）→ `recordLogDecided(outcome, via:"panel", note, noteMode, decidedAt, latencyMs)`；同一会话内审批消失但插件未作答（内置卡/外部处理）→ `recordLogDecided(unknown, via:"unknown")`，已 decided 的条目**不覆盖**（唯一例外：`unknown`+`via:unknown` 的条目可被后到的 `panel` 决策升级，用于消除「宿主在 `await answer()` 内同步推送审批状态」导致的竞态；插件作答期间 lost 检测会跳过正在作答的审批 key）；会话切换导致的「当前没有审批」与组件卸载都不记（保留未决）；拿到 sessionTitle 时补写空字段。设置页查看器最多显示 50 条，时间用 `formatLogTime` 本地 `YYYY-MM-DD HH:MM`；导出 `formatLogExport` → `{"schema":1,"exportedAt":ms,"entries":[...]}`（Blob 下载，失败显示 logExportFailed）；`clearLog` 只清本机。**只写本机 localStorage、不上传**，不含工具参数全文 |
| 更新检查 | `PLUGIN_VERSION = "0.4.0"`（harness 断言与 package.json 一致）；`UPDATE_REGISTRY_URL = "https://registry.npmjs.org/dsh-approval-reason-dock/latest"`；`UPDATE_COMMAND = "dsh plugin --profile web add dsh-approval-reason-dock@latest"`；自动检查最短间隔 `UPDATE_AUTO_INTERVAL_MS = 3600000`（模块内存缓存，F5 重置可接受）。`checkForUpdate(currentVersion, {fetchImpl, url})`：fetchImpl 缺省 `globalThis.fetch`（不可用 → failed）；GET registry（`cache:"no-store"`，有 `AbortSignal.timeout` 时 5s 超时）；非 ok / 非 JSON / 无 `version` → `failed`；`semverGt(latest, current)` → `available`（带 command），否则 `latest`。`parseSemver` 支持 `X.Y.Z` 与 `X.Y.Z-pre`，不可解析返回 undefined；pre 规则：有 pre < 无 pre，数字段 < 字母段、逐段比较、前缀短者小。设置页：开关开启时打开设置页，若缓存超过 1 小时自动检查一次（**失败静默**）；「立即检查」总是重新查询，失败显示 updateFailed。**不自动安装、不写文件、不重启**；日志不记更新 |

### 宿主半（index.js，0.4.0 起）

GET 路由只读，按需解码本机会话日志；不监听、不后台扫描。0.4.3 起多一条**需浏览器鉴权的 `POST /update`**：只在用户于设置页点「立即更新」时执行一次「下载 → 校验 → 备份 → 覆盖」，失败自动从备份回滚。

| 路由 | 作用 |
|---|---|
| `/dsh-approval-reason-dock/sessions?limit&only=approvals\|all` | 会话列表；默认只列有审批的会话（跳过 `mnemon-*`，解码计数按 mtime 缓存） |
| `/log?sessionId&limit&offset` | 审批条目（分页），含 callId/turn/cause/operation/result |
| `/tree?sessionId&turnLimit` | 会话树（轮次/用户消息/最终回复/审批节点） |
| `/detail?sessionId&approvalId` | 单条完整原因、命令与结果全文 |
| `/stat?sessionId` | 轮询用文件戳（mtime/size），不变则不重解 |
| `POST /update`（body `{version}`） | 自更新：只接受 registry 的 `latest` 且必须比已装版本新；下载 npm tarball → 校验 manifest 与必需文件 → 整目录备份到 `<plugin>.bak-update-<时间戳>` → 覆盖文件；任一步抛错则用备份恢复 |

安全约定：每个请求先调 `connection.requestRejection(req)`（复用 DSH 浏览器鉴权，无 cookie → 401/403）；`sessionId` 白名单 + 长度上限；字段截断 500 字；`cache-control: no-store`；单页 ≤500 条；进程内缓存按 mtime+size 失效、最多 8 个会话；格式非 v4 / zstd 缺失 / 坏帧 → 返回 `unsupported` 让面板降级。

### 依赖的 DSH 内部接口（升级风险点）

- `shell.overlay` 槽（由 `@deepseek-ai/dsh-client-ui-layout` 提供，`kind:"list"` / `scope:"root"`）
- `uiSession` 的 `sessionStatus`（`useSessionStatus` 槽 props）与 `uiSession.current`（binding source）
- `PendingApproval.answer()`（审批交互对象的公开方法）
- `remote.session.prompt`（客户端 Remote 方法；0.4.0 起关联服务键写作 `remote:session`，插件用 `ctx.get` 先查新名再回退旧名）
- `ctx.locale.register` / 槽 `locale` 席位

**客户端 inject 两条硬规则**（0.1.1 踩坑后确认）：

1. `package.json` 的 `dsh.client.inject` 是**客户端包名**（激活顺序），只放 `@deepseek-ai/dsh-client-*`；不要放 `dsh-api-*`（宿主 API 包）。
2. 客户端模块的 `exports.inject` 是**服务名**：`uiSession`、`uiWorkspace`、`sidebarRight`、`sidebarRightTabs` 等直接依赖必须声明；缺声明会在槽 inject 回调里抛 `cannot get property ... without inject`，面板静默不出现。`remote.session.prompt` 不走静态注入：0.4.0 把关联服务键改为 `remote:session`（旧点号写法仅由 Cordis 临时归一化兼容），`apply()` 通过 `ctx.get` 先查 `remote:session`、再回退 `remote.session`，并交给浮层一个按需读取的 facade，新旧 DSH 都能激活且不依赖将被移除的别名。

**两条独立故障链（别混为一谈）**：

- **A. boot fatal**：`dsh.client.inject` 混入 `dsh-api-*` 宿主 API 包 → 客户端激活图异常 → DSH 0.2.2 web boot 被判 fatal（`N entries did not activate`，窗口「无法使用」）。2026-11-09 早间的多次崩溃即此。
- **B. 面板不渲染**：`exports.inject` 缺服务名（如 `uiSession`、`uiWorkspace`）→ 槽 inject 回调抛错 → 只有该 slot entry 死亡，窗口正常但浮层永不出现。2026-11-09 22:47 的 probe 调试即此。

**`immediately: true` 为什么保留**：已在 DSH 0.2.2 真机验证；前置客户端包已显式列在 `dsh.client.inject`，且 `apply()` 对 `slots` 缺失做了守卫，激活顺序不会把 UI 卡死。

**`engines.dsh` 下限为什么是 0.2.2**：0.1.1 依赖客户端 `uiSession` 服务注入，该服务在 0.2.1 的 client runner 中**未验证存在**；因此 0.2.1 用户应显式安装 `dsh-approval-reason-dock@0.1.0`。

**升级冒烟**：DSH 升级后触发一次真实审批，确认浮层出现、说明能送达（允许/拒绝都测）、允许二次确认可取消、允许成功后送达提示出现并按设置时长消失、内置卡仍可正常允许/拒绝；若内部接口变更，面板应静默不出现而不是报错。

## 五、本地开发与测试

```powershell
# 工作副本
cd <repo working copy>

# 安装测试依赖（react / react-dom / react-test-renderer 仅测试用）
npm install

# 跑沙箱测试（不接触运行中的 DSH）
npm test                 # = node test/harness.mjs，当前 690/690

# 校验发布文件清单
npm run pack:check       # = npm pack --dry-run
```

- 0.2.0 起组件交互测试渲染用 `react-test-renderer@^18.3.1`（devDependency）；安装时如遇 `EPERM`，把 npm 缓存指到工作区临时目录：`cmd /c npm.cmd install --save-dev react-test-renderer@^18.3.1 --cache <workspace-temp>\npm-cache --no-audit --no-fund`。
- 0.3.0 的 460 项检查在 0.2.0 的 309 项基础上增加约 148 项：六字段默认值与旧存储迁移、ms 夹取、送达通知队列（上限 2 / 文案键 / 渲染 / 真实 timer 自动消失 / 新卡与切会话不丢 / 失败不入队）、审批日志（默认关 / asked→decided 合并 / unknown 不覆盖 + panel 决策可升级竞态 unknown / lost 检测跳过作答中的 key / 200 与 100 上限 / 导出 / 过滤 / 清空 / 损坏存储）、更新检查（semver 含 pre / stub fetch 的 available、latest、failed、http 错误 / `PLUGIN_VERSION` 与 package.json 一致）、设置区六行控件与联动。
- 0.4.7 的 **674** 项检查（0.4.6 为 671，0.4.5 为 652，0.4.4 为 635，0.4.3 为 628）（0.4.2 为 619）（0.4.0 为 605；0.4.1 补 9 项：重复投递只 prompt 一次、裸接受值不回落 queue、同一决定连答两次只投递一次、确定性 requestId 形状；0.4.2 补 5 项：审批实例键、缺 key 审批、两笔同文本各自投递）在 0.3.0 的 460 项基础上继续增加：七字段设置与 `hostLog` 迁移、输入修复（组词回车不误答、跨会话草稿、Enter 换行 / Ctrl+Y 允许 / Ctrl+Enter 拒绝、确认视图 Enter/Esc、`repeat` 忽略、取消后焦点与光标回到末尾）、审批留言按时间排序与会话气泡、切回会话恢复定位（`recentJumps` 30 分钟）、右侧栏停靠页与会话清单（只列有审批、标题来自首帧）、以及 108 项宿主半检查（zstd fixture、分页、坏帧、非 v4 降级、路径穿越、鉴权、mtime 缓存与自更新）。
- 0.4.10 在 0.4.9 的 676 项基础上新增 8 项（→ **684**，宿主 110）：`remote:session` 优先解析、旧 `remote.session` 回退、`ctx.get` 缺失安全、facade 动态读取/投递、注入列表不含关联点号键。
- 0.4.11 在 0.4.10 的 684 项基础上新增 6 项（→ **690**，宿主 110）：当前会话绑定优先 `uiSession.adapter.current`、旧版回退 `uiSession.current`、缺失/异常适配器安全，以及浮层通过 `adapter.current` 渲染。

- 本机 `git` 是 **MinGit 便携版**：`%LOCALAPPDATA%\Microsoft\WinGet\Packages\Git.MinGit\cmd\git.exe`（未永久加入已运行进程的 PATH，命令里可临时前置）。
- 本机 npm：`npm.cmd`（PowerShell 直接 `npm` 可能被执行策略拦 `npm.ps1`，用 `npm.cmd` 或 `cmd /c`）。
- **改 `client.js` 后必须重启 DSH**：宿主会缓存已发布的 bundle body，刷新页面不够。
- 测试环境里 pwsh 在 `workspace-write` 权限下会报 `ACL temp root must be outside the workspace`；发布/推送命令需用一次性 `danger-full-access` 审批执行。

## 六、发布流程

### 6.1 npm（当前 2FA 政策下的正确姿势：staged publishing）

npm 账号（`<npm-user>`）开了 2FA，**直接 `npm publish` 会被 403 拦**（需要 bypass-2FA token，该能力正在被废弃）。官方推荐流程：

```powershell
cd <repo working copy>
npm.cmd stage publish --access public        # 暂存，2FA 延后
npm.cmd stage list                            # 拿 stage id；等状态从 validating → staged
npm.cmd stage approve <stage-id>              # 触发网页 2FA（安全密钥）；或 --otp=<6位码>
```

- 本机 `.npmrc` 里应配置一个 **stage-only granular token**（`//registry.npmjs.org/:_authToken=...`，权限 `Read and write (stage only)`）。
- `stage approve` 若在非交互 shell 里报 `EOTP` 并打印 `https://www.npmjs.com/auth/cli/***`：需要保持 CLI 存活并在浏览器完成认证；本机曾用「伪造 TTY」（`--require fake-tty.cjs` 设 `process.stdin.isTTY=true`）让 npm 走 web-2FA 轮询，把真实 URL 交给主人在浏览器用安全密钥确认。
- 之后 `npm.cmd view dsh-approval-reason-dock version` 应返回当前发布版本（0.3.0），`dist-tags` 的 `latest` 指向新版本。

### 6.2 GitHub / Release

```powershell
$git = '%LOCALAPPDATA%\Microsoft\WinGet\Packages\Git.MinGit\cmd\git.exe'
& $git -C <repo working copy> status
& $git -C <repo working copy> add -A
& $git -C <repo working copy> commit -m "feat: ..."
& $git -C <repo working copy> push origin main
& $git -C <repo working copy> tag -f v0.3.0 <sha>
& $git -C <repo working copy> push -f origin refs/tags/v0.3.0
```

- Release 用 GitHub API 维护（`github_api` 工具）：`POST /releases`（草稿）→ 校验后 `PATCH /releases/{id}` `{draft:false}` 发布；改 tag 后若 Release 变回 draft，重新 PATCH 一次即可。
- 仓库直连 `git push` 曾因网络中断失败；可用 GitHub Contents/Git Data API 兜底提交。
- `release.yml` 在 tag push 时自动发布 npm（前提：仓库 secret 配了 `NPM_TOKEN`）。当前未配置，所以 tag 触发的 Release workflow 会跳过 npm 并打印说明。

### 6.3 发布后检查清单

- [ ] `npm view <包> version` = 新版本；`dist-tags.latest` 正确
- [ ] `npm stage list` 无残留
- [ ] GitHub Release 非草稿、tag 指向最新提交
- [ ] CI 绿
- [ ] 本机真机冒烟（审批浮层 → 说明送达 → 允许二次确认/取消 → 允许/拒绝仍正常 → 投递失败阻塞 → 允许成功后出现送达提示并按设置时长消失 → 关闭提醒后立即收起）
- [ ] 审批日志默认关；开启后可查看/过滤/导出/清空；内置卡决定记为「结果未知」
- [ ] 更新检查默认关；开启后手动检查可用；自动检查失败静默；只提示命令、不自动安装
- [ ] 预览图两张为 0.4.0 新状态（送达提醒 + 七项设置 + 日志区 + 更新状态）且已重新渲染
- [ ] 预览图源文件单文件、无外网依赖，尺寸适合 1200×800 左右的整页截图
- [ ] CHANGELOG 已写

## 七、本机安装 / 升级 / 回退

### 安装位置与引用关系

- 插件源码：`$DSH_HOME/plugins/<plugin-dir>`
- profile 依赖：`$DSH_HOME/profiles/<profile>\package.json`
  - `dependencies` 里 `"dsh-approval-reason-dock": "link:<DSH_HOME>/plugins/<plugin-dir>"`
  - `dsh.profile.bundles` 末尾包含 `"dsh-approval-reason-dock"`
- node_modules：`$DSH_HOME/profiles/<profile>\node_modules\dsh-approval-reason-dock` → 指向插件目录（symlink）
- Loader 行：由插件自带 `cordis.patch.yml` 插入；**不要**再在 `profiles/desktop/cordis.patch.yml` 里手工插同一行（会重复 id）

### 升级本机已装版本

1. 改完仓库文件、跑完 `npm test`；
2. 把运行时文件复制到 `$DSH_HOME/plugins/<plugin-dir>`（index.js / client.js / cordis.patch.yml / package.json / locale / icon）；
3. 重启 DSH；
4. 触发一次审批冒烟。

### 回退

- 删掉 `profiles/desktop/package.json` 里 `dsh.profile.bundles` 的 `dsh-approval-reason-dock`（以及依赖/symlink）→ 重启 DSH，即完全恢复内置审批卡；
- 或整体恢复旧版目录备份 `dsh-approval-reason-dock.bak-20261108-224113`；
- 改配置前先备份 profile/插件目录，出问题从备份恢复；本机有独立的快照/回滚工具（不随仓库发布）。

## 八、排障手册

| 症状 | 可能原因 | 处理 |
|---|---|---|
| 审批时右上角没有浮层 | 插件未加载 / 槽注册失败 / DSH 未重启 / `shell.overlay` 变更 | 先开 DevTools Console（Ctrl+Shift+I）看红色报错；`plugin_manager list_plugins` 查宿主行是否 `fiberPhase:active`；再重启 DSH |
| Console: `cannot get property "X" without inject` / `slot entry crashed in 'shell.overlay'` | `exports.inject` 少了服务名（如 `uiSession`、`uiWorkspace`） | 补进 `exports.inject`；改了结构性代码后**完整重启 DSH** |
| 浮层看得见但点不动/输不进（僵死） | HMR 残留旧模块：新旧两个 overlay entry 并存，旧 entry 崩溃留下僵死 DOM | 完整重启 DSH（不要只刷新页面） |
| 多会话切换后草稿被清空 | 0.1.1 之前草稿是单一状态 | 0.1.1 起按审批 key 保存（`draftsByKey`），切会话不再互相清空 |
| 窄窗口浮层遮住右上角按钮 | 面板位置过高 | 0.1.1 起 `top:112px`、宽 344px；仍不适配可再调 `surface`/`pillStyle` |
| 浮层出现但点「拒绝并说明」后理由没送达 | 远端会话命名空间不可用（0.4 叫 `remote:session`，旧版是 `remote.session`）/ `prompt` 参数错误 / turn 已结束 | 0.4.10 起用 `ctx.get` 自动解析两个名字，不需在 `exports.inject` 里声明；失败时会自动降级 queue。检查 DSH 是否完整加载了 remote session 服务并看 `console.error("[approval-reason-dock] ...")` |
| 浮层完全不出现且 Console 无报错 | 当前会话绑定来源不可用（0.4.11 起优先公开的 `uiSession.adapter.current`，旧版回退 `uiSession.current`） | 确认装载的是 0.4.11+；完整重启 DSH；DevTools 检查 `uiSession.adapter.current` / `uiSession.current` 是否存在，并查看 `[approval-reason-dock]` 日志 |
| 点「允许」后确认视图出不来 / 「确认允许」点了没反应（确认视图卡住） | HMR 残留旧模块（0.1.x 旧 bundle 与 0.2.0 混跑）或组件视图状态异常 | 完整重启 DSH（不要只刷新）；DevTools Console 看 `slot entry crashed`；确认本机插件已更新到 0.3.0（`client.js` 含 `confirm-allow` 视图状态机与送达通知队列） |
| 点了「允许并说明 / 确认允许」后审批一直挂着，面板报「说明发送失败」 | 说明投递失败（steer 与 queue 都失败）→ 0.2.0 起的阻塞策略：**不回答审批**、保留面板与草稿 | 看错误提示码与 `console.error("[approval-reason-dock] ...")`；确认远端会话服务可用（0.4.10 起用 `ctx.get` 解析，不靠 `exports.inject`）；重试发送，或清空说明后点「允许一次」（空输入不投递消息、走原生放行） |
| 设置里找不到「审批说明浮层」一节 / 设置开关不生效 | 插件未加载、未完整重启、`settings.section` 槽注册失败或旧 bundle 缓存；勾选后浮层未按预期变化 | 确认插件已启用并**完整重启** DSH（刷新页面不够）；DevTools 看 `slot entry crashed in 'settings.section'`；勾选原生 checkbox 后确认浮层按钮文案/确认视图立即跟随；仍不生效则清掉 localStorage 后刷新 |
| 允许成功后没看到「已送达」提示 | 送达提醒开关关闭 / 本次没有说明（空草稿或「允许时带话」关闭）/ 投递失败（走错误行、不入队）/ 提示时长很短已自动关闭 | 设置页确认「允许说明送达提醒」与时长（1–10 秒）；确认本次确实带说明且送达（steer 或 queue）；投递失败时面板会显示错误行；提示只放内存，刷新后消失属预期 |
| 送达提示一直不消失 / 刷新后消失 | 计时器未生效或旧 bundle 缓存；刷新丢失是设计（只放内存） | 确认 `allowNoticeMs` 为 1–10 秒且设置生效；完整重启 DSH（刷新页面不够）；刷新后消失不是 bug，审批日志（若开启）不受影响 |
| 审批日志为空 / 看不到日志区 | `approvalLog` 默认关闭；开启后才会记录；插件看不到内置卡作答（只记「结果未知」）；清空过本机日志 | 设置页打开「审批日志」；重新触发一次审批；查看 localStorage key `dsh-approval-reason-dock:log:v1`；内置卡/外部处理只记未知，属预期 |
| 更新检查失败 / 看不到更新状态 | `updateCheck` 关闭（显示已关闭提示）；网络或 npm registry 不可达；自动检查失败静默（只有手动「立即检查」显示错误） | 设置页开启后点「立即检查」；DevTools Network 看 registry 请求；失败不影响审批功能；只提示命令、不会自动安装 |
| 设置页只有两个开关，没有送达提醒/日志/更新检查 | 加载的是旧 bundle（0.2.0）或被缓存 | 完整重启 DSH；确认已安装的 `client.js` 含 `allowNotice` / `approvalLog` / `updateCheck` 常量与六项设置 UI |
| 想把设置恢复默认（0.2.0 两项与送达提醒开启；日志、更新检查关闭） | 设置持久化在 localStorage | DevTools → Application → Local Storage 删除 key `dsh-approval-reason-dock:settings` 后刷新页面；默认值见设置页底部说明 |
| npm publish 403「Two-factor authentication…required」 | 用了普通 token 直接发布 | 改走 `npm stage publish` + `stage approve`（见 §6.1） |
| `npm stage approve` 报 EOTP 且 URL 显示 `***` | 非交互 shell | 用 `--require fake-tty.cjs` 伪装 TTY 让 npm 走 web-2FA；或保持 CLI 存活，把 auth URL 给主人浏览器确认 |
| `npm stage publish` E401 token invalid | token 被删/过期 | 重新生成 stage-only token 并 `npm config set` |
| PowerShell 执行 `npm` 报 `npm.ps1 禁止运行脚本` | 执行策略 | 用 `npm.cmd` 或在 CMD 里跑 |
| `git push` 连不上 github.com | 本机网络/代理 | 重试；或走 GitHub API 提交 |
| pwsh 报 `ACL temp root must be outside the workspace` | 会话处于 `workspace-write` | 用一次性 `sandbox_permissions: danger-full-access` 执行命令，或让主人切完全访问 |
| 改了 client.js 但页面没变 | 宿主缓存 bundle | 重启 DSH（刷新页面不够） |

## 九、账号与密钥

- npm 账号：`<npm-user>`（发布者）
- 本机用户级 `.npmrc` 保存 **stage-only granular token**；不要提交、不要外发
- 曾有一个发布 token 在聊天中出现过（已失效）；如仍有残留，去 npm → Access Tokens 检查
- GitHub：`gh` CLI 已登录 `FzqxDedafeiyu`（token scopes：repo/workflow/gist）；仓库 secret `NPM_TOKEN` **尚未配置**
- 建议后续：给仓库配 `NPM_TOKEN`（stage 或 publish 权限）以启用 Actions 自动发版；长期可迁 npm Trusted Publishing

## 十、变更记录

| 日期 | 版本/事件 | 说明 |
|---|---|---|
| 2026-11-08 | 原型 | 手写 DOM 浮层（dock）验证流程，harness 39/39 |
| 2026-11-08 | 0.0.1 本地 | 安装到 profile（手工 patch 行），真机验证通过 |
| 2026-11-08 | 迁移 | 改为官方 bundle 机制（dsh.profile.bundles），修复 `remote.session` 注入 bug |
| 2026-11-08 | 仓库化 | 重写为 `shell.overlay` + React + 主题 token + zh/en locale；harness 81/81 |
| 2026-11-09 | 0.1.0 | GitHub 仓库 + CI + Release；npm 发布（staged publish + 网页 2FA approve） |
| 2026-11-09 | 0.1.1 | 会话跟随（`uiSession.current`）、会话名、右上角位置、折叠/立即收起、按审批保存草稿、客户端激活修复（inject 服务名）、窄订阅；harness 104/104，DSH 0.2.2 真机多会话验证通过 |
| 2026-11-10 | 0.1.2 | docs/市场素材同步版（无运行时代码变更）：tag 与 main 对齐、收录徽章、0.2.1 显式回退安装命令、中英文预览图与 screenshots.json 进入 tag；probe/scripts 移出发布分支 |
| 2026-11-12 | 0.2.0 | 允许并说明（outcome `allowed-once`，前缀 `（审批同意说明）`，prompt 先于 answer）、允许前二次确认视图（风险说明 / 部分同意提示 / 取消 / Esc / Enter 不直接放行 / 防重复）、按钮文案随草稿切换、说明投递失败阻塞本次决定、说明上限 500、设置页控制面板（`settings.section` 两个开关、localStorage 持久化、行为矩阵，默认都开启；控制面板真机验证通过：设置节与两行风险提示可见、关闭二次确认直接放行、关闭带话不发说明、恢复开启后确认视图正常、刷新后设置保留）；harness 309/309；DSH 0.2.2 真机六轮验证通过（允许并说明+取消/Esc/切会话、原生拒绝、拒绝并说明、原生允许、折叠+双会话同时挂审批、失败路径临时故障构建），会话事件日志核对 `asked→说明→decided→tool/result` 顺序与 outcome 均正确；README / CHANGELOG / locale / MAINTENANCE / ALLOW-WITH-NOTE / 预览图同步 |
| 2026-11-17 | 0.3.0 | 允许说明送达提醒（`allowNotice` 默认开、`allowNoticeMs` 默认 3000ms 并夹取 1–10 秒、最多 2 条内存队列、最后一条重新计时、新卡/切会话不丢、queue 降级 warn 色 + ⚠️、只影响允许侧）、文案修正（steer 提示「下一步模型可见」、输入提示不再写「立即进入当前对话」）、审批日志基础版（`approvalLog` 默认关、key `dsh-approval-reason-dock:log:v1` schema v1、总量 200 / 每会话 100 上限、查看/过滤/导出/清空、内置卡决定记「结果未知」、只本机不上传）、更新检查（`updateCheck` 默认关、只查 npm registry 的包名与版本号、semver 比较、只提示更新命令不安装、缓存 1 小时、失败静默）、设置六字段与 0.2.0 旧存储迁移；harness 460/460；`engines.dsh` / `exports.inject` / `dsh.client.inject` / `index.js` 不变；README / CHANGELOG / MAINTENANCE / ALLOW-WITH-NOTE / locale / 预览图源文件同步；**真机验证通过（2026-11-17，DSH 0.2.2）**，含两个真机修复（日志竞态 `e27ab30`、跨重启日志 id `92892f1`） |
| 2026-11-26 | 0.4.0 | 右侧栏「审批日志」停靠页（`sidebarRightTabs` 类型 + `openTabIn`，失败退回独立窗口）；只读宿主半（`/sessions` `/log` `/tree` `/detail` `/stat`，复用 `connection.requestRejection` 鉴权、不写盘不扫描、字段截断 500、按 mtime 缓存 8 个会话）；会话树/清单/搜索/详情/定位（callId 优先、仅限已加载窗口、失败明说）/复制搜索片段/导出 HTML+JSON（HTML 跟随系统深浅色并可切换）；设置页「本机审批日志」每行可点开详情弹窗（元数据 + 前后各一轮的会话预览，并按 callId 在侧栏日志中定位）；会话树补轮次中段的助手发言；会话列表只列有审批的会话（跳过 `mnemon-*`）；键盘规则改为 Enter 换行、Ctrl+Y 允许、Ctrl+Enter 拒绝、确认框 Enter/Esc、组词与按住按键忽略、取消后焦点回说明框并置于末尾；修复组词回车误拒绝与跨会话草稿被清；harness 605/605（含宿主 58 项，Node 20 跳过）；`engines.dsh` 不变 |
| 2026-12-03 | 0.4.1 | 修复审批附言重复注入：投递按（本次客户端 nonce + 会话 + 审批 key + 结果 + 附言）派生确定性 requestId（命中宿主 requestId 去重）、已投递附言本地缓存、已作答审批对象 WeakSet 忽略重复提交；仅显式 ok:false/抛错才回落 queue（裸接受值不再误判为失败）；新增 9 项回归检查（605 → 614）；真机复验：单次/暴力触发（连按 Enter + 双击确认）均只注入 1 条、新轮次无幽灵副本 |
| 2026-12-03 | 0.4.2 | 修复 0.4.1 投递缓存的键碰撞（外部审查 P2）：投递身份加入「审批实例 id」（由宿主 pending 对象 WeakMap 分配），两笔 key 相同/缺 key 的审批不再共用一条投递记录；新增 5 项检查（614 → 619）；npm 仍未发布，0.4.1 仅存在于 GitHub |
| 2026-12-03 | 0.4.3 | 自动检测 + 一键自更新：开关开启时客户端加载即查一次、之后每 6 小时查 npm，浮层出「有新版本」提示；设置页「立即更新」调 POST /update，宿主下载 registry latest 的 tarball、校验 manifest/必需文件、整目录备份后覆盖，失败自动回滚；新增 9 项宿主检查（619 → 628）；宿主半不再纯只读（README/维护手册已同步） |
| 2026-12-03 | 0.4.4 | 自更新回滚与并发修复（外部审查 P2×2）：失败时按快照删除新版本新增的文件/空目录再恢复备份，并用树对比确认回滚结果（接口返回 rolledBack，UI 只在真回滚时显示「原文件已恢复」）；更新请求串行化，下载后与写盘前重读已装版本，避免慢请求覆盖新装版本；新增 7 项检查（628 → 635） |
| 2026-12-28 | 0.4.10 | DSH 0.4.0-rc.1 兼容性验证与迁移：对照升级指南 v0.3.0-rc.1 → v0.4.0-alpha.3；engines.dsh 放宽到 >=0.2.2-rc.1 <0.5.0；客户端不再静态注入 remote.session，改为 ctx.get 先 remote:session 再 remote.session 回退并给浮层 facade；日志功能（宿主路由、侧栏停靠页、日志 DOM 锚点、真实 session.v4 解码 152 条审批 / 73 轮）无其他兼容问题；真机 0.4.10 重启后：拒绝并说明先送达再 rejected、探针命令未执行；两会话同时挂审批各自带理由拒绝、无串扰；harness 676 → 684（宿主 110） |
| 2026-12-29 | 0.4.11 | DSH 0.4.0-rc.2 兼容性验证与加固：运行时与 app.asar 均为 0.4.0-rc.2；升级指南 v0.4.0-rc.2 仅 POSIX 0644 权限变更、Release notes 另有分叉按钮修复，均不触及本插件；核对审批/插槽/侧栏/宿主准入/日志 v4/DOM 锚点均未变，5 份真实 0.4.0-rc.2 日志解码 0 坏帧/0 解析错（最大 164 审批 / 78 轮）；当前会话绑定优先 `uiSession.adapter.current`、旧版回退 `uiSession.current`；同步 package-lock 的 `engines.dsh` 与版本；harness 684 → 690（宿主 110）；真机 0.4.11 完全重启后：新进程启动晚于插件写入，拒绝说明探针 marker 未生成，日志 seq 675 asked → 676 `agent/inbox/spliced`（含拒绝理由）→ 677 rejected → 678 tool/result（可见 `user/message` 投影在 seq 682），`noteDelivery=pre-decision` |
| 2026-12-12 | 0.4.9 | DSH 0.3.0 兼容性验证：按升级指南 v0.2.3-alpha.1 → v0.3.0-alpha.1 逐条比对，本插件用到的插槽（shell.overlay / settings.section / sidebar.right.pane.tab）、服务（sidebarRight / sidebarRightTabs / uiSession / uiWorkspace / remote.session）、SessionPromptRequest 与 nswer(outcome) 均未变，data-conversation-scroll 仍在；ngines.dsh 由 >=0.2.2-rc.1 <0.3.0 放宽为 <0.4.0；真机（0.3.0-rc.1）宿主行 iberPhase: active、鉴权路由 401、审批带附言只投递一次；harness 674/674 不变 |
| 2026-12-03 | 0.4.5 | 自更新下载共用 30 秒截止时间；回滚容错扫描后恢复备份，并核对目录树与核心文件内容；更新失败提示区分写入前失败、已回滚和回滚不完整；harness 652/652（宿主 89 项） |
| 2026-12-05 | 0.4.6 | 限制日志和更新下载的资源消耗，校验 npm 包完整性与更新请求来源，收窄审批定位的展开控件，发布流程补齐 provenance 权限；harness 671/671（宿主 105 项） |
| 2026-12-05 | 0.4.7 | 会话日志查找和列表跳过被 Windows junction 重定向的路径，补充工作区链接测试；harness 674/674（宿主 108 项） |

## 十一、参考

- DSH 官方插件开发规范（内置 skill）：`cordis-plugin-development`（bundle 清单、展示元数据、客户端模块格式、`shell.overlay` 用法、UI 实践）
- DSH 包清单类型：`@deepseek-ai/dsh-package-manifest`
- 客户端模块系统：`@deepseek-ai/dsh-client-modules`
- 插件市场索引格式：`@deepseek-ai/dsh-plugin-market-index`（若要上架发现页，需 format 1 索引）
