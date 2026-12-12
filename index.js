/**
 * Host half of dsh-approval-reason-dock (0.4.3).
 *
 * Mostly read-only. Registers same-origin GET routes that decode this machine's
 * session logs (`$DSH_HOME/sessions/<workspace>/<session>/session.v4.jsonl.zstd`)
 * into approval log entries for the settings panel, plus one authenticated
 * `POST /update` route that installs a newer published version of this plugin
 * (download → verify → backup → copy, restoring the backup on failure). Nothing
 * is scanned in the background, and every route reuses DSH's own browser
 * authentication (`connection.requestRejection`).
 *
 * The browser half (`./client`) owns the UI and stays fully functional when the
 * host half is unavailable (it then shows the partial log kept in localStorage).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const PREFIX = "/dsh-approval-reason-dock";
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const SESSION_ID_RE = /^[A-Za-z0-9._-]+$/;
const SESSION_LOG_RE = /^session(?:\.v(\d+))?\.jsonl\.zstd$/;
const NOTE_PREFIXES = ["（审批同意说明）", "（审批拒绝理由）", "(approval allow note)", "(approval rejection reason)"];
const MAX_FIELD = 500;
const MAX_REASON_PREVIEW = 200;
const MAX_RESULT_PREVIEW = 400;
const MAX_RESULT_STORE = 20000;
const MAX_COMMAND = 8000;
const MAX_USER_TEXT = 4000;
const MAX_REPLY_TEXT = 6000;
const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 100;
const CACHE_ENTRIES = 8;

/* ------------------------------------------------------------------ paths */

function dshHome() {
  const env = process.env.DSH_HOME;
  if (typeof env === "string" && env !== "") return env;
  return path.join(os.homedir(), ".dsh");
}

function sessionsRoot() {
  return path.join(dshHome(), "sessions");
}

/* ------------------------------------------------------------------ helpers */

function clip(value, max = MAX_FIELD) {
  if (typeof value !== "string") return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

function firstLine(text, max) {
  if (typeof text !== "string") return "";
  const line = text.split(/\r?\n/).find((candidate) => candidate.trim() !== "") ?? "";
  return line.length > max ? line.slice(0, max) + "…" : line;
}

function stripNotePrefix(text) {
  return String(text)
    .replace(/^（审批同意说明）\s*/, "")
    .replace(/^（审批拒绝理由）\s*/, "")
    .replace(/^\(approval allow note\)\s*/i, "")
    .replace(/^\(approval rejection reason\)\s*/i, "");
}

function blocksText(blocks) {
  const out = [];
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block?.type === "text" && typeof block.text === "string") out.push(block.text);
  }
  return out.join("\n").trim();
}

function noteOfEvent(event) {
  const data = event.data ?? {};
  if (event.type === "user/message") {
    const text = blocksText(data.content);
    if (text !== "" && NOTE_PREFIXES.some((prefix) => text.includes(prefix))) return text;
    return undefined;
  }
  if (event.type !== "agent/inbox/spliced") return undefined;
  for (const message of Array.isArray(data.inserted) ? data.inserted : []) {
    if (message?.role !== "user") continue;
    const text = blocksText(message.content);
    if (text !== "" && NOTE_PREFIXES.some((prefix) => text.includes(prefix))) return text;
  }
  return undefined;
}

function summarizePwsh(command) {
  if (typeof command !== "string") return "";
  const lines = command.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
  const meaningful = lines.find((line) => !/^\$ErrorActionPreference\s*=/.test(line) && !/^\$ProgressPreference\s*=/.test(line) && !/^(?:cd|Set-Location)\s+/i.test(line) && !/^\$[A-Za-z_]\w*\s*=/.test(line));
  return firstLine(meaningful ?? lines[0] ?? "", 180);
}

function summarizeOperation(name, args) {
  const pathOf = (value) => (typeof value === "string" && value !== "" ? value : undefined);
  const tool = name ?? "unknown";
  const safe = args ?? {};
  if (tool === "write") {
    const target = pathOf(safe.file_path);
    const bytes = typeof safe.content === "string" ? Buffer.byteLength(safe.content, "utf8") : undefined;
    return { tool, target, summary: `写入 ${target ?? "(未知路径)"}${bytes === undefined ? "" : `（内容 ${bytes} B）`}` };
  }
  if (tool === "edit") {
    const target = pathOf(safe.file_path);
    const oldLength = typeof safe.old_string === "string" ? safe.old_string.length : undefined;
    const newLength = typeof safe.new_string === "string" ? safe.new_string.length : undefined;
    return {
      tool,
      target,
      summary: `编辑 ${target ?? "(未知路径)"}${oldLength === undefined || newLength === undefined ? "" : `（${oldLength} → ${newLength} 字符）`}`,
    };
  }
  if (tool === "pwsh" || tool === "bash") {
    const command = summarizePwsh(safe.command);
    return { tool, summary: `执行命令：${command === "" ? "(无 command)" : command}`, command: typeof safe.command === "string" ? clip(safe.command, MAX_COMMAND) : undefined };
  }
  if (tool === "read") {
    const target = pathOf(safe.file_path) ?? pathOf(safe.path);
    return { tool, target, summary: `读取 ${target ?? "(未知路径)"}` };
  }
  if (tool === "grep") return { tool, summary: `搜索 ${JSON.stringify(safe.pattern ?? "")}${safe.path === undefined ? "" : ` @ ${safe.path}`}` };
  if (tool === "glob") return { tool, summary: `匹配 ${JSON.stringify(safe.pattern ?? "")}${safe.path === undefined ? "" : ` @ ${safe.path}`}` };
  const preferredKeys = ["file_path", "path", "command", "pattern", "query", "question", "url", "target", "text"];
  const preferred = preferredKeys.find((key) => typeof safe[key] === "string" && safe[key] !== "");
  if (preferred !== undefined) return { tool, summary: `${tool}：${firstLine(safe[preferred], 140)}` };
  const keys = Object.keys(safe).slice(0, 4);
  return { tool, summary: `${tool}${keys.length === 0 ? "" : `（参数：${keys.join(", ")}）`}` };
}

