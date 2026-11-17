/**
 * Host half of dsh-approval-reason-dock — 0.4.0 SPIKE.
 *
 * Registers two read-only GET routes that decode the current session log:
 *   GET /dsh-approval-reason-dock/health
 *   GET /dsh-approval-reason-dock/log?sessionId=<id>&limit=200
 *   GET /dsh-approval-reason-dock/sessions?limit=50
 *
 * This file is a throwaway feasibility check; it is not the 0.4.0 release
 * implementation. It never writes to disk and never touches DSH state.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const PREFIX = "/dsh-approval-reason-dock";
const SESSION_ID_RE = /^[A-Za-z0-9._-]+$/;
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const NOTE_PREFIXES = ["（审批同意说明）", "（审批拒绝理由）", "(approval allow note)", "(approval rejection reason)"];
const MAX_FIELD = 500;
const MAX_ENTRIES = 200;

function sessionsRoot() {
  const home = typeof process.env.DSH_HOME === "string" && process.env.DSH_HOME !== "" ? process.env.DSH_HOME : path.join(os.homedir(), ".dsh");
  return path.join(home, "sessions");
}

function finish(res, code, body) {
  try {
    const text = JSON.stringify(body);
    res.writeHead(code, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-length": Buffer.byteLength(text),
    });
    res.end(text);
  } catch {
    /* response already gone */
  }
}

