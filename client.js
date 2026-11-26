window.__ModuleLoader__.load({
	id: "dsh-approval-reason-dock",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;

		const React = require("react");
		const h = React.createElement;

		const NS = "approval-reason-dock";
		const MAX_REASON_CHARS = 500;
		// 0.3.0: shown by the update checker; the harness keeps it in sync with
		// package.json.
		const PLUGIN_VERSION = "0.4.0";
		// Settings are persisted per browser. 0.2.0 shipped two allow-side
		// switches; 0.3.0 adds allow-side delivered notices (on, 3 s) plus an
		// approval log and update checks (both off).
		const SETTINGS_KEY = "dsh-approval-reason-dock:settings";
		const DEFAULT_SETTINGS = {
			allowNote: true,
			confirmAllow: true,
			allowNotice: true,
			allowNoticeMs: 3000,
			approvalLog: false,
			updateCheck: false,
			hostLog: false,
		};
		// Delivered-notice queue: at most two in memory, closing together.
		const NOTICE_MAX = 2;
		const NOTICE_WARN_ICON = "⚠️";
		// Approval log: local-only ring buffer in localStorage (schema v1).
		const LOG_KEY = "dsh-approval-reason-dock:log:v1";
		const LOG_SCHEMA_VERSION = 1;
		const LOG_MAX_TOTAL = 200;
		const LOG_MAX_PER_SESSION = 100;
		const LOG_MAX_TEXT = 500;
		const LOG_DISPLAY_LIMIT = 50;
		// Update check: registry metadata only; never installs anything.
		const UPDATE_REGISTRY_URL = "https://registry.npmjs.org/dsh-approval-reason-dock/latest";
		const UPDATE_COMMAND = "dsh plugin --profile web add dsh-approval-reason-dock@latest";
		const UPDATE_AUTO_INTERVAL_MS = 3600000;

		/* ------------------------------------------------------------ copy */

		const zh = {
			title: "审批待处理",
			hint: "留一句说明（可选）。Enter 换行，Ctrl+Y 允许、Ctrl+Enter 拒绝；确认框里 Enter 确认、Esc 取消。点允许后先送达当前对话，再提交审批。",
			placeholder: "例如：只改 docs/ 下的文件；先 --dry-run 试一遍。",
			allowPlain: "允许一次",
			allowWithNote: "允许并说明",
			rejectPlain: "拒绝",
			rejectWithNote: "拒绝并说明",
			allowPrefix: "（审批同意说明）",
			reasonPrefix: "（审批拒绝理由）",
			confirmTitle: "确认允许这次执行？",
			confirmBody: "允许后会立即执行该工具调用。本插件只负责把补充说明送给模型，不会改变本次授权范围。",
			partialAgreementHint: "部分同意或附条件放行，请点「拒绝并说明」。",
			confirmNote: "将附上说明：{text}",
			confirmAllow: "确认允许",
			cancel: "取消",
			sending: "正在把说明送进当前对话…",
			deliveryFailed: "审批未提交：说明发送失败：{error}（可重试或清空后重试）",
			close: "关闭",
			collapse: "折叠",
			expand: "展开",
			pendingBadge: "待审核",
			deliveredSteer: "已送达；当前步骤结束后插入对话，下一步模型可见。",
			deliveredQueue: "已排队（steer 降级）：下一轮模型可见。",
			settled: "审批已被其他方式处理。",
			handled: "已拒绝（未附说明）。",
			handledTitle: "审批已处理",
			tool: "工具：{tool}",
			session: "会话：{title}",
			ariaInput: "审批说明（可选）",
			ariaPanel: "审批说明浮层",
			ariaConfirmPanel: "允许二次确认",
			// 0.2.0 settings section
			settingsNav: "审批说明浮层",
			settingsTitle: "审批说明浮层",
			settingsIntro: "控制允许带话、允许二次确认、送达提醒、审批日志与更新检查。拒绝带理由始终可用，不受这些开关影响。",
			allowNoteLabel: "允许时带话",
			allowNoteDesc: "允许审批时可以附一句说明，作为 steering 用户消息送进当前对话。",
			allowNoteRiskOn: "开启时：说明会写入会话日志并进入模型上下文；说明送不到时本次不回答审批（可重试）。",
			allowNoteRiskOff: "关闭时：允许不能附带条件，模型只看到原生放行；需要条件时请改用「拒绝并说明」。",
			confirmAllowLabel: "允许二次确认",
			confirmAllowDesc: "点允许后先在面板内二次确认，再执行工具调用。",
			confirmAllowRiskOn: "开启时：每次允许多一步操作，高频审批会略慢。",
			confirmAllowRiskOff: "关闭时：点允许会立即执行工具调用，误触/手滑没有第二道保护。",
			settingsDefaultNote: "0.2.0 两项与送达提醒默认开启；审批日志与更新检查默认关闭。设置保存在本机浏览器。",
			allowNoteDisabledHint: "「允许时带话」已在设置中关闭：本次允许不会附说明。",
			settingsToggleAria: "{name} 开关",
			// 0.3.0 delivered notices (allow side)
			allowNoticeLabel: "允许说明送达提醒",
			allowNoticeDesc: "允许并说明送达后，在浮层短暂显示「已送达」提示；只影响提示，不影响投递。",
			allowNoticeRiskOn: "开启时：送达后显示提示，按下方时长自动关闭；提示只放内存，刷新后消失。",
			allowNoticeRiskOff: "关闭时：审批处理完浮层立即消失，恢复 0.2.0 行为。",
			allowNoticeMsLabel: "提示显示时长（秒）",
			allowNoticeMsDesc: "1–10 秒的整数；越界自动夹取；以最后一条送达为准重新计时。",
			// 0.3.0 approval log (local only, default off)
			approvalLogLabel: "审批日志",
			approvalLogDesc: "记录本插件可见的审批（时间/会话/工具/说明/结果），保存在本机浏览器，可查看与导出。",
			approvalLogRiskOn: "开启时：审批信息（含说明文本，可能含路径/命令细节）写入本机 localStorage，不上传；导出文件由你保管。",
			approvalLogRiskOff: "关闭时：不记录任何审批日志（默认）。",
			logSectionTitle: "审批日志",
			logEmpty: "暂无记录",
			logCount: "共 {count} 条记录",
			logFilterAll: "全部",
			logFilterAllowed: "已允许",
			logFilterRejected: "已拒绝",
			logFilterUnknown: "未知",
			logExport: "导出 JSON",
			logClear: "清空本机日志",
			logHint: "最多保留 200 条（每会话 100 条），超出丢弃最旧；导出只包含本机记录。",
			logViaPanel: "插件面板",
			logViaUnknown: "内置卡/外部",
			logOutcomeAllowed: "已允许",
			logOutcomeRejected: "已拒绝",
			logOutcomeUnknown: "结果未知",
			logOutcomePending: "待定",
			logNotePrefix: "说明：{text}",
			logReasonPrefix: "原因：{text}",
			logSession: "会话：{title}",
			logExportFailed: "导出失败：当前环境不支持文件下载。",
			// 0.4.0 complete approval log (host half, read-only)
			hostLogLabel: "完整审批日志（只读宿主会话）",
			hostLogDesc: "按需读取本机会话日志，补全内置卡的决定、工具调用与执行结果；带会话树、搜索和 HTML 导出。",
			hostLogRiskOn: "开启时：打开设置页会按会话读取本机 DSH 的会话日志（只读、不写盘、不上传）；路由复用 DSH 浏览器鉴权。",
			hostLogRiskOff: "关闭时：只看本插件自己记录的部分日志（默认）。",
			hostLogBadgeFull: "完整 · 宿主",
			hostLogBadgePartial: "部分 · 本机",
			hostLogRefresh: "刷新",
			hostLogSession: "会话",
			hostLogViewTree: "会话树",
			hostLogViewList: "审批清单",
			hostLogSearch: "搜索用户消息、审批原因、说明、命令、结果…",
			hostLogMatches: "{count} 条匹配",
			hostLogEmpty: "这个会话还没有审批记录。",
			hostLogLoading: "正在读取会话日志…",
			hostLogFailed: "读取失败：{error}",
			hostLogUnsupported: "这个会话的日志格式暂不支持（{reason}）。",
			hostLogDisabledHint: "开启「完整审批日志」后可按会话查看。",
			hostLogExportHtml: "导出 HTML",
			hostLogExportJson: "导出 JSON",
			hostLogCopySession: "复制会话 id",
			hostLogCopied: "已复制",
			hostLogCopyFailed: "复制失败，请手动选择文本。",
			hostLogOpenSession: "在会话中打开",
			hostLogCopySnippet: "复制搜索片段",
			hostLogSnippetHint: "已复制搜索片段；在会话里按 Ctrl+F 粘贴可定位（仅已加载的历史）。",
			hostLogDetail: "详情",
			hostLogHideDetail: "收起",
			hostLogReason: "原因",
			hostLogNote: "说明",
			hostLogCommand: "命令",
			hostLogResult: "结果",
			hostLogTurn: "第 {turn} 轮",
			hostLogTurnAuto: "自动续跑",
			hostLogFinalReply: "最终回复",
			hostLogUser: "用户",
			hostLogTotal: "共 {approvals} 条审批 · {turns} 轮 · 工具 {tools} 次",
			hostLogTruncated: "仅显示最近 {count} 条",
			hostLogLocate: "在面板中定位",
			hostLogLocated: "已在会话树中定位（第 {turn} 轮）",
			hostLogPollHint: "面板打开时每 5 秒自动刷新。",
			hostLogNoSession: "还没有可用的会话",
			hostLogPartialNote: "本机记录没有轮次与上下文，切换到「完整」后可按会话树定位。",
			hostLogExportTitle: "审批日志",
			hostLogWindowTitle: "审批日志",
			hostLogClose: "关闭",
			hostLogOpenWindow: "在右侧栏打开",
			hostLogWindowHint: "在右侧栏打开审批日志（会话树、清单、搜索、导出），跟随当前会话；侧栏不可用时退回独立窗口。",
			hostLogFilterNote: "带说明",
			hostLogApprovalsCount: "{count} 条审批",
			hostLogSwitching: "正在切到该会话…",
			hostLogLocateFailed: "已切到该会话，但没能自动滚动到第 {turn} 轮（可能还没加载）。",
			hostLogFallback: "已切到该会话；会话内定位为尽力而为，命令与结果已在侧栏展开。",
			hostLogExportHint: "单文件 HTML，可离线打开；含会话内容，导出即离开本机。",
			logExportHtmlFailed: "导出失败：当前环境不支持文件下载。",
			// 0.3.0 update check (registry metadata only)
			updateCheckLabel: "检查新版本",
			updateCheckDesc: "手动检查 npm 上的新版本并提示更新命令；不会自动安装。",
			updateCheckRiskOn: "开启时：打开设置页会向 npm registry 查询本包最新版本号（只发送包名）。",
			updateCheckRiskOff: "关闭时：完全不联网检查（默认）。",
			updateCheckButton: "立即检查",
			updateChecking: "正在检查…",
			updateUpToDate: "已是最新版本（{version}）。",
			updateAvailable: "有新版本 {latest}（当前 {current}）。更新命令：{command}",
			updateFailed: "检查失败：{error}",
			updateDisabledHint: "「检查新版本」已关闭：不会联网检查。",
		};

		const en = {
			title: "Approval pending",
			hint: "Add a note (optional). Enter inserts a newline; Ctrl+Y allows, Ctrl+Enter rejects; in the confirmation Enter confirms and Esc cancels. An allow note is delivered to the running turn before the approval is answered.",
			placeholder: "e.g. Only change files under docs/; run --dry-run first.",
			allowPlain: "Allow once",
			allowWithNote: "Allow with note",
			rejectPlain: "Reject",
			rejectWithNote: "Reject with note",
			allowPrefix: "(approval allow note) ",
			reasonPrefix: "(approval rejection reason) ",
			confirmTitle: "Allow this run?",
			confirmBody: "Allowing runs this tool call immediately. The plugin only delivers your note to the model; it does not change the authorization scope.",
			partialAgreementHint: "For partial or conditional approval, use \"Reject with note\".",
			confirmNote: "Note to send: {text}",
			confirmAllow: "Confirm allow",
			cancel: "Cancel",
			sending: "Sending the note into the running turn…",
			deliveryFailed: "Approval not submitted: sending the note failed: {error} (retry or clear the note)",
			close: "Close",
			collapse: "Collapse",
			expand: "Expand",
			pendingBadge: "Pending review",
			deliveredSteer: "Delivered; it is inserted after the current step and is visible to the model next step.",
			deliveredQueue: "Queued (steer downgraded); visible to the model next round.",
			settled: "The approval was already handled elsewhere.",
			handled: "Rejected (no note).",
			handledTitle: "Approval handled",
			tool: "Tool: {tool}",
			session: "Session: {title}",
			ariaInput: "Approval note (optional)",
			ariaPanel: "Approval note panel",
			ariaConfirmPanel: "Allow confirmation",
			// 0.2.0 settings section
			settingsNav: "Approval Note Dock",
			settingsTitle: "Approval Note Dock",
			settingsIntro: "Controls allow-with-note, allow confirmation, delivered notices, the approval log and update checks. Reject with a note always works and is not affected by these switches.",
			allowNoteLabel: "Allow with note",
			allowNoteDesc: "Attach a note when allowing; it enters the running turn as a steering user message.",
			allowNoteRiskOn: "On: the note becomes a normal user message in the session log and model context; if it cannot be delivered, the approval is not answered (retryable).",
			allowNoteRiskOff: "Off: allows carry no conditions — the model only sees a native allow; use \"Reject with note\" instead.",
			confirmAllowLabel: "Allow confirmation",
			confirmAllowDesc: "Clicking allow opens an in-panel confirmation before the tool call runs.",
			confirmAllowRiskOn: "On: one extra step per allow; frequent approvals feel slower.",
			confirmAllowRiskOff: "Off: clicking allow runs the tool call immediately; no second line of defense against misclicks.",
			settingsDefaultNote: "The two 0.2.0 switches and delivered notices default to on; the approval log and update checks default to off. Stored in this browser.",
			allowNoteDisabledHint: "\"Allow with note\" is off in settings: this allow carries no note.",
			settingsToggleAria: "{name} toggle",
			// 0.3.0 delivered notices (allow side)
			allowNoticeLabel: "Delivered-notice feedback",
			allowNoticeDesc: "After an allow-with-note is delivered, briefly show a delivered notice; this affects the notice only, not delivery.",
			allowNoticeRiskOn: "On: shows a delivered notice that auto-closes after the duration below; notices are in memory only and disappear on reload.",
			allowNoticeRiskOff: "Off: the overlay disappears as soon as the approval is handled (0.2.0 behavior).",
			allowNoticeMsLabel: "Notice duration (seconds)",
			allowNoticeMsDesc: "Integer 1–10 seconds; out-of-range values are clamped; the timer restarts with the last delivered notice.",
			// 0.3.0 approval log (local only, default off)
			approvalLogLabel: "Approval log",
			approvalLogDesc: "Records approvals visible to this plugin (time/session/tool/note/outcome) in this browser; view and export as you like.",
			approvalLogRiskOn: "On: approval details (including note text that may contain paths or command details) are stored in this browser's localStorage and never uploaded; exported files are yours to keep.",
			approvalLogRiskOff: "Off: records nothing (default).",
			logSectionTitle: "Approval log",
			logEmpty: "No records yet",
			logCount: "{count} records",
			logFilterAll: "All",
			logFilterAllowed: "Allowed",
			logFilterRejected: "Rejected",
			logFilterUnknown: "Unknown",
			logExport: "Export JSON",
			logClear: "Clear local log",
			logHint: "Keeps up to 200 records (100 per session), dropping the oldest; exports contain local records only.",
			logViaPanel: "Plugin panel",
			logViaUnknown: "Built-in card / external",
			logOutcomeAllowed: "Allowed",
			logOutcomeRejected: "Rejected",
			logOutcomeUnknown: "Unknown outcome",
			logOutcomePending: "Pending",
			logNotePrefix: "Note: {text}",
			logReasonPrefix: "Reason: {text}",
			logSession: "Session: {title}",
			logExportFailed: "Export failed: file download is unavailable in this environment.",
			// 0.4.0 complete approval log (host half, read-only)
			hostLogLabel: "Complete approval log (read-only session records)",
			hostLogDesc: "Reads this machine's session logs on demand to recover built-in decisions, tool calls and results, with a session tree, search and HTML export.",
			hostLogRiskOn: "On: opening this section reads this machine's DSH session logs per session (read-only, never written or uploaded); routes reuse DSH browser authentication.",
			hostLogRiskOff: "Off: only this plugin's own partial records are shown (default).",
			hostLogBadgeFull: "Full · host",
			hostLogBadgePartial: "Partial · local",
			hostLogRefresh: "Refresh",
			hostLogSession: "Session",
			hostLogViewTree: "Session tree",
			hostLogViewList: "Approval list",
			hostLogSearch: "Search user messages, reasons, notes, commands, results…",
			hostLogMatches: "{count} matches",
			hostLogEmpty: "No approvals in this session yet.",
			hostLogLoading: "Reading the session log…",
			hostLogFailed: "Failed to read: {error}",
			hostLogUnsupported: "This session log format is not supported yet ({reason}).",
			hostLogDisabledHint: "Turn on “Complete approval log” to browse sessions.",
			hostLogExportHtml: "Export HTML",
			hostLogExportJson: "Export JSON",
			hostLogCopySession: "Copy session id",
			hostLogCopied: "Copied",
			hostLogCopyFailed: "Copy failed; please select the text manually.",
			hostLogOpenSession: "Open in session",
			hostLogCopySnippet: "Copy search snippet",
			hostLogSnippetHint: "Snippet copied; press Ctrl+F in the session and paste to locate it (loaded history only).",
			hostLogDetail: "Details",
			hostLogHideDetail: "Hide details",
			hostLogReason: "Reason",
			hostLogNote: "Note",
			hostLogCommand: "Command",
			hostLogResult: "Result",
			hostLogTurn: "Turn {turn}",
			hostLogTurnAuto: "Automatic turn",
			hostLogFinalReply: "Final reply",
			hostLogUser: "User",
			hostLogTotal: "{approvals} approvals · {turns} turns · {tools} tool calls",
			hostLogTruncated: "Showing the most recent {count} records",
			hostLogLocate: "Locate in panel",
			hostLogLocated: "Located in the session tree (turn {turn})",
			hostLogPollHint: "Refreshes every 5 seconds while the panel is open.",
			hostLogNoSession: "No session available yet",
			hostLogPartialNote: "Local records carry no turn or context; switch to “Complete” to locate approvals in the tree.",
			hostLogExportTitle: "Approval log",
			hostLogWindowTitle: "Approval log",
			hostLogClose: "Close",
			hostLogOpenWindow: "Open in the sidebar",
			hostLogWindowHint: "Opens the approval log in the right sidebar (session tree, list, search, exports) for the current session; falls back to a window when the sidebar is unavailable.",
			hostLogFilterNote: "With note",
			hostLogApprovalsCount: "{count} approvals",
			hostLogSwitching: "Switching to the session…",
			hostLogLocateFailed: "Switched to the session, but turn {turn} could not be scrolled into view (it may not be loaded).",
			hostLogFallback: "Switched to the session; in-conversation positioning is best effort and the command/result are expanded in the sidebar.",
			hostLogExportHint: "Single-file HTML, opens offline; it contains session content, so exporting moves it off this machine.",
			logExportHtmlFailed: "Export failed: file download is unavailable in this environment.",
			// 0.3.0 update check (registry metadata only)
			updateCheckLabel: "Check for updates",
			updateCheckDesc: "Checks npm for a newer version and shows the update command; never installs automatically.",
			updateCheckRiskOn: "On: opening this settings section queries the npm registry for this package's latest version (package name only).",
			updateCheckRiskOff: "Off: no network check at all (default).",
			updateCheckButton: "Check now",
			updateChecking: "Checking…",
			updateUpToDate: "Up to date ({version}).",
			updateAvailable: "New version {latest} available (current {current}). Update command: {command}",
			updateFailed: "Check failed: {error}",
			updateDisabledHint: "\"Check for updates\" is off: no network check.",
		};

		/* --------------------------------------------------------- helpers */

		/** Collapse whitespace, trim, and cap a user-typed note. */
		function normalizeReason(value) {
			if (typeof value !== "string") return "";
			return value.replace(/\s+/g, " ").trim().slice(0, MAX_REASON_CHARS);
		}

		/** Human-readable one-liner for a Remote failure result. */
		function errorText(result) {
			const error = result === undefined || result === null ? undefined : result.error;
			if (error === undefined || error === null) return "unknown error";
			const code = typeof error.code === "string" ? error.code : "";
			const message = typeof error.message === "string" ? error.message : "";
			if (code !== "" && message !== "") return code + ": " + message;
			if (code !== "") return code;
			if (message !== "") return message;
			return "unknown error";
		}

		function requestId() {
			try {
				return globalThis.crypto.randomUUID();
			} catch {
				return String(Date.now()) + "-" + Math.random().toString(16).slice(2);
			}
		}

		function timeZone() {
			try {
				return Intl.DateTimeFormat().resolvedOptions().timeZone;
			} catch {
				return undefined;
			}
		}

		/** Clamp a stored notice duration to whole seconds in [1, 10], in ms. */
		function normalizeNoticeMs(value) {
			if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_SETTINGS.allowNoticeMs;
			const seconds = Math.min(10, Math.max(1, Math.round(value / 1000)));
			return seconds * 1000;
		}

		/** Append one delivered notice, keeping only the newest NOTICE_MAX. */
		function pushNotice(queue, notice) {
			const list = Array.isArray(queue) ? queue : [];
			return list.concat([notice]).slice(-NOTICE_MAX);
		}

		/** Locale key for a delivered-notice mode. */
		function noticeTextKey(mode) {
			return mode === "queue" ? "deliveredQueue" : "deliveredSteer";
		}

		/** Collapse whitespace, trim and cap free text for local storage. */
		function truncateText(value, max) {
			if (typeof value !== "string") return undefined;
			const text = value.replace(/\s+/g, " ").trim();
			if (text === "") return undefined;
			return text.slice(0, Math.max(0, max));
		}

		/** Parse "X.Y.Z" or "X.Y.Z-pre" into comparable parts. */
		function parseSemver(value) {
			if (typeof value !== "string") return undefined;
			const match = value.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
			if (match === null) return undefined;
			return {
				major: Number(match[1]),
				minor: Number(match[2]),
				patch: Number(match[3]),
				pre: match[4] === undefined ? "" : match[4],
			};
		}

		/** SemVer prerelease precedence: absent pre is higher, numeric < alpha. */
		function comparePrerelease(a, b) {
			if (a === b) return 0;
			if (a === "") return 1;
			if (b === "") return -1;
			const left = a.split(".");
			const right = b.split(".");
			const length = Math.max(left.length, right.length);
			for (let index = 0; index < length; index += 1) {
				if (index >= left.length) return -1;
				if (index >= right.length) return 1;
				const x = left[index];
				const y = right[index];
				const xNumeric = /^\d+$/.test(x);
				const yNumeric = /^\d+$/.test(y);
				if (xNumeric && yNumeric) {
					const nx = Number(x);
					const ny = Number(y);
					if (nx !== ny) return nx < ny ? -1 : 1;
				} else if (xNumeric) {
					return -1;
				} else if (yNumeric) {
					return 1;
				} else if (x !== y) {
					return x < y ? -1 : 1;
				}
			}
			return 0;
		}

		/** -1 / 0 / 1 for two SemVers, or undefined when either is invalid. */
		function compareSemver(a, b) {
			const left = parseSemver(a);
			const right = parseSemver(b);
			if (left === undefined || right === undefined) return undefined;
			for (const key of ["major", "minor", "patch"]) {
				if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
			}
			return comparePrerelease(left.pre, right.pre);
		}

		/** True when `candidate` is strictly newer than `current`. */
		function semverGt(candidate, current) {
			return compareSemver(candidate, current) === 1;
		}

		/** Local "YYYY-MM-DD HH:MM" for log rows. */
		function formatLogTime(ms) {
			const date = new Date(ms);
			if (Number.isNaN(date.getTime())) return "";
			const pad = (value) => String(value).padStart(2, "0");
			return (
				String(date.getFullYear()) +
				"-" +
				pad(date.getMonth() + 1) +
				"-" +
				pad(date.getDate()) +
				" " +
				pad(date.getHours()) +
				":" +
				pad(date.getMinutes())
			);
		}

		/** Filter log entries by outcome; "all" keeps everything. */
		function filterLogEntries(entries, outcome) {
			const list = Array.isArray(entries) ? entries : [];
			if (outcome === undefined || outcome === null || outcome === "all") return list;
			return list.filter((entry) => entry !== null && typeof entry === "object" && entry.outcome === outcome);
		}

		/** Serialize the local log for an explicit download. */
		function formatLogExport(entries, now) {
			return JSON.stringify(
				{
					schema: LOG_SCHEMA_VERSION,
					exportedAt: typeof now === "number" ? now : Date.now(),
					entries: Array.isArray(entries) ? entries : [],
				},
				null,
				2,
			);
		}

		/**
		 * Check npm for a newer version. Registry metadata only: no install, no
		 * file writes. Failures are returned (callers decide whether to show).
		 * @returns {Promise<{status: "available"|"latest"|"failed", current?: string, latest?: string, command?: string, error?: string}>}
		 */
		async function checkForUpdate(currentVersion, options) {
			const source = options === null || typeof options !== "object" ? {} : options;
			let fetchImpl;
			if (typeof source.fetchImpl === "function") fetchImpl = source.fetchImpl;
			else if (typeof globalThis.fetch === "function") fetchImpl = globalThis.fetch.bind(globalThis);
			if (fetchImpl === undefined) return { status: "failed", error: "fetch unavailable" };
			const url = typeof source.url === "string" ? source.url : UPDATE_REGISTRY_URL;
			try {
				const init = { cache: "no-store" };
				if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") init.signal = AbortSignal.timeout(5000);
				const response = await fetchImpl(url, init);
				if (response === undefined || response === null || response.ok !== true) {
					const status = response === undefined || response === null ? "unknown" : response.status;
					return { status: "failed", error: "http " + status };
				}
				const body = await response.json();
				const latest = body === undefined || body === null ? undefined : body.version;
				if (typeof latest !== "string") return { status: "failed", error: "no version in registry response" };
				if (semverGt(latest, currentVersion) === true) {
					return { status: "available", current: currentVersion, latest, command: UPDATE_COMMAND };
				}
				return { status: "latest", current: currentVersion, latest };
			} catch (error) {
				return { status: "failed", error: error instanceof Error ? error.message : String(error) };
			}
		}

		/**
		 * Send one note (allow or reject flavour) into the running session.
		 * Steer first so the model reads it in the next step of the current turn;
		 * fall back to a queued message when the turn no longer accepts steering.
		 * @returns {Promise<{mode: "steer" | "queue" | "failed", error?: string}>}
		 */
		async function deliverReason(remote, sessionId, prefix, reason) {
			if (remote === undefined || remote.session === undefined || typeof remote.session.prompt !== "function") {
				return { mode: "failed", error: "remote.session.prompt unavailable" };
			}
			const base = {
				requestId: requestId(),
				sessionId,
				content: [{ type: "text", text: prefix + reason }],
			};
			const zone = timeZone();
			if (zone !== undefined) base.clientTimeZone = zone;
			const failures = [];
			for (const mode of ["steer", "queue"]) {
				try {
					const result = await remote.session.prompt({ ...base, mode });
					if (result !== undefined && result.ok === true) return { mode };
					failures.push(mode + " → " + errorText(result));
				} catch (error) {
					failures.push(mode + " → " + (error instanceof Error ? error.message : String(error)));
				}
			}
			return { mode: "failed", error: failures.join("; ") };
		}

		/**
		 * First answerable approval for the session currently shown in the main
		 * view. Approvals from other sessions stay quiet until the user switches
		 * to them.
		 * @param snapshot - uiSession.sessionStatus snapshot (sessionId -> status)
		 * @param currentSessionId - session displayed in the main view, or undefined
		 * @returns {{sessionId: string, pending: object, key: string} | undefined}
		 */
		function firstApproval(snapshot, currentSessionId) {
			if (currentSessionId === undefined || currentSessionId === null) return undefined;
			if (snapshot === undefined || snapshot === null || typeof snapshot.get !== "function") return undefined;
			const status = snapshot.get(currentSessionId);
			const pending = status === undefined || status === null ? undefined : status.pendingInteraction;
			if (pending === undefined || pending === null) return undefined;
			if (pending.kind !== "approval" || pending.answerable === false) return undefined;
			return { sessionId: currentSessionId, pending, key: pending.key === undefined ? currentSessionId : pending.key };
		}

		/**
		 * Subscribe to the main-view session binding exposed by `uiSession`.
		 * `ctx.uiSession.current` is a binding source: `getSnapshot()` returns the
		 * binding whose `key` is the displayed session id. That binding is kept by
		 * the host (publishMain / watchMainRetention are byte-identical on 0.2.1
		 * and 0.2.2), so it follows session switches.
		 * @param source - uiSession.current binding source, or undefined
		 * @returns {string | undefined} displayed session id
		 */
		function useCurrentSessionId(source) {
			const subscribe = React.useCallback(
				(listener) =>
					source === undefined || source === null || typeof source.subscribe !== "function" ? () => {} : source.subscribe(listener),
				[source],
			);
			const read = React.useCallback(() => {
				if (source === undefined || source === null || typeof source.getSnapshot !== "function") return undefined;
				const binding = source.getSnapshot();
				if (binding === undefined || binding === null) return undefined;
				return binding.key;
			}, [source]);
			return React.useSyncExternalStore(subscribe, read, read);
		}

		/**
		 * Answerable approval for one session status, or undefined.
		 * Prefer the narrow selector form: callers subscribe to
		 * `status.get(currentSessionId)` so unrelated sessions do not re-render
		 * the panel.
		 * @param status - uiSession.sessionStatus entry for one session
		 * @param sessionId - that session's id
		 * @returns {{sessionId: string, pending: object, key: string} | undefined}
		 */
		function approvalFromStatus(status, sessionId) {
			if (sessionId === undefined || sessionId === null) return undefined;
			const pending = status === undefined || status === null ? undefined : status.pendingInteraction;
			if (pending === undefined || pending === null) return undefined;
			if (pending.kind !== "approval" || pending.answerable === false) return undefined;
			return { sessionId, pending, key: pending.key === undefined ? sessionId : pending.key };
		}

		/** Session title from a sessions snapshot, when available. */
		function sessionTitleOf(snapshot, sessionId) {
			const byId = snapshot === undefined || snapshot === null ? undefined : snapshot.byId;
			const info = byId === undefined || byId === null ? undefined : byId[sessionId];
			const title = info === undefined || info === null ? undefined : info.title;
			return typeof title === "string" && title !== "" ? title : undefined;
		}

		/**
		 * Drafts keyed by approval key: two sessions can both have a pending
		 * approval, so switching back and forth must not wipe the other one's
		 * text. Cleared when the approval is answered.
		 * @type {Map<string, string>}
		 */
		const draftsByKey = new Map();

		function recallDraft(key) {
			if (key === undefined) return "";
			return draftsByKey.get(key) ?? "";
		}

		function rememberDraft(key, text) {
			if (key === undefined) return;
			if (text === "") draftsByKey.delete(key);
			else draftsByKey.set(key, text);
		}

		/* ------------------------------------------------------ settings store */

		let cachedSettings = readStoredSettings();
		/** @type {Set<() => void>} */
		const settingsListeners = new Set();

		/**
		 * Read persisted settings. Missing storage, malformed JSON, non-object
		 * values and non-boolean fields all fall back to defaults per field;
		 * unknown extra fields are ignored.
		 */
		function readStoredSettings() {
			const defaults = { ...DEFAULT_SETTINGS };
			let raw;
			try {
				if (typeof globalThis.localStorage === "undefined" || globalThis.localStorage === null) return defaults;
				raw = globalThis.localStorage.getItem(SETTINGS_KEY);
			} catch {
				return defaults;
			}
			if (typeof raw !== "string" || raw === "") return defaults;
			let parsed;
			try {
				parsed = JSON.parse(raw);
			} catch {
				return defaults;
			}
			if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return defaults;
			return {
				allowNote: typeof parsed.allowNote === "boolean" ? parsed.allowNote : defaults.allowNote,
				confirmAllow: typeof parsed.confirmAllow === "boolean" ? parsed.confirmAllow : defaults.confirmAllow,
				allowNotice: typeof parsed.allowNotice === "boolean" ? parsed.allowNotice : defaults.allowNotice,
				allowNoticeMs: normalizeNoticeMs(parsed.allowNoticeMs),
				approvalLog: typeof parsed.approvalLog === "boolean" ? parsed.approvalLog : defaults.approvalLog,
				updateCheck: typeof parsed.updateCheck === "boolean" ? parsed.updateCheck : defaults.updateCheck,
				hostLog: typeof parsed.hostLog === "boolean" ? parsed.hostLog : defaults.hostLog,
			};
		}

		function notifySettings() {
			for (const listener of Array.from(settingsListeners)) {
				try {
					listener();
				} catch {
					// A broken subscriber must not break the store or other subscribers.
				}
			}
		}

		/** Current settings object (stable reference between updates). */
		function getSettings() {
			return cachedSettings;
		}

		/** Patch one or more settings, persist, and notify subscribers. */
		function updateSettings(patch) {
			const source = patch !== null && typeof patch === "object" ? patch : {};
			const next = {
				allowNote: typeof source.allowNote === "boolean" ? source.allowNote : cachedSettings.allowNote,
				confirmAllow: typeof source.confirmAllow === "boolean" ? source.confirmAllow : cachedSettings.confirmAllow,
				allowNotice: typeof source.allowNotice === "boolean" ? source.allowNotice : cachedSettings.allowNotice,
				allowNoticeMs:
					typeof source.allowNoticeMs === "number" ? normalizeNoticeMs(source.allowNoticeMs) : cachedSettings.allowNoticeMs,
				approvalLog: typeof source.approvalLog === "boolean" ? source.approvalLog : cachedSettings.approvalLog,
				updateCheck: typeof source.updateCheck === "boolean" ? source.updateCheck : cachedSettings.updateCheck,
				hostLog: typeof source.hostLog === "boolean" ? source.hostLog : cachedSettings.hostLog,
			};
			cachedSettings = next;
			try {
				if (typeof globalThis.localStorage !== "undefined" && globalThis.localStorage !== null) {
					globalThis.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
				}
			} catch {
				// Persistence only: a blocked localStorage keeps the in-memory value.
			}
			notifySettings();
			return next;
		}

		/** Subscribe to settings changes; returns an unsubscribe function. */
		function subscribe(listener) {
			if (typeof listener !== "function") return () => {};
			settingsListeners.add(listener);
			return () => {
				settingsListeners.delete(listener);
			};
		}

		/** Re-read persisted settings, notifying subscribers when they changed. */
		function syncSettingsFromStorage() {
			const next = readStoredSettings();
			const unchanged =
				next.allowNote === cachedSettings.allowNote &&
				next.confirmAllow === cachedSettings.confirmAllow &&
				next.allowNotice === cachedSettings.allowNotice &&
				next.allowNoticeMs === cachedSettings.allowNoticeMs &&
				next.approvalLog === cachedSettings.approvalLog &&
				next.updateCheck === cachedSettings.updateCheck &&
				next.hostLog === cachedSettings.hostLog;
			if (unchanged) return cachedSettings;
			cachedSettings = next;
			notifySettings();
			return cachedSettings;
		}

		/** storage-event handler: ignore other keys, re-read our own (null = cleared). */
		function handleStorageEvent(event) {
			if (event !== undefined && event !== null && event.key !== undefined && event.key !== null && event.key !== SETTINGS_KEY) {
				return cachedSettings;
			}
			return syncSettingsFromStorage();
		}

		// One process-wide listener keeps other windows/tabs in sync. Node and
		// plain test environments have no addEventListener, hence the guard.
		try {
			if (typeof globalThis.addEventListener === "function") globalThis.addEventListener("storage", handleStorageEvent);
		} catch {
			// Cross-window sync is best effort only.
		}

		/* ------------------------------------------------------- approval log store */

		let cachedLog = readStoredLog();
		/** @type {Set<() => void>} */
		const logListeners = new Set();

		/** Keep only the fields schema v1 knows; drop garbage entries. */
		function normalizeLogEntry(value) {
			if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
			if (typeof value.id !== "string" || value.id === "") return undefined;
			if (typeof value.sessionId !== "string" || value.sessionId === "") return undefined;
			return {
				v: LOG_SCHEMA_VERSION,
				id: value.id,
				sessionId: value.sessionId,
				sessionTitle: truncateText(value.sessionTitle, 200),
				toolName: typeof value.toolName === "string" ? value.toolName : "",
				reason: truncateText(value.reason, LOG_MAX_TEXT),
				note: truncateText(value.note, LOG_MAX_TEXT),
				noteMode: value.noteMode === "steer" || value.noteMode === "queue" ? value.noteMode : undefined,
				askedAt: typeof value.askedAt === "number" && Number.isFinite(value.askedAt) ? value.askedAt : Date.now(),
				decidedAt: typeof value.decidedAt === "number" && Number.isFinite(value.decidedAt) ? value.decidedAt : undefined,
				latencyMs: typeof value.latencyMs === "number" && Number.isFinite(value.latencyMs) ? value.latencyMs : undefined,
				outcome: value.outcome === "allowed-once" || value.outcome === "rejected" ? value.outcome : "unknown",
				via: value.via === "panel" ? "panel" : "unknown",
				source: "client-overlay",
				fidelity: "partial",
			};
		}

		/** Keep the newest LOG_MAX_TOTAL / LOG_MAX_PER_SESSION entries. */
		function trimLog(entries) {
			const list = Array.isArray(entries) ? entries : [];
			const kept = [];
			const perSession = new Map();
			for (let index = list.length - 1; index >= 0; index -= 1) {
				const entry = list[index];
				if (entry === null || typeof entry !== "object") continue;
				const count = perSession.get(entry.sessionId) ?? 0;
				if (count >= LOG_MAX_PER_SESSION) continue;
				perSession.set(entry.sessionId, count + 1);
				kept.push(entry);
			}
			kept.reverse();
			return kept.length > LOG_MAX_TOTAL ? kept.slice(kept.length - LOG_MAX_TOTAL) : kept;
		}

		/** Read the persisted log; malformed storage degrades to an empty log. */
		function readStoredLog() {
			let raw;
			try {
				if (typeof globalThis.localStorage === "undefined" || globalThis.localStorage === null) return [];
				raw = globalThis.localStorage.getItem(LOG_KEY);
			} catch {
				return [];
			}
			if (typeof raw !== "string" || raw === "") return [];
			let parsed;
			try {
				parsed = JSON.parse(raw);
			} catch {
				return [];
			}
			const entries = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed.entries : undefined;
			if (!Array.isArray(entries)) return [];
			const normalized = [];
			for (const value of entries) {
				const entry = normalizeLogEntry(value);
				if (entry !== undefined) normalized.push(entry);
			}
			return trimLog(normalized);
		}

		function persistLog(entries) {
			try {
				if (typeof globalThis.localStorage === "undefined" || globalThis.localStorage === null) return;
				globalThis.localStorage.setItem(LOG_KEY, JSON.stringify({ schema: LOG_SCHEMA_VERSION, entries }));
			} catch {
				// Persistence only: the in-memory log stays usable.
			}
		}

		function notifyLog() {
			for (const listener of Array.from(logListeners)) {
				try {
					listener();
				} catch {
					// A broken subscriber must not break the store.
				}
			}
		}

		/** Current log entries (stable reference between writes). */
		function getLogEntries() {
			return cachedLog;
		}

		/** Subscribe to log writes; returns an unsubscribe function. */
		function subscribeLog(listener) {
			if (typeof listener !== "function") return () => {};
			logListeners.add(listener);
			return () => {
				logListeners.delete(listener);
			};
		}

		/** Merge one entry by id, apply the caps, persist and notify. */
		function putLogEntry(entry) {
			cachedLog = trimLog(cachedLog.filter((existing) => existing.id !== entry.id).concat([entry]));
			persistLog(cachedLog);
			notifyLog();
			return entry;
		}

		/** True when a disappeared approval should be logged as an external decision. */
		function shouldRecordLostApproval(lostKey, answeringKey) {
			if (typeof lostKey !== "string" || lostKey === "") return false;
			if (typeof answeringKey !== "string" || answeringKey === "") return true;
			return lostKey !== answeringKey;
		}

		/** Record a newly seen approval (only when the log switch is on). */
		function recordLogAsked(input) {
			if (cachedSettings.approvalLog !== true) return undefined;
			if (input === null || typeof input !== "object") return undefined;
			if (typeof input.id !== "string" || input.id === "" || typeof input.sessionId !== "string" || input.sessionId === "") return undefined;
			const existing = cachedLog.find((entry) => entry.id === input.id);
			if (existing !== undefined) return existing;
			return putLogEntry({
				v: LOG_SCHEMA_VERSION,
				id: input.id,
				sessionId: input.sessionId,
				sessionTitle: truncateText(input.sessionTitle, 200),
				toolName: typeof input.toolName === "string" ? input.toolName : "",
				reason: truncateText(input.reason, LOG_MAX_TEXT),
				askedAt: typeof input.askedAt === "number" ? input.askedAt : Date.now(),
				outcome: "unknown",
				via: "unknown",
				source: "client-overlay",
				fidelity: "partial",
			});
		}

		/** Fill the decided fields; a decided entry is never downgraded. */
		function recordLogDecided(id, patch) {
			if (cachedSettings.approvalLog !== true) return undefined;
			const index = cachedLog.findIndex((entry) => entry.id === id);
			if (index < 0) return undefined;
			const current = cachedLog[index];
			const source = patch === null || typeof patch !== "object" ? {} : patch;
			const isUpgrade = typeof current.decidedAt === "number" && current.via === "unknown" && source.via === "panel";
			if (typeof current.decidedAt === "number" && !isUpgrade) return current;
			const decidedAt =
				typeof source.decidedAt === "number" ? source.decidedAt : typeof current.decidedAt === "number" ? current.decidedAt : Date.now();
			const updated = {
				...current,
				outcome: source.outcome === "allowed-once" || source.outcome === "rejected" ? source.outcome : "unknown",
				via: source.via === "panel" ? "panel" : "unknown",
				decidedAt,
				latencyMs: Math.max(0, decidedAt - current.askedAt),
				note: truncateText(source.note, LOG_MAX_TEXT) ?? current.note,
				noteMode: source.noteMode === "steer" || source.noteMode === "queue" ? source.noteMode : current.noteMode,
			};
			const next = cachedLog.slice();
			next[index] = updated;
			cachedLog = next;
			persistLog(cachedLog);
			notifyLog();
			return updated;
		}

		/** Fill in a session title learned after the approval was recorded. */
		function recordLogSessionTitle(id, title) {
			if (cachedSettings.approvalLog !== true) return undefined;
			const text = truncateText(title, 200);
			if (text === undefined) return undefined;
			const index = cachedLog.findIndex((entry) => entry.id === id);
			if (index < 0) return undefined;
			const current = cachedLog[index];
			if (current.sessionTitle === text) return current;
			const next = cachedLog.slice();
			next[index] = { ...current, sessionTitle: text };
			cachedLog = next;
			persistLog(cachedLog);
			notifyLog();
			return next[index];
		}

		/** Clear the local log (localStorage only; never external). */
		function clearLog() {
			cachedLog = [];
			persistLog(cachedLog);
			notifyLog();
			return cachedLog;
		}

		/** storage-event handler for the log key. */
		function handleLogStorageEvent(event) {
			if (event !== undefined && event !== null && event.key !== undefined && event.key !== null && event.key !== LOG_KEY) {
				return cachedLog;
			}
			cachedLog = readStoredLog();
			notifyLog();
			return cachedLog;
		}

		try {
			if (typeof globalThis.addEventListener === "function") globalThis.addEventListener("storage", handleLogStorageEvent);
		} catch {
			// Cross-window sync is best effort only.
		}

		/* -------------------------------------------------------- update checker */

		let updateCache = { at: 0, result: undefined };

		/** Last registry result while it is younger than the auto-check interval. */
		function getCachedUpdate(now) {
			const at = typeof now === "number" ? now : Date.now();
			if (updateCache.result === undefined) return undefined;
			if (at - updateCache.at > UPDATE_AUTO_INTERVAL_MS) return undefined;
			return updateCache.result;
		}

		/** Run one registry check and remember the result in memory. */
		async function runUpdateCheck(options) {
			const result = await checkForUpdate(PLUGIN_VERSION, options);
			updateCache = { at: Date.now(), result };
			return result;
		}

		/**
		 * Deliver the optional note, then answer one approval with `outcome`.
		 * Prompt-before-answer is a hard ordering requirement: the model should
		 * read the note in this turn before the tool call is let through. A failed
		 * delivery blocks the answer on purpose (no note, no authorization) so the
		 * user can retry from the still-open panel.
		 * @returns {Promise<{answered: boolean, delivery?: {mode: string, error?: string}}>}
		 */
		async function answerApproval(target, remote, prefix, reason, outcome) {
			let delivery;
			if (reason !== "") {
				delivery = await deliverReason(remote, target.sessionId, prefix, reason);
				if (delivery.mode === "failed") return { answered: false, delivery };
			}
			let answered = false;
			try {
				await target.pending.answer(outcome);
				answered = true;
			} catch {
				answered = false;
			}
			return delivery === undefined ? { answered } : { answered, delivery };
		}

		/** Answer one approval as rejected, optionally carrying a reason first. */
		async function rejectApproval(target, remote, prefix, reason) {
			return answerApproval(target, remote, prefix, reason, "rejected");
		}

		/** Answer one approval as allowed once, optionally carrying a note first. */
		async function allowApproval(target, remote, prefix, reason) {
			return answerApproval(target, remote, prefix, reason, "allowed-once");
		}

		/* ------------------------------------------------------------ theme */

		// 0.3.0: one fixed column hosts the approval card and the delivered-notice
		// stack, so a new card can appear without dropping earlier notices.
		const noticeLayer = {
			position: "fixed",
			right: 24,
			top: 112,
			width: 344,
			maxWidth: "calc(100vw - 48px)",
			display: "flex",
			flexDirection: "column",
			alignItems: "stretch",
			gap: 8,
			pointerEvents: "none",
			zIndex: 30,
		};

		const surface = {
			width: "100%",
			boxSizing: "border-box",
			pointerEvents: "auto",
			padding: "12px 14px",
			borderRadius: "var(--dsw-radius-xl, 14px)",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
			background: "var(--dsw-alias-bg-layer-2, #1e1e1e)",
			color: "var(--dsw-alias-label-primary, #e8e8e8)",
			boxShadow: "var(--dsw-shadow-lv2, 0 8px 28px rgba(0, 0, 0, 0.35))",
			fontFamily: "var(--dsw-font-base-16-font-family, system-ui, sans-serif)",
			fontSize: "var(--dsw-font-base-16-font-size, 13px)",
			lineHeight: "var(--dsw-font-base-16-line-height, 1.5)",
		};

		const headRow = { display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 13, minWidth: 0 };
		const dotStyle = { width: 8, height: 8, borderRadius: "50%", flex: "none", background: "var(--dsw-alias-state-warn-primary, #e0a45e)" };
		const titleStyle = { flex: "none", color: "var(--dsw-alias-label-primary, #e8e8e8)", fontWeight: 600 };
		const toolStyle = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--dsw-alias-label-tertiary, #9a9a9a)", fontWeight: 400 };
		const hintStyle = { marginBottom: 8, color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12 };
		const sessionStyle = {
			marginBottom: 6,
			color: "var(--dsw-alias-label-tertiary, #9a9a9a)",
			fontSize: 12,
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap",
		};
		const inputStyle = {
			width: "100%",
			minHeight: 64,
			resize: "vertical",
			boxSizing: "border-box",
			padding: "8px 10px",
			borderRadius: "var(--dsw-radius-md, 9px)",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
			background: "var(--dsw-specific-input-major, #10141a)",
			color: "var(--dsw-alias-label-primary, #e8e8e8)",
			font: "inherit",
			outline: "none",
		};
		const actionsRow = { display: "flex", alignItems: "center", gap: 8, marginTop: 9 };
		const buttonBase = {
			borderRadius: "var(--dsw-radius-md, 9px)",
			padding: "6px 12px",
			font: "inherit",
			cursor: "pointer",
			border: "1px solid transparent",
		};
		const primaryButton = {
			...buttonBase,
			background: "var(--dsw-alias-button-primary-fill, #f0f0f0)",
			color: "var(--dsw-alias-label-primary-foreground, #141414)",
			fontWeight: 600,
		};
		const shortcutHintStyle = { marginLeft: 6, opacity: 0.65, fontSize: 11, fontWeight: 400 };
		const ghostButton = {
			...buttonBase,
			background: "transparent",
			color: "var(--dsw-alias-label-secondary, #b9b9b9)",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
		};
		// Confirming an allow is the risky step: warn/danger fill, deep label.
		const confirmButton = {
			...buttonBase,
			background: "var(--dsw-alias-state-warn-primary, #e0a45e)",
			color: "var(--dsw-alias-label-primary-foreground, #141414)",
			fontWeight: 600,
		};
		const noticeTone = {
			ok: { color: "var(--dsw-alias-state-success-primary, #4ec9a0)" },
			warn: { color: "var(--dsw-alias-state-warn-label, #e0a45e)" },
			error: { color: "var(--dsw-alias-state-error-primary, #e08a84)" },
		};
		const collapseButton = {
			flex: "none",
			marginLeft: "auto",
			padding: "0 4px",
			border: "none",
			background: "transparent",
			color: "var(--dsw-alias-label-tertiary, #8a8a8a)",
			font: "inherit",
			lineHeight: 1,
			cursor: "pointer",
		};
		const pillStyle = {
			alignSelf: "flex-end",
			pointerEvents: "auto",
			display: "flex",
			alignItems: "center",
			gap: 6,
			padding: "6px 12px",
			boxSizing: "border-box",
			borderRadius: "999px",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
			background: "var(--dsw-alias-bg-layer-2, #1e1e1e)",
			color: "var(--dsw-alias-label-secondary, #b9b9b9)",
			opacity: 0.82,
			boxShadow: "var(--dsw-shadow-lv1, 0 2px 8px rgba(0, 0, 0, 0.25))",
			font: "inherit",
			fontSize: "var(--dsw-font-base-16-font-size, 13px)",
			cursor: "pointer",
		};
		const pillToolStyle = {
			maxWidth: 160,
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap",
			color: "var(--dsw-alias-label-tertiary, #8a8a8a)",
			fontSize: 12,
		};
		const confirmTitleStyle = { marginBottom: 6, fontWeight: 600, color: "var(--dsw-alias-label-primary, #e8e8e8)" };
		const confirmBodyStyle = { marginBottom: 8, color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12 };
		const warnHintStyle = { marginBottom: 8, color: "var(--dsw-alias-state-warn-label, #e0a45e)", fontSize: 12 };
		const confirmNoteStyle = {
			marginBottom: 8,
			padding: "6px 8px",
			borderRadius: "var(--dsw-radius-md, 9px)",
			background: "var(--dsw-specific-input-major, #10141a)",
			color: "var(--dsw-alias-label-secondary, #b9b9b9)",
			fontSize: 12,
			whiteSpace: "pre-wrap",
			overflowWrap: "anywhere",
		};
		const settingsSectionStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 4,
			width: "100%",
			maxWidth: "100%",
			boxSizing: "border-box",
			color: "var(--dsw-alias-label-primary, #e8e8e8)",
			fontFamily: "var(--dsw-font-base-16-font-family, system-ui, sans-serif)",
			fontSize: "var(--dsw-font-base-16-font-size, 13px)",
			lineHeight: "var(--dsw-font-base-16-line-height, 1.5)",
		};
		const settingsTitleStyle = { fontWeight: 600, fontSize: 14, color: "var(--dsw-alias-label-primary, #e8e8e8)" };
		const settingsIntroStyle = { color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12 };
		const settingsRowStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 4,
			padding: "10px 0 2px",
			borderTop: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
		};
		const settingsHeadStyle = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 };
		const settingsLabelStyle = { fontWeight: 600, cursor: "pointer", color: "var(--dsw-alias-label-primary, #e8e8e8)" };
		const settingsCheckboxStyle = {
			width: 16,
			height: 16,
			flex: "none",
			accentColor: "var(--dsw-alias-state-warn-primary, #e0a45e)",
			cursor: "pointer",
		};
		const settingsDescStyle = { color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12 };
		const settingsRiskStyle = { display: "flex", flexDirection: "column", gap: 2 };
		const settingsRiskOnStyle = { color: "var(--dsw-alias-label-tertiary, #9a9a9a)", fontSize: 12 };
		const settingsRiskOffStyle = { color: "var(--dsw-alias-state-warn-label, #e0a45e)", fontSize: 12 };
		const settingsDefaultStyle = { paddingTop: 8, color: "var(--dsw-alias-label-tertiary, #9a9a9a)", fontSize: 12 };
		// 0.3.0 delivered notices.
		const deliveredNoticeStyle = {
			pointerEvents: "auto",
			boxSizing: "border-box",
			padding: "9px 12px",
			borderRadius: "var(--dsw-radius-lg, 12px)",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
			background: "var(--dsw-alias-bg-layer-2, #1e1e1e)",
			fontFamily: "var(--dsw-font-base-16-font-family, system-ui, sans-serif)",
			fontSize: 12,
			lineHeight: "var(--dsw-font-base-16-line-height, 1.5)",
			overflowWrap: "anywhere",
			boxShadow: "var(--dsw-shadow-lv1, 0 2px 8px rgba(0, 0, 0, 0.25))",
		};
		const deliveredSteerStyle = { color: "var(--dsw-alias-state-success-primary, #4ec9a0)" };
		const deliveredQueueStyle = { color: "var(--dsw-alias-state-warn-label, #e0a45e)" };
		// 0.3.0 settings: duration input, action buttons and the log viewer.
		const settingsInlineRowStyle = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 2 };
		const settingsNumberStyle = {
			width: 72,
			padding: "4px 8px",
			boxSizing: "border-box",
			borderRadius: "var(--dsw-radius-md, 9px)",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
			background: "var(--dsw-specific-input-major, #10141a)",
			color: "var(--dsw-alias-label-primary, #e8e8e8)",
			font: "inherit",
		};
		const settingsButtonStyle = {
			borderRadius: "var(--dsw-radius-md, 9px)",
			padding: "5px 10px",
			font: "inherit",
			fontSize: 12,
			cursor: "pointer",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
			background: "transparent",
			color: "var(--dsw-alias-label-secondary, #b9b9b9)",
		};
		const settingsButtonActiveStyle = {
			...settingsButtonStyle,
			background: "var(--dsw-alias-state-warn-primary, #e0a45e)",
			borderColor: "transparent",
			color: "var(--dsw-alias-label-primary-foreground, #141414)",
			fontWeight: 600,
		};
		const logListStyle = { display: "flex", flexDirection: "column", gap: 6, marginTop: 6, maxHeight: 300, overflowY: "auto" };
		const logEntryStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 2,
			padding: "7px 9px",
			borderRadius: "var(--dsw-radius-md, 9px)",
			background: "var(--dsw-alias-bg-layer-1, #161616)",
			border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)",
		};
		const logHeadStyle = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, color: "var(--dsw-alias-label-primary, #e8e8e8)" };
		const logMetaStyle = { color: "var(--dsw-alias-label-tertiary, #9a9a9a)", fontSize: 11 };
		const logSubStyle = { color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12, overflowWrap: "anywhere" };
		const logActionsStyle = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 };
		const logFilterRowStyle = { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 };
		const settingsStatusStyle = { color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12, overflowWrap: "anywhere", paddingTop: 2 };

		/* -------------------------------------------------------- component */

		/** Subscribe a component to the settings store. */
		function useSettings() {
			return React.useSyncExternalStore(subscribe, getSettings, getSettings);
		}

		/**
		 * Frame-wide panel: while one answerable approval exists, offer an
		 * optional note plus allow/reject actions. "Allow" first opens an inline
		 * confirmation view (the tool runs immediately after an allow) whose Esc
		 * cancels and whose Enter does nothing.
		 * @param props - slot props: session status hook, locale seat, remote service.
		 * @returns the panel, a result notice, or null.
		 */
		function ApprovalReasonDock(props) {
			const useSessionStatus = props.useSessionStatus;
			const useSessions = props.useSessions;
			const t = props.t;
			const remote = props.remote;
			const uiSession = props.uiSession;
			// Settings live in a module store shared with the settings section.
			const settings = useSettings();
			const allowNote = settings.allowNote === true;
			const confirmAllow = settings.confirmAllow === true;
			// uiSession is the service; `.current` is the binding source for the
			// session shown in the main view.
			const currentSessionSource = uiSession === undefined || uiSession === null ? undefined : uiSession.current;
			const currentSessionId = useCurrentSessionId(currentSessionSource);
			// Narrow subscriptions: only the visible session's status/title can
			// change what this panel renders. With many concurrent approvals this
			// keeps re-renders tied to the visible session instead of every update.
			const status = useSessionStatus((value) =>
				value === undefined || value === null || currentSessionId === undefined ? undefined : value.get(currentSessionId),
			);
			const approval = React.useMemo(() => approvalFromStatus(status, currentSessionId), [status, currentSessionId]);
			const useSessionsMaybe = typeof useSessions === "function" ? useSessions : () => undefined;
			const sessionTitle = useSessionsMaybe((value) => (approval === undefined ? undefined : sessionTitleOf(value, approval.sessionId)));
			const textareaRef = React.useRef(null);
			/** Set when a user action returns to the input view and focus should follow. */
			const focusInputPending = React.useRef(false);
			const seenKey = React.useRef(undefined);
			const lastTarget = React.useRef(undefined);
			/** Key of the approval currently rendered; async answers compare against it. */
			const approvalKeyRef = React.useRef(undefined);
			approvalKeyRef.current = approval === undefined ? undefined : approval.key;
			// Synchronous duplicate-submit guard: `busy` only becomes true after a
			// re-render, so two clicks in the same tick could both pass a state check.
			const submittingRef = React.useRef(false);
			const [draft, setDraft] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const [notice, setNotice] = React.useState(null);
			const [collapsed, setCollapsed] = React.useState(false);
			const [view, setView] = React.useState("input");
			// 0.3.0: delivered notices live in their own in-memory queue, so a new
			// approval card, a session switch or a re-render never drops them.
			const [delivered, setDelivered] = React.useState([]);
			const deliveredTimer = React.useRef(undefined);
			const lostKey = React.useRef(undefined);
			// Key the plugin is currently answering. The host may push the approval
			// status change synchronously inside `await answer()`, which would let
			// the "approval disappeared" effect write a bogus `unknown` outcome
			// before the success path records the real one — so the effect skips the
			// key we are answering (and the store also refuses to downgrade a panel
			// decision that arrives second).
			const answeringKey = React.useRef(undefined);
			// Approval keys (`approval:3`) restart at 1 on every DSH boot, so they are
			// not unique across runs inside one session log. The persisted log key
			// therefore gets a per-mount instance suffix: same mount reuses it for
			// asked→decided, a remount (new run) starts a fresh entry.
			const logIds = React.useRef(new Map());

			/** Stable log id for one approval instance in this mount. */
			const logIdOf = React.useCallback((approval) => {
				const key = approval !== null && typeof approval === "object" && typeof approval.key === "string" ? approval.key : "";
				if (key === "") return undefined;
				const existing = logIds.current.get(key);
				if (existing !== undefined) return existing;
				const created = key + "#" + requestId();
				logIds.current.set(key, created);
				return created;
			}, []);

			const clearDeliveredTimer = React.useCallback(() => {
				if (deliveredTimer.current === undefined) return;
				if (typeof globalThis.clearTimeout === "function") globalThis.clearTimeout(deliveredTimer.current);
				deliveredTimer.current = undefined;
			}, []);

			const armDeliveredTimer = React.useCallback(
				(duration) => {
					clearDeliveredTimer();
					if (typeof globalThis.setTimeout !== "function") return;
					deliveredTimer.current = globalThis.setTimeout(() => {
						deliveredTimer.current = undefined;
						setDelivered([]);
					}, duration);
				},
				[clearDeliveredTimer],
			);

			const pushDelivered = React.useCallback(
				(mode) => {
					if (settings.allowNotice !== true) return;
					setDelivered((previous) => pushNotice(previous, { id: requestId(), mode }));
					armDeliveredTimer(settings.allowNoticeMs);
				},
				[armDeliveredTimer, settings.allowNotice, settings.allowNoticeMs],
			);

			React.useEffect(
				() => () => {
					// Unmount only drops the timer; the queue is memory-only anyway.
					clearDeliveredTimer();
				},
				[clearDeliveredTimer],
			);

			React.useEffect(() => {
				if (settings.allowNotice !== true) {
					clearDeliveredTimer();
					setDelivered((previous) => (previous.length === 0 ? previous : []));
					return;
				}
				if (deliveredTimer.current !== undefined) armDeliveredTimer(settings.allowNoticeMs);
			}, [settings.allowNotice, settings.allowNoticeMs, clearDeliveredTimer, armDeliveredTimer]);

			React.useEffect(() => {
				// Switching sessions resets the transient notice and the stale
				// answer target, and returns to the input view; the typed draft is
				// kept per approval key so switching back restores it.
				lastTarget.current = undefined;
				setNotice(null);
				setView("input");
			}, [currentSessionId]);

			React.useEffect(() => {
				if (approval === undefined) return;
				lastTarget.current = approval;
				const logId = logIdOf(approval);
				lostKey.current = { key: approval.key, sessionId: approval.sessionId, logId };
				if (seenKey.current === approval.key) return;
				seenKey.current = approval.key;
				setDraft(recallDraft(approval.key));
				setNotice(null);
				setView("input");
				setCollapsed(false);
				const pending = approval.pending;
				const reason =
					typeof pending.reason === "string" && pending.reason !== ""
						? pending.reason
						: typeof pending.displayReason === "string" && pending.displayReason !== ""
							? pending.displayReason
							: undefined;
				recordLogAsked({
					id: logId,
					sessionId: approval.sessionId,
					toolName: typeof pending.toolName === "string" ? pending.toolName : "",
					reason,
					sessionTitle,
				});
			}, [approval, logIdOf, sessionTitle]);

			React.useEffect(() => {
				// The panel answered nothing yet the approval disappeared while its
				// session stayed current: the built-in card handled it. Record the
				// honest "unknown" outcome once; an entry the plugin already decided
				// is never overwritten, and the approval the plugin is currently
				// answering is never misread as "handled elsewhere".
				if (approval !== undefined || lostKey.current === undefined) return;
				const lost = lostKey.current;
				lostKey.current = undefined;
				if (lost.sessionId !== currentSessionId) return;
				if (shouldRecordLostApproval(lost.key, answeringKey.current) !== true) return;
				recordLogDecided(lost.logId, { outcome: "unknown", via: "unknown", decidedAt: Date.now() });
			}, [approval, currentSessionId]);

			React.useEffect(() => {
				if (approval === undefined || sessionTitle === undefined) return;
				recordLogSessionTitle(logIdOf(approval), sessionTitle);
			}, [approval, logIdOf, sessionTitle]);

			React.useEffect(() => {
				// Defensive: switching "allow confirmation" off while the confirm
				// view happens to be open must never leave a stale confirmation.
				if (view === "confirm-allow" && confirmAllow !== true) setView("input");
			}, [view, confirmAllow]);

			const dismiss = React.useCallback(() => setNotice(null), []);

			const cancelConfirm = React.useCallback(() => {
				focusInputPending.current = true;
				setView("input");
			}, []);

			const submit = React.useCallback(
				async (outcome, withNote) => {
					if (busy || submittingRef.current) return;
					const target = approval === undefined ? lastTarget.current : approval;
					if (target === undefined) return;
					submittingRef.current = true;
					answeringKey.current = target.key;
					setBusy(true);
					try {
						const reason = withNote ? normalizeReason(draft) : "";
						const prefix = outcome === "allowed-once" ? t("allowPrefix") : t("reasonPrefix");
						let result;
						try {
							result = await answerApproval(target, remote, prefix, reason, outcome);
						} catch {
							result = { answered: false };
						}
						if (result.answered !== true) {
							// Delivery failed: the approval is still pending and the note is
							// kept, so the user can retry from the input view. An approval
							// handled elsewhere has nothing left to retry: clear the draft.
							if (result.delivery !== undefined && result.delivery.mode === "failed") {
								// Another session may be on screen by now; its panel must
								// not inherit this approval's error or view.
								if (approvalKeyRef.current === target.key) {
									setView("input");
									setNotice({ kind: "error", text: t("deliveryFailed", { error: result.delivery.error }) });
								}
								return;
							}
							rememberDraft(target.key, "");
							if (approvalKeyRef.current === target.key) {
								lastTarget.current = undefined;
								setDraft("");
								setNotice(null);
								setView("input");
							}
							return;
						}
						// Answered: clear this approval's stored draft. The visible draft
						// belongs to whichever approval is on screen now — a user who
						// switched to another session while the answer was in flight keeps
						// its text and its buttons.
						rememberDraft(target.key, "");
						if (approvalKeyRef.current === target.key) {
							lastTarget.current = undefined;
							setDraft("");
							setNotice(null);
							setView("input");
							setCollapsed(false);
						}
						const deliveryMode =
							result.delivery !== undefined && result.delivery.mode !== "failed" ? result.delivery.mode : undefined;
						// Allow side only: a delivered allow-with-note queues one notice.
						if (outcome === "allowed-once" && deliveryMode !== undefined) pushDelivered(deliveryMode);
						recordLogDecided(logIdOf(target), {
							outcome,
							via: "panel",
							note: reason,
							noteMode: deliveryMode,
							decidedAt: Date.now(),
						});
					} finally {
						// Clear only after the log write: the lost-approval effect runs
						// during the await and must see the key as "being answered".
						submittingRef.current = false;
						answeringKey.current = undefined;
						setBusy(false);
					}
				},
				[approval, busy, draft, logIdOf, pushDelivered, remote, t],
			);

			/** The allow button and Ctrl+Y share one path. */
			const requestAllow = React.useCallback(() => {
				if (busy) return;
				if (confirmAllow !== true) {
					void submit("allowed-once", allowNote && draft !== "");
					return;
				}
				setView("confirm-allow");
			}, [allowNote, busy, confirmAllow, draft, submit]);

			/** The reject button and Ctrl+Enter share one path. */
			const requestReject = React.useCallback(() => {
				if (busy) return;
				void submit("rejected", draft !== "");
			}, [busy, draft, submit]);

			/** The confirm button and Enter share one path. */
			const requestConfirmAllow = React.useCallback(() => {
				if (busy) return;
				void submit("allowed-once", allowNote && draft !== "");
			}, [allowNote, busy, draft, submit]);

			React.useEffect(() => {
				if (view !== "input" || focusInputPending.current !== true) return;
				focusInputPending.current = false;
				const node = textareaRef.current;
				if (node === null || node === undefined || typeof node.focus !== "function") return;
				node.focus();
				// focus() can land the caret at the start; continue typing from the end.
				try {
					const end = typeof node.value === "string" ? node.value.length : 0;
					if (typeof node.setSelectionRange === "function") node.setSelectionRange(end, end);
				} catch {
					/* caret placement is best effort */
				}
			}, [view]);

			// Confirmation view keyboard rules: Enter allows (matching the focused
			// confirm button), Esc cancels, and held keys never answer twice.
			React.useEffect(() => {
				if (view !== "confirm-allow") return undefined;
				if (typeof globalThis.addEventListener !== "function") return undefined;
				const onKeyDown = (event) => {
					if (event.repeat === true) return;
					const native = event.nativeEvent;
					const composing =
						event.isComposing === true ||
						(native !== undefined && native !== null && native.isComposing === true) ||
						event.keyCode === 229 ||
						(native !== undefined && native !== null && native.keyCode === 229);
					if (composing) return;
					if (event.key === "Escape") {
						event.preventDefault();
						cancelConfirm();
					} else if (event.key === "Enter") {
						event.preventDefault();
						requestConfirmAllow();
					}
				};
				globalThis.addEventListener("keydown", onKeyDown);
				return () => {
					if (typeof globalThis.removeEventListener === "function") globalThis.removeEventListener("keydown", onKeyDown);
				};
			}, [view, cancelConfirm, requestConfirmAllow]);

			// 0.3.0 render model: one fixed column stacks the approval card, the
			// panel-local result notice and the delivered-notice queue. Nothing here
			// clears the queue — only the timer / settings / unmount do.
			const blocks = [];
			if (approval === undefined) {
				if (notice !== null) {
					blocks.push(
						h(
							"div",
							{ key: "panel-notice", style: surface, role: "status", "aria-label": t("ariaPanel") },
							noticeRow(t, notice, dismiss),
						),
					);
				}
			} else {
				const toolName = typeof approval.pending.toolName === "string" ? approval.pending.toolName : "";
				if (collapsed) {
					blocks.push(
						h(
							"button",
							{
								key: "pill",
								type: "button",
								style: pillStyle,
								title: t("expand"),
								"aria-label": t("expand"),
								onClick: () => setCollapsed(false),
							},
							h("span", { style: { ...dotStyle, flex: "none" } }),
							h("span", null, t("pendingBadge")),
							toolName !== "" ? h("span", { style: pillToolStyle }, toolName) : null,
						),
					);
				} else {
					const header = h(
						"div",
						{ style: headRow },
						h("span", { style: dotStyle, "aria-hidden": true }),
						h("span", { style: titleStyle }, t("title")),
						toolName !== "" ? h("span", { style: toolStyle, title: toolName }, t("tool", { tool: toolName })) : null,
						h(
							"button",
							{
								type: "button",
								style: collapseButton,
								title: t("collapse"),
								"aria-label": t("collapse"),
								onClick: () => setCollapsed(true),
							},
							"–",
						),
					);
					const sessionRow =
						sessionTitle === undefined ? null : h("div", { style: sessionStyle }, t("session", { title: sessionTitle }));

					if (view === "confirm-allow") {
						blocks.push(
							h(
								"div",
								{ key: "confirm", style: surface, role: "dialog", "aria-label": t("ariaConfirmPanel") },
								header,
								sessionRow,
								h("div", { style: confirmTitleStyle }, t("confirmTitle")),
								h("div", { style: confirmBodyStyle }, t("confirmBody")),
								busy ? h("div", { style: hintStyle }, t("sending")) : null,
								h("div", { style: warnHintStyle }, t("partialAgreementHint")),
								draft !== "" && allowNote
									? h("div", { style: confirmNoteStyle }, t("confirmNote", { text: normalizeReason(draft) }))
									: null,
								allowNote === false ? h("div", { style: warnHintStyle }, t("allowNoteDisabledHint")) : null,
								h(
									"div",
									{ style: actionsRow },
									h(
										"button",
										{
											type: "button",
											style: confirmButton,
											disabled: busy,
											onClick: requestConfirmAllow,
										},
										t("confirmAllow"),
										h("span", { style: shortcutHintStyle }, "Enter"),
									),
									h(
										"button",
										{ type: "button", style: ghostButton, disabled: busy, onClick: cancelConfirm },
										t("cancel"),
										h("span", { style: shortcutHintStyle }, "Esc"),
									),
								),
							),
						);
					} else {
						blocks.push(
							h(
								"div",
								{ key: "panel", style: surface, role: "dialog", "aria-label": t("ariaPanel") },
								header,
								sessionRow,
								// A failed note delivery keeps the approval open, so its error has
								// to be visible inside the panel next to the draft it must retry.
								notice === null ? null : noticeRow(t, notice, dismiss),
								h("div", { style: hintStyle }, busy ? t("sending") : t("hint")),
								h("textarea", {
									ref: textareaRef,
									style: inputStyle,
									value: draft,
									disabled: busy,
									placeholder: t("placeholder"),
									"aria-label": t("ariaInput"),
									onChange: (event) => {
										const next = event.target.value;
										setDraft(next);
										rememberDraft(approval.key, next);
									},
									onKeyDown: (event) => {
										// IME candidate confirmation is composition input, never a
										// shortcut: ignore it in every form.
										const native = event.nativeEvent;
										const composing =
											event.isComposing === true ||
											(native !== undefined && native !== null && native.isComposing === true) ||
											event.keyCode === 229 ||
											(native !== undefined && native !== null && native.keyCode === 229);
										if (composing) return;
						// Holding a key must not answer twice.
						if (event.repeat === true) return;
										// Enter inserts a newline; Ctrl+Enter rejects and Ctrl+Y
										// allows, so a plain Enter can never answer.
										if (event.ctrlKey !== true) return;
										if (event.key === "Enter") {
											event.preventDefault();
											requestReject();
											return;
										}
										if (event.key === "y" || event.key === "Y") {
											event.preventDefault();
											requestAllow();
										}
									},
								}),
								h(
									"div",
									{ style: actionsRow },
									h(
										"button",
										{
											type: "button",
											style: primaryButton,
											disabled: busy,
											onClick: requestAllow,
										},
										allowNote && draft !== "" ? t("allowWithNote") : t("allowPlain"),
										h("span", { style: shortcutHintStyle }, "Ctrl+Y"),
									),
									h(
										"button",
										{
											type: "button",
											style: ghostButton,
											disabled: busy,
											onClick: requestReject,
										},
										draft !== "" ? t("rejectWithNote") : t("rejectPlain"),
										h("span", { style: shortcutHintStyle }, "Ctrl+Enter"),
									),
								),
							),
						);
					}
				}
			}
			for (const item of delivered) blocks.push(deliveredNoticeBlock(t, item));
			const logWindowNode = h(HostLogWindow, {
				t,
				uiSession: props.uiSession,
				uiWorkspace: props.uiWorkspace,
				useSessions: props.useSessions,
			});
			if (blocks.length === 0) return logWindowNode;
			return h(
				React.Fragment,
				null,
				h("div", { style: noticeLayer, "data-approval-dock": "layer" }, blocks),
				logWindowNode,
			);
		}

		/** One delivered notice: steer is ok tone, queue downgrade is a warning. */
		function deliveredNoticeBlock(t, notice) {
			const mode = notice !== null && typeof notice === "object" && notice.mode === "queue" ? "queue" : "steer";
			const warn = mode === "queue";
			const text = (warn ? NOTICE_WARN_ICON + " " : "") + t(noticeTextKey(mode));
			return h(
				"div",
				{
					key: notice !== null && typeof notice === "object" && notice.id !== undefined ? String(notice.id) : text,
					style: deliveredNoticeStyle,
					role: "status",
					"data-notice-mode": mode,
				},
				h("div", { style: warn ? deliveredQueueStyle : deliveredSteerStyle }, text),
			);
		}

		/** One result notice with its dismiss control. */
		function noticeRow(t, notice, dismiss) {
			return h(
				"div",
				null,
				h(
					"div",
					{ style: { ...hintStyle, marginBottom: 0, color: (noticeTone[notice.kind] ?? noticeTone.warn).color, whiteSpace: "pre-wrap", overflowWrap: "anywhere" } },
					notice.text,
				),
				h(
					"div",
					{ style: { ...actionsRow, marginTop: 9 } },
					h("button", { type: "button", style: ghostButton, onClick: dismiss }, t("close")),
				),
			);
		}

		/* -------------------------------------------------- settings section */

		/**
		 * Settings page section: two independent switches, each with its on/off
		 * risk copy. Values come from the module store, so the overlay and any
		 * other window stay in sync.
		 * @param props - slot props: locale seat.
		 */
		/** Subscribe a component to the approval-log store. */
		function useLogEntries() {
			return React.useSyncExternalStore(subscribeLog, getLogEntries, getLogEntries);
		}

		/**
		 * Settings page section: 0.2.0's two allow switches, 0.3.0's delivered
		 * notices (+ duration), the local approval log and the update check.
		 * Values come from module stores, so the overlay and other windows stay
		 * in sync.
		 * @param props - slot props: locale seat.
		 */
		function SettingsSection(props) {
			const t = props.t;
			const settings = useSettings();
			const logEntries = useLogEntries();
			const [logFilter, setLogFilter] = React.useState("all");
			const [exportFailed, setExportFailed] = React.useState(false);
			const [updateState, setUpdateState] = React.useState({ kind: "idle" });
			const checkingRef = React.useRef(false);

			/** Manual checks always hit the registry; auto checks reuse an hour. */
			const runCheck = React.useCallback(async (manual) => {
				if (checkingRef.current) return;
				if (manual !== true) {
					const cached = getCachedUpdate();
					if (cached !== undefined) {
						setUpdateState({ kind: "done", result: cached, manual: false });
						return;
					}
				}
				checkingRef.current = true;
				setUpdateState({ kind: "checking" });
				let result;
				try {
					result = await runUpdateCheck();
				} catch (error) {
					result = { status: "failed", error: error instanceof Error ? error.message : String(error) };
				}
				checkingRef.current = false;
				setUpdateState({ kind: "done", result, manual: manual === true });
			}, []);

			React.useEffect(() => {
				if (settings.updateCheck !== true) return;
				void runCheck(false);
			}, [settings.updateCheck, runCheck]);

			const onExport = React.useCallback(() => {
				const text = formatLogExport(getLogEntries());
				let ok = false;
				try {
					if (
						typeof Blob === "function" &&
						typeof URL !== "undefined" &&
						typeof URL.createObjectURL === "function" &&
						typeof document !== "undefined" &&
						typeof document.createElement === "function"
					) {
						const blob = new Blob([text], { type: "application/json" });
						const url = URL.createObjectURL(blob);
						const anchor = document.createElement("a");
						anchor.href = url;
						anchor.download = "dsh-approval-log-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
						if (typeof anchor.click === "function") anchor.click();
						if (typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
						ok = true;
					}
				} catch {
					ok = false;
				}
				setExportFailed(!ok);
			}, []);

			const filtered = filterLogEntries(logEntries, logFilter);
			const shown = filtered.slice(Math.max(0, filtered.length - LOG_DISPLAY_LIMIT)).reverse();
			const filterButtons = [
				["all", t("logFilterAll")],
				["allowed-once", t("logFilterAllowed")],
				["rejected", t("logFilterRejected")],
				["unknown", t("logFilterUnknown")],
			];

			const noticeDuration = h(
				"div",
				{ style: { ...settingsRowStyle, borderTop: "none", paddingTop: 0 } },
				h(
					"div",
					{ style: settingsInlineRowStyle },
					h("label", { htmlFor: "dsh-approval-reason-dock-allow-notice-ms", style: settingsLabelStyle }, t("allowNoticeMsLabel")),
					h("input", {
						id: "dsh-approval-reason-dock-allow-notice-ms",
						type: "number",
						min: 1,
						max: 10,
						step: 1,
						value: String(Math.round(settings.allowNoticeMs / 1000)),
						disabled: settings.allowNotice !== true,
						style: { ...settingsNumberStyle, opacity: settings.allowNotice === true ? 1 : 0.5 },
						"aria-label": t("allowNoticeMsLabel"),
						onChange: (event) => {
							const raw = event.target.value;
							if (raw === "") return;
							const seconds = Number(raw);
							if (!Number.isFinite(seconds)) return;
							updateSettings({ allowNoticeMs: Math.round(seconds) * 1000 });
						},
					}),
				),
				h("div", { style: settingsDescStyle }, t("allowNoticeMsDesc")),
			);

			const logPanel =
				settings.approvalLog === true
					? h(
							"div",
							{ style: { ...settingsRowStyle, borderTop: "none", paddingTop: 0 } },
							h("div", { style: settingsInlineRowStyle }, h("span", { style: settingsLabelStyle }, t("logCount", { count: filtered.length }))),
							h(
								"div",
								{ style: logFilterRowStyle },
								filterButtons.map(([value, label]) =>
									h(
										"button",
										{
											key: value,
											type: "button",
											style: logFilter === value ? settingsButtonActiveStyle : settingsButtonStyle,
											"aria-pressed": logFilter === value,
											onClick: () => setLogFilter(value),
										},
										label,
									),
								),
							),
							shown.length === 0
								? h("div", { style: settingsStatusStyle }, t("logEmpty"))
								: h("div", { style: logListStyle }, shown.map((entry) => logEntryRow(t, entry))),
							exportFailed ? h("div", { style: settingsRiskOffStyle }, t("logExportFailed")) : null,
							h(
								"div",
								{ style: logActionsStyle },
								h("button", { type: "button", style: settingsButtonStyle, onClick: onExport }, t("logExport")),
								h("button", { type: "button", style: settingsButtonStyle, onClick: () => clearLog() }, t("logClear")),
							),
							h("div", { style: settingsDescStyle }, t("logHint")),
						)
					: null;

			const updatePanel =
				settings.updateCheck === true
					? h(
							"div",
							{ style: { ...settingsRowStyle, borderTop: "none", paddingTop: 0 } },
							h(
								"div",
								{ style: settingsInlineRowStyle },
								h(
									"button",
									{
										type: "button",
										style: settingsButtonStyle,
										disabled: updateState.kind === "checking",
										onClick: () => void runCheck(true),
									},
									updateState.kind === "checking" ? t("updateChecking") : t("updateCheckButton"),
								),
								h("span", { style: settingsStatusStyle }, updateState.kind === "done" ? updateStatusText(t, updateState) : ""),
							),
						)
					: h(
							"div",
							{ style: { ...settingsRowStyle, borderTop: "none", paddingTop: 0 } },
							h("div", { style: settingsStatusStyle }, t("updateDisabledHint")),
						);

			return h(
				"section",
				{ style: settingsSectionStyle, "aria-label": t("settingsTitle") },
				h("div", { style: settingsTitleStyle }, t("settingsTitle")),
				h("div", { style: settingsIntroStyle }, t("settingsIntro")),
				settingsToggleRow(t, {
					id: "dsh-approval-reason-dock-allow-note",
					label: t("allowNoteLabel"),
					desc: t("allowNoteDesc"),
					riskOn: t("allowNoteRiskOn"),
					riskOff: t("allowNoteRiskOff"),
					checked: settings.allowNote === true,
					onChange: (checked) => updateSettings({ allowNote: checked }),
				}),
				settingsToggleRow(t, {
					id: "dsh-approval-reason-dock-confirm-allow",
					label: t("confirmAllowLabel"),
					desc: t("confirmAllowDesc"),
					riskOn: t("confirmAllowRiskOn"),
					riskOff: t("confirmAllowRiskOff"),
					checked: settings.confirmAllow === true,
					onChange: (checked) => updateSettings({ confirmAllow: checked }),
				}),
				settingsToggleRow(t, {
					id: "dsh-approval-reason-dock-allow-notice",
					label: t("allowNoticeLabel"),
					desc: t("allowNoticeDesc"),
					riskOn: t("allowNoticeRiskOn"),
					riskOff: t("allowNoticeRiskOff"),
					checked: settings.allowNotice === true,
					onChange: (checked) => updateSettings({ allowNotice: checked }),
				}),
				noticeDuration,
				settingsToggleRow(t, {
					id: "dsh-approval-reason-dock-approval-log",
					label: t("approvalLogLabel"),
					desc: t("approvalLogDesc"),
					riskOn: t("approvalLogRiskOn"),
					riskOff: t("approvalLogRiskOff"),
					checked: settings.approvalLog === true,
					onChange: (checked) => updateSettings({ approvalLog: checked }),
				}),
				logPanel,
				settingsToggleRow(t, {
					id: "dsh-approval-reason-dock-host-log",
					label: t("hostLogLabel"),
					desc: t("hostLogDesc"),
					riskOn: t("hostLogRiskOn"),
					riskOff: t("hostLogRiskOff"),
					checked: settings.hostLog === true,
					onChange: (checked) => updateSettings({ hostLog: checked }),
				}),
				settings.hostLog === true
					? h(
							"div",
							{ style: { ...settingsRowStyle, borderTop: "none", paddingTop: 0 } },
							h(
								"div",
								{ style: settingsInlineRowStyle },
								h("span", { style: hostStyles.badge }, t("hostLogBadgeFull")),
								h(
									"button",
									{
										type: "button",
										style: settingsButtonStyle,
										onClick: () => openApprovalLog(),
									},
									t("hostLogOpenWindow"),
								),
							),
							h("div", { style: settingsDescStyle }, t("hostLogWindowHint")),
						)
					: h(
							"div",
							{ style: { ...settingsRowStyle, borderTop: "none", paddingTop: 0 } },
							h("div", { style: settingsStatusStyle }, t("hostLogDisabledHint")),
						),
				settingsToggleRow(t, {
					id: "dsh-approval-reason-dock-update-check",
					label: t("updateCheckLabel"),
					desc: t("updateCheckDesc"),
					riskOn: t("updateCheckRiskOn"),
					riskOff: t("updateCheckRiskOff"),
					checked: settings.updateCheck === true,
					onChange: (checked) => updateSettings({ updateCheck: checked }),
				}),
				updatePanel,
				h("div", { style: settingsDefaultStyle }, t("settingsDefaultNote")),
			);
		}

		/** Status line for the update check; auto-check failures stay silent. */
		function updateStatusText(t, state) {
			const result = state !== null && typeof state === "object" ? state.result : undefined;
			if (result === undefined || result === null) return "";
			if (result.status === "available") {
				return t("updateAvailable", { latest: result.latest, current: result.current, command: result.command });
			}
			if (result.status === "latest") {
				return t("updateUpToDate", { version: result.latest ?? result.current ?? PLUGIN_VERSION });
			}
			if (state.manual === true) return t("updateFailed", { error: result.error === undefined ? "unknown error" : String(result.error) });
			return "";
		}

		/** One approval-log row: time, tool, outcome, via and optional details. */
		function logEntryRow(t, entry) {
			const outcomeText =
				entry.outcome === "allowed-once"
					? t("logOutcomeAllowed")
					: entry.outcome === "rejected"
						? t("logOutcomeRejected")
						: typeof entry.decidedAt === "number"
							? t("logOutcomeUnknown")
							: t("logOutcomePending");
			const viaText = entry.via === "panel" ? t("logViaPanel") : t("logViaUnknown");
			return h(
				"div",
				{ key: entry.id, style: logEntryStyle },
				h(
					"div",
					{ style: logHeadStyle },
					h("span", { style: logMetaStyle }, formatLogTime(entry.askedAt)),
					h("span", null, entry.toolName === "" ? "?" : entry.toolName),
					h("span", { style: logMetaStyle }, outcomeText),
					h("span", { style: logMetaStyle }, viaText),
				),
				entry.sessionTitle !== undefined ? h("div", { style: logSubStyle }, t("logSession", { title: entry.sessionTitle })) : null,
				entry.reason !== undefined ? h("div", { style: logSubStyle }, t("logReasonPrefix", { text: entry.reason })) : null,
				entry.note !== undefined ? h("div", { style: logSubStyle }, t("logNotePrefix", { text: entry.note })) : null,
			);
		}

		/** One labelled checkbox plus its description and both risk lines. */
		function settingsToggleRow(t, options) {
			return h(
				"div",
				{ style: settingsRowStyle },
				h(
					"div",
					{ style: settingsHeadStyle },
					h("label", { htmlFor: options.id, style: settingsLabelStyle }, options.label),
					h("input", {
						id: options.id,
						type: "checkbox",
						checked: options.checked,
						style: settingsCheckboxStyle,
						"aria-label": t("settingsToggleAria", { name: options.label }),
						onChange: (event) => options.onChange(event.target.checked === true),
					}),
				),
				h("div", { style: settingsDescStyle }, options.desc),
				h(
					"div",
					{ style: settingsRiskStyle },
					h("div", { style: settingsRiskOnStyle }, options.riskOn),
					h("div", { style: settingsRiskOffStyle }, options.riskOff),
				),
			);
		}

		/* ----------------------------------------------------------- plugin */

		/**
		 * Localized settings nav label; a missing locale seat falls back to the
		 * raw key name so registration never throws.
		 */
		function settingsNavLabel(ctx) {
			try {
				if (ctx !== undefined && ctx !== null && ctx.locale !== undefined && ctx.locale !== null && typeof ctx.locale.bind === "function") {
					const t = ctx.locale.bind(NS);
					if (typeof t === "function") {
						const text = t("settingsNav");
						if (typeof text === "string" && text !== "") return text;
					}
				}
			} catch {
				// Fall through to the key name.
			}
			return "settingsNav";
		}

/* ------------------------------------------- 0.4.0 complete log (host half) */

		const HOST_API_BASE = "/dsh-approval-reason-dock";
		const HOST_LOG_PAGE_LIMIT = 500;
		const HOST_TREE_TURN_LIMIT = 120;
		const HOST_SESSION_LIMIT = 60;
		const HOST_POLL_MS = 5000;

		/** One same-origin host route URL; undefined params are omitted. */
		function hostUrl(route, params) {
			const search = new URLSearchParams();
			const source = params === undefined || params === null ? {} : params;
			for (const [key, value] of Object.entries(source)) {
				if (value === undefined || value === null) continue;
				search.set(key, String(value));
			}
			const query = search.toString();
			return HOST_API_BASE + "/" + route + (query === "" ? "" : "?" + query);
		}

		/** One JSON fetch that never throws; failures carry a short reason. */
		async function fetchHostJson(route, params) {
			if (typeof globalThis.fetch !== "function") return { ok: false, error: "fetch-unavailable" };
			try {
				const response = await globalThis.fetch(hostUrl(route, params), { credentials: "same-origin" });
				let body;
				try {
					body = await response.json();
				} catch {
					body = undefined;
				}
				if (response.status === 401 || response.status === 403) return { ok: false, error: "unauthorized", status: response.status };
				if (!response.ok) return { ok: false, error: (body !== undefined && body !== null && typeof body.error === "string" ? body.error : "http-" + response.status), status: response.status };
				return { ok: true, body };
			} catch (error) {
				return { ok: false, error: error instanceof Error ? error.message : String(error) };
			}
		}

		function clipText(text, max) {
			if (typeof text !== "string") return "";
			return text.length > max ? text.slice(0, max) + "…" : text;
		}

		/** Everything one host entry can be searched by. */
		function hostEntryText(entry) {
			if (entry === undefined || entry === null) return "";
			const parts = [
				entry.title,
				entry.toolName,
				entry.reason,
				entry.note,
				entry.outcome,
				entry.cause === undefined ? undefined : entry.cause.label,
				entry.cause === undefined ? undefined : entry.cause.detail,
				entry.operation === undefined ? undefined : entry.operation.summary,
				entry.operation === undefined ? undefined : entry.operation.command,
				entry.result === undefined ? undefined : entry.result.preview,
				entry.result === undefined ? undefined : entry.result.status,
			];
			return parts.filter((part) => typeof part === "string").join("\n").toLowerCase();
		}

		function hostEntryMatches(entry, query) {
			const needle = String(query ?? "").trim().toLowerCase();
			if (needle === "") return true;
			return hostEntryText(entry).includes(needle);
		}

		/** Turn-level search: user messages, final reply and nested approvals. */
		function hostTurnMatches(turn, query) {
			const needle = String(query ?? "").trim().toLowerCase();
			if (needle === "") return true;
			const messages = (turn.userMessages ?? []).map((message) => message.text ?? "").join("\n");
			const reply = turn.finalReply === undefined ? "" : turn.finalReply.text ?? "";
			if ((messages + "\n" + reply).toLowerCase().includes(needle)) return true;
			return (turn.approvals ?? []).some((entry) => hostEntryMatches(entry, needle));
		}

		function hostEntryPassesFilter(entry, filter) {
			if (filter === "rejected") return entry.outcome === "rejected";
			if (filter === "allowed") return entry.outcome === "allowed-once";
			if (filter === "note") return typeof entry.note === "string" && entry.note !== "";
			return true;
		}

		/** The phrase a reader can paste into the session's own find bar. */
		function pickSearchSnippet(entry) {
			if (entry === undefined || entry === null) return "";
			if (typeof entry.note === "string" && entry.note.trim() !== "") return entry.note.trim();
			const detail = entry.cause !== undefined && typeof entry.cause.detail === "string" ? entry.cause.detail.trim() : "";
			if (detail.length >= 8) return clipText(detail, 120);
			const command = entry.operation !== undefined && typeof entry.operation.command === "string" ? entry.operation.command : "";
			if (command !== "") return clipText(command.split(/\r?\n/).find((line) => line.trim() !== "") ?? command, 120);
			const summary = entry.operation !== undefined && typeof entry.operation.summary === "string" ? entry.operation.summary : "";
			if (summary !== "") return summary;
			return typeof entry.title === "string" ? entry.title : "";
		}

		function formatLatency(ms) {
			if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "";
			if (ms < 1000) return Math.round(ms) + " ms";
			if (ms < 60000) return (ms / 1000).toFixed(1) + " s";
			return Math.round(ms / 1000) + " s";
		}

		function shortSessionId(id) {
			const text = String(id ?? "");
			return text.length > 18 ? text.slice(0, 8) + "…" + text.slice(-6) : text;
		}

		function formatClock(ms) {
			if (typeof ms !== "number" || !Number.isFinite(ms)) return "";
			try {
				return new Date(ms).toLocaleString();
			} catch {
				return String(ms);
			}
		}

		/** Readable, schema-stable JSON for the complete log. */
		function formatHostLogExport(payload, now) {
			const source = payload === undefined || payload === null ? {} : payload;
			return JSON.stringify(
				{
					schema: 1,
					exportedAt: new Date(now ?? Date.now()).toISOString(),
					source: "host",
					fidelity: "full",
					session: source.session ?? undefined,
					totals: source.totals ?? undefined,
					entries: Array.isArray(source.entries) ? source.entries : [],
					turns: Array.isArray(source.turns) ? source.turns : undefined,
				},
				null,
				2,
			);
		}

		function escapeHtmlText(text) {
			return String(text ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
		}

		/**
		 * Standalone HTML log: no network, no build step. Data is embedded as
		 * JSON and rendered by a small script, so anchors and search keep working
		 * from `file://` (and `#ap-<id>` opens straight at one approval).
		 */
		function buildHtmlExport(payload) {
			const source = payload === undefined || payload === null ? {} : payload;
			const labels = source.labels ?? {};
			const data = {
				session: source.session ?? undefined,
				totals: source.totals ?? undefined,
				turns: Array.isArray(source.turns) ? source.turns : [],
				entries: Array.isArray(source.entries) ? source.entries : [],
				exportedAt: new Date(source.now ?? Date.now()).toISOString(),
			};
			const embedded = JSON.stringify(data).replace(/</g, "\\u003c");
			const title = escapeHtmlText((labels.title ?? "Approval log") + " · " + ((data.session && data.session.title) || (data.session && data.session.id) || ""));
			const strings = {
				all: labels.all ?? "All",
				rejected: labels.rejected ?? "Rejected",
				note: labels.note ?? "With note",
				search: labels.search ?? "Search",
				turn: labels.turn ?? "Turn {turn}",
				user: labels.user ?? "User",
				reply: labels.reply ?? "Final reply",
				approvals: labels.approvals ?? "Approvals",
				reason: labels.reason ?? "Reason",
				noteLabel: labels.noteLabel ?? "Note",
				command: labels.command ?? "Command",
				result: labels.result ?? "Result",
				details: labels.details ?? "Details",
				empty: labels.empty ?? "No approvals",
				exported: labels.exported ?? "Exported",
			};
			return (
				"<!doctype html>\n<html lang=\"zh\">\n<head>\n<meta charset=\"utf-8\">\n" +
				"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>" +
				title +
				"</title>\n<style>" +
				"body{margin:0;font:14px/1.55 -apple-system,'Segoe UI',system-ui,sans-serif;color:#1f2328;background:#f6f7f9}" +
				".wrap{display:grid;grid-template-columns:260px 1fr;gap:18px;max-width:1240px;margin:0 auto;padding:18px}" +
				"aside{position:sticky;top:18px;align-self:start;max-height:calc(100vh - 36px);overflow:auto;background:#fff;border:1px solid #d8dee4;border-radius:10px;padding:10px}" +
				"main{min-width:0}" +
				"h1{font-size:18px;margin:0 0 4px}" +
				".meta{color:#57606a;font-size:12px;margin-bottom:10px;word-break:break-all}" +
				".toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0 14px;position:sticky;top:0;background:#f6f7f9;padding:8px 0;z-index:2}" +
				"input[type=search]{flex:1;min-width:180px;padding:6px 8px;border:1px solid #d8dee4;border-radius:8px}" +
				"button{padding:5px 10px;border:1px solid #d8dee4;border-radius:8px;background:#fff;cursor:pointer}" +
				"button.on{background:#0969da;border-color:#0969da;color:#fff}" +
				".turn{background:#fff;border:1px solid #d8dee4;border-radius:12px;padding:12px;margin-bottom:14px}" +
				".turn h2{font-size:13px;margin:0 0 8px;color:#57606a;font-weight:600}" +
				".user-row{display:flex;justify-content:flex-end;margin:6px 0}" +
				".user{max-width:78%;white-space:pre-wrap;text-align:right;background:#eef6ff;border-right:3px solid #0969da;padding:6px 10px;border-radius:6px}" +
				".reply{white-space:pre-wrap;background:#f6f8fa;border-left:3px solid #bf8700;padding:6px 10px;border-radius:6px;margin:6px 0}" +
				".ap{border:1px solid #d8dee4;border-left:4px solid #1a7f37;border-radius:8px;padding:8px 10px;margin:8px 0;background:#fff}" +
				".ap.rejected{border-left-color:#cf222e}" +
				".ap.unknown{border-left-color:#bf8700}" +
				".ap.hit{outline:2px solid #0969da;outline-offset:2px}" +
				".ap-title{font-weight:600}" +
				".ap-sub{color:#57606a;font-size:12px;margin-top:2px;white-space:pre-wrap}" +
				".ap-actions{display:flex;gap:8px;margin-top:6px;flex-wrap:wrap}" +
				".ap-actions a,.ap-actions button{font-size:12px;padding:2px 8px}" +
				"pre{white-space:pre-wrap;word-break:break-word;background:#f6f8fa;padding:8px;border-radius:6px;max-height:320px;overflow:auto;font-size:12px}" +
				"aside a{display:block;padding:5px 6px;color:#1f2328;text-decoration:none;border-radius:6px;font-size:12px;border-bottom:1px solid #f0f2f4}" +
				"aside a:hover{background:#eef6ff}" +
				"aside .side-title{font-weight:600;font-size:12px;color:#57606a;margin:2px 0 6px}" +
				".hidden{display:none}" +
				"@media (max-width:820px){.wrap{grid-template-columns:1fr}aside{position:static;max-height:none}}" +
				"</style>\n</head>\n<body>\n<div class=\"wrap\">\n<aside id=\"side\"></aside>\n<main>\n<h1 id=\"doc-title\"></h1>\n<div class=\"meta\" id=\"doc-meta\"></div>\n" +
				"<div class=\"toolbar\">" +
				"<input id=\"q\" type=\"search\" placeholder=\"" +
				escapeHtmlText(strings.search) +
				"\">" +
				"<button data-filter=\"all\" class=\"on\">" +
				escapeHtmlText(strings.all) +
				"</button>" +
				"<button data-filter=\"rejected\">" +
				escapeHtmlText(strings.rejected) +
				"</button>" +
				"<button data-filter=\"note\">" +
				escapeHtmlText(strings.note) +
				"</button>" +
				"<span id=\"count\" class=\"meta\"></span>" +
				"</div>\n<div id=\"doc\"></div>\n</main>\n</div>\n" +
				"<script>\n" +
				"var DATA = " +
				embedded +
				";\n" +
				"var S = " +
				JSON.stringify(strings) +
				";\n" +
				"function esc(v){return String(v==null?'':v).replace(/[&<>\"']/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c];});}\n" +
				"function latency(ms){if(typeof ms!=='number'||!isFinite(ms)||ms<0)return '';if(ms<1000)return Math.round(ms)+' ms';if(ms<60000)return (ms/1000).toFixed(1)+' s';return Math.round(ms/1000)+' s';}\n" +
				"function entryText(e){return [e.title,e.toolName,e.reason,e.note,e.outcome,e.cause&&e.cause.label,e.cause&&e.cause.detail,e.operation&&e.operation.summary,e.operation&&e.operation.command,e.result&&e.result.preview,e.result&&e.result.status].filter(function(v){return typeof v==='string';}).join('\\n').toLowerCase();}\n" +
				"function approvalCard(e){\n" +
				"  var box=document.createElement('div');\n" +
				"  box.className='ap '+(e.outcome==='rejected'?'rejected':e.outcome==='allowed-once'?'allowed':'unknown');\n" +
				"  box.id='ap-'+e.approvalId;\n" +
				"  var title=document.createElement('div');title.className='ap-title';title.textContent=e.title||e.toolName||'';\n" +
				"  box.appendChild(title);\n" +
				"  var meta=document.createElement('div');meta.className='ap-sub';meta.textContent=[e.outcomeLabel,e.cause&&e.cause.label,latency(e.latencyMs)].filter(Boolean).join(' · ');\n" +
				"  box.appendChild(meta);\n" +
				"  var extra=[];\n" +
				"  if(e.cause&&e.cause.detail)extra.push({k:S.reason,v:e.cause.detail});\n" +
				"  if(e.note)extra.push({k:S.noteLabel,v:e.note});\n" +
				"  if(e.operation&&e.operation.summary)extra.push({k:S.reason,v:e.operation.summary});\n" +
				"  if(e.result&&e.result.status)extra.push({k:S.result,v:e.result.status+(e.result.preview?' · '+e.result.preview:'')});\n" +
				"  extra.forEach(function(pair){var line=document.createElement('div');line.className='ap-sub';line.textContent=pair.k+': '+pair.v;box.appendChild(line);});\n" +
				"  var actions=document.createElement('div');actions.className='ap-actions';\n" +
				"  var link=document.createElement('a');link.href='#ap-'+e.approvalId;link.textContent='#'+String(e.approvalId).slice(0,8);actions.appendChild(link);\n" +
				"  if(e.operation&&e.operation.command){var det=document.createElement('details');var sum=document.createElement('summary');sum.textContent=S.command;det.appendChild(sum);var pre=document.createElement('pre');pre.textContent=e.operation.command;det.appendChild(pre);actions.appendChild(det);}\n" +
				"  if(e.reason){var det2=document.createElement('details');var sum2=document.createElement('summary');sum2.textContent=S.details;det2.appendChild(sum2);var pre2=document.createElement('pre');pre2.textContent=e.reason;det2.appendChild(pre2);actions.appendChild(det2);}\n" +
				"  box.appendChild(actions);\n" +
				"  return box;\n" +
				"}\n" +
				"function render(){\n" +
				"  var session=DATA.session||{};\n" +
				"  document.getElementById('doc-title').textContent=(session.title||session.id||'');\n" +
				"  var meta=document.getElementById('doc-meta');\n" +
				"  meta.textContent=[session.id,session.cwd,DATA.exportedAt].filter(Boolean).join(' · ');\n" +
				"  var doc=document.getElementById('doc');doc.innerHTML='';\n" +
				"  var side=document.getElementById('side');side.innerHTML='';\n" +
				"  var title=document.createElement('div');title.className='side-title';title.textContent=S.approvals;side.appendChild(title);\n" +
				"  var total=0;\n" +
				"  DATA.turns.forEach(function(turn){\n" +
				"    var section=document.createElement('section');section.className='turn';section.id='turn-'+turn.turn;\n" +
				"    var head=document.createElement('h2');head.textContent=S.turn.replace('{turn}',turn.turn)+(turn.durationMs?' · '+latency(turn.durationMs):'');section.appendChild(head);\n" +
				"    (turn.userMessages||[]).forEach(function(message){var row=document.createElement('div');row.className='user-row';var div=document.createElement('div');div.className='user';div.textContent=message.text;row.appendChild(div);section.appendChild(row);});\n" +
				"    (turn.approvals||[]).forEach(function(entry){total++;section.appendChild(approvalCard(entry));var a=document.createElement('a');a.href='#ap-'+entry.approvalId;a.textContent='T'+turn.turn+' · '+(entry.title||entry.toolName||'');side.appendChild(a);});\n" +
				"    if(turn.finalReply){var reply=document.createElement('div');reply.className='reply';reply.textContent=turn.finalReply.text;section.appendChild(reply);}\n" +
				"    doc.appendChild(section);\n" +
				"  });\n" +
				"  document.getElementById('count').textContent=total+' / '+(DATA.totals?DATA.totals.approvals:total);\n" +
				"  applyFilter();\n" +
				"  jump();\n" +
				"}\n" +
				"var filter='all';\n" +
				"function applyFilter(){\n" +
				"  var q=(document.getElementById('q').value||'').trim().toLowerCase();\n" +
				"  var shown=0;\n" +
				"  DATA.turns.forEach(function(turn){\n" +
				"    var section=document.getElementById('turn-'+turn.turn);\n" +
				"    var any=false;\n" +
				"    (turn.approvals||[]).forEach(function(entry){\n" +
				"      var box=document.getElementById('ap-'+entry.approvalId);\n" +
				"      var okFilter=filter==='all'||(filter==='rejected'&&entry.outcome==='rejected')||(filter==='note'&&entry.note);\n" +
				"      var okQuery=q===''||entryText(entry).indexOf(q)>=0;\n" +
				"      var ok=okFilter&&okQuery;\n" +
				"      box.classList.toggle('hidden',!ok);\n" +
				"      if(ok){any=true;shown++;}\n" +
				"    });\n" +
				"    var texts=((turn.userMessages||[]).map(function(m){return m.text;}).join(' ')+' '+((turn.finalReply||{}).text||'')).toLowerCase();\n" +
				"    var textHit=q!==''&&texts.indexOf(q)>=0;\n" +
				"    section.classList.toggle('hidden', !(any||textHit));\n" +
				"  });\n" +
				"  document.getElementById('count').textContent=shown+' / '+(DATA.totals?DATA.totals.approvals:shown);\n" +
				"}\n" +
				"function jump(){\n" +
				"  var hash=(location.hash||'').slice(1);\n" +
				"  if(!hash)return;\n" +
				"  var el=document.getElementById(hash);\n" +
				"  if(!el)return;\n" +
				"  el.classList.add('hit');\n" +
				"  el.scrollIntoView({block:'center'});\n" +
				"  setTimeout(function(){el.classList.remove('hit');},2500);\n" +
				"}\n" +
				"document.getElementById('q').addEventListener('input',applyFilter);\n" +
				"Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'),function(button){\n" +
				"  button.addEventListener('click',function(){\n" +
				"    filter=button.getAttribute('data-filter');\n" +
				"    Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'),function(other){other.classList.toggle('on',other===button);});\n" +
				"    applyFilter();\n" +
				"  });\n" +
				"});\n" +
				"window.addEventListener('hashchange',jump);\n" +
				"render();\n" +
				"</script>\n</body>\n</html>\n"
			);
		}

		/** Blob download shared by both log exports; returns false when blocked. */
		function downloadTextFile(filename, mime, text) {
			try {
				if (
					typeof Blob !== "function" ||
					typeof URL === "undefined" ||
					typeof URL.createObjectURL !== "function" ||
					typeof document === "undefined" ||
					typeof document.createElement !== "function"
				) {
					return false;
				}
				const blob = new Blob([text], { type: mime });
				const url = URL.createObjectURL(blob);
				const anchor = document.createElement("a");
				anchor.href = url;
				anchor.download = filename;
				if (typeof anchor.click === "function") anchor.click();
				if (typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
				return true;
			} catch {
				return false;
			}
		}

		function delay(ms) {
			return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
		}

		/** Escape a value for an attribute selector. */
		function attributeValue(value) {
			return String(value ?? '').replace(/["\\]/g, '\\$&');
		}

		async function holdNodeInView(node, ms) {
			const end = Date.now() + ms;
			while (Date.now() < end) {
				scrollNodeIntoView(node);
				await delay(300);
			}
		}

		function scrollNodeIntoView(node) {
			try {
				node.scrollIntoView({ block: 'center', behavior: 'smooth' });
			} catch {
				try {
					node.scrollIntoView();
				} catch {
					/* scrolling is best effort */
				}
			}
		}

		/**
		 * Open the tool card: prefer explicit aria-expanded controls, then fall back
		 * to its header button so a card without disclosure attributes still opens.
		 */
		function openDisclosures(root, limit) {
			const clicked = [];
			try {
				const toggles = Array.from(root.querySelectorAll('[aria-expanded="false"]'));
				for (const toggle of toggles) {
					if (clicked.length >= limit) break;
					if (toggle.closest("a") !== null) continue;
					try {
						toggle.click();
						clicked.push({ kind: "aria", label: (toggle.textContent ?? "").trim().slice(0, 40) });
					} catch {
						/* a stubborn control must not stop the jump */
					}
				}
				if (clicked.length === 0) {
					const candidates = Array.from(root.querySelectorAll('button, [role="button"], summary'));
					for (const candidate of candidates) {
						if (clicked.length >= 1) break;
						if (candidate.closest("a") !== null) continue;
						const label = (candidate.textContent ?? "").trim();
						if (label.length > 120) continue;
						try {
							candidate.click();
							clicked.push({ kind: "header", label: label.slice(0, 40) });
						} catch {
							/* clicking is best effort */
						}
					}
				}
			} catch {
				/* reading the DOM is best effort */
			}
			return clicked;
		}

		/**
		 * Best-effort precise position: find the tool call that asked for this
		 * approval (data-chat-call-id), open its disclosure, and scroll it into
		 * view. Falls back to the owning turn (data-chat-turn) when the call node
		 * is not mounted yet. Read-only except for disclosure clicks.
		 */
		/** Viewport metrics for one conversation node, used by the jump report. */
		function nodeMetrics(node) {
			try {
				const scroller = document.querySelector('[data-conversation-scroll]');
				const rect = node.getBoundingClientRect();
				const scrollerRect = scroller === null ? null : scroller.getBoundingClientRect();
				return {
					rects: node.getClientRects().length,
					offsetParentNull: node.offsetParent === null,
					top: Math.round(rect.top),
					bottom: Math.round(rect.bottom),
					scrollTop: scroller === null ? null : Math.round(scroller.scrollTop),
					scrollHeight: scroller === null ? null : scroller.scrollHeight,
					clientHeight: scroller === null ? null : scroller.clientHeight,
					inView: scrollerRect === null ? null : rect.top >= scrollerRect.top - 4 && rect.bottom <= scrollerRect.bottom + 4,
				};
			} catch (error) {
				return { error: String(error) };
			}
		}

		/**
		 * A node inside a collapsed process group has no box, so scrolling it does
		 * nothing. Open the hidden ancestor first, then report whether it now has
		 * layout.
		 */
		/**
		 * Collapsed step groups keep their tool cards unmounted; clicking each group
		 * header brings the cards into the DOM so they can be found and opened.
		 */
		function expandTurnGroups(turnNode, limit) {
			const clicked = [];
			try {
				const seats = Array.from(turnNode.querySelectorAll('[data-step-process]')).slice(0, limit);
				for (const seat of seats) {
					const toggle = seat.querySelector('button[aria-expanded="false"], [role="button"][aria-expanded="false"]');
					if (toggle === null || toggle.closest("a") !== null) continue;
					try {
						toggle.click();
						clicked.push((toggle.textContent ?? "").trim().slice(0, 40));
					} catch {
						/* keep going */
					}
				}
			} catch {
				/* reading the DOM is best effort */
			}
			return clicked;
		}

		/** Compact DOM inventory for the jump report. */
		function revealInventory(turnNode) {
			try {
				const callIds = Array.from(document.querySelectorAll('[data-chat-call-id]')).map((element) => element.getAttribute('data-chat-call-id'));
				const turns = Array.from(document.querySelectorAll('[data-chat-turn]')).map((element) => element.getAttribute('data-chat-turn'));
				return {
					groups: turnNode.querySelectorAll('[data-chat-group-key]').length,
					buttons: turnNode.querySelectorAll('button, [role="button"], summary').length,
					callIdsInTurn: Array.from(turnNode.querySelectorAll('[data-chat-call-id]')).map((element) => element.getAttribute('data-chat-call-id')).slice(0, 10),
					callIdsInDoc: callIds.slice(0, 12),
					turnsInDoc: Array.from(new Set(turns)).slice(-24),
				};
			} catch (error) {
				return { error: String(error) };
			}
		}

		/** Click icon-only disclosure headers (the process group chevron). */
		function clickIconHeaders(turnNode, limit) {
			const clicked = [];
			try {
				const candidates = Array.from(turnNode.querySelectorAll('button, [role="button"], summary'));
				for (const candidate of candidates) {
					if (clicked.length >= limit) break;
					if (candidate.closest("a") !== null) continue;
					const label = (candidate.textContent ?? "").trim();
					if (label.length > 8) continue;
					try {
						candidate.click();
						clicked.push(label.slice(0, 20));
					} catch {
						/* keep going */
					}
				}
			} catch {
				/* best effort */
			}
			return clicked;
		}

		/**
		 * The chat binds useGroupAction to the member wrapper while it is hidden,
		 * so a click on that wrapper is what opens the enclosing step group.
		 */
		function expandHiddenProcesses(turnNode, limit) {
			const clicked = [];
			try {
				const hidden = Array.from(turnNode.querySelectorAll('[data-turn-process-hidden="true"]')).slice(0, limit);
				for (const node of hidden) {
					try {
						node.click();
						clicked.push('hidden-member');
					} catch {
						/* keep going */
					}
				}
			} catch {
				/* best effort */
			}
			return clicked;
		}

		async function ensureNodeVisible(node) {
			for (let attempt = 0; attempt < 6; attempt += 1) {
				if (node.getClientRects().length > 0) return true;
				const hidden = node.closest('[hidden], [data-turn-process-hidden="true"]');
				if (hidden === null) return false;
				const around = hidden.parentElement ?? hidden;
				const toggles = Array.from(around.querySelectorAll('[aria-expanded="false"], [role="button"], button')).slice(0, 6);
				let clicked = false;
				for (const toggle of toggles) {
					if (toggle.closest("a") !== null) continue;
					try {
						toggle.click();
						clicked = true;
					} catch {
						/* keep trying the next one */
					}
				}
				if (!clicked) return false;
				await delay(200);
			}
			return node.getClientRects().length > 0;
		}

		/**
		 * Locate the tool call that asked for this approval, open its disclosure,
		 * and hold it in view while the conversation finishes its own scrolling.
		 */
		/** The shell can keep a background copy of a conversation; use the visible one. */
		function findVisibleNode(selector) {
			let fallback = null;
			try {
				for (const node of Array.from(document.querySelectorAll(selector))) {
					if (fallback === null) fallback = node;
					const rect = node.getBoundingClientRect();
					if (rect.width === 0 && rect.height === 0) continue;
					const scroller = node.closest('[data-conversation-scroll]');
					if (scroller !== null && scroller.clientHeight > 0) return node;
				}
			} catch {
				/* best effort */
			}
			return fallback;
		}

		/** The shell restores its reading position after a session switch. */
		async function waitForScrollSettle(ms) {
			const end = Date.now() + ms;
			let last = null;
			let stable = 0;
			while (Date.now() < end) {
				const node = document.querySelector('[data-conversation-scroll]');
				const top = node === null ? null : Math.round(node.scrollTop);
				if (top !== null && top === last) stable += 150;
				else stable = 0;
				last = top;
				if (stable >= 600) return { top, settled: true };
				await delay(150);
			}
			return { top: last, settled: false };
		}

				/** Scroll one freshly queried node to the middle of the conversation. */
		function centerOnce(selector) {
			const node = findVisibleNode(selector);
			const scroller = node === null ? null : node.closest('[data-conversation-scroll]');
			if (node === null || scroller === null) return { found: false };
			const scrollerRect = scroller.getBoundingClientRect();
			const nodeRect = node.getBoundingClientRect();
			const height = Math.min(nodeRect.height, scroller.clientHeight);
			const delta = nodeRect.top - scrollerRect.top - (scroller.clientHeight - height) / 2;
			if (Math.abs(delta) > 8) scroller.scrollTop += delta;
			return {
				found: true,
				delta: Math.round(delta),
				scrollTop: Math.round(scroller.scrollTop),
				scrollHeight: scroller.scrollHeight,
				clientHeight: scroller.clientHeight,
				inView: nodeRect.top >= scrollerRect.top - 4 && nodeRect.bottom <= scrollerRect.bottom + 4,
			};
		}

		/**
		 * Keep a freshly queried node centred until the paged transcript settles.
		 * Returns the last sample so the jump can report where it landed.
		 */
		async function centerNode(selector, ms) {
			const samples = [];
			const end = Date.now() + ms;
			while (Date.now() < end) {
				const sample = centerOnce(selector);
				if (samples.length < 12) samples.push(sample);
				await delay(250);
			}
			return { samples, last: samples[samples.length - 1] ?? { found: false } };
		}

		/**
		 * Locate the tool call that asked for this approval, open its disclosure,
		 * and hold it in view while the paged transcript settles.
		 */
		async function revealApproval(turn, callId) {
			const report = { at: Date.now(), turn: turn ?? null, callId: callId ?? null, steps: [], ok: false, how: 'none' };
			const record = (step) => {
				report.steps.push(step);
				try {
					if (typeof globalThis.localStorage !== 'undefined' && globalThis.localStorage !== null) {
						globalThis.localStorage.setItem('dsh-approval-reason-dock:reveal:v1', JSON.stringify({ schema: 1, ...report }));
					}
				} catch {
					/* probe only */
				}
			};
			if (typeof document === 'undefined') return false;
			const callSelector = callId === undefined || callId === null ? undefined : '[data-chat-call-id="' + attributeValue(callId) + '"]';
			const turnSelector = turn === undefined || turn === null ? undefined : '[data-chat-turn="' + attributeValue(turn) + '"]';
			const deadline = Date.now() + 15000;
			let turnExpansions = 0;
			while (Date.now() < deadline) {
				if (callSelector !== undefined) {
					const node = findVisibleNode(callSelector);
					if (node !== null) {
						await ensureNodeVisible(node);
						const clicked = openDisclosures(node, 2);
						try {
							if (turn !== undefined && turn !== null) {
								const processButton = document.querySelector('button[data-turn-process="' + attributeValue(turn) + '"]');
								if (processButton !== null && processButton.getAttribute('data-open') === null && processButton.getAttribute('aria-expanded') !== 'true') {
									processButton.click();
									record({ step: 'turn-process-opened', turn });
								}
							}
						} catch {
							/* best effort */
						}
						await delay(200);
						const settle = await waitForScrollSettle(1200);
						record({ step: 'scroll-settled', top: settle.top, settled: settle.settled });
						const centered = await centerNode(callSelector, 2200);
						record({ step: 'call-centered', clicked, samples: centered.samples, last: centered.last });
						/* opening groups changes the layout after the first pass */
						await delay(500);
						const settled = await centerNode(callSelector, 1200);
						record({ step: 'call-settled', samples: settled.samples, last: settled.last });
						report.ok = settled.last.inView === true;
						report.how = 'call';
						try {
							const copies = Array.from(document.querySelectorAll(callSelector)).map((element) => {
								const rect = element.getBoundingClientRect();
								const scroller = element.closest('[data-conversation-scroll]');
								const scrollerRect = scroller === null ? null : scroller.getBoundingClientRect();
								return {
									rects: element.getClientRects().length,
									top: Math.round(rect.top),
									bottom: Math.round(rect.bottom),
									visible: element.offsetParent !== null,
									scrollerHeight: scroller === null ? null : scroller.clientHeight,
									scrollerTop: scrollerRect === null ? null : Math.round(scrollerRect.top),
									inThisScroller: scrollerRect === null ? null : rect.top >= scrollerRect.top - 4 && rect.bottom <= scrollerRect.bottom + 4,
								};
							});
							const scrollers = Array.from(document.querySelectorAll('[data-conversation-scroll]')).map((element) => ({
								clientHeight: element.clientHeight,
								scrollHeight: element.scrollHeight,
								top: Math.round(element.getBoundingClientRect().top),
								visible: element.getClientRects().length > 0,
							}));
							record({ step: 'copies', copies, scrollers });
						} catch (error) {
							record({ step: 'copies-error', message: String(error) });
						}
						await delay(1500);
						record({ step: 'drift', later: centerOnce(callSelector) });
						return report.ok;
					}
				}
				const turnNode = turnSelector === undefined ? null : findVisibleNode(turnSelector);
				if (turnNode !== null) {
					await ensureNodeVisible(turnNode);
					if (turnExpansions < 3) {
						const expandedGroups = expandTurnGroups(turnNode, 6);
						const clickedHeaders = [];
						const clickedHidden = expandHiddenProcesses(turnNode, 3);
						turnExpansions += 1;
						record({ step: 'expand-attempt', expandedGroups, clickedHeaders, clickedHidden, inventory: revealInventory(turnNode) });
						if (expandedGroups.length > 0 || clickedHeaders.length > 0 || clickedHidden.length > 0) {
							await delay(300);
							continue;
						}
					}
					const centered = await centerNode(turnSelector, 2500);
					record({ step: 'turn-centered', samples: centered.samples, last: centered.last });
					if (centered.last.inView === true) {
						report.ok = true;
						report.how = 'turn';
						return true;
					}
					await delay(200);
					continue;
				}
				const scroller = document.querySelector('[data-conversation-scroll]');
				if (scroller !== null) {
					const next = Math.max(0, scroller.scrollTop - Math.max(200, scroller.clientHeight * 4));
					if (next !== scroller.scrollTop) scroller.scrollTop = next;
				}
				await delay(350);
			}
			record({ step: 'timeout' });
			return false;
		}
		/* ---------------------------------------------- log window (theme-aware) */

		const LOG_TAB_ID = "dsh-approval-reason-dock:approval-log";
		const LOG_TAB_KIND = "approval-log";
		/** Set by `apply` when the right sidebar accepts our tab type. */
		let sidebarLogAvailable = false;
		let logTabOpener;

		function setLogTabOpener(opener) {
			logTabOpener = typeof opener === "function" ? opener : undefined;
		}

		/**
		 * Open the approval log where the shell prefers it: the right sidebar tab
		 * when available, otherwise the built-in window.
		 */
		function setSidebarLogAvailable(value) {
			sidebarLogAvailable = value === true;
		}

		function openApprovalLog() {
			if (sidebarLogAvailable === true && typeof logTabOpener === "function") {
				try {
					logTabOpener();
					if (getLogWindowState().open === true) setLogWindowState({ open: false });
					return "sidebar";
				} catch {
					if (getLogWindowState().open === true) setLogWindowState({ open: false });
					return "failed";
				}
			}
			setLogWindowState({ open: true, sessionId: undefined });
			return "window";
		}

		/** Body of the right-sidebar tab; the panel itself owns the layout. */
		function LogTabBody(props) {
			React.useEffect(() => {
				try {
					if (getLogWindowState().open === true) setLogWindowState({ open: false });
				} catch {
					/* the sidebar is the only surface that should stay open */
				}
			}, []);
			return h(
				"div",
				{ style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } },
				h(HostLogPanel, {
					t: props.t,
					uiSession: props.uiSession,
					uiWorkspace: props.uiWorkspace,
					useSessions: props.useSessions,
				}),
			);
		}

		let logWindowState = { open: false, sessionId: undefined };
		const logWindowListeners = new Set();

		function getLogWindowState() {
			return logWindowState;
		}

		function setLogWindowState(patch) {
			const source = patch === undefined || patch === null ? {} : patch;
			const next = { open: source.open === undefined ? logWindowState.open : source.open === true, sessionId: source.sessionId === undefined ? logWindowState.sessionId : source.sessionId };
			if (next.open === logWindowState.open && next.sessionId === logWindowState.sessionId) return next;
			logWindowState = next;
			for (const listener of Array.from(logWindowListeners)) {
				try {
					listener();
				} catch {
					/* a broken subscriber must not break the window */
				}
			}
			return next;
		}

		function subscribeLogWindow(listener) {
			if (typeof listener !== "function") return () => {};
			logWindowListeners.add(listener);
			return () => {
				logWindowListeners.delete(listener);
			};
		}

		function useLogWindowState() {
			return React.useSyncExternalStore(subscribeLogWindow, getLogWindowState, getLogWindowState);
		}

		const hostStyles = {
			backdrop: { position: "fixed", inset: 0, zIndex: 80, background: "rgba(0, 0, 0, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, pointerEvents: "auto" },
			window: { width: "min(1080px, 96vw)", height: "min(780px, 88vh)", display: "flex", flexDirection: "column", background: "var(--dsw-alias-bg-layer-1, #161616)", color: "var(--dsw-alias-label-primary, #e8e8e8)", border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)", borderRadius: 14, boxShadow: "0 18px 48px rgba(0, 0, 0, 0.45)", overflow: "hidden" },
			windowHeader: { display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid var(--dsw-alias-border-l2, #3a3a3a)", background: "var(--dsw-alias-bg-layer-2, #1e1e1e)" },
			body: { display: "flex", flexDirection: "column", minHeight: 0, flex: 1 },
			toolbar: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: "10px 14px 0" },
			scroll: { flex: 1, minHeight: 0, overflowY: "auto", padding: "10px 14px" },
			footer: { padding: "10px 14px 12px", borderTop: "1px solid var(--dsw-alias-border-l2, #3a3a3a)", background: "var(--dsw-alias-bg-layer-2, #1e1e1e)" },
			badge: { display: "inline-block", padding: "1px 8px", borderRadius: 999, border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)", fontSize: 12, color: "var(--dsw-alias-label-secondary, #b9b9b9)" },
			turn: { border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)", borderRadius: 12, padding: "10px 12px", marginBottom: 14, background: "var(--dsw-alias-bg-layer-2, #1e1e1e)" },
			turnHead: { fontSize: 13, color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontWeight: 600, marginBottom: 6 },
			userRow: { display: "flex", justifyContent: "flex-end", margin: "8px 0" },
			userBubble: { maxWidth: "78%", whiteSpace: "pre-wrap", textAlign: "right", background: "rgba(88, 143, 255, 0.16)", borderRight: "3px solid var(--dsw-alias-state-warn-label, #e0a45e)", borderRadius: 10, padding: "7px 11px" },
			reply: { whiteSpace: "pre-wrap", background: "var(--dsw-alias-bg-layer-1, #161616)", borderLeft: "3px solid var(--dsw-alias-border-l2, #3a3a3a)", borderRadius: 8, padding: "7px 11px", margin: "8px 0 2px" },
			card: { border: "1px solid var(--dsw-alias-border-l2, #3a3a3a)", borderLeft: "4px solid var(--dsw-alias-state-success-primary, #4ec9a0)", borderRadius: 10, padding: "8px 10px", margin: "8px 0", background: "var(--dsw-alias-bg-layer-1, #161616)" },
			meta: { color: "var(--dsw-alias-label-tertiary, #9a9a9a)", fontSize: 12, marginTop: 2, whiteSpace: "pre-wrap" },
			actions: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 },
			toast: { color: "var(--dsw-alias-label-secondary, #b9b9b9)", fontSize: 12, padding: "6px 14px 0" },
		};

		const hostCardStyle = hostStyles.card;
		const hostCardRejectedStyle = { ...hostStyles.card, borderLeftColor: "var(--dsw-alias-state-error-primary, #d06c6c)" };
		const hostCardUnknownStyle = { ...hostStyles.card, borderLeftColor: "var(--dsw-alias-state-warn-label, #e0a45e)" };
		const hostCardHitStyle = { outline: "2px solid var(--dsw-alias-label-primary, #e8e8e8)", outlineOffset: 2 };

		function hostCardStyleFor(entry, highlighted) {
			const base = entry.outcome === "rejected" ? hostCardRejectedStyle : entry.outcome === "allowed-once" ? hostCardStyle : hostCardUnknownStyle;
			return highlighted ? { ...base, ...hostCardHitStyle } : base;
		}

		/** Session titles from the shell's sessions store, when the slot provides it. */
		function useSessionTitleMap(useSessions, learned) {
			const snapshot = typeof useSessions === "function" ? useSessions((value) => value) : undefined;
			return React.useMemo(() => {
				const map = new Map();
				const byId = snapshot === undefined || snapshot === null ? undefined : snapshot.byId;
				if (byId !== undefined && byId !== null && typeof byId === "object") {
					for (const [id, info] of Object.entries(byId)) {
						const title = info === undefined || info === null || typeof info.title !== "string" ? undefined : info.title;
						if (title !== undefined && title !== "") map.set(id, title);
					}
				}
				if (learned !== undefined && learned !== null) for (const [id, title] of learned) if (title !== "" && !map.has(id)) map.set(id, title);
				return map;
			}, [snapshot, learned]);
		}

		function HostLogWindow(props) {
			const state = useLogWindowState();
			const t = props.t;
			if (state.open !== true) return null;
			const close = () => setLogWindowState({ open: false });
			return h(
				"div",
				{
					style: hostStyles.backdrop,
					onClick: (event) => {
						if (event !== undefined && event.target === event.currentTarget) close();
					},
				},
				h(
					"div",
					{ style: hostStyles.window, role: "dialog", "aria-modal": "true", "aria-label": t("hostLogWindowTitle") },
					h(
						"div",
						{ style: hostStyles.windowHeader },
						h("span", { style: { fontWeight: 600 } }, t("hostLogWindowTitle")),
						h("span", { style: hostStyles.badge }, t("hostLogBadgeFull")),
						h("button", { type: "button", style: { ...settingsButtonStyle, marginLeft: "auto" }, onClick: close }, t("hostLogClose")),
					),
					h(HostLogPanel, {
						t,
						uiSession: props.uiSession,
						uiWorkspace: props.uiWorkspace,
						useSessions: props.useSessions,
						initialSessionId: state.sessionId,
						onClose: close,
					}),
				),
			);
		}

		function HostLogPanel(props) {
			const t = props.t;
			const uiSession = props.uiSession;
			const uiWorkspace = props.uiWorkspace;
			const initial = props.initialData;
			const currentSessionId = useCurrentSessionId(uiSession === undefined || uiSession === null ? undefined : uiSession.current);
			const [sessions, setSessions] = React.useState(Array.isArray(initial?.sessions) ? initial.sessions : []);
			const [sessionId, setSessionId] = React.useState(initial?.sessionId ?? props.initialSessionId);
			const [status, setStatus] = React.useState(initial === undefined ? "loading" : "ready");
			const [error, setError] = React.useState(undefined);
			const [log, setLog] = React.useState(initial?.log);
			const [tree, setTree] = React.useState(initial?.tree);
			const [view, setView] = React.useState(props.initialView === "list" ? "list" : "tree");
			const [filter, setFilter] = React.useState("all");
			const [query, setQuery] = React.useState("");
			const [expandedId, setExpandedId] = React.useState(undefined);
			const [details, setDetails] = React.useState({});
			const [highlightId, setHighlightId] = React.useState(undefined);
			const [toast, setToast] = React.useState(undefined);
			const aliveRef = React.useRef(true);
			const stampRef = React.useRef(undefined);

			React.useEffect(() => {
				aliveRef.current = true;
				return () => {
					aliveRef.current = false;
				};
			}, []);

			const refresh = React.useCallback(async (target) => {
				if (target === undefined || target === null || target === "") return;
				setStatus("loading");
				setError(undefined);
				const [logResult, treeResult] = await Promise.all([
					fetchHostJson("log", { sessionId: target, limit: HOST_LOG_PAGE_LIMIT }),
					fetchHostJson("tree", { sessionId: target, turnLimit: HOST_TREE_TURN_LIMIT }),
				]);
				if (!aliveRef.current) return;
				if (logResult.ok !== true) {
					setStatus("failed");
					setError(logResult.error);
					return;
				}
				stampRef.current = logResult.body !== undefined && logResult.body.file !== undefined ? logResult.body.file.mtimeMs : undefined;
				setLog(logResult.body);
				setTree(treeResult.ok === true ? treeResult.body : undefined);
				setStatus("ready");
			}, []);

			React.useEffect(() => {
				if (initial !== undefined) return;
				let cancelled = false;
				void (async () => {
					const result = await fetchHostJson("sessions", { limit: HOST_SESSION_LIMIT });
					if (cancelled || !aliveRef.current) return;
					if (result.ok === true) setSessions(Array.isArray(result.body.sessions) ? result.body.sessions : []);
				})();
				return () => {
					cancelled = true;
				};
			}, [initial]);

			React.useEffect(() => {
				if (initial !== undefined) return;
				if (currentSessionId === undefined || sessionId !== undefined) return;
				setSessionId(currentSessionId);
			}, [initial, currentSessionId, sessionId]);

			React.useEffect(() => {
				if (initial !== undefined) return;
				if (sessionId === undefined && sessions.length > 0) setSessionId(sessions[0].id);
			}, [initial, sessions, sessionId]);

			React.useEffect(() => {
				if (initial !== undefined) return;
				if (sessionId === undefined) return;
				void refresh(sessionId);
			}, [initial, sessionId, refresh]);

			React.useEffect(() => {
				if (initial !== undefined) return;
				if (sessionId === undefined) return;
				const timer = globalThis.setInterval(() => {
					try {
						if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					} catch {
						/* polling is best effort */
					}
					void (async () => {
						const result = await fetchHostJson("stat", { sessionId });
						if (!aliveRef.current || result.ok !== true || result.body === undefined || result.body.file === undefined) return;
						if (result.body.file.mtimeMs !== stampRef.current) await refresh(sessionId);
					})();
				}, HOST_POLL_MS);
				return () => globalThis.clearInterval(timer);
			}, [initial, sessionId, refresh]);

			React.useEffect(() => {
				if (highlightId === undefined) return;
				try {
					if (typeof document !== "undefined" && typeof document.getElementById === "function") {
						const node = document.getElementById("ard-ap-" + highlightId);
						if (node !== null && typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "center" });
					}
				} catch {
					/* locating is best effort */
				}
				const timer = globalThis.setTimeout(() => setHighlightId(undefined), 2500);
				return () => globalThis.clearTimeout(timer);
			}, [highlightId, view, query, filter]);

			React.useEffect(() => {
				if (toast === undefined) return;
				const timer = globalThis.setTimeout(() => setToast(undefined), 4000);
				return () => globalThis.clearTimeout(timer);
			}, [toast]);

			const copyText = React.useCallback(
				async (text, message) => {
					try {
						if (typeof navigator !== "undefined" && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === "function") {
							await navigator.clipboard.writeText(text);
							setToast(t("hostLogCopied") + " · " + message);
							return;
						}
					} catch {
						/* fall through to the failure hint */
					}
					setToast(t("hostLogCopyFailed"));
				},
				[t],
			);

			const closeWindow = props.onClose;

			const openSession = React.useCallback(
				(target, turn, callId) => {
					try {
						if (uiWorkspace !== undefined && uiWorkspace !== null && typeof uiWorkspace.openSession === "function") {
							uiWorkspace.openSession(target);
							if (typeof closeWindow === "function" && getLogWindowState().open === true) closeWindow();
							setToast(t("hostLogSwitching"));
							void (async () => {
								let found = false;
								try {
									found = await revealApproval(turn, callId);
								} catch {
									found = false;
								}
								if (!aliveRef.current) return;
								setToast(found ? t("hostLogLocated", { turn: turn === undefined ? "?" : turn }) : t("hostLogFallback", { turn: turn === undefined ? "?" : turn }));
							})();
							return true;
						}
					} catch {
						/* navigation is best effort */
					}
					setToast(t("hostLogCopyFailed"));
					return false;
				},
				[closeWindow, t, uiWorkspace],
			);

			const loadDetail = React.useCallback(
				async (entry) => {
					if (entry === undefined) return;
					if (details[entry.approvalId] !== undefined) return;
					const result = await fetchHostJson("detail", { sessionId, approvalId: entry.approvalId });
					if (!aliveRef.current) return;
					if (result.ok === true && result.body !== undefined && result.body.entry !== undefined) {
						setDetails((previous) => ({ ...previous, [entry.approvalId]: result.body.entry }));
					} else {
						setDetails((previous) => ({ ...previous, [entry.approvalId]: entry }));
					}
				},
				[details, sessionId],
			);

			const onExport = React.useCallback(
				(kind) => {
					const session = (log !== undefined && log.session !== undefined ? log.session : undefined) ?? (tree !== undefined ? tree.session : undefined);
					const totals = (log !== undefined && log.totals !== undefined ? log.totals : undefined) ?? (tree !== undefined ? tree.totals : undefined);
					const entries = log !== undefined && Array.isArray(log.entries) ? log.entries : [];
					const turns = tree !== undefined && Array.isArray(tree.turns) ? tree.turns : [];
					const stamp = new Date().toISOString().replace(/[:.]/g, "-");
					if (kind === "json") {
						const ok = downloadTextFile("dsh-approval-log-" + stamp + ".json", "application/json", formatHostLogExport({ session, totals, entries, turns }));
						setToast(ok ? t("hostLogExportJson") : t("logExportFailed"));
						return;
					}
					const html = buildHtmlExport({
						session,
						totals,
						entries,
						turns,
						now: Date.now(),
						labels: {
							title: t("hostLogExportTitle"),
							all: t("logFilterAll"),
							rejected: t("logFilterRejected"),
							note: t("hostLogFilterNote"),
							search: t("hostLogSearch"),
							turn: t("hostLogTurn"),
							user: t("hostLogUser"),
							reply: t("hostLogFinalReply"),
							approvals: t("hostLogViewList"),
							reason: t("hostLogReason"),
							noteLabel: t("hostLogNote"),
							command: t("hostLogCommand"),
							result: t("hostLogResult"),
							details: t("hostLogDetail"),
							exported: t("hostLogExportTitle"),
						},
					});
					const ok = downloadTextFile("dsh-approval-log-" + stamp + ".html", "text/html;charset=utf-8", html);
					setToast(ok ? t("hostLogExportHtml") : t("logExportHtmlFailed"));
				},
				[log, tree, t],
			);

			const entries = log !== undefined && Array.isArray(log.entries) ? log.entries : [];
			const turns = tree !== undefined && Array.isArray(tree.turns) ? tree.turns : [];
			const unsupported = (log !== undefined && log.unsupported === true) || (tree !== undefined && tree.unsupported === true);
			const filteredEntries = entries.filter((entry) => hostEntryPassesFilter(entry, filter) && hostEntryMatches(entry, query));
			const filteredTurns = turns
				.map((turn) => ({ ...turn, approvals: (turn.approvals ?? []).filter((entry) => hostEntryPassesFilter(entry, filter) && hostEntryMatches(entry, query)) }))
				.filter((turn) => hostTurnMatches(turn, query) && ((turn.approvals ?? []).length > 0 || (turn.userMessages ?? []).length > 0 || turn.finalReply !== undefined));
			const sessionInfo = (log !== undefined ? log.session : undefined) ?? (tree !== undefined ? tree.session : undefined);
			const totals = (log !== undefined ? log.totals : undefined) ?? (tree !== undefined ? tree.totals : undefined);
			const matchCount = view === "tree" ? filteredTurns.reduce((sum, turn) => sum + (turn.approvals ?? []).length, 0) : filteredEntries.length;

			const learnedTitles = React.useMemo(() => {
				const map = new Map();
				for (const session of sessions) {
					if (session !== undefined && session !== null && typeof session.title === "string" && session.title !== "") map.set(session.id, session.title);
				}
				if (log !== undefined && log.session !== undefined && typeof log.session.title === "string" && log.session.title !== "") map.set(log.session.id, log.session.title);
				if (tree !== undefined && tree.session !== undefined && typeof tree.session.title === "string" && tree.session.title !== "") map.set(tree.session.id, tree.session.title);
				return map;
			}, [sessions, log, tree]);
			const titles = useSessionTitleMap(props.useSessions, learnedTitles);
			const labelOf = (id) => {
				const title = titles.get(id);
				return typeof title === "string" && title !== "" ? title : shortSessionId(id);
			};

			const selectionOptions =
				sessions.length > 0
					? sessions
					: sessionId === undefined
						? []
						: [{ id: sessionId, mtimeMs: undefined }];

			const locate = (entry) => {
				setFilter("all");
				setQuery("");
				setView("tree");
				setHighlightId(entry.approvalId);
				setToast(t("hostLogLocated", { turn: entry.turn ?? "?" }));
			};

			const renderCard = (entry, options) => {
				const expanded = expandedId === entry.approvalId;
				const detail = details[entry.approvalId];
				const shown = detail !== undefined ? detail : entry;
				const turn = entry.turn ?? options?.turn;
				return h(
					"article",
					{
						key: entry.approvalId,
						id: "ard-ap-" + entry.approvalId,
						style: hostCardStyleFor(entry, highlightId === entry.approvalId),
						"data-approval-id": entry.approvalId,
					},
					h("div", { style: { fontWeight: 600 } }, entry.title ?? entry.toolName ?? ""),
					h(
						"div",
						{ style: hostStyles.meta },
						[entry.outcomeLabel, entry.cause === undefined ? undefined : entry.cause.label, formatLatency(entry.latencyMs), entry.turn === undefined ? undefined : t("hostLogTurn", { turn: entry.turn })]
							.filter((part) => typeof part === "string" && part !== "")
							.join(" · "),
					),
					entry.cause !== undefined && typeof entry.cause.detail === "string" && entry.cause.detail !== ""
						? h("div", { style: hostStyles.meta }, t("hostLogReason") + "：" + entry.cause.detail)
						: null,
					typeof entry.note === "string" && entry.note !== "" ? h("div", { style: hostStyles.meta }, t("hostLogNote") + "：" + entry.note) : null,
					entry.result !== undefined && typeof entry.result.status === "string"
						? h("div", { style: hostStyles.meta }, t("hostLogResult") + "：" + entry.result.status + (typeof entry.result.preview === "string" && entry.result.preview !== "" ? " · " + entry.result.preview : ""))
						: null,
					h(
						"div",
						{ style: hostStyles.actions },
						h(
							"button",
							{
								type: "button",
								style: settingsButtonStyle,
								onClick: () => {
									const next = expanded ? undefined : entry.approvalId;
									setExpandedId(next);
									if (next !== undefined) void loadDetail(entry);
								},
							},
							expanded ? t("hostLogHideDetail") : t("hostLogDetail"),
						),
						h("button", { type: "button", style: settingsButtonStyle, onClick: () => void copyText(pickSearchSnippet(entry), t("hostLogCopySnippet")) }, t("hostLogCopySnippet")),
						view === "list" ? h("button", { type: "button", style: settingsButtonStyle, onClick: () => locate(entry) }, t("hostLogLocate")) : null,
						turn === undefined ? null : h("button", { type: "button", style: settingsButtonStyle, onClick: () => { setExpandedId(entry.approvalId); void loadDetail(entry); openSession(sessionId, turn, entry.callId); } }, t("hostLogOpenSession")),
					),
					expanded
						? h(
								"div",
								{ style: { marginTop: 6 } },
								typeof shown.reason === "string" && shown.reason !== "" ? h("pre", { style: { whiteSpace: "pre-wrap" } }, shown.reason) : null,
								shown.operation !== undefined && typeof shown.operation.command === "string" && shown.operation.command !== ""
									? h("pre", { style: { whiteSpace: "pre-wrap" } }, shown.operation.command)
									: null,
								shown.result !== undefined && typeof shown.result.full === "string" && shown.result.full !== ""
									? h("pre", { style: { whiteSpace: "pre-wrap", maxHeight: 320, overflow: "auto" } }, shown.result.full)
									: null,
							)
						: null,
				);
			};

			let body;
			if (status === "loading" && log === undefined) body = h("div", { style: settingsStatusStyle }, t("hostLogLoading"));
			else if (status === "failed") body = h("div", { style: settingsRiskOffStyle }, t("hostLogFailed", { error: String(error) }));
			else if (unsupported) body = h("div", { style: settingsRiskOffStyle }, t("hostLogUnsupported", { reason: String((log !== undefined && log.reason) || (tree !== undefined && tree.reason) || "") }));
			else if (view === "tree") {
				body =
					filteredTurns.length === 0
						? h("div", { style: settingsStatusStyle }, t("hostLogEmpty"))
						: h(
								"div",
								null,
								filteredTurns.map((turn) =>
									h(
										"section",
										{ key: "turn-" + turn.turn, id: "ard-turn-" + turn.turn, style: hostStyles.turn },
										h(
											"div",
											{ style: hostStyles.turnHead },
											t("hostLogTurn", { turn: turn.turn }) + (turn.durationMs === undefined ? "" : " · " + formatLatency(turn.durationMs)) + (typeof turn.endReason === "string" ? " · " + turn.endReason : ""),
										),
										(turn.userMessages ?? []).map((message, index) => h("div", { key: "u" + index, style: hostStyles.userRow }, h("div", { style: hostStyles.userBubble }, message.text))),
										(turn.approvals ?? []).map((entry) => renderCard(entry, { turn: turn.turn })),
										turn.finalReply === undefined ? null : h("div", { style: hostStyles.reply }, turn.finalReply.text),
									),
								),
							);
			} else {
				body =
					filteredEntries.length === 0
						? h("div", { style: settingsStatusStyle }, t("hostLogEmpty"))
						: h("div", null, filteredEntries.map((entry) => renderCard(entry)));
			}

			const filterButtons = [
				["all", t("logFilterAll")],
				["allowed", t("logFilterAllowed")],
				["rejected", t("logFilterRejected")],
				["note", t("hostLogFilterNote")],
			];

			return h(
				"div",
				{ style: hostStyles.body },
				h(
					"div",
					{ style: hostStyles.toolbar },
					h("span", { style: settingsLabelStyle }, t("hostLogSession")),
					h(
						"select",
						{
							style: { maxWidth: 360, padding: "4px 6px" },
							value: sessionId ?? "",
							"aria-label": t("hostLogSession"),
							onChange: (event) => {
								setSessionId(event.target.value);
								setLog(undefined);
								setTree(undefined);
								setDetails({});
								setExpandedId(undefined);
							},
						},
						selectionOptions.map((session) => h("option", { key: session.id, value: session.id }, labelOf(session.id) + (typeof session.approvals === "number" ? " · " + t("hostLogApprovalsCount", { count: session.approvals }) : "") + (session.mtimeMs === undefined ? "" : " · " + formatClock(session.mtimeMs)))),
					),
					h("button", { type: "button", style: settingsButtonStyle, onClick: () => void refresh(sessionId) }, t("hostLogRefresh")),
					[
						["tree", t("hostLogViewTree")],
						["list", t("hostLogViewList")],
					].map(([value, label]) =>
						h(
							"button",
							{
								key: value,
								type: "button",
								style: view === value ? settingsButtonActiveStyle : settingsButtonStyle,
								"aria-pressed": view === value,
								onClick: () => setView(value),
							},
							label,
						),
					),
				),
				h(
					"div",
					{ style: hostStyles.toolbar },
					filterButtons.map(([value, label]) =>
						h(
							"button",
							{
								key: "f-" + value,
								type: "button",
								style: filter === value ? settingsButtonActiveStyle : settingsButtonStyle,
								"aria-pressed": filter === value,
								onClick: () => setFilter(value),
							},
							label,
						),
					),
					h("input", {
						type: "search",
						style: { flex: 1, minWidth: 180, padding: "5px 8px" },
						placeholder: t("hostLogSearch"),
						"aria-label": t("hostLogSearch"),
						value: query,
						onChange: (event) => setQuery(event.target.value),
					}),
					h("span", { style: hostStyles.meta }, t("hostLogMatches", { count: matchCount })),
				),
				h("div", { style: { ...hostStyles.meta, padding: "8px 14px 0" } },
					[
						sessionInfo === undefined ? undefined : sessionInfo.title ?? shortSessionId(sessionInfo.id),
						totals === undefined ? undefined : t("hostLogTotal", { approvals: totals.approvals, turns: totals.turns, tools: totals.tools }),
						log !== undefined && log.decode !== undefined ? log.decode.ms + " ms" : undefined,
					]
						.filter((part) => typeof part === "string" && part !== "")
						.join(" · "),
				),
				h("div", { style: hostStyles.scroll }, body),
				toast === undefined ? null : h("div", { style: hostStyles.toast }, toast),
				h(
					"div",
					{ style: hostStyles.footer },
					h(
						"div",
						{ style: logActionsStyle },
						h("button", { type: "button", style: settingsButtonStyle, onClick: () => onExport("html") }, t("hostLogExportHtml")),
						h("button", { type: "button", style: settingsButtonStyle, onClick: () => onExport("json") }, t("hostLogExportJson")),
						h("button", { type: "button", style: settingsButtonStyle, onClick: () => void copyText(String(sessionId ?? ""), t("hostLogCopySession")) }, t("hostLogCopySession")),
					),
					h("div", { style: { ...settingsDescStyle, marginTop: 4 } }, t("hostLogExportHint")),
				),
			);
		}


		/**
		 * Temporary detector: records the conversation clicks the operator makes and
		 * every attribute flip that follows, so the real disclosure control (and the
		 * attribute that changes) can be read back from localStorage.
		 */
		function installToggleDetector() {
			try {
				if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return;
				if (globalThis.__ardToggleDetector === true) return;
				globalThis.__ardToggleDetector = true;
				const KEY = 'dsh-approval-reason-dock:toggle:v1';
				const append = (entry) => {
					try {
						const raw = globalThis.localStorage.getItem(KEY);
						const list = raw === null ? [] : JSON.parse(raw);
						list.push(entry);
						while (list.length > 80) list.shift();
						globalThis.localStorage.setItem(KEY, JSON.stringify(list));
					} catch {
						/* detector only */
					}
				};
				const describe = (element) => ({
					tag: element.tagName === undefined ? undefined : element.tagName.toLowerCase(),
					cls: String(element.className ?? '').slice(0, 70),
					attrs: Array.from(element.attributes ?? [])
						.filter((attribute) => attribute.name.startsWith('data-') || attribute.name === 'aria-expanded' || attribute.name === 'role')
						.map((attribute) => attribute.name + '=' + String(attribute.value).slice(0, 40)),
					text: (element.textContent ?? '').trim().slice(0, 50),
				});
				document.addEventListener('click', (event) => {
					try {
						const target = event.target;
						if (target === null || target.closest === undefined) return;
						if (target.closest('[data-conversation-scroll]') === null) return;
						const chain = [];
						let node = target;
						for (let depth = 0; depth < 4 && node !== null; depth += 1) {
							chain.push(describe(node));
							node = node.parentElement;
						}
						append({ kind: 'click', at: Date.now(), chain });
					} catch {
						/* detector only */
					}
				}, true);
				const observer = new MutationObserver((mutations) => {
					for (const mutation of mutations) {
						try {
							if (mutation.type !== 'attributes') continue;
							const element = mutation.target;
							if (element === null || element.closest === undefined) continue;
							if (element.closest('[data-conversation-scroll]') === null) continue;
							append({
								kind: 'attr',
								at: Date.now(),
								attribute: mutation.attributeName,
								value: element.getAttribute(mutation.attributeName),
								turn: element.getAttribute('data-turn-process') ?? element.closest('[data-chat-turn]')?.getAttribute('data-chat-turn'),
								target: describe(element),
							});
						} catch {
							/* detector only */
						}
					}
				});
				observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['aria-expanded', 'data-open', 'data-turn-process-hidden', 'class', 'hidden'] });
				append({ kind: 'installed', at: Date.now() });
			} catch {
				/* detector only */
			}
		}
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "approval-reason-dock: dictionaries");
			installToggleDetector();
			/*
			 * The right sidebar is the preferred home: one docked tab per session.
			 * A shell without the sidebar services keeps using the built-in window (no
			 * registration step is user visible; the fallback is the same window as
			 * before).
			 */
			try {
				if (ctx.sidebarRightTabs !== undefined && ctx.sidebarRightTabs !== null && typeof ctx.sidebarRightTabs.register === "function") {
					const translate = (() => {
						try {
							return ctx.locale.bind(NS);
						} catch {
							return undefined;
						}
					})();
					const label = translate === undefined ? "审批日志" : translate("hostLogWindowTitle");
					ctx.effect(
						() => ctx.sidebarRightTabs.register({ id: LOG_TAB_ID, kind: LOG_TAB_KIND, title: () => label, keepMounted: true }),
						"approval-reason-dock: log tab type",
					);
					ctx.slots.inject("sidebar.right.pane.tab", () =>
						ctx.slots.register(
							{
								name: "sidebar.right.pane.tab",
								key: LOG_TAB_ID,
								locale: NS,
								inject: () => ({ uiSession: ctx.uiSession, uiWorkspace: ctx.uiWorkspace }),
							},
							LogTabBody,
						),
					);
					sidebarLogAvailable = true;
					setLogTabOpener(() => {
						try {
							const binding = (() => {
								try {
									const current = ctx.uiSession === undefined || ctx.uiSession === null ? undefined : ctx.uiSession.current;
									const snapshot = current !== undefined && current !== null && typeof current.getSnapshot === "function" ? current.getSnapshot() : undefined;
									return snapshot !== undefined && snapshot !== null && typeof snapshot.key === "string" ? snapshot.key : undefined;
								} catch {
									return undefined;
								}
							})();
							if (binding !== undefined && typeof ctx.sidebarRight.openTabIn === "function") ctx.sidebarRight.openTabIn(binding, LOG_TAB_KIND);
							else ctx.sidebarRight.openTab(LOG_TAB_KIND);
							if (result !== null && typeof result === "object" && typeof result.then === "function") {
							}
						} catch (error) {
							throw error;
						}
					});
				} else {
				}
			} catch (error) {
				console.warn("[dsh-approval-reason-dock] sidebar log tab unavailable:", error);
			}
			ctx.slots.inject("shell.overlay", () =>
				ctx.slots.register(
					{
						name: "shell.overlay",
						id: "approval-reason-dock",
						order: 20,
						locale: NS,
						inject: () => ({ remote: ctx.remote, uiSession: ctx.uiSession, uiWorkspace: ctx.uiWorkspace }),
					},
					ApprovalReasonDock,
				),
			);
			ctx.slots.inject("settings.section", () =>
				ctx.slots.register(
					{
						name: "settings.section",
						id: NS,
						order: 60,
						label: () => settingsNavLabel(ctx),
						locale: NS,
						inject: () => ({ uiSession: ctx.uiSession, uiWorkspace: ctx.uiWorkspace }),
					},
					SettingsSection,
				),
			);
		}

		exports.apply = apply;
		// Client SERVICE names, not package names. Cordis matches dotted paths:
		// "remote" grants ctx.remote, "remote.session" grants ctx.remote.session
		// (prompt lives there), and "uiSession" grants ctx.uiSession.
		exports.inject = ["slots", "locale", "remote", "remote.session", "uiSession", "uiWorkspace", "sidebarRight", "sidebarRightTabs"];
		/* Test-only surface: the sandbox harness drives these without a browser. */
		exports.__internals = {
			normalizeReason,
			errorText,
			deliverReason,
			firstApproval,
			approvalFromStatus,
			answerApproval,
			allowApproval,
			rejectApproval,
			sessionTitleOf,
			recallDraft,
			rememberDraft,
			// 0.2.0 settings store + settings section
			SETTINGS_KEY,
			DEFAULT_SETTINGS,
			getSettings,
			updateSettings,
			subscribe,
			readStoredSettings,
			syncSettingsFromStorage,
			handleStorageEvent,
			SettingsSection,
			settingsNavLabel,
			// 0.3.0 delivered notices
			normalizeNoticeMs,
			NOTICE_MAX,
			NOTICE_WARN_ICON,
			pushNotice,
			noticeTextKey,
			// 0.3.0 approval log
			LOG_KEY,
			LOG_SCHEMA_VERSION,
			LOG_MAX_TOTAL,
			LOG_MAX_PER_SESSION,
			LOG_MAX_TEXT,
			readStoredLog,
			getLogEntries,
			subscribeLog,
			recordLogAsked,
			recordLogDecided,
			recordLogSessionTitle,
			shouldRecordLostApproval,
			clearLog,
			handleLogStorageEvent,
			filterLogEntries,
			formatLogExport,
			formatLogTime,
			// 0.3.0 update checker
			PLUGIN_VERSION,
			UPDATE_REGISTRY_URL,
			UPDATE_COMMAND,
			UPDATE_AUTO_INTERVAL_MS,
			parseSemver,
			compareSemver,
			semverGt,
			checkForUpdate,
			runUpdateCheck,
			getCachedUpdate,
			// shared internals
			truncateText,
			zh,
			en,
			ApprovalReasonDock,
			deliveredNoticeBlock,
			// 0.4.0 host log helpers (test surface)
			hostUrl,
			hostEntryMatches,
			hostTurnMatches,
			hostEntryPassesFilter,
			pickSearchSnippet,
			formatLatency,
			formatHostLogExport,
			buildHtmlExport,
			downloadTextFile,
			HostLogPanel,
			HostLogWindow,
			LogTabBody,
			LOG_TAB_ID,
			LOG_TAB_KIND,
			openApprovalLog,
			setSidebarLogAvailable,
			revealApproval,
			openDisclosures,
			setLogTabOpener,
			hostStyles,
			useSessionTitleMap,
			getLogWindowState,
			setLogWindowState,
			subscribeLogWindow,
		};
		return module.exports;
	},
});