function classifyCause(reason) {
  if (typeof reason !== "string" || reason.trim() === "") return { kind: "policy-ask", label: "策略要求", detail: "" };
  const escalation = /^escalate sandbox to ([^:：]+)[:：]\s*([\s\S]*)$/.exec(reason);
  if (escalation !== null) return { kind: "sandbox-escalation", label: `权限升级 → ${escalation[1]}`, detail: escalation[2].trim() };
  const autoReview = /^Auto review denied tool\s+"([^"]+)"\s*[:：]\s*([\s\S]*)$/.exec(reason);
  if (autoReview !== null) return { kind: "auto-review-denial", label: `自动审核意见（建议拒绝，${autoReview[1]}）`, detail: autoReview[2].trim() };
  return { kind: "other", label: "审批原因", detail: reason.trim() };
}

function outcomeText(outcome) {
  if (outcome === "allowed-once") return "允许";
  if (outcome === "rejected") return "拒绝";
  if (outcome === "cancelled") return "取消";
  if (outcome === "unavailable") return "不可用";
  return "待定";
}

/* ------------------------------------------------------------------ files */

// The sessions root is canonicalized once; descendants must resolve to their own paths.
// Windows junctions can appear as directories in metadata.
function isDirectSessionPath(target) {
  return path.relative(target, fs.realpathSync.native(target)) === "";
}

function selectSessionLog(directory, names) {
  const candidates = [];
  for (const name of names) {
    const match = SESSION_LOG_RE.exec(name);
    if (match !== null) candidates.push({ name, version: match[1] === undefined ? 0 : Number(match[1]) });
  }
  if (candidates.length === 0) return { error: "session-log-missing" };
  candidates.sort((left, right) => right.version - left.version);
  for (const candidate of candidates) {
    const file = path.join(directory, candidate.name);
    try {
      const stat = fs.lstatSync(file);
      if (stat.isFile() && isDirectSessionPath(file)) return { file, version: candidate.version, mtimeMs: stat.mtimeMs, size: stat.size };
    } catch {
      // A rotated or unreadable log can have a usable predecessor.
    }
  }
  return { error: "session-log-unreadable" };
}

function findSessionFile(sessionId) {
  let root;
  let workspaces;
  try {
    root = fs.realpathSync.native(sessionsRoot());
    workspaces = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return { error: "session-not-found" };
    return { error: "sessions-root-unavailable", message: String(error?.message ?? error) };
  }
  let failure = "session-not-found";
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue;
    const directory = path.join(root, workspace.name, sessionId);
    let stat;
    try {
      stat = fs.lstatSync(directory);
      if (!isDirectSessionPath(directory)) continue;
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    let names;
    try {
      names = fs.readdirSync(directory);
    } catch {
      continue;
    }
    const log = selectSessionLog(directory, names);
    if (log.error === undefined) return { ...log, workspace: workspace.name };
    if (failure === "session-not-found" || log.error === "session-log-unreadable") failure = log.error;
  }
  return { error: failure };
}

/** Title from the first log frame only: the shell writes it right after the header. */
function firstFrameTitle(file) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return undefined;
    const size = stat.size;
    const length = Math.min(size, 1_000_000);
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, 0);
    if (buffer.indexOf(MAGIC) !== 0) return undefined;
    const next = buffer.indexOf(MAGIC, 4);
    if (next < 0 && length < size) return undefined;
    const end = next < 0 ? buffer.length : next;
    let text;
    try {
      text = zlib.zstdDecompressSync(buffer.subarray(0, end), { maxOutputLength: LOG_FRAME_LIMIT }).toString("utf8");
    } catch {
      return undefined;
    }
    let title;
    for (const line of text.split("\n")) {
      if (line.trim() === "") continue;
      try {
        const event = JSON.parse(line);
        if (event.type === "session/title" && typeof event.data?.title === "string" && event.data.title !== "") title = event.data.title;
      } catch {
        /* ignore malformed lines */
      }
    }
    return title;
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* already closed */
      }
    }
  }
}

const SCAN_CAP = 240;
const LOG_INPUT_LIMIT = 32 * 1024 * 1024;
const LOG_OUTPUT_LIMIT = 64 * 1024 * 1024;
const LOG_FRAME_LIMIT = 8 * 1024 * 1024;
const LOG_SCAN_TIME_MS = 500;
const scanCache = new Map();

/** Approval count + title for one session, cached by file stamp. */
function scanSession(candidate) {
  const cached = scanCache.get(candidate.file);
  if (cached !== undefined && cached.mtimeMs === candidate.mtimeMs && cached.size === candidate.size) return cached;
  let approvals = 0;
  let title;
  try {
    const decoded = decodeEvents(candidate.file);
    for (const event of decoded.events) {
      if (event.type === "approval/asked") approvals += 1;
      else if (event.type === "session/title" && typeof event.data?.title === "string" && event.data.title !== "") title = event.data.title;
    }
  } catch {
    approvals = 0;
  }
  const info = { mtimeMs: candidate.mtimeMs, size: candidate.size, approvals, title };
  scanCache.set(candidate.file, info);
  while (scanCache.size > 400) {
    const oldest = scanCache.keys().next().value;
    if (oldest === undefined) break;
    scanCache.delete(oldest);
  }
  return info;
}