function clip(value, max = MAX_FIELD) {
  if (typeof value !== "string") return undefined;
  return value.length > max ? value.slice(0, max) : value;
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

function findSessionFile(sessionId) {
  const root = sessionsRoot();
  if (!fs.existsSync(root)) return { error: "sessions-root-missing", root };
  let workspaces;
  try {
    workspaces = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    return { error: "sessions-root-unreadable", root, message: String(error?.message ?? error) };
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue;
    const dir = path.join(root, workspace.name, sessionId);
    let stat;
    try {
      stat = fs.statSync(dir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    const candidates = names
      .map((name) => {
        const match = /^session\.v(\d+)\.jsonl\.zstd$/.exec(name);
        if (match !== null) return { name, version: Number(match[1]) };
        return name === "session.jsonl.zstd" ? { name, version: 0 } : undefined;
      })
      .filter((candidate) => candidate !== undefined)
      .sort((a, b) => b.version - a.version);
    if (candidates.length === 0) return { error: "session-log-missing", dir };
    const chosen = candidates[0];
    return { file: path.join(dir, chosen.name), version: chosen.version, dir };
  }
  return { error: "session-not-found", root };
}

function decodeEvents(file) {
  const started = Date.now();
  const buffer = fs.readFileSync(file);
  const offsets = [];
  for (let at = buffer.indexOf(MAGIC); at >= 0; at = buffer.indexOf(MAGIC, at + 4)) offsets.push(at);
  const chunks = [];
  let badFrames = 0;
  for (let index = 0; index < offsets.length; index++) {
    const end = index + 1 < offsets.length ? offsets[index + 1] : buffer.length;
    try {
      chunks.push(zlib.zstdDecompressSync(buffer.subarray(offsets[index], end)));
    } catch {
      badFrames += 1;
    }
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
  return { events, bytes: buffer.length, frames: offsets.length, badFrames, parseErrors, ms: Date.now() - started };
}

function fold(events, limit) {
  const approvals = [];
  const byId = new Map();
  const notes = [];
  const titles = [];
  let turn;
  let outcomeCounts = { allowedOnce: 0, rejected: 0, cancelled: 0, unavailable: 0, unknown: 0 };

  for (const event of events) {
    const data = event.data ?? {};
    if (event.type === "session/title" && typeof data.title === "string") titles.push(data.title);
    else if (event.type === "turn/start") turn = typeof data.turn === "number" ? data.turn : turn;
    else if (event.type === "approval/asked") {
      const entry = {
        approvalId: typeof data.id === "string" ? data.id : "",
        callId: typeof data.callId === "string" ? data.callId : undefined,
        toolName: typeof data.toolName === "string" ? data.toolName : "unknown",
        reason: clip(data.reason),
        askedAt: event.time,
        decidedAt: undefined,
        outcome: "unknown",
        turn,
        note: undefined,
        noteDelivery: undefined,
      };
      approvals.push(entry);
      byId.set(entry.approvalId, entry);
    } else if (event.type === "approval/decided") {
      const entry = byId.get(typeof data.id === "string" ? data.id : "");
      if (entry !== undefined) {
        entry.outcome = typeof data.outcome === "string" ? data.outcome : "unknown";
        entry.decidedAt = event.time;
        entry.latencyMs = event.time - entry.askedAt;
      }
    } else {
      const note = noteOfEvent(event);
      if (note !== undefined) notes.push({ text: clip(note), time: event.time });
    }
  }

  const seen = new Set();
  for (const note of notes) {
    if (note.text === undefined || seen.has(note.text)) continue;
    seen.add(note.text);
    let best;
    for (const entry of approvals) {
      if (entry.askedAt > note.time) continue;
      const pre = entry.decidedAt === undefined || note.time < entry.decidedAt;
      if (pre && (best === undefined || entry.askedAt > best.askedAt)) best = entry;
    }
    if (best === undefined) for (const entry of approvals) if (entry.askedAt <= note.time) best = entry;
    if (best !== undefined && best.note === undefined) {
      best.note = note.text;
      best.noteDelivery = best.decidedAt === undefined || note.time < best.decidedAt ? "pre-decision" : "post-decision";
    }
  }

  for (const entry of approvals) {
    if (entry.outcome === "allowed-once") outcomeCounts.allowedOnce += 1;
    else if (entry.outcome === "rejected") outcomeCounts.rejected += 1;
    else if (entry.outcome === "cancelled") outcomeCounts.cancelled += 1;
    else if (entry.outcome === "unavailable") outcomeCounts.unavailable += 1;
    else outcomeCounts.unknown += 1;
  }

  const sliced = approvals.slice(-Math.max(1, Math.min(limit, MAX_ENTRIES)));
  return { entries: sliced, total: approvals.length, titles, outcomeCounts };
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

  const rejectionOf = (host, req) => {
    const connection = host.connection;
    if (connection === undefined || connection === null || typeof connection.requestRejection !== "function") return "no-auth-api";
    try {
      return connection.requestRejection(req);
    } catch (error) {
      return { failure: String(error?.message ?? error) };
    }
  };

  try {
    ctx.inject(["webServer", "connection"], (host) => {
      const serve = (fn) => (req, res) => {
        try {
          if (req.method !== "GET" && req.method !== "HEAD") return finish(res, 405, { error: "method-not-allowed" });
          const url = new URL(req.url ?? "/", "http://127.0.0.1");
          finish(res, ...fn(url, req));
        } catch (error) {
          finish(res, 500, { error: "internal", message: String(error?.message ?? error) });
        }
      };

      registerRoute(
        host,
        `${PREFIX}/health`,
        serve(() => [
          200,
          {
            ok: true,
            spike: true,
            node: process.version,
            zstd: typeof zlib.zstdDecompressSync === "function",
            dshHomeSet: typeof process.env.DSH_HOME === "string" && process.env.DSH_HOME !== "",
            sessionsRoot: fs.existsSync(sessionsRoot()),
          },
        ]),
      );

      registerRoute(
        host,
        `${PREFIX}/sessions`,
        serve((url, req) => {
          const rejection = rejectionOf(host, req);
          if (typeof rejection === "number") return [rejection, { error: rejection === 401 ? "unauthorized" : "forbidden" }];
          const limit = Math.max(1, Math.min(Number(url.searchParams.get("limit") ?? 50) || 50, 200));
          const root = sessionsRoot();
          const out = [];
          for (const workspace of fs.readdirSync(root, { withFileTypes: true })) {
            if (!workspace.isDirectory()) continue;
            const workspaceDir = path.join(root, workspace.name);
            let entries;
            try {
              entries = fs.readdirSync(workspaceDir, { withFileTypes: true });
            } catch {
              continue;
            }
            for (const entry of entries) {
              if (!entry.isDirectory()) continue;
              const dir = path.join(workspaceDir, entry.name);
              let stat;
              try {
                stat = fs.statSync(dir);
              } catch {
                continue;
              }
              out.push({ id: entry.name, workspace: workspace.name, mtimeMs: stat.mtimeMs });
            }
          }
          out.sort((a, b) => b.mtimeMs - a.mtimeMs);
          return [200, { schema: 1, spike: true, total: out.length, sessions: out.slice(0, limit) }];
        }),
      );

      registerRoute(
        host,
        `${PREFIX}/log`,
        serve((url, req) => {
          const rejection = rejectionOf(host, req);
          if (typeof rejection === "number") return [rejection, { error: rejection === 401 ? "unauthorized" : "forbidden", auth: "rejected" }];
          if (rejection === "no-auth-api") {
            /* SPIKE: continue, but report that the auth hook was unavailable. */
          }
          const sessionId = url.searchParams.get("sessionId") ?? "";
          if (!SESSION_ID_RE.test(sessionId)) return [400, { error: "invalid-session-id" }];
          const limit = Math.max(1, Math.min(Number(url.searchParams.get("limit") ?? MAX_ENTRIES) || MAX_ENTRIES, MAX_ENTRIES));
          const found = findSessionFile(sessionId);
          if (found.error !== undefined) return [found.error === "session-not-found" ? 404 : 500, { error: found.error, detail: found }];
          const decoded = decodeEvents(found.file);
          const first = decoded.events[0];
          if (first?.type !== "session") return [200, { schema: 1, spike: true, unsupported: true, reason: "no-session-header" }];
          if (first.version !== 4) return [200, { schema: 1, spike: true, unsupported: true, reason: "session-version", version: first.version }];
          const folded = fold(decoded.events, limit);
          const lastEvent = decoded.events[decoded.events.length - 1];
          return [
            200,
            {
              schema: 1,
              spike: true,
              source: "host",
              auth: typeof rejection === "number" ? "rejected" : "ok",
              session: {
                id: typeof first.id === "string" ? first.id : sessionId,
                cwd: typeof first.cwd === "string" ? first.cwd : undefined,
                title: folded.titles.at(-1),
                startedAt: first.createdAt,
                lastAt: lastEvent?.time,
                fileVersion: found.version,
                bytes: decoded.bytes,
              },
              totals: {
                events: decoded.events.length,
                approvals: folded.total,
                ...folded.outcomeCounts,
              },
              entries: folded.entries.map((entry) => ({
                ...entry,
                reason: clip(entry.reason),
                note: clip(entry.note),
              })),
              decode: { frames: decoded.frames, badFrames: decoded.badFrames, parseErrors: decoded.parseErrors, ms: decoded.ms },
            },
          ];
        }),
      );
    });
  } catch (error) {
    console.warn("[dsh-approval-reason-dock] host half failed to initialise:", error);
  }
}