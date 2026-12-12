import { createHash } from "node:crypto";
/**
 * Host-half checks for dsh-approval-reason-dock.
 *
 * Builds real zstd session-log fixtures in a temporary DSH home, then drives
 * the exported internals and the registered HTTP routes with a fake Cordis
 * context. Imported by `test/harness.mjs`; can also run on its own:
 *
 *   node test/host-checks.mjs
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

const zstdAvailable = typeof zlib.zstdCompressSync === "function" && typeof zlib.zstdDecompressSync === "function";

function encodeFrames(text) {
  const middle = Math.max(1, Math.floor(text.length / 2));
  return Buffer.concat([zlib.zstdCompressSync(Buffer.from(text.slice(0, middle))), zlib.zstdCompressSync(Buffer.from(text.slice(middle)))]);
}

function fixtureEvents() {
  return [
    { type: "session", version: 4, id: "session-test", createdAt: 1000, cwd: "/tmp/ws" },
    { type: "session/title", time: 1001, data: { title: "测试会话" } },
    { type: "turn/start", time: 1002, data: { turn: 1 } },
    { type: "user/message", time: 1003, data: { source: { kind: "user" }, content: [{ type: "text", text: "跑一下命令" }] } },
    {
      type: "assistant/message",
      time: 1004,
      data: {
        message: {
          content: [
            { type: "text", text: "我来跑" },
            { type: "tool-call", id: "call_1", name: "pwsh", arguments: JSON.stringify({ command: "$ErrorActionPreference = 'Stop'\nGet-ChildItem D:\\tmp" }) },
          ],
        },
      },
    },
    { type: "approval/asked", time: 1005, data: { id: "ap_1", toolName: "pwsh", callId: "call_1", reason: "escalate sandbox to danger-full-access: 需要写工作区外" } },
    { type: "agent/inbox/spliced", time: 1006, data: { inserted: [{ role: "user", content: [{ type: "text", text: "（审批同意说明）顺便看看大小" }] }] } },
    { type: "approval/decided", time: 1007, data: { id: "ap_1", outcome: "allowed-once" } },
    { type: "tool/result", time: 1008, data: { meta: { operation: "PWsh", path: "D:\\tmp" }, message: { source: { callId: "call_1" }, isError: false, content: [{ type: "text", text: "file list ok" }] } } },
    { type: "assistant/message", time: 1009, data: { message: { content: [{ type: "text", text: "跑完了，一切正常。" }] } } },
    { type: "turn/end", time: 1010, data: { reason: { kind: "completed" } } },
    { type: "turn/start", time: 1100, data: { turn: 2 } },
    { type: "user/message", time: 1101, data: { source: { kind: "user" }, content: [{ type: "text", text: "删掉这个文件" }] } },
    {
      type: "assistant/message",
      time: 1102,
      data: { message: { content: [{ type: "tool-call", id: "call_2", name: "pwsh", arguments: JSON.stringify({ command: "Remove-Item D:\\tmp\\a.txt" }) }] } },
    },
    { type: "approval/asked", time: 1103, data: { id: "ap_2", toolName: "pwsh", callId: "call_2", reason: 'Auto review denied tool "pwsh": 危险操作' } },
    { type: "approval/decided", time: 1104, data: { id: "ap_2", outcome: "rejected" } },
    { type: "user/message", time: 1105, data: { source: { kind: "user" }, content: [{ type: "text", text: "（审批拒绝理由）这个文件还要用" }] } },
    { type: "assistant/message", time: 1106, data: { message: { content: [{ type: "text", text: "好，那就不删。" }] } } },
    { type: "turn/end", time: 1107, data: { reason: { kind: "completed" } } },
  ];
}

function writeLog(home, workspace, sessionId, { version = 4, events = fixtureEvents(), corruptTail = false } = {}) {
  const directory = path.join(home, "sessions", workspace, sessionId);
  fs.mkdirSync(directory, { recursive: true });
  const lines = events.map((event) => JSON.stringify(event)).join("\n") + "\n";
  const frames = encodeFrames(lines);
  const buffer = corruptTail ? Buffer.concat([frames, MAGIC, Buffer.from("not a zstd frame")]) : frames;
  const file = path.join(directory, version === 4 ? "session.v4.jsonl.zstd" : `session.v${version}.jsonl.zstd`);
  fs.writeFileSync(file, buffer);
  return file;
}

function makeRes() {
  return {
    statusCode: undefined,
    body: undefined,
    headers: undefined,
    writeHead(code, headers) {
      this.statusCode = code;
      this.headers = headers;
    },
    end(text) {
      this.body = text;
    },
  };
}

function buildRoutes(host, options = {}) {
  const routes = new Map();
  host.apply({
    inject: (_deps, callback) => {
      callback({
        connection:
          options.connection === undefined
            ? { requestRejection: (req) => (req.headers["x-test-auth"] === "ok" ? undefined : 401) }
            : options.connection,
        effect: (fn) => {
          fn();
          return () => {};
        },
        webServer: {
          register: (route) => {
            routes.set(route.path, route.handler);
            return () => {};
          },
        },
      });
    },
  });
  return routes;
}

function call(routes, pathname, query, { auth = true, method = "GET", headers = {} } = {}) {
  const handler = routes.get(pathname);
  if (handler === undefined) throw new Error(`route not registered: ${pathname}`);
  const res = makeRes();
  handler({ method, url: `${pathname}${query ?? ""}`, headers: { ...headers, ...(auth ? { "x-test-auth": "ok" } : {}) } }, res);
  let body;
  try {
    body = res.body === undefined ? undefined : JSON.parse(res.body);
  } catch {
    body = res.body;
  }
  return { status: res.statusCode, body };
}

export async function runHostChecks({ check, equal }) {
  if (!zstdAvailable) {
    check("host checks skipped (this Node build has no zlib zstd)", true);
    return;
  }

  const host = await import("../index.js");
  const internals = host.__internals;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ard-host-"));
  const previousHome = process.env.DSH_HOME;
  process.env.DSH_HOME = root;

  try {
    equal("a fresh install has an empty session list", internals.listSessions(10, true), { total: 0, sessions: [] });
    equal("a fresh install has no session details", internals.findSessionFile("session-test").error, "session-not-found");
    writeLog(root, "ws-a", "session-test");
    writeLog(root, "ws-a", "session-v3", { version: 3, events: [{ type: "session", version: 3, id: "session-v3", createdAt: 900 }] });
    writeLog(root, "ws-b", "session-corrupt", { corruptTail: true });

    fs.mkdirSync(path.join(root, "sessions", "ws-a", "session-duplicate"), { recursive: true });
    writeLog(root, "ws-b", "session-duplicate");
    equal("a missing log in one workspace does not hide a matching log", internals.findSessionFile("session-duplicate").workspace, "ws-b");
    fs.rmSync(path.join(root, "sessions", "ws-b", "session-duplicate", "session.v4.jsonl.zstd"));

    const linked = path.join(root, "sessions", "ws-a", "session-link");
    fs.symlinkSync(path.join(root, "sessions", "ws-a", "session-test"), linked, process.platform === "win32" ? "junction" : "dir");
    try {
      equal("session lookup skips linked directories", internals.findSessionFile("session-link").error, "session-not-found");
      check("the session list skips linked directories", !internals.listSessions(20, false).sessions.some((item) => item.id === "session-link"));
      const realLstat = fs.lstatSync;
      const canonicalLink = path.join(fs.realpathSync.native(path.dirname(linked)), path.basename(linked));
      fs.lstatSync = (target, ...options) => path.relative(canonicalLink, target) === ""
        ? fs.statSync(canonicalLink, ...options)
        : realLstat(target, ...options);
      try {
        equal("canonical paths reject a junction reported as a directory", internals.findSessionFile("session-link").error, "session-not-found");
      } finally {
        fs.lstatSync = realLstat;
      }
    } finally {
      if (process.platform === "win32") fs.rmdirSync(linked);
      else fs.unlinkSync(linked);
    }

    const workspaceTarget = path.join(root, "linked-workspace-target");
    fs.mkdirSync(workspaceTarget);
    fs.cpSync(path.join(root, "sessions", "ws-a", "session-test"), path.join(workspaceTarget, "session-workspace-link"), { recursive: true });
    const workspaceLink = path.join(root, "sessions", "ws-link");
    fs.symlinkSync(workspaceTarget, workspaceLink, process.platform === "win32" ? "junction" : "dir");
    try {
      equal("session lookup skips linked workspaces", internals.findSessionFile("session-workspace-link").error, "session-not-found");
      check("the session list skips linked workspaces", !internals.listSessions(20, false).sessions.some((item) => item.workspace === "ws-link"));
    } finally {
      if (process.platform === "win32") fs.rmdirSync(workspaceLink);
      else fs.unlinkSync(workspaceLink);
    }

    /* ---- pure decoding ---- */
    internals.resetCache();
    const located = internals.findSessionFile("session-test");
    check("findSessionFile resolves the v4 log", located.error === undefined && located.file.endsWith("session.v4.jsonl.zstd"), JSON.stringify(located));
    const foundV3 = internals.findSessionFile("session-v3");
    check("findSessionFile reports the stored version", foundV3.version === 3, JSON.stringify(foundV3));
    check("findSessionFile rejects unknown ids without touching the disk", internals.findSessionFile("session-missing").error === "session-not-found");

    const realFstat = fs.fstatSync;
    let oversizeError;
    fs.fstatSync = () => ({ isFile: () => true, size: 32 * 1024 * 1024 + 1 });
    try {
      internals.decodeEvents(located.file);
    } catch (error) {
      oversizeError = error;
    } finally {
      fs.fstatSync = realFstat;
    }
    equal("oversized logs are refused before allocating their contents", oversizeError?.message, "log-too-large");
    const decoded = internals.decodeEvents(located.file);
    equal("decodeEvents splits both frames", decoded.frames, 2);
    equal("decodeEvents parses every event", decoded.events.length, fixtureEvents().length);
    equal("decodeEvents reports no bad frames", decoded.badFrames, 0);
    equal("decodeEvents reports no parse errors", decoded.parseErrors, 0);

    const corruptDecoded = internals.decodeEvents(internals.findSessionFile("session-corrupt").file);
    equal("decodeEvents skips an unreadable tail frame", corruptDecoded.badFrames, 1);
    equal("decodeEvents keeps the readable frames", corruptDecoded.events.length, fixtureEvents().length);

    const session = internals.buildSession(decoded.events, { version: 4, size: decoded.bytes });
    equal("session title comes from session/title", session.session.title, "测试会话");
    equal("session counts two turns", session.totals.turns, 2);
    equal("session counts two approvals", session.totals.approvals, 2);
    equal("session counts one allowed approval", session.totals.allowed, 1);
    equal("session counts one rejected approval", session.totals.rejected, 1);
    equal("session attaches both notes", session.totals.notes, 2);

    const [first, second] = session.approvals;
    equal("operation summary skips the PowerShell boilerplate", first.operation.summary, "执行命令：Get-ChildItem D:\\tmp");
    equal("sandbox escalation is classified", first.cause.kind, "sandbox-escalation");
    equal("escalation detail keeps the justification", first.cause.detail, "需要写工作区外");
    equal("tool meta drives the result preview", first.result.preview, "PWsh D:\\tmp");
    equal("allowed approval is marked executed", first.result.status, "已执行");
    equal("pre-decision note is attached", first.note, "顺便看看大小");
    equal("pre-decision delivery is recorded", first.noteDelivery, "pre-decision");

    equal("auto-review reason is classified", second.cause.kind, "auto-review-denial");
    equal("rejected approval is marked not executed", second.result.status, "未执行");
    equal("post-decision note is attached", second.note, "这个文件还要用");
    equal("post-decision delivery is recorded", second.noteDelivery, "post-decision");
    equal("entries carry the readable title", second.title.startsWith("拒绝执行："), true);

    equal("turn 1 keeps its user message", session.turns[0].userMessages[0].text, "跑一下命令");
    equal("turn 1 final reply is the last assistant text", session.turns[0].finalReply.text, "跑完了，一切正常。");
    equal("turn 2 final reply is the last assistant text", session.turns[1].finalReply.text, "好，那就不删。");

    const summary = internals.summarizeOperation("pwsh", { command: "$ErrorActionPreference='Stop'\nGet-ChildItem" });
    equal("summarizeOperation strips assignment lines", summary.summary, "执行命令：Get-ChildItem");

    /* ---- cache ---- */
    internals.resetCache();
    const cachedFirst = internals.loadSession({ file: located.file, version: 4, size: 1 });
    const cachedSecond = internals.loadSession({ file: located.file, version: 4, size: 1 });
    check("unchanged files are served from cache", cachedFirst === cachedSecond);

    /* ---- routes ---- */
    internals.resetCache();
    const routes = buildRoutes(host);
    const updateRoute = "/dsh-approval-reason-dock/update";
    equal("updates still require browser authentication", call(routes, updateRoute, "", { auth: false, method: "POST" }).status, 401);
    equal("updates reject cross-origin browser requests", call(routes, updateRoute, "", {
      method: "POST", headers: { "sec-fetch-site": "cross-site", "content-type": "application/json" },
    }).status, 403);
    equal("updates reject a mismatched Origin when fetch metadata is absent", call(routes, updateRoute, "", {
      method: "POST", headers: { origin: "https://other.example", host: "dsh.example", "content-type": "application/json" },
    }).status, 403);
    equal("updates reject non-JSON requests even when same-origin", call(routes, updateRoute, "", {
      method: "POST", headers: { "sec-fetch-site": "same-origin", "content-type": "text/plain" },
    }).status, 415);
    for (const id of [".", ".."]) {
      equal("dot-only session IDs are invalid", call(routes, "/dsh-approval-reason-dock/log", "?sessionId=" + id).status, 400);
    }

    equal("sessions route requires browser auth", call(routes, "/dsh-approval-reason-dock/sessions", "", { auth: false }).status, 401);
    equal("log route requires browser auth", call(routes, "/dsh-approval-reason-dock/log", "?sessionId=session-test", { auth: false }).status, 401);
    equal("non-GET methods are rejected", call(routes, "/dsh-approval-reason-dock/log", "?sessionId=session-test", { method: "POST" }).status, 405);
    equal("path traversal in sessionId is rejected", call(routes, "/dsh-approval-reason-dock/log", "?sessionId=..%2F..%2Fsecret").status, 400);
    equal("unknown sessions answer 404", call(routes, "/dsh-approval-reason-dock/log", "?sessionId=session-missing").status, 404);

    // DSH 0.2.2-rc.2+ removed connection.requestRejection: the web server admits
    // the request before the handler runs, so the plugin must not refuse it itself.
    {
      const modernRoutes = buildRoutes(host, { connection: {} });
      equal("a connection without requestRejection still serves sessions", call(modernRoutes, "/dsh-approval-reason-dock/sessions", "?limit=10").status, 200);
      equal("a connection without requestRejection still serves the log", call(modernRoutes, "/dsh-approval-reason-dock/log", "?sessionId=session-test").status, 200);
    }

    const listed = call(routes, "/dsh-approval-reason-dock/sessions", "?limit=10");
    equal("sessions route reports every log on disk", listed.body.total, 3);
    equal("sessions route only lists sessions with approvals", listed.body.sessions.length, 2);
    equal("sessions route counts the approvals", listed.body.sessions.find((entry) => entry.id === "session-test")?.approvals, 2);
    equal("sessions route resolves the title from the first frame", listed.body.sessions.find((entry) => entry.id === "session-test")?.title, "测试会话");
    const listedAll = call(routes, "/dsh-approval-reason-dock/sessions", "?limit=10&only=all");
    equal("sessions route can list everything", listedAll.body.sessions.length, 3);
    check("sessions route is newest first", listedAll.body.sessions[0].mtimeMs >= listedAll.body.sessions[1].mtimeMs);

    const logPage = call(routes, "/dsh-approval-reason-dock/log", "?sessionId=session-test&limit=1");
    equal("log route reports the totals", logPage.body.totals.approvals, 2);
    equal("log route pages the entries", logPage.body.entries.length, 1);
    equal("log route reports more pages", logPage.body.page.hasMore, true);
    equal("log route marks full fidelity", logPage.body.fidelity, "full");
    equal("log entries expose the readable title", logPage.body.entries[0].title.startsWith("允许执行："), true);

    const secondPage = call(routes, "/dsh-approval-reason-dock/log", "?sessionId=session-test&limit=1&offset=1");
    equal("log route honours the offset", secondPage.body.entries[0].approvalId, "ap_2");
    equal("log route reports the last page", secondPage.body.page.hasMore, false);

    const tree = call(routes, "/dsh-approval-reason-dock/tree", "?sessionId=session-test");
    equal("tree route returns both turns", tree.body.turns.length, 2);
    equal("tree nodes carry the approval outcome", tree.body.turns[0].approvals[0].outcome, "allowed-once");
    equal("tree route reports no auto turns", tree.body.autoTurns.length, 0);
    equal("tree turns carry mid-turn assistant text", Array.isArray(tree.body.turns[0].assistantTexts), true);

    const detail = call(routes, "/dsh-approval-reason-dock/detail", "?sessionId=session-test&approvalId=ap_1");
    equal("detail route returns the full reason", detail.body.entry.reason, "escalate sandbox to danger-full-access: 需要写工作区外");
    equal("detail route keeps the command", detail.body.entry.operation.command.includes("Get-ChildItem"), true);
    equal("detail route rejects unknown approvals", call(routes, "/dsh-approval-reason-dock/detail", "?sessionId=session-test&approvalId=ap_missing").status, 404);

    const unsupported = call(routes, "/dsh-approval-reason-dock/log", "?sessionId=session-v3");
    equal("unsupported session versions degrade", unsupported.body.unsupported, true);
    equal("unsupported sessions report the version", unsupported.body.version, 3);

    // --- self-update -----------------------------------------------------
    {
      const buildTar = (entries) => {
        const blocks = [];
        for (const [name, text] of Object.entries(entries)) {
          const data = Buffer.from(text);
          const header = Buffer.alloc(512);
          header.write(name, 0, 100, "utf8");
          header.write("0000644\0", 100, 8, "ascii");
          header.write("0000000\0", 108, 8, "ascii");
          header.write("0000000\0", 116, 8, "ascii");
          header.write(data.length.toString(8).padStart(11, "0") + "\0", 124, 12, "ascii");
          header.write("00000000000\0", 136, 12, "ascii");
          header[156] = 48;
          header.write("ustar\0", 257, 6, "ascii");
          header.write("00", 263, 2, "ascii");
          let sum = 0;
          for (const byte of header) sum += byte;
          header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
          blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
        }
        blocks.push(Buffer.alloc(1024));
        return zlib.gzipSync(Buffer.concat(blocks));
      };

      const manifest = (version) => JSON.stringify({ name: "dsh-approval-reason-dock", version });
      const tarball = buildTar({
        "package/package.json": manifest("9.9.9"),
        "package/extra/new-file.js": "// added by 9.9.9",
        "package/client.js": "// client 9.9.9",
        "package/index.js": "// index 9.9.9",
        "package/cordis.patch.yml": "- insert: []",
      });

      const pluginRoot = path.join(root, "plugin");
      fs.mkdirSync(pluginRoot, { recursive: true });
      fs.writeFileSync(path.join(pluginRoot, "package.json"), manifest("0.0.1"));
      fs.writeFileSync(path.join(pluginRoot, "index.js"), "// index old");
      fs.writeFileSync(path.join(pluginRoot, "client.js"), "// client old");
      fs.writeFileSync(path.join(pluginRoot, "cordis.patch.yml"), "- insert: [old]");

      const parsed = internals.untarGz(tarball);
      equal("untar reads every packed file", parsed.size, 5);
      check("untar strips the package prefix", parsed.has("package/client.js"));
      equal("version compare treats newer as newer", internals.isNewerVersion("0.4.3", "0.4.2"), true);
      equal("version compare rejects equal", internals.isNewerVersion("0.4.2", "0.4.2"), false);

      const originalFetch = globalThis.fetch;
      const tarUrl = "https://registry.npmjs.org/dsh-approval-reason-dock/-/dsh-approval-reason-dock-9.9.9.tgz";
      const integrity = "sha512-" + createHash("sha512").update(tarball).digest("base64");
      globalThis.fetch = async (url) => {
        if (String(url).endsWith("/latest")) {
          return Response.json({ version: "9.9.9", dist: { tarball: tarUrl, integrity } });
        }
        return new Response(tarball);
      };
      try {
        const successRoot = path.join(root, "plugin");
        fs.mkdirSync(successRoot, { recursive: true });
        fs.writeFileSync(path.join(successRoot, "package.json"), manifest("0.0.1"));
        fs.writeFileSync(path.join(successRoot, "index.js"), "// index old");
        fs.writeFileSync(path.join(successRoot, "client.js"), "// client old");
        fs.writeFileSync(path.join(successRoot, "cordis.patch.yml"), "- insert: [old]");
        const verifiedFetch = globalThis.fetch;
        globalThis.fetch = async (url) => String(url).endsWith("/latest")
          ? verifiedFetch(url)
          : new Response("unexpected package bytes");
        try {
          const [invalid] = await Promise.allSettled([internals.installUpdate("9.9.9", successRoot)]);
          equal("a tarball with different bytes is rejected", invalid.reason?.message, "tarball-integrity-mismatch");
          equal("integrity failure keeps the installed version", internals.pluginVersion(successRoot), "0.0.1");
        } finally {
          globalThis.fetch = verifiedFetch;
        }
        let cancelled = false;
        globalThis.fetch = async (url) => String(url).endsWith("/latest") ? verifiedFetch(url) : {
          ok: true,
          body: { getReader: () => ({
            read: async () => ({ done: false, value: { byteLength: 8 * 1024 * 1024 + 1 } }),
            cancel: async () => { cancelled = true; },
            releaseLock() {},
          }) },
        };
        try {
          const [oversized] = await Promise.allSettled([internals.installUpdate("9.9.9", successRoot)]);
          equal("oversized download is rejected while reading", oversized.reason?.message, "tarball-too-large");
          check("oversized download cancels its body", cancelled);
        } finally {
          globalThis.fetch = verifiedFetch;
        }
        const installed = await internals.installUpdate("9.9.9", successRoot);
        equal("update rewrites the client", fs.readFileSync(path.join(successRoot, "client.js"), "utf8"), "// client 9.9.9");
        check("update keeps a backup copy", fs.existsSync(installed.backup));
        equal("update asks for a restart", installed.restartRequired, true);
        check("update adds the new version's extra file", fs.existsSync(path.join(successRoot, "extra", "new-file.js")));

        // A failing copy step must restore the *exact* previous tree: old files back,
        // files the new version added gone.
        const failRoot = path.join(root, "plugin-fail");
        fs.mkdirSync(failRoot, { recursive: true });
        fs.writeFileSync(path.join(failRoot, "package.json"), manifest("0.0.1"));
        fs.writeFileSync(path.join(failRoot, "index.js"), "// index old");
        fs.writeFileSync(path.join(failRoot, "client.js"), "// client old");
        fs.writeFileSync(path.join(failRoot, "cordis.patch.yml"), "- insert: [old]");
        const before = fs.readdirSync(failRoot).sort();
        const realWriteFile = fs.writeFileSync;
        fs.writeFileSync = (target, data, ...rest) => {
          if (String(target).endsWith("index.js")) throw new Error("disk full");
          return realWriteFile(target, data, ...rest);
        };
        let failure;
        try {
          await internals.installUpdate("9.9.9", failRoot);
        } catch (error) {
          failure = error;
        } finally {
          fs.writeFileSync = realWriteFile;
        }
        equal("a failed update throws", failure !== undefined, true);
        equal("a failed update reports the rollback", failure?.rolledBack, true);
        equal("a failed update restores the old files", fs.readFileSync(path.join(failRoot, "client.js"), "utf8"), "// client old");
        equal("a failed update removes files the new version added", fs.existsSync(path.join(failRoot, "extra")), false);
        equal("a failed update leaves the same top-level tree", fs.readdirSync(failRoot).sort(), before);

        const realRmdir = fs.rmdirSync;
        fs.rmdirSync = (target, ...rest) => {
          if (target === path.join(failRoot, "extra")) throw Object.assign(new Error("directory busy"), { code: "EBUSY" });
          return realRmdir(target, ...rest);
        };
        fs.writeFileSync = (target, data, ...rest) => {
          if (target === path.join(failRoot, "index.js")) throw new Error("disk full");
          return realWriteFile(target, data, ...rest);
        };
        try {
          const [result] = await Promise.allSettled([internals.installUpdate("9.9.9", failRoot)]);
          equal("rollback reports an undeleted directory as incomplete", result.reason?.rolledBack, false);
          check("the remaining directory is empty", fs.readdirSync(path.join(failRoot, "extra")).length === 0);
        } finally {
          fs.rmdirSync = realRmdir;
          fs.writeFileSync = realWriteFile;
        }

        fs.rmSync(path.join(failRoot, "extra"), { recursive: true });
        const realReaddir = fs.readdirSync;
        let failedWrite = false;
        fs.writeFileSync = (target, data, ...rest) => {
          if (target === path.join(failRoot, "index.js")) {
            failedWrite = true;
            throw new Error("disk full");
          }
          return realWriteFile(target, data, ...rest);
        };
        fs.readdirSync = (target, ...rest) => {
          if (failedWrite && target === path.join(failRoot, "extra")) throw new Error("directory busy");
          return realReaddir(target, ...rest);
        };
        try {
          const [result] = await Promise.allSettled([internals.installUpdate("9.9.9", failRoot)]);
          equal("unreadable directory prevents claiming a full rollback", result.reason?.rolledBack, false);
          equal("rollback still restores overwritten files", fs.readFileSync(path.join(failRoot, "client.js"), "utf8"), "// client old");
        } finally {
          fs.readdirSync = realReaddir;
          fs.writeFileSync = realWriteFile;
        }

        fs.rmSync(path.join(failRoot, "extra"), { recursive: true });
        const realCopy = fs.cpSync;
        fs.cpSync = (source, target, options) => {
          realCopy(source, target, options);
          if (target === failRoot) realWriteFile(path.join(failRoot, "client.js"), "// incorrect restored bytes");
        };
        fs.writeFileSync = (target, data, ...rest) => {
          if (target === path.join(failRoot, "index.js")) throw new Error("disk full");
          return realWriteFile(target, data, ...rest);
        };
        try {
          const [result] = await Promise.allSettled([internals.installUpdate("9.9.9", failRoot)]);
          equal("incorrect restored bytes prevent claiming a full rollback", result.reason?.rolledBack, false);
        } finally {
          fs.cpSync = realCopy;
          fs.writeFileSync = realWriteFile;
        }

        // Concurrent requests run one at a time; the later one re-reads the version
        // and refuses to overwrite the install that just finished.
        const raceRoot = path.join(root, "plugin-race");
        fs.mkdirSync(raceRoot, { recursive: true });
        fs.writeFileSync(path.join(raceRoot, "package.json"), manifest("0.0.1"));
        fs.writeFileSync(path.join(raceRoot, "index.js"), "// old");
        fs.writeFileSync(path.join(raceRoot, "client.js"), "// old");
        fs.writeFileSync(path.join(raceRoot, "cordis.patch.yml"), "- old");
        const settled = await Promise.allSettled([internals.enqueueUpdate("9.9.9", raceRoot), internals.enqueueUpdate("9.9.9", raceRoot)]);
        equal("concurrent updates run one at a time", settled.filter((entry) => entry.status === "fulfilled").length, 1);
        equal("the second concurrent update is refused", settled.filter((entry) => entry.status === "rejected").length, 1);
        equal("concurrent requests leave the newest version installed", JSON.parse(fs.readFileSync(path.join(raceRoot, "package.json"), "utf8")).version, "9.9.9");

        const normalFetch = globalThis.fetch;
        const originalTimeout = AbortSignal.timeout;
        for (const stage of ["metadata", "tarball"]) {
          const timeoutRoot = path.join(root, "plugin-timeout-" + stage);
          fs.mkdirSync(timeoutRoot);
          fs.writeFileSync(path.join(timeoutRoot, "package.json"), manifest("0.0.1"));
          const deadlines = [];
          let controller;
          let registrySignal;
          let downloadSignal;
          AbortSignal.timeout = (ms) => {
            const first = deadlines.length === 0;
            deadlines.push(ms);
            if (!first) return originalTimeout(ms);
            controller = new AbortController();
            return controller.signal;
          };
          globalThis.fetch = async (url, options) => {
            const metadata = String(url).endsWith("/latest");
            if (deadlines.length !== 1) return normalFetch(url, options);
            if (metadata) registrySignal = options.signal;
            else downloadSignal = options.signal;
            if (metadata && stage === "tarball") return normalFetch(url, options);
            const read = () => new Promise((_resolve, reject) => {
              const signal = options.signal;
              signal.addEventListener("abort", () => reject(signal.reason), { once: true });
              controller.abort(new DOMException("Deadline exceeded", "TimeoutError"));
            });
            return { ok: true, body: { getReader: () => ({ read, releaseLock() {} }) } };
          };
          try {
            const [timedOut, retry] = await Promise.allSettled([
              internals.enqueueUpdate("9.9.9", timeoutRoot),
              internals.enqueueUpdate("9.9.9", timeoutRoot),
            ]);
            equal(stage + ": one 30-second deadline per attempt", deadlines, [30_000, 30_000]);
            if (stage === "tarball") check("metadata and tarball share a deadline", registrySignal !== undefined && registrySignal === downloadSignal);
            equal(stage + ": stalled response body reports a timeout", timedOut.reason?.message, "update-download-timeout");
            equal(stage + ": timeout does not claim a rollback", timedOut.reason?.rolledBack, undefined);
            equal(stage + ": queued retry can install after a timeout", retry.value?.version, "9.9.9");
          } finally {
            AbortSignal.timeout = originalTimeout;
            globalThis.fetch = normalFetch;
          }
        }
      } finally {
        globalThis.fetch = originalFetch;
      }
    }
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
    internals.resetCache();
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      /* the OS cleans the temp dir */
    }
  }
}

if (process.argv[1] !== undefined && process.argv[1].endsWith("host-checks.mjs")) {
  let checks = 0;
  let failures = 0;
  const check = (name, condition, detail) => {
    checks += 1;
    if (condition) console.log(`  ok    ${name}`);
    else {
      failures += 1;
      console.log(`  FAIL  ${name}${detail === undefined ? "" : ` — ${detail}`}`);
    }
  };
  const equal = (name, actual, expected) => {
    check(name, JSON.stringify(actual) === JSON.stringify(expected), `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
  };
  await runHostChecks({ check, equal });
  console.log(`\n${checks - failures}/${checks} host checks passed`);
  if (failures > 0) process.exitCode = 1;
}