function listSessions(limit, approvalsOnly) {
  let root;
  const out = [];
  let workspaces;
  try {
    root = fs.realpathSync.native(sessionsRoot());
    workspaces = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return { total: 0, sessions: [] };
    throw error;
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue;
    const workspaceDirectory = path.join(root, workspace.name);
    let entries;
    try {
      if (!isDirectSessionPath(workspaceDirectory)) continue;
      entries = fs.readdirSync(workspaceDirectory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !SESSION_ID_RE.test(entry.name)) continue;
      const directory = path.join(workspaceDirectory, entry.name);
      let names;
      try {
        if (!isDirectSessionPath(directory)) continue;
        names = fs.readdirSync(directory);
      } catch {
        continue;
      }
      const log = selectSessionLog(directory, names);
      if (log.error === undefined) out.push({ ...log, id: entry.name, workspace: workspace.name });
    }
  }
  out.sort((left, right) => right.mtimeMs - left.mtimeMs);
  if (approvalsOnly !== true) {
    return {
      total: out.length,
      sessions: out.slice(0, limit).map((session) => ({
        id: session.id,
        workspace: session.workspace,
        mtimeMs: session.mtimeMs,
        size: session.size,
        version: session.version,
        title: firstFrameTitle(session.file),
      })),
    };
  }
  const sessions = [];
  let scanned = 0;
  const deadline = Date.now() + LOG_SCAN_TIME_MS;
  for (const candidate of out) {
    if (sessions.length >= limit || scanned >= SCAN_CAP || Date.now() >= deadline) break;
    /* Script-spawned sessions (mnemon runs/tasks) never carry approvals. */
    if (candidate.id.startsWith("mnemon-")) continue;
    scanned += 1;
    const info = scanSession(candidate);
    if (info.approvals > 0) {
      sessions.push({
        id: candidate.id,
        workspace: candidate.workspace,
        mtimeMs: candidate.mtimeMs,
        size: candidate.size,
        version: candidate.version,
        title: info.title,
        approvals: info.approvals,
      });
    }
  }
  return { total: out.length, scanned, approvalsOnly: true, sessions };
}

/* ------------------------------------------------------------------ decode */

function decodeEvents(file) {
  const started = Date.now();
  const fd = fs.openSync(file, "r");
  let buffer;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > LOG_INPUT_LIMIT) throw new Error("log-too-large");
    buffer = Buffer.alloc(stat.size);
    let read = 0;
    while (read < buffer.length) {
      const size = fs.readSync(fd, buffer, read, buffer.length - read, read);
      if (size === 0) break;
      read += size;
    }
    buffer = buffer.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
  const chunks = [];
  let badFrames = 0;
  let frames = 0;
  let outputBytes = 0;
  for (let at = buffer.indexOf(MAGIC); at >= 0;) {
    frames += 1;
    if (frames > 16_384 || outputBytes >= LOG_OUTPUT_LIMIT) throw new Error("log-too-large");
    const next = buffer.indexOf(MAGIC, at + 4);
    try {
      const chunk = zlib.zstdDecompressSync(buffer.subarray(at, next < 0 ? buffer.length : next), {
        maxOutputLength: Math.min(LOG_FRAME_LIMIT, LOG_OUTPUT_LIMIT - outputBytes),
      });
      chunks.push(chunk);
      outputBytes += chunk.length;
    } catch (error) {
      if (error?.code === "ERR_BUFFER_TOO_LARGE") throw new Error("log-too-large", { cause: error });
      badFrames += 1;
    }
    at = next;
  }
  const events = [];
  let parseErrors = 0;
  for (const line of Buffer.concat(chunks).toString("utf8").split("\n")) {
    if (line.trim() === "") continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      parseErrors += 1;
    }
  }
  return { events, bytes: buffer.length, frames, badFrames, parseErrors, ms: Date.now() - started };
}

/* ---------------------------------------------------------------- extract */

function buildSession(events, fileInfo) {
  const header = events[0]?.type === "session" ? events[0] : undefined;
  const titles = [];
  const turns = [];
  const approvals = [];
  const approvalsById = new Map();
  const toolCalls = new Map();
  const toolResults = new Map();
  const notes = [];
  const turnById = new Map();
  let current;
  let turnCounter = 0;
  let totalToolCalls = 0;
  let totalThinking = 0;
  let totalSystem = 0;

  const ensureTurn = (turnNumber, time) => {
    let turn = turnById.get(turnNumber);
    if (turn === undefined) {
      turn = {
        turn: turnNumber,
        startTime: time,
        endTime: undefined,
        endReason: undefined,
        userMessages: [],
        assistantTexts: [],
        approvals: [],
        finalReply: undefined,
        process: { tools: 0, thinking: 0, system: 0 },
      };
      turnById.set(turnNumber, turn);
      turns.push(turn);
    }
    return turn;
  };

  for (const event of events) {
    const data = event.data ?? {};
    if (event.type === "session") continue;
    if (event.type === "session/title") {
      if (typeof data.title === "string") titles.push(data.title);
      continue;
    }
    if (event.type === "turn/start") {
      turnCounter = typeof data.turn === "number" ? data.turn : turnCounter + 1;
      current = ensureTurn(turnCounter, event.time);
      current.startTime = event.time;
      continue;
    }
    if (event.type === "turn/end") {
      if (current !== undefined) {
        current.endTime = event.time;
        current.endReason = typeof data?.reason?.kind === "string" ? data.reason.kind : undefined;
      }
      current = undefined;
      continue;
    }
    if (event.type === "user/message") {
      const kind = String(data.source?.kind ?? "");
      const text = blocksText(data.content);
      if (text === "") continue;
      if (NOTE_PREFIXES.some((prefix) => text.includes(prefix))) {
        notes.push({ text, time: event.time });
        continue;
      }
      if (kind === "user") {
        if (current !== undefined) current.userMessages.push({ time: event.time, text: clip(text, MAX_USER_TEXT) });
      } else {
        totalSystem += 1;
        if (current !== undefined) current.process.system += 1;
      }
      continue;
    }
    if (event.type === "agent/inbox/spliced") {
      const note = noteOfEvent(event);
      if (note !== undefined) notes.push({ text: note, time: event.time });
      continue;
    }
    if (event.type === "assistant/message") {
      const blocks = data.message?.content;
      let text = "";
      let thinking = 0;
      for (const block of Array.isArray(blocks) ? blocks : []) {
        if (block?.type === "text" && typeof block.text === "string") text += (text === "" ? "" : "\n") + block.text;
        else if (block?.type === "reasoning") thinking += 1;
        else if (block?.type === "tool-call") {
          totalToolCalls += 1;
          if (current !== undefined) current.process.tools += 1;
          const id = typeof block.id === "string" ? block.id : "";
          if (id !== "") {
            let args = {};
            try {
              args = JSON.parse(String(block.arguments ?? "{}"));
            } catch {
              args = {};
            }
            toolCalls.set(id, { name: String(block.name ?? ""), args });
          }
        }
      }
      if (thinking > 0) {
        totalThinking += thinking;
        if (current !== undefined) current.process.thinking += thinking;
      }
      text = text.trim();
      if (text !== "" && current !== undefined) current.assistantTexts.push({ time: event.time, text });
      continue;
    }
    if (event.type === "approval/asked") {
      const entry = {
        approvalId: typeof data.id === "string" ? data.id : "",
        callId: typeof data.callId === "string" ? data.callId : undefined,
        toolName: typeof data.toolName === "string" ? data.toolName : "unknown",
        reason: typeof data.reason === "string" ? data.reason : undefined,
        askedAt: event.time,
        decidedAt: undefined,
        latencyMs: undefined,
        outcome: "unknown",
        turn: current?.turn,
        note: undefined,
        noteDelivery: undefined,
      };
      approvals.push(entry);
      if (entry.approvalId !== "") approvalsById.set(entry.approvalId, entry);
      if (current !== undefined) current.approvals.push(entry);
      continue;
    }
    if (event.type === "approval/decided") {
      const entry = approvalsById.get(typeof data.id === "string" ? data.id : "");
      if (entry !== undefined) {
        entry.outcome = typeof data.outcome === "string" ? data.outcome : "unknown";
        entry.decidedAt = event.time;
        entry.latencyMs = event.time - entry.askedAt;
      }
      continue;
    }
    if (event.type === "tool/result") {
      const message = data.message;
      const callId = message?.source?.callId ?? message?.toolCallId ?? data.callId;
      if (typeof callId !== "string" || !toolCalls.has(callId)) continue;
      const text = (Array.isArray(message?.content) ? message.content : [])
        .filter((part) => part?.type === "text")
        .map((part) => part.text)
        .join("\n")
        .trim();
      toolResults.set(callId, { isError: message?.isError === true, text, meta: data.meta });
      continue;
    }
  }

  for (const turn of turns) {
    if (turn.assistantTexts.length > 0) {
      const last = turn.assistantTexts[turn.assistantTexts.length - 1];
      turn.finalReply = { time: last.time, text: clip(last.text, MAX_REPLY_TEXT) };
    }
    turn.durationMs = turn.startTime === undefined || turn.endTime === undefined ? undefined : turn.endTime - turn.startTime;
  }

  const seenNotes = new Set();
  for (const note of notes) {
    if (seenNotes.has(note.text)) continue;
    seenNotes.add(note.text);
    let best;
    for (const entry of approvals) {
      if (entry.askedAt > note.time) continue;
      const pre = entry.decidedAt === undefined || note.time < entry.decidedAt;
      if (pre && (best === undefined || entry.askedAt > best.askedAt)) best = entry;
    }
    if (best === undefined) for (const entry of approvals) if (entry.askedAt <= note.time) best = entry;
    if (best === undefined || best.note !== undefined) continue;
    best.note = clip(stripNotePrefix(note.text), MAX_FIELD);
    best.noteRaw = clip(note.text, MAX_FIELD);
    best.noteAt = note.time;
    best.noteDelivery = best.decidedAt === undefined || note.time < best.decidedAt ? "pre-decision" : "post-decision";
  }

  for (const entry of approvals) {
    const call = entry.callId === undefined ? undefined : toolCalls.get(entry.callId);
    const operation = summarizeOperation(entry.toolName ?? call?.name, call?.args);
    const cause = classifyCause(entry.reason);
    const toolResult = entry.callId === undefined ? undefined : toolResults.get(entry.callId);
    const notExecuted = entry.outcome === "rejected" || entry.outcome === "cancelled" || entry.outcome === "unavailable";
    const status = notExecuted ? "未执行" : entry.decidedAt === undefined ? "待定" : toolResult === undefined ? "未知" : toolResult.isError ? "执行出错" : "已执行";
    let preview;
    let full;
    let length;
    const metaLine = toolResult?.meta !== undefined && typeof toolResult.meta.operation === "string" && typeof toolResult.meta.path === "string" ? `${toolResult.meta.operation} ${toolResult.meta.path}` : undefined;
    if (metaLine !== undefined) {
      preview = metaLine;
      full = metaLine;
      length = metaLine.length;
    } else if (toolResult !== undefined && toolResult.text !== "") {
      length = toolResult.text.length;
      full = toolResult.text.slice(0, MAX_RESULT_STORE);
      preview = toolResult.text.length > 180 ? toolResult.text.slice(0, MAX_RESULT_PREVIEW) : toolResult.text;
    }
    entry.cause = cause;
    entry.operation = operation;
    entry.result = { status, preview, length, long: length !== undefined && length > 180 };
    entry.outcomeLabel = outcomeText(entry.outcome);
    entry.title = `${entry.outcome === "allowed-once" ? "允许" : entry.outcome === "rejected" ? "拒绝" : outcomeText(entry.outcome)}执行：${operation.summary}`;
    entry.full = full;
  }

  const lastAt = events.reduce((max, event) => (typeof event.time === "number" && event.time > max ? event.time : max), header?.createdAt ?? 0);
  return {
    session: {
      id: header?.id,
      cwd: header?.cwd,
      title: titles.at(-1),
      startedAt: header?.createdAt,
      lastAt,
      fileVersion: fileInfo?.version,
      bytes: fileInfo?.size,
    },
    totals: {
      turns: turns.length,
      userTurns: turns.filter((turn) => turn.userMessages.length > 0).length,
      approvalTurns: turns.filter((turn) => turn.approvals.length > 0).length,
      approvals: approvals.length,
      allowed: approvals.filter((entry) => entry.outcome === "allowed-once").length,
      rejected: approvals.filter((entry) => entry.outcome === "rejected").length,
      cancelled: approvals.filter((entry) => entry.outcome === "cancelled").length,
      unknown: approvals.filter((entry) => entry.outcome === "unknown").length,
      notes: approvals.filter((entry) => entry.note !== undefined).length,
      tools: totalToolCalls,
      thinking: totalThinking,
      system: totalSystem,
    },
    turns,
    approvals,
  };
}

/* ------------------------------------------------------------------ cache */

const cache = new Map();

function resetCache() {
  cache.clear();
}

function loadSession(fileInfo) {
  try {
    const stat = fs.statSync(fileInfo.file);
    const cached = cache.get(fileInfo.file);
    if (cached !== undefined && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.payload;
    const decoded = decodeEvents(fileInfo.file);
    const header = decoded.events[0];
    if (header?.type !== "session") return { unsupported: true, reason: "no-session-header" };
    if (header.version !== 4) return { unsupported: true, reason: "session-version", version: header.version };
    const payload = { ...buildSession(decoded.events, { version: fileInfo.version, size: decoded.bytes }), decode: { frames: decoded.frames, badFrames: decoded.badFrames, parseErrors: decoded.parseErrors, ms: decoded.ms } };
    cache.set(fileInfo.file, { mtimeMs: stat.mtimeMs, size: stat.size, payload });
    while (cache.size > CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    return payload;
  } catch (error) {
    return { unsupported: true, reason: error?.message === "log-too-large" ? "log-too-large" : "decode-failed", message: String(error?.message ?? error) };
  }
}

/* --------------------------------------------------------------- projections */

function projectEntry(entry) {
  return {
    approvalId: entry.approvalId,
    callId: entry.callId,
    toolName: entry.toolName,
    turn: entry.turn,
    askedAt: entry.askedAt,
    decidedAt: entry.decidedAt,
    latencyMs: entry.latencyMs,
    outcome: entry.outcome,
    outcomeLabel: entry.outcomeLabel,
    title: entry.title,
    reason: clip(entry.reason, MAX_FIELD),
    cause: entry.cause,
    operation: entry.operation,
    result: entry.result,
    note: entry.note,
    noteDelivery: entry.noteDelivery,
    noteRaw: entry.noteRaw,
    noteAt: entry.noteAt,
  };
}

function projectTreeNode(entry) {
  return {
    approvalId: entry.approvalId,
    callId: entry.callId,
    toolName: entry.toolName,
    outcome: entry.outcome,
    outcomeLabel: entry.outcomeLabel,
    title: entry.title,
    cause: entry.cause === undefined ? undefined : { kind: entry.cause.kind, label: entry.cause.label },
    result: entry.result === undefined ? undefined : { status: entry.result.status },
    note: entry.note,
    noteDelivery: entry.noteDelivery,
    noteRaw: entry.noteRaw,
    noteAt: entry.noteAt,
    askedAt: entry.askedAt,
    decidedAt: entry.decidedAt,
    latencyMs: entry.latencyMs,
    reasonPreview: clip(entry.reason, MAX_REASON_PREVIEW),
  };
}

/* ------------------------------------------------------------------ update */

const PLUGIN_NAME = "dsh-approval-reason-dock";
const REGISTRY_LATEST = `https://registry.npmjs.org/${PLUGIN_NAME}/latest`;
const TARBALL_LIMIT = 8 * 1024 * 1024;
const UPDATE_DOWNLOAD_TIMEOUT_MS = 30_000;
const PLUGIN_ROOT = path.dirname(fileURLToPath(import.meta.url));

/** Installed version, read from a plugin manifest (defaults to this plugin). */
function pluginVersion(root = PLUGIN_ROOT) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return typeof manifest.version === "string" ? manifest.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

/** Files and directories under `root`, so a rollback can restore the exact tree. */
function snapshotTree(root, ignoreReadErrors = false) {
  const files = new Set();
  const dirs = new Set();
  const walk = (dir, prefix) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      if (!ignoreReadErrors) throw error;
      return;
    }
    for (const entry of entries) {
      const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        dirs.add(relative);
        walk(path.join(dir, entry.name), relative);
      } else {
        files.add(relative);
      }
    }
  };
  walk(root, "");
  return { files, dirs };
}

/**
 * Put the plugin directory back exactly as it was: delete files (and then empty
 * directories) the update added, then copy the backup over the rest. Returns
 * whether the restored tree matches the snapshot.
 */
function restoreTree(root, backup, before) {
  const after = snapshotTree(root, true);
  for (const relative of after.files) {
    if (!before.files.has(relative)) {
      try {
        fs.rmSync(path.join(root, relative), { force: true });
      } catch {
        /* reported by the final comparison */
      }
    }
  }
  const addedDirs = [...after.dirs].filter((dir) => !before.dirs.has(dir)).sort((left, right) => right.length - left.length);
  for (const relative of addedDirs) {
    try {
      fs.rmdirSync(path.join(root, relative));
    } catch {
      /* not empty or already gone */
    }
  }
  fs.cpSync(backup, root, { recursive: true, force: true });
  const restored = snapshotTree(root);
  return (
    restored.files.size === before.files.size &&
    restored.dirs.size === before.dirs.size &&
    [...before.files].every((file) => restored.files.has(file)) &&
    [...before.dirs].every((dir) => restored.dirs.has(dir)) &&
    ["package.json", "index.js", "client.js", "cordis.patch.yml"].every((file) =>
      !before.files.has(file) || fs.readFileSync(path.join(root, file)).equals(fs.readFileSync(path.join(backup, file))),
    )
  );
}

function versionParts(value) {
  const main = String(value).split("-")[0];
  return main.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

/** Numeric semver comparison (prerelease tags ignored); true when a > b. */
function isNewerVersion(candidate, current) {
  const left = versionParts(candidate);
  const right = versionParts(current);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] > right[index]) return true;
    if (left[index] < right[index]) return false;
  }
  return false;
}

/** Minimal ustar reader for npm tarballs: regular files only, pax paths honoured. */function untarGz(buffer) {
  const tar = zlib.gunzipSync(buffer, { maxOutputLength: 64 * 1024 * 1024 });
  let entries = 0;
  const files = new Map();
  let offset = 0;
  let pendingPath = null;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    if (++entries > 2048) throw new Error("too-many-tar-entries");
    const rawName = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const name = rawName === "" ? "" : prefix === "" ? rawName : `${prefix}/${rawName}`;
    const sizeField = header.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim();
    const size = Number.parseInt(sizeField === "" ? "0" : sizeField, 8);
    const type = String.fromCharCode(header[156] === 0 ? 48 : header[156]);
    const dataStart = offset + 512;
    const dataEnd = dataStart + (Number.isFinite(size) && size > 0 ? size : 0);
    if (!Number.isFinite(size) || size < 0 || dataEnd > tar.length) break;
    if (type === "x" || type === "g") {
      const text = tar.subarray(dataStart, dataEnd).toString("utf8");
      const match = /(?:^|\n)\d+ path=([^\n]+)/.exec(text);
      if (match !== null && type === "x") pendingPath = match[1];
    } else if (type === "0" || type === "7") {
      const target = pendingPath !== null ? pendingPath : name;
      if (target !== "" && !target.endsWith("/")) files.set(target, Buffer.from(tar.subarray(dataStart, dataEnd)));
    }
    pendingPath = null;
    offset = dataStart + Math.ceil((Number.isFinite(size) && size > 0 ? size : 0) / 512) * 512;
  }
  return files;
}

async function readDownload(response, limit, errorCode) {
  if (response.body === null) throw new Error("download-empty");
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new Error(errorCode);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function readRequestBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("body-too-large"));
        try {
          req.destroy();
        } catch {
          /* already closing */
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/**
 * Download one published version and copy it over the installed plugin files.
 * The current tree is snapshotted and copied to a backup first; a failure during
 * the copy removes anything the update added and restores the backup.
 * @param targetVersion - exact version to install; must be the registry's latest.
 * @param root - plugin directory (tests pass a temp copy).
 */
async function installUpdate(targetVersion, root = PLUGIN_ROOT) {
  if (typeof fetch !== "function") throw new Error("fetch-unavailable");
  if (typeof targetVersion !== "string" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(targetVersion)) throw new Error("invalid-version");
  if (!isNewerVersion(targetVersion, pluginVersion(root))) throw new Error("not-newer");
  const signal = AbortSignal.timeout(UPDATE_DOWNLOAD_TIMEOUT_MS);
  let buffer;
  try {
    const latestResponse = await fetch(REGISTRY_LATEST, { headers: { accept: "application/json" }, signal });
    if (latestResponse.ok !== true) throw new Error(`registry-${latestResponse.status}`);
    const latest = JSON.parse(await readDownload(latestResponse, 1024 * 1024, "registry-response-too-large"));
    if (latest === null || typeof latest !== "object" || latest.version !== targetVersion) throw new Error("version-not-latest");
    const tarballUrl = latest.dist !== undefined && latest.dist !== null && typeof latest.dist.tarball === "string" ? latest.dist.tarball : "";
    if (!tarballUrl.startsWith(`https://registry.npmjs.org/${PLUGIN_NAME}/-/`)) throw new Error("invalid-tarball-url");
    const integrity = /^sha512-([A-Za-z0-9+/]{86}==)$/.exec(latest.dist?.integrity ?? "");
    if (integrity === null) throw new Error("invalid-tarball-integrity");
    const tarballResponse = await fetch(tarballUrl, { signal, redirect: "error" });
    if (tarballResponse.ok !== true) throw new Error(`download-${tarballResponse.status}`);
    buffer = await readDownload(tarballResponse, TARBALL_LIMIT, "tarball-too-large");
    if (createHash("sha512").update(buffer).digest("base64") !== integrity[1]) throw new Error("tarball-integrity-mismatch");
  } catch (error) {
    if (signal.aborted) throw new Error("update-download-timeout", { cause: error });
    throw error;
  }
  const files = untarGz(buffer);
  const manifestRaw = files.get("package/package.json");
  if (manifestRaw === undefined) throw new Error("missing-manifest");
  const manifest = JSON.parse(manifestRaw.toString("utf8"));
  if (manifest.name !== PLUGIN_NAME) throw new Error("manifest-name-mismatch");
  if (manifest.version !== targetVersion) throw new Error("manifest-version-mismatch");
  for (const required of ["package/index.js", "package/client.js", "package/cordis.patch.yml"]) {
    if (!files.has(required)) throw new Error(`missing-${required.slice("package/".length)}`);
  }
  // Re-read after the download: a slower older request must not overwrite a
  // newer install that finished while this one was still fetching.
  if (!isNewerVersion(targetVersion, pluginVersion(root))) throw new Error("not-newer");
  const before = snapshotTree(root);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `${root}.bak-update-${stamp}`;
  fs.cpSync(root, backup, { recursive: true });
  const written = [];
  try {
    for (const [name, data] of files) {
      if (!name.startsWith("package/")) continue;
      const relative = name.slice("package/".length);
      if (relative === "" || relative.includes("..") || relative.startsWith("/") || relative.startsWith("\\")) continue;
      const target = path.join(root, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
      written.push(relative);
    }
    if (!written.includes("client.js") || !written.includes("index.js")) throw new Error("incomplete-update");
  } catch (error) {
    let rolledBack = false;
    try {
      rolledBack = restoreTree(root, backup, before);
    } catch {
      rolledBack = false;
    }
    const wrapped = new Error(String(error?.message ?? error));
    wrapped.rolledBack = rolledBack;
    wrapped.backup = backup;
    throw wrapped;
  }
  return { version: targetVersion, backup, files: written.length, restartRequired: true };
}

/** One install at a time: overlapping requests would race on the same directory. */
let updateQueue = Promise.resolve();

function enqueueUpdate(targetVersion, root = PLUGIN_ROOT) {
  const next = updateQueue.then(
    () => installUpdate(targetVersion, root),
    () => installUpdate(targetVersion, root),
  );
  updateQueue = next.then(
    () => {},
    () => {},
  );
  return next;
}

/* ------------------------------------------------------------------- http */

function finish(res, code, body) {
  try {
    const text = JSON.stringify(body);
    res.writeHead(code, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-length": Buffer.byteLength(text),
    });
    res.end(text);
  } catch {
    /* the response may already be gone */
  }
}

/** Browser fetch metadata is preferred so reverse proxies can rewrite Host. */
function isSameOriginUpdate(headers) {
  const site = headers["sec-fetch-site"];
  if (site !== undefined) return site === "same-origin";
  if (typeof headers.origin !== "string" || typeof headers.host !== "string") return false;
  try {
    const origin = new URL(headers.origin);
    return (origin.protocol === "https:" || origin.protocol === "http:") &&
      origin.origin === headers.origin && origin.host === headers.host.toLowerCase();
  } catch {
    return false;
  }
}

function intParam(url, name, fallback, min, max) {
  const raw = url.searchParams.get(name);
  if (raw === null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function apply(ctx) {
  const registerRoute = (host, pathname, handler) => {
    const route = { kind: "exact", path: pathname, handler };
    try {
      if (typeof host.effect === "function") host.effect(() => host.webServer.register(route), `approval-reason-dock: ${pathname}`);
      else host.webServer.register(route);
    } catch (error) {
      console.warn("[dsh-approval-reason-dock] route registration failed:", pathname, error);
    }
  };

  try {
    ctx.inject(["webServer", "connection"], (host) => {
      /**
       * DSH 0.2.2-rc.2 moved route admission into the web server: `register()`
       * defaults `auth` to 'required' and the handler only runs once the request
       * was admitted, so `connection.requestRejection` no longer exists there.
       * Older releases have no admission at all, so those keep the explicit check.
       * Returning undefined means "let the request through".
       */
      const reject = (req) => {
        const connection = host.connection;
        if (connection === undefined || connection === null) {
          return typeof host.webServer?.register === "function" ? undefined : 403;
        }
        if (typeof connection.requestRejection !== "function") return undefined;
        try {
          return connection.requestRejection(req);
        } catch {
          return 403;
        }
      };

      const serve = (handler) => (req, res) => {
        try {
          if (req.method !== "GET" && req.method !== "HEAD") return finish(res, 405, { error: "method-not-allowed" });
          const rejection = reject(req);
          if (rejection !== undefined) return finish(res, rejection, { error: rejection === 401 ? "unauthorized" : "forbidden" });
          const url = new URL(req.url ?? "/", "http://127.0.0.1");
          const [code, body] = handler(url);
          finish(res, code, body);
        } catch (error) {
          finish(res, 500, { error: "internal", message: String(error?.message ?? error) });
        }
      };

      const sessionOf = (url) => {
        const sessionId = url.searchParams.get("sessionId") ?? "";
        if (!SESSION_ID_RE.test(sessionId) || sessionId.length > 128 || sessionId === "." || sessionId === "..") return { error: [400, { error: "invalid-session-id" }] };
        const found = findSessionFile(sessionId);
        if (found.error !== undefined) {
          const code = found.error === "session-not-found" ? 404 : found.error === "sessions-root-unavailable" ? 500 : 404;
          return { error: [code, { error: found.error }] };
        }
        return { found };
      };

      registerRoute(
        host,
        `${PREFIX}/sessions`,
        serve((url) => {
          const limit = intParam(url, "limit", 40, 1, 200);
          const approvalsOnly = (url.searchParams.get("only") ?? "approvals") !== "all";
          try {
            const listed = listSessions(limit, approvalsOnly);
            return [200, { schema: 1, source: "host", ...listed }];
          } catch (error) {
            return [500, { error: "sessions-unavailable", message: String(error?.message ?? error) }];
          }
        }),
      );

      registerRoute(
        host,
        `${PREFIX}/stat`,
        serve((url) => {
          const located = sessionOf(url);
          if (located.error !== undefined) return located.error;
          return [200, { schema: 1, source: "host", file: { mtimeMs: located.found.mtimeMs, size: located.found.size }, version: located.found.version }];
        }),
      );

      registerRoute(
        host,
        `${PREFIX}/log`,
        serve((url) => {
          const located = sessionOf(url);
          if (located.error !== undefined) return located.error;
          const payload = loadSession(located.found);
          if (payload.unsupported === true) return [200, { schema: 1, source: "host", unsupported: true, reason: payload.reason, version: payload.version }];
          const limit = intParam(url, "limit", DEFAULT_LIMIT, 1, MAX_LIMIT);
          const offset = intParam(url, "offset", 0, 0, Number.MAX_SAFE_INTEGER);
          const slice = payload.approvals.slice(offset, offset + limit);
          return [
            200,
            {
              schema: 1,
              source: "host",
              fidelity: "full",
              session: payload.session,
              totals: payload.totals,
              decode: payload.decode,
              file: { mtimeMs: located.found.mtimeMs, size: located.found.size },
              page: { limit, offset, total: payload.approvals.length, returned: slice.length, hasMore: offset + slice.length < payload.approvals.length },
              entries: slice.map(projectEntry),
            },
          ];
        }),
      );

      registerRoute(
        host,
        `${PREFIX}/tree`,
        serve((url) => {
          const located = sessionOf(url);
          if (located.error !== undefined) return located.error;
          const payload = loadSession(located.found);
          if (payload.unsupported === true) return [200, { schema: 1, source: "host", unsupported: true, reason: payload.reason, version: payload.version }];
          const turnLimit = intParam(url, "turnLimit", 60, 1, 200);
          const visible = payload.turns.filter((turn) => turn.userMessages.length > 0 || turn.approvals.length > 0);
          const slice = visible.slice(Math.max(0, visible.length - turnLimit));
          return [
            200,
            {
              schema: 1,
              source: "host",
              fidelity: "full",
              session: payload.session,
              totals: payload.totals,
              page: { turnLimit, total: visible.length, returned: slice.length, hasMore: slice.length < visible.length },
              turns: slice.map((turn) => ({
                turn: turn.turn,
                startTime: turn.startTime,
                endTime: turn.endTime,
                endReason: turn.endReason,
                durationMs: turn.durationMs,
                userMessages: turn.userMessages,
                // Mid-turn assistant text between tool calls is what the transcript
                // shows between "ran a command" cards; the tree view needs it too.
                assistantTexts: turn.assistantTexts.map((item) => ({ time: item.time, text: clip(item.text, MAX_REPLY_TEXT) })),
                finalReply: turn.finalReply,
                process: turn.process,
                approvals: turn.approvals.map(projectTreeNode),
              })),
              autoTurns: payload.turns.filter((turn) => turn.userMessages.length === 0 && turn.approvals.length === 0).map((turn) => turn.turn),
            },
          ];
        }),
      );

      registerRoute(
        host,
        `${PREFIX}/detail`,
        serve((url) => {
          const located = sessionOf(url);
          if (located.error !== undefined) return located.error;
          const approvalId = url.searchParams.get("approvalId") ?? "";
          if (approvalId === "" || approvalId.length > 128) return [400, { error: "invalid-approval-id" }];
          const payload = loadSession(located.found);
          if (payload.unsupported === true) return [200, { schema: 1, source: "host", unsupported: true, reason: payload.reason }];
          const entry = payload.approvals.find((candidate) => candidate.approvalId === approvalId);
          if (entry === undefined) return [404, { error: "approval-not-found" }];
          return [
            200,
            {
              schema: 1,
              source: "host",
              fidelity: "full",
              entry: {
                ...projectEntry(entry),
                reason: entry.reason,
                operation: { ...entry.operation, command: entry.operation?.command },
                result: { ...entry.result, full: entry.full },
              },
            },
          ];
        }),
      );

      // Self-update: download one published version and copy it over this plugin's
      // files. POST only, browser-auth only, and every step is backed by a full copy
      // of the current files that is restored when anything throws.
      registerRoute(host, `${PREFIX}/update`, (req, res) => {
        void (async () => {
          try {
            if (req.method !== "POST") return finish(res, 405, { error: "method-not-allowed" });
            const rejection = reject(req);
            if (rejection !== undefined) return finish(res, rejection, { error: rejection === 401 ? "unauthorized" : "forbidden" });
            if (!isSameOriginUpdate(req.headers)) return finish(res, 403, { error: "cross-origin-update" });
            const contentType = req.headers["content-type"];
            if (typeof contentType !== "string" || contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
              return finish(res, 415, { error: "update-requires-json" });
            }
            const raw = await readRequestBody(req, 4096);
            let body;
            try {
              body = JSON.parse(raw.toString("utf8"));
            } catch {
              return finish(res, 400, { error: "invalid-json" });
            }
            const version = body !== null && typeof body === "object" && typeof body.version === "string" ? body.version : "";
            const result = await enqueueUpdate(version);
            finish(res, 200, { ok: true, ...result });
          } catch (error) {
            finish(res, 500, {
              ok: false,
              error: String(error?.message ?? error),
              rolledBack: error?.rolledBack,
              backup: typeof error?.backup === "string" ? error.backup : undefined,
            });
          }
        })();
      });
    });
  } catch (error) {
    console.warn("[dsh-approval-reason-dock] host half failed to initialise:", error);
  }
}

export const __internals = {
  dshHome,
  sessionsRoot,
  findSessionFile,
  listSessions,
  decodeEvents,
  buildSession,
  summarizeOperation,
  summarizePwsh,
  classifyCause,
  stripNotePrefix,
  outcomeText,
  loadSession,
  resetCache,
  projectEntry,
  projectTreeNode,
  untarGz,
  isNewerVersion,
  installUpdate,
  enqueueUpdate,
  snapshotTree,
  pluginVersion,
};