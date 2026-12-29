/**
 * Sandbox harness for dsh-approval-reason-dock.
 *
 * Runs without DSH: it validates the published package shape, loads the real
 * browser bundle factory with React, drives the slot registration against a
 * fake Cordis context, exercises the allow/reject note flow through the
 * exported internals, and drives the panel itself with react-test-renderer
 * (input view -> confirm view -> answer). Nothing here touches a running
 * Harness instance.
 *
 * Run: node test/harness.mjs
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TestRenderer from "react-test-renderer";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runHostChecks } from "./host-checks.mjs";

const act = TestRenderer.act;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let failures = 0;
let checks = 0;

function check(name, condition, detail) {
  checks += 1;
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${name}${detail === undefined ? "" : ` — ${detail}`}`);
  }
}

function equal(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
}

function includes(name, haystack, needle) {
  check(name, String(haystack).includes(needle), `actual=${JSON.stringify(String(haystack))} needle=${JSON.stringify(needle)}`);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const readJson = (relative) => JSON.parse(read(relative));

/* ------------------------------------------------------------- manifest */

console.log("manifest");
const pkg = readJson("package.json");
check("name is dsh-approval-reason-dock", pkg.name === "dsh-approval-reason-dock", pkg.name);
check("version is an exact SemVer", /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version), pkg.version);
check("type is module", pkg.type === "module", pkg.type);
check("license is MIT", pkg.license === "MIT", pkg.license);
check("engines.dsh declared", typeof pkg.engines?.dsh === "string" && pkg.engines.dsh.length > 0, JSON.stringify(pkg.engines));
check("dsh.manifestVersion is 1", pkg.dsh?.manifestVersion === 1, JSON.stringify(pkg.dsh?.manifestVersion));
check("dsh.bundle.patch declared", pkg.dsh?.bundle?.patch === "./cordis.patch.yml", JSON.stringify(pkg.dsh?.bundle));
check("dsh.client.platform is web", pkg.dsh?.client?.platform === "web", JSON.stringify(pkg.dsh?.client));
check("dsh.client is eager", pkg.dsh?.client?.immediately === true, JSON.stringify(pkg.dsh?.client?.immediately));
check("dsh.client.inject is a package list", Array.isArray(pkg.dsh?.client?.inject) && pkg.dsh.client.inject.every((name) => typeof name === "string" && name.includes("/")), JSON.stringify(pkg.dsh?.client?.inject));

equal("exports shape", Object.keys(pkg.exports ?? {}).sort(), [".", "./client", "./icon", "./locale/*.json", "./package.json"].sort());
check("exports ./client points at client.js", pkg.exports?.["./client"] === "./client.js");
check("exports ./icon points at icon.svg", pkg.exports?.["./icon"] === "./icon.svg");
check("repository points at the GitHub repo", /github\.com\/FzqxDedafeiyu\/dsh-approval-reason-dock/.test(pkg.repository?.url ?? ""), pkg.repository?.url);
check("files covers every shipped runtime file", ["index.js", "client.js", "cordis.patch.yml", "locale/*.json", "icon.svg", "LICENSE"].every((entry) => pkg.files?.includes(entry)), JSON.stringify(pkg.files));
check("devDependencies pin React for the harness", typeof pkg.devDependencies?.react === "string", JSON.stringify(pkg.devDependencies));
check("devDependencies pin react-test-renderer for the harness", typeof pkg.devDependencies?.["react-test-renderer"] === "string", JSON.stringify(pkg.devDependencies));
check("test script runs this harness", pkg.scripts?.test === "node test/harness.mjs", pkg.scripts?.test);

/* --------------------------------------------------------- package files */

console.log("package files");
for (const file of ["index.js", "client.js", "cordis.patch.yml", "icon.svg", "README.md", "README.zh.md", "CHANGELOG.md", "LICENSE"]) {
  check(`${file} exists`, fs.existsSync(path.join(root, file)));
}
const patch = read("cordis.patch.yml");
includes("patch inserts the row id", patch, "id: approval-reason-dock");
includes("patch inserts the package name", patch, `name: ${pkg.name}`);

const icon = fs.readFileSync(path.join(root, "icon.svg"));
check("icon is under the 256 KiB display limit", icon.byteLength < 256 * 1024, String(icon.byteLength));
check("icon is a valid-looking SVG", icon.toString("utf8").trimStart().startsWith("<svg"), icon.toString("utf8").slice(0, 20));

for (const locale of ["en", "zh"]) {
  const dict = readJson(`locale/${locale}.json`);
  check(`locale/${locale}.json has meta.title`, typeof dict.meta?.title === "string" && dict.meta.title.length > 0);
  check(`locale/${locale}.json has meta.description`, typeof dict.meta?.description === "string" && dict.meta.description.length > 0);
}

const hostHalf = await import(pathToFileURL(path.join(root, "index.js")).href);
check("host half exports apply", typeof hostHalf.apply === "function");

/* -------------------------------------------------------------- bundle */

console.log("bundle");
let registered;
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      if (registered !== undefined) throw new Error("bundle registered twice");
      registered = definition;
    },
  },
};

const clientSource = read("client.js");
check("bundle starts with the module loader call", clientSource.trimStart().startsWith("window.__ModuleLoader__.load("));
await import(pathToFileURL(path.join(root, "client.js")).href);
check("bundle registered through window.__ModuleLoader__", registered !== undefined);
equal("bundle id equals the package name", registered?.id, pkg.name);

const requireShim = (name) => {
  if (name === "react") return React;
  throw new Error(`unexpected require("${name}")`);
};
const bundle = registered.factory(requireShim);
check("bundle exports apply", typeof bundle.apply === "function");
equal("bundle inject", bundle.inject, ["slots", "locale", "uiSession", "uiWorkspace", "sidebarRight", "sidebarRightTabs"]);
check("bundle inject names no associated-service dots", bundle.inject.every((name) => !name.includes(".")));

const internals = bundle.__internals;
check("internals exported for the harness", internals !== undefined && typeof internals.deliverReason === "function");
check("internals expose answerApproval", typeof internals.answerApproval === "function");
check("internals expose allowApproval", typeof internals.allowApproval === "function");
check("internals keep rejectApproval", typeof internals.rejectApproval === "function");
equal("locale dictionaries keep the same key set", Object.keys(internals.zh).sort(), Object.keys(internals.en).sort());
check("both dictionaries fill every key", Object.values(internals.zh).every((value) => typeof value === "string" && value.length > 0) && Object.values(internals.en).every((value) => typeof value === "string" && value.length > 0));

const expectedKeys = [
  // 0.2.0 overlay + settings section
  "title",
  "hint",
  "placeholder",
  "allowPlain",
  "allowWithNote",
  "rejectPlain",
  "rejectWithNote",
  "allowPrefix",
  "reasonPrefix",
  "confirmTitle",
  "confirmBody",
  "partialAgreementHint",
  "confirmNote",
  "confirmAllow",
  "cancel",
  "sending",
  "deliveryFailed",
  "close",
  "collapse",
  "expand",
  "pendingBadge",
  "deliveredSteer",
  "deliveredQueue",
  "settled",
  "handled",
  "handledTitle",
  "tool",
  "session",
  "ariaInput",
  "ariaPanel",
  "ariaConfirmPanel",
  "settingsNav",
  "settingsTitle",
  "settingsIntro",
  "allowNoteLabel",
  "allowNoteDesc",
  "allowNoteRiskOn",
  "allowNoteRiskOff",
  "confirmAllowLabel",
  "confirmAllowDesc",
  "confirmAllowRiskOn",
  "confirmAllowRiskOff",
  "settingsDefaultNote",
  "allowNoteDisabledHint",
  "settingsToggleAria",
  // 0.3.0 delivered notices
  "allowNoticeLabel",
  "allowNoticeDesc",
  "allowNoticeRiskOn",
  "allowNoticeRiskOff",
  "allowNoticeMsLabel",
  "allowNoticeMsDesc",
  // 0.3.0 approval log
  "approvalLogLabel",
  "approvalLogDesc",
  "approvalLogRiskOn",
  "approvalLogRiskOff",
  "logSectionTitle",
  "logEmpty",
  "logCount",
  "logFilterAll",
  "logFilterAllowed",
  "logFilterRejected",
  "logFilterUnknown",
  "logExport",
  "logClear",
  "logHint",
  "logViaPanel",
  "logViaUnknown",
  "logOutcomeAllowed",
  "logOutcomeRejected",
  "logOutcomeUnknown",
  "logOutcomePending",
  "logNotePrefix",
  "logReasonPrefix",
  "logSession",
  "logExportFailed",
  "logDetailOpen",
  "logDetailTitle",
  "logDetailClose",
  "logDetailCopy",
  "logDetailCopied",
  "logDetailTime",
  "logDetailLatency",
  "logDetailTool",
  "logDetailOutcome",
  "logDetailVia",
  "logDetailSession",
  "logDetailReason",
  "logDetailNote",
  "logDetailJump",
  "logDetailContextHere",
  "logDetailContext",
  "logDetailContextOff",
  "logDetailContextLoading",
  "logDetailContextMissing",
  // 0.4.0 complete approval log (host half, read-only)
  "hostLogLabel",
  "hostLogDesc",
  "hostLogRiskOn",
  "hostLogRiskOff",
  "hostLogBadgeFull",
  "hostLogBadgePartial",
  "hostLogRefresh",
  "hostLogSession",
  "hostLogViewTree",
  "hostLogViewList",
  "hostLogSearch",
  "hostLogMatches",
  "hostLogEmpty",
  "hostLogLoading",
  "hostLogFailed",
  "hostLogUnsupported",
  "hostLogDisabledHint",
  "hostLogExportHtml",
  "hostLogExportJson",
  "hostLogCopySession",
  "hostLogCopied",
  "hostLogCopyFailed",
  "hostLogOpenSession",
  "hostLogCopySnippet",
  "hostLogSnippetHint",
  "hostLogDetail",
  "hostLogHideDetail",
  "hostLogReason",
  "hostLogNote",
  "hostLogCommand",
  "hostLogResult",
  "hostLogTurn",
  "hostLogTurnAuto",
  "hostLogFinalReply",
  "hostLogUser",
  "hostLogTotal",
  "hostLogTruncated",
  "hostLogLocate",
  "hostLogLocated",
  "hostLogPollHint",
  "hostLogNoSession",
  "hostLogPartialNote",
  "hostLogExportTitle",
  "hostLogTheme",
  "hostLogExportHint",
  "logExportHtmlFailed",
  "hostLogWindowTitle",
  "hostLogClose",
  "hostLogOpenWindow",
  "hostLogWindowHint",
  "hostLogFilterNote",
  "hostLogApprovalsCount",
  "hostLogSwitching",
  "hostLogLocateFailed",
  "hostLogSwitchFailed",
  "hostLogLocatePanel",
  // 0.3.0 update check
  "updateCheckLabel",
  "updateCheckDesc",
  "updateCheckRiskOn",
  "updateCheckRiskOff",
  "updateCheckButton",
  "updateChecking",
  "updateUpToDate",
  "updateAvailable",
  "updateFailed",
  "updateDisabledHint",
  "updateNow",
  "updateInstalling",
  "updateInstalled",
  "updateRestartHint",
  "updateInstallError",
  "updateInstallFailed",
  "updateInstallFailedNoRollback",
  "updateAvailablePill",
];
equal("zh dictionary uses the 0.3.0 key set", Object.keys(internals.zh).sort(), [...expectedKeys].sort());
equal("en dictionary uses the 0.3.0 key set", Object.keys(internals.en).sort(), [...expectedKeys].sort());
check("old send/plain keys are gone", internals.zh.send === undefined && internals.zh.plain === undefined && internals.en.send === undefined && internals.en.plain === undefined);
check("en allow/reason prefixes keep the trailing space", internals.en.allowPrefix.endsWith(" ") && internals.en.reasonPrefix.endsWith(" "));
check("allowPrefix marks the allow note", internals.zh.allowPrefix === "（审批同意说明）");
check("confirm copy preserves the authorization scope", internals.zh.confirmBody.includes("不会改变本次授权范围"));
check("partialAgreementHint points at reject with note", internals.zh.partialAgreementHint.includes("拒绝并说明"));
check(
  "settings dictionaries carry both risk directions",
  [
    "allowNoteRiskOn",
    "allowNoteRiskOff",
    "confirmAllowRiskOn",
    "confirmAllowRiskOff",
    "allowNoticeRiskOn",
    "allowNoticeRiskOff",
    "approvalLogRiskOn",
    "approvalLogRiskOff",
    "updateCheckRiskOn",
    "updateCheckRiskOff",
  ].every((key) => typeof internals.zh[key] === "string" && typeof internals.en[key] === "string"),
);
check("settings intro says reject is unaffected", internals.zh.settingsIntro.includes("拒绝带理由始终可用") && internals.en.settingsIntro.includes("Reject with a note always works"));
check("settings intro names the 0.3.0 switches", internals.zh.settingsIntro.includes("送达提醒") && internals.zh.settingsIntro.includes("审批日志") && internals.zh.settingsIntro.includes("更新检查") && internals.en.settingsIntro.includes("delivered notices") && internals.en.settingsIntro.includes("update checks"));
check("note-disabled hint names the switch", internals.zh.allowNoteDisabledHint.includes("允许时带话") && internals.en.allowNoteDisabledHint.includes("Allow with note"));
check("toggle aria template carries the name placeholder", internals.zh.settingsToggleAria.includes("{name}") && internals.en.settingsToggleAria.includes("{name}"));
check("delivered copy states next-step visibility", internals.zh.deliveredSteer.includes("下一步模型可见") && internals.en.deliveredSteer.includes("next step"));
check("delivered copy drops the old immediate-visibility claim", !internals.zh.deliveredSteer.includes("已进入当前对话") && !internals.zh.hint.includes("立即进入当前对话") && !internals.en.hint.includes("immediately"));
check("queue copy names the steer downgrade", internals.zh.deliveredQueue.includes("steer 降级") && internals.en.deliveredQueue.includes("steer downgraded"));
check(
  "settings defaults: notices on at 3 s, log and updates off",
  internals.DEFAULT_SETTINGS.allowNote === true &&
    internals.DEFAULT_SETTINGS.confirmAllow === true &&
    internals.DEFAULT_SETTINGS.allowNotice === true &&
    internals.DEFAULT_SETTINGS.allowNoticeMs === 3000 &&
    internals.DEFAULT_SETTINGS.approvalLog === false &&
    internals.DEFAULT_SETTINGS.updateCheck === false,
);
check("settings key is namespaced", internals.SETTINGS_KEY === "dsh-approval-reason-dock:settings");
check(
  "0.3.0 internals are exported",
  [
    "normalizeNoticeMs",
    "pushNotice",
    "noticeTextKey",
    "deliveredNoticeBlock",
    "LOG_KEY",
    "LOG_MAX_TOTAL",
    "readStoredLog",
    "getLogEntries",
    "subscribeLog",
    "recordLogAsked",
    "recordLogDecided",
    "recordLogSessionTitle",
    "shouldRecordLostApproval",
    "clearLog",
    "filterLogEntries",
    "formatLogExport",
    "formatLogTime",
    "PLUGIN_VERSION",
    "UPDATE_REGISTRY_URL",
    "UPDATE_COMMAND",
    "parseSemver",
    "compareSemver",
    "semverGt",
    "checkForUpdate",
  ].every((name) => internals[name] !== undefined),
);
check("plugin version matches package.json", internals.PLUGIN_VERSION === pkg.version, `${internals.PLUGIN_VERSION} != ${pkg.version}`);
check("update command targets the npm package", internals.UPDATE_COMMAND.includes("dsh-approval-reason-dock@latest"), internals.UPDATE_COMMAND);
check("update registry URL points at npm", internals.UPDATE_REGISTRY_URL === "https://registry.npmjs.org/dsh-approval-reason-dock/latest", internals.UPDATE_REGISTRY_URL);

/* -------------------------------------------------------------- helpers */

console.log("helpers");
equal("normalizeReason trims and collapses", internals.normalizeReason("  网络不稳，   先别发  "), "网络不稳， 先别发");
equal("normalizeReason caps at 500 characters", internals.normalizeReason("a".repeat(600)).length, 500);
equal("normalizeReason tolerates non-strings", internals.normalizeReason(undefined), "");
equal("errorText combines code and message", internals.errorText({ ok: false, error: { code: "session/denied", message: "no such session" } }), "session/denied: no such session");
equal("errorText tolerates a missing error", internals.errorText({ ok: false }), "unknown error");

const approval = { kind: "approval", key: "approval:1", toolName: "pwsh", answerable: true, answer: async () => {} };
const approvalB = { kind: "approval", key: "approval:3", toolName: "edit", answerable: true, answer: async () => {} };
const question = { kind: "question", key: "question:1", answerable: true };
const settled = { kind: "approval", key: "approval:2", answerable: false, answer: async () => {} };
check("firstApproval requires a current session", internals.firstApproval(new Map([["s", { pendingInteraction: approval }]]), undefined) === undefined);
check("firstApproval ignores questions", internals.firstApproval(new Map([["s", { pendingInteraction: question }]]), "s") === undefined);
check("firstApproval ignores unanswerable approvals", internals.firstApproval(new Map([["s", { pendingInteraction: settled }]]), "s") === undefined);
equal("firstApproval returns the current session approval", internals.firstApproval(new Map([["s", { pendingInteraction: approval }]]), "s")?.sessionId, "s");
check("firstApproval hides other sessions' approvals", internals.firstApproval(new Map([["s", { pendingInteraction: approval }]]), "other") === undefined);
const twoSessions = new Map([
  ["a", { pendingInteraction: approval }],
  ["b", { pendingInteraction: approvalB }],
]);
equal("firstApproval follows session a", internals.firstApproval(twoSessions, "a")?.pending.toolName, "pwsh");
equal("firstApproval follows session b", internals.firstApproval(twoSessions, "b")?.pending.toolName, "edit");
check("firstApproval hides sessions without approvals", internals.firstApproval(twoSessions, "c") === undefined);

/* ------------------------------------------------------- delivery flow */

console.log("delivery flow");
function fakeRemote(responses) {
  const calls = [];
  return {
    calls,
    session: {
      async prompt(request) {
        calls.push(request);
        const respond = responses[Math.min(calls.length - 1, responses.length - 1)];
        return typeof respond === "function" ? respond(request, calls.length) : respond;
      },
    },
  };
}

const accepted = fakeRemote([{ ok: true, value: { accepted: true } }]);
const steered = await internals.deliverReason(accepted, "session-1", "（审批拒绝理由）", "网络不稳");
equal("steer succeeds on the first attempt", steered.mode, "steer");
equal("one prompt call", accepted.calls.length, 1);
equal("prompt mode is steer", accepted.calls[0].mode, "steer");
equal("prompt session", accepted.calls[0].sessionId, "session-1");
equal("content is one text part", accepted.calls[0].content, [{ type: "text", text: "（审批拒绝理由）网络不稳" }]);
check("prompt carries a requestId", typeof accepted.calls[0].requestId === "string" && accepted.calls[0].requestId.length > 0);

// Idempotent delivery: the same note never reaches the session twice.
const repeat = fakeRemote([{ ok: true, value: { accepted: true } }]);
const firstRun = await internals.deliverReason(repeat, "session-1", "（审批同意说明）", "同一句话附言", "approval:7|allowed-once|同一句话附言");
const secondRun = await internals.deliverReason(repeat, "session-1", "（审批同意说明）", "同一句话附言", "approval:7|allowed-once|同一句话附言");
equal("a repeated note prompts the host only once", repeat.calls.length, 1);
equal("the repeat reports the cached mode", secondRun.mode, firstRun.mode);
check("the repeat is flagged as reused", secondRun.reused === true);
const stableA = internals.stableRequestId("approval:7|same note");
equal("stable request ids are deterministic", stableA, internals.stableRequestId("approval:7|same note"));
check(
  "stable request ids are UUID shaped",
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/.test(stableA),
);

// Some host versions resolve with only the acceptance value; that must not
// trigger the queue fallback (which used to inject the note a second time).
const bare = fakeRemote([{ accepted: true }]);
const bareResult = await internals.deliverReason(bare, "session-1", "（审批拒绝理由）", "裸接受值");
equal("a bare acceptance value counts as delivered", bareResult.mode, "steer");
equal("a bare acceptance never falls back to queue", bare.calls.length, 1);

const queued = fakeRemote([
  { ok: false, error: { code: "session/steer-unavailable", message: "turn ended" } },
  { ok: true, value: { accepted: true } },
]);
const queuedResult = await internals.deliverReason(queued, "session-1", "（审批拒绝理由）", "停一下");
equal("steer failure falls back to queue", queuedResult.mode, "queue");
equal("two prompt calls", queued.calls.length, 2);
equal("second attempt queues", queued.calls[1].mode, "queue");

const failed = fakeRemote([{ ok: false, error: { code: "session/denied", message: "no such session" } }]);
const failedResult = await internals.deliverReason(failed, "session-1", "（审批拒绝理由）", "试试");
equal("both attempts failing reports failed", failedResult.mode, "failed");
includes("failure keeps the error code", failedResult.error, "session/denied");

const throwing = {
  session: {
    async prompt() {
      throw new Error("socket closed");
    },
  },
};
const thrown = await internals.deliverReason(throwing, "session-1", "(reason) ", "x");
equal("throwing prompts also report failed", thrown.mode, "failed");
includes("throwing prompts keep the message", thrown.error, "socket closed");

/* -------------------------------------------------------- rejectApproval */

console.log("rejectApproval");
{
  const answered = [];
  const target = {
    sessionId: "session-1",
    pending: { answer: async (outcome) => answered.push(outcome) },
  };
  const remote = fakeRemote([{ ok: true, value: { accepted: true } }]);
  const result = await internals.rejectApproval(target, remote, "（审批拒绝理由）", "网络不稳");
  equal("approval answered rejected", answered, ["rejected"]);
  equal("delivery reported", result.delivery.mode, "steer");
  check("answered flag is true", result.answered === true);
}

{
  const target = {
    sessionId: "session-1",
    pending: {
      answer: async () => {
        throw new Error("already settled");
      },
    },
  };
  const result = await internals.rejectApproval(target, fakeRemote([{ ok: true }]), "（审批拒绝理由）", "x");
  check("already-settled approval does not throw", result.answered === false);
}

/* ------------------------------------------------- answerApproval / allow */

console.log("answerApproval / allowApproval");
function eventTarget(sessionId = "session-1") {
  const events = [];
  const target = {
    sessionId,
    pending: {
      kind: "approval",
      key: `approval:${sessionId}`,
      toolName: "pwsh",
      answerable: true,
      answer: async (outcome) => {
        events.push({ kind: "answer", outcome });
      },
    },
  };
  return { target, events };
}

function eventRemote(respond, events) {
  const calls = [];
  return {
    calls,
    session: {
      async prompt(request) {
        calls.push(request);
        events.push({ kind: "prompt", mode: request.mode, text: request.content[0].text });
        return typeof respond === "function" ? respond(request, calls.length) : respond;
      },
    },
  };
}

const answerKinds = (events) => events.map((event) => event.kind);
const answerOutcomes = (events) => events.filter((event) => event.kind === "answer").map((event) => event.outcome);

{
  const { target, events } = eventTarget("allow-plain");
  const remote = eventRemote({ ok: true }, events);
  const result = await internals.allowApproval(target, remote, "（审批同意说明）", "");
  equal("allow without note answers allowed-once", answerOutcomes(events), ["allowed-once"]);
  equal("allow without note sends no prompt", remote.calls.length, 0);
  check("allow without note reports answered true", result.answered === true);
  check("allow without note has no delivery", result.delivery === undefined);
}

{
  const { target, events } = eventTarget("allow-note");
  const remote = eventRemote({ ok: true }, events);
  const result = await internals.allowApproval(target, remote, "（审批同意说明）", "只改 docs/");
  equal("allow with note prompts before answering", answerKinds(events), ["prompt", "answer"]);
  equal("allow note text uses the allow prefix", events[0].text, "（审批同意说明）只改 docs/");
  equal("allow note lands as steer", events[0].mode, "steer");
  equal("allow note answers allowed-once", events[1].outcome, "allowed-once");
  equal("allow note reports steer delivery", result.delivery.mode, "steer");
}

{
  const { target, events } = eventTarget("allow-queue");
  const remote = eventRemote((request, index) => (index === 1 ? { ok: false, error: { code: "session/steer-unavailable", message: "turn ended" } } : { ok: true }), events);
  const result = await internals.allowApproval(target, remote, "（审批同意说明）", "先 dry-run");
  equal("allow note falls back to queue", result.delivery.mode, "queue");
  equal("allow note tried steer then queue", remote.calls.map((call) => call.mode), ["steer", "queue"]);
  equal("allow still answers after the queue fallback", answerOutcomes(events), ["allowed-once"]);
}

{
  const { target, events } = eventTarget("allow-fail");
  const remote = eventRemote(() => ({ ok: false, error: { code: "session/denied", message: "no such session" } }), events);
  const result = await internals.allowApproval(target, remote, "（审批同意说明）", "说明");
  equal("failed allow note answers nothing", answerOutcomes(events), []);
  check("failed allow note reports answered false", result.answered === false);
  equal("failed allow note reports a failed delivery", result.delivery.mode, "failed");
  includes("failed allow note keeps the error code", result.delivery.error, "session/denied");
  equal("failed allow note tried steer then queue", remote.calls.map((call) => call.mode), ["steer", "queue"]);
}

{
  const { target, events } = eventTarget("allow-settled");
  target.pending.answer = async () => {
    throw new Error("already settled");
  };
  const result = await internals.answerApproval(target, eventRemote({ ok: true }, events), "（审批同意说明）", "", "allowed-once");
  check("already-settled allow does not throw", result.answered === false);
  check("already-settled allow has no delivery", result.delivery === undefined);
}

{
  const { target, events } = eventTarget("generic");
  const result = await internals.answerApproval(target, eventRemote({ ok: true }, events), "P", "note", "rejected");
  equal("answerApproval forwards the requested outcome", answerOutcomes(events), ["rejected"]);
  equal("answerApproval precedes the answer with the note", answerKinds(events), ["prompt", "answer"]);
  equal("answerApproval reports steer delivery", result.delivery.mode, "steer");
}

// Idempotency at the decision level: answering twice with the same note must not
// deliver it twice (the host would otherwise accept a second request id).
{
  const { target, events } = eventTarget("generic");
  const remote = eventRemote({ ok: true }, events);
  await internals.answerApproval(target, remote, "P", "重复附言", "allowed-once", { noteKey: "idem-answer-1" });
  const second = await internals.answerApproval(target, remote, "P", "重复附言", "allowed-once", { noteKey: "idem-answer-1" });
  equal("repeated decision prompts the host once", remote.calls.length, 1);
  check("the repeated decision reports a reused delivery", second.delivery !== undefined && second.delivery.reused === true);
}

// Two distinct approvals may reuse a key (and may have no key at all, falling
// back to the session id). They must never share one delivery record.
{
  const first = eventTarget("generic");
  const second = eventTarget("generic");
  const keyA = internals.deliveryKey(first.target, "allowed-once", "P", "同名附言");
  const keyB = internals.deliveryKey(second.target, "allowed-once", "P", "同名附言");
  check("two approval instances never share a delivery key", keyA !== keyB);
  equal("one approval keeps its delivery key across retries", keyA, internals.deliveryKey(first.target, "allowed-once", "P", "同名附言"));

  const remoteA = eventRemote({ ok: true }, first.events);
  const remoteB = eventRemote({ ok: true }, second.events);
  await internals.answerApproval(first.target, remoteA, "P", "同名附言", "allowed-once", { noteKey: keyA });
  await internals.answerApproval(second.target, remoteB, "P", "同名附言", "allowed-once", { noteKey: keyB });
  equal("each approval delivers its own note", remoteA.calls.length + remoteB.calls.length, 2);
  check(
    "the two deliveries use different request ids",
    remoteA.calls[0].requestId !== remoteB.calls[0].requestId,
  );

  const missingKeyTarget = { sessionId: "session-1", pending: { kind: "approval", answerable: true, answer: async () => {} }, key: "session-1" };
  const otherMissingKeyTarget = { sessionId: "session-1", pending: { kind: "approval", answerable: true, answer: async () => {} }, key: "session-1" };
  const keyMissingA = internals.deliveryKey(missingKeyTarget, "allowed-once", "P", "同一句");
  const keyMissingB = internals.deliveryKey(otherMissingKeyTarget, "allowed-once", "P", "同一句");
  check("missing-key approvals still get distinct delivery keys", keyMissingA !== keyMissingB);
}

/* --------------------------------------------------------------- render */

console.log("render");
const zhText = (key, vars) => String(internals.zh[key] ?? key).replaceAll(/\{([^}]+)\}/g, (_, name) => String(vars?.[name] ?? `{${name}}`));
const enText = (key, vars) => String(internals.en[key] ?? key).replaceAll(/\{([^}]+)\}/g, (_, name) => String(vars?.[name] ?? `{${name}}`));

function renderWith(t, snapshot, currentSessionId, titles = undefined) {
  const uiSession = {
    current: {
      getSnapshot: () => ({ key: currentSessionId }),
      subscribe: () => () => {},
    },
  };
  const byId = {};
  for (const [id, title] of Object.entries(titles ?? {})) byId[id] = { id, title };
  const sessionsSnapshot = { byId };
  return renderToStaticMarkup(
    React.createElement(internals.ApprovalReasonDock, {
      useSessionStatus: (selector) => selector(snapshot),
      useSessions: (selector) => selector(sessionsSnapshot),
      t,
      remote: fakeRemote([{ ok: true }]),
      uiSession,
    }),
  );
}

equal("sessionTitleOf reads the title", internals.sessionTitleOf({ byId: { s: { title: "T" } } }, "s"), "T");
check("sessionTitleOf tolerates missing snapshots", internals.sessionTitleOf(undefined, "s") === undefined);
equal("approvalFromStatus returns the approval", internals.approvalFromStatus({ pendingInteraction: approval }, "s")?.key, "approval:1");
check("approvalFromStatus ignores questions", internals.approvalFromStatus({ pendingInteraction: question }, "s") === undefined);
check("approvalFromStatus without session id", internals.approvalFromStatus({ pendingInteraction: approval }, undefined) === undefined);
internals.rememberDraft("approval:a", "甲");
internals.rememberDraft("approval:b", "乙");
equal("drafts are kept per approval key (a)", internals.recallDraft("approval:a"), "甲");
equal("drafts are kept per approval key (b)", internals.recallDraft("approval:b"), "乙");
internals.rememberDraft("approval:a", "");
check("clearing one draft keeps the other", internals.recallDraft("approval:b") === "乙");
check("cleared draft is empty", internals.recallDraft("approval:a") === "");

const emptyMarkup = renderWith(zhText, new Map(), "session-1");
equal("no approval renders nothing", emptyMarkup, "");

const pendingMap = new Map([["session-1", { pendingInteraction: approval }]]);
const otherMap = new Map([
  ["session-1", { pendingInteraction: approval }],
  ["session-2", { pendingInteraction: approvalB }],
]);
equal("other sessions' approvals render nothing", renderWith(zhText, pendingMap, "session-2"), "");
equal("no current session renders nothing", renderWith(zhText, pendingMap, undefined), "");
const zoomMarkup = renderWith(zhText, otherMap, "session-2");
includes("follows the selected session (session-2 shows edit)", zoomMarkup, "工具：edit");
check("selected session hides the other session's approval", !zoomMarkup.includes("工具：pwsh"));
const adapterMarkup = renderToStaticMarkup(React.createElement(internals.ApprovalReasonDock, {
  useSessionStatus: (selector) => selector(pendingMap),
  useSessions: () => undefined,
  t: zhText,
  remote: fakeRemote([{ ok: true }]),
  uiSession: {
    adapter: {
      current: {
        getSnapshot: () => ({ key: "session-1" }),
        subscribe: () => () => {},
      },
    },
  },
}));
includes("adapter.current drives the overlay", adapterMarkup, "审批待处理");
const zhMarkup = renderWith(zhText, pendingMap, "session-1");
includes("zh markup shows the title", zhMarkup, "审批待处理");
includes("zh markup shows the tool", zhMarkup, "工具：pwsh");
includes("zh markup shows the plain allow", zhMarkup, "允许一次");
includes("zh markup shows the plain reject", zhMarkup, "拒绝");
check("zh markup does not offer the note actions on an empty draft", !zhMarkup.includes("允许并说明") && !zhMarkup.includes("拒绝并说明"));
includes("zh markup shows the updated hint", zhMarkup, "留一句说明");
includes("zh markup offers a collapse control", zhMarkup, "折叠");

const titledMarkup = renderWith(zhText, pendingMap, "session-1", { "session-1": "改造审批中文与拒绝理由" });
includes("zh markup shows the session title", titledMarkup, "会话：改造审批中文与拒绝理由");

const enMarkup = renderWith(enText, pendingMap, "session-1");
includes("en markup shows the title", enMarkup, "Approval pending");
includes("en markup shows the plain allow", enMarkup, "Allow once");
includes("en markup shows the plain reject", enMarkup, ">Reject<");
includes("en markup shows the updated hint", enMarkup, "Add a note");
includes("en markup offers a collapse control", enMarkup, "Collapse");

/* ---------------------------------------------------------- interaction */

console.log("interaction");
function createDockProps(options = {}) {
  const { t = zhText, target, remote, currentSessionId = "session-1", titles = {}, statusMap = undefined } = options;
  const map = statusMap ?? new Map([[currentSessionId, { pendingInteraction: target.pending }]]);
  const byId = {};
  for (const [id, title] of Object.entries(titles)) byId[id] = { id, title };
  return {
    useSessionStatus: (selector) => selector(map),
    useSessions: (selector) => selector({ byId }),
    t,
    remote,
    uiSession: {
      current: {
        getSnapshot: () => ({ key: currentSessionId }),
        subscribe: () => () => {},
      },
    },
  };
}

function collectText(node, parts) {
  if (node === null || node === undefined) return;
  if (typeof node === "string") {
    parts.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, parts);
    return;
  }
  if (typeof node === "object" && Array.isArray(node.children)) collectText(node.children, parts);
}
const textOf = (renderer) => {
  const parts = [];
  collectText(renderer.toJSON(), parts);
  return parts.join("\n");
};
const buttonsOf = (renderer) => renderer.root.findAllByType("button");
const buttonText = (node) => node.children.filter((child) => typeof child === "string").join("");
const findButton = (renderer, label) => buttonsOf(renderer).find((node) => buttonText(node) === label);
const findTextarea = (renderer) => {
  const list = renderer.root.findAllByType("textarea");
  return list.length === 0 ? undefined : list[0];
};
const hasButton = (renderer, label) => findButton(renderer, label) !== undefined;

function mountDock(options = {}) {
  let renderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(internals.ApprovalReasonDock, createDockProps(options)));
  });
  return renderer;
}

function rerenderDock(renderer, options = {}) {
  act(() => {
    renderer.update(React.createElement(internals.ApprovalReasonDock, createDockProps(options)));
  });
}

function makeTarget(key, toolName = "pwsh", events) {
  return {
    sessionId: "session-1",
    pending: {
      kind: "approval",
      key,
      toolName,
      answerable: true,
      answer: async (outcome) => {
        events.push({ kind: "answer", outcome });
      },
    },
  };
}

async function clickAsync(node) {
  await act(async () => {
    node.props.onClick();
  });
}

function clickSync(node) {
  act(() => {
    node.props.onClick();
  });
}

function typeNote(renderer, value) {
  const area = findTextarea(renderer);
  act(() => {
    area.props.onChange({ target: { value } });
  });
}

// --- empty draft labels ---------------------------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-empty", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  check("empty draft renders the plain allow button", hasButton(renderer, "允许一次"));
  check("empty draft renders the plain reject button", hasButton(renderer, "拒绝"));
  check("empty draft hides allow-with-note", !hasButton(renderer, "允许并说明"));
  check("empty draft hides reject-with-note", !hasButton(renderer, "拒绝并说明"));
  check("empty draft renders the textarea", findTextarea(renderer) !== undefined);
}

// --- typing switches the labels ------------------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-typed", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/ 下的文件");
  check("typed draft switches to allow-with-note", hasButton(renderer, "允许并说明"));
  check("typed draft switches to reject-with-note", hasButton(renderer, "拒绝并说明"));
  check("typed draft hides the plain allow", !hasButton(renderer, "允许一次"));
  equal("typing sends no prompt", remote.calls.length, 0);
  equal("typing answers nothing", answerOutcomes(events), []);
}

// --- allow opens the confirm view only -----------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-confirm", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/ 下的文件");
  clickSync(findButton(renderer, "允许并说明"));
  const text = textOf(renderer);
  check("confirm view shows the title", text.includes("确认允许这次执行？"));
  check("confirm view shows the risk body", text.includes("允许后会立即执行该工具调用"));
  check("confirm view shows the partial-agreement hint", text.includes("部分同意或附条件放行"));
  check("confirm view previews the note", text.includes("将附上说明：只改 docs/ 下的文件"));
  check("confirm view shows the confirm button", hasButton(renderer, "确认允许"));
  check("confirm view shows the cancel button", hasButton(renderer, "取消"));
  check("confirm view hides the textarea", findTextarea(renderer) === undefined);
  equal("opening the confirm view sends no prompt", remote.calls.length, 0);
  equal("opening the confirm view answers nothing", answerOutcomes(events), []);
  equal("opening the confirm view keeps the draft", internals.recallDraft("approval:ui-confirm"), "只改 docs/ 下的文件");

  // --- cancel returns to the input view, draft kept, nothing answered ---
  clickSync(findButton(renderer, "取消"));
  check("cancel returns to the input view", findTextarea(renderer) !== undefined);
  equal("cancel keeps the draft", findTextarea(renderer).props.value, "只改 docs/ 下的文件");
  equal("cancel sends no prompt", remote.calls.length, 0);
  equal("cancel answers nothing", answerOutcomes(events), []);
  check("cancel closes the confirm view", !textOf(renderer).includes("确认允许这次执行？"));
}

// --- confirm allow with a note -------------------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-allow-note", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/ 下的文件");
  clickSync(findButton(renderer, "允许并说明"));
  await clickAsync(findButton(renderer, "确认允许"));
  equal("confirmed allow with note answers allowed-once", answerOutcomes(events), ["allowed-once"]);
  equal("confirmed allow with note sends one prompt", remote.calls.length, 1);
  equal("confirmed allow note uses the allow prefix", remote.calls[0].content[0].text, "（审批同意说明）只改 docs/ 下的文件");
  equal("confirmed allow note is steered", remote.calls[0].mode, "steer");
  equal("confirmed allow prompts before answering", answerKinds(events), ["prompt", "answer"]);
  equal("confirmed allow clears the draft map", internals.recallDraft("approval:ui-allow-note"), "");
  check("confirmed allow returns to the input view", findTextarea(renderer) !== undefined);
  equal("confirmed allow clears the textarea", findTextarea(renderer).props.value, "");
}

// --- confirm allow without a note ----------------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-allow-plain", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  clickSync(findButton(renderer, "允许一次"));
  check("plain allow also opens the confirm view", textOf(renderer).includes("确认允许这次执行？"));
  check("plain confirm view has no note preview", !textOf(renderer).includes("将附上说明"));
  await clickAsync(findButton(renderer, "确认允许"));
  equal("confirmed plain allow answers allowed-once", answerOutcomes(events), ["allowed-once"]);
  equal("confirmed plain allow sends no prompt", remote.calls.length, 0);
}

// --- duplicate confirm clicks submit once --------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-double", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "重复点击测试");
  clickSync(findButton(renderer, "允许并说明"));
  const confirm = findButton(renderer, "确认允许");
  await act(async () => {
    confirm.props.onClick();
    confirm.props.onClick();
  });
  equal("duplicate confirm clicks answer once", answerOutcomes(events), ["allowed-once"]);
  equal("duplicate confirm clicks prompt once", remote.calls.length, 1);
}

// --- failed delivery blocks the allow ------------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-fail", "pwsh", events);
  const remote = eventRemote(() => ({ ok: false, error: { code: "session/denied", message: "no such session" } }), events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  clickSync(findButton(renderer, "允许并说明"));
  await clickAsync(findButton(renderer, "确认允许"));
  equal("failed delivery answers nothing", answerOutcomes(events), []);
  const text = textOf(renderer);
  check("failed delivery shows the failure notice", text.includes("审批未提交：说明发送失败"));
  check("failed delivery keeps the error code visible", text.includes("session/denied"));
  check("failed delivery returns to the input view", findTextarea(renderer) !== undefined);
  equal("failed delivery keeps the draft", findTextarea(renderer).props.value, "只改 docs/");
  check("failed delivery keeps the approval panel", text.includes("审批待处理"));
  equal("failed delivery tried steer then queue", remote.calls.map((call) => call.mode), ["steer", "queue"]);
}

// --- reject never visits the confirm view --------------------------------
{
  const events = [];
  const target = makeTarget("approval:ui-reject-note", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "先别发截图");
  await clickAsync(findButton(renderer, "拒绝并说明"));
  check("reject does not open the confirm view", !textOf(renderer).includes("确认允许这次执行？"));
  equal("reject with note prompts before answering", answerKinds(events), ["prompt", "answer"]);
  equal("reject note uses the rejection prefix", events[0].text, "（审批拒绝理由）先别发截图");
  equal("reject answers rejected", answerOutcomes(events), ["rejected"]);
  equal("reject clears the draft map", internals.recallDraft("approval:ui-reject-note"), "");
  equal("reject clears the textarea", findTextarea(renderer).props.value, "");
}

{
  const events = [];
  const target = makeTarget("approval:ui-reject-plain", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  await clickAsync(findButton(renderer, "拒绝"));
  equal("plain reject answers rejected", answerOutcomes(events), ["rejected"]);
  equal("plain reject sends no prompt", remote.calls.length, 0);
  check("plain reject does not open the confirm view", !textOf(renderer).includes("确认允许这次执行？"));
}

// --- keyboard rules in the confirm view ----------------------------------
{
  const originalAdd = globalThis.addEventListener;
  const originalRemove = globalThis.removeEventListener;
  const added = [];
  const removed = [];
  globalThis.addEventListener = (type, handler) => {
    added.push({ type, handler });
  };
  globalThis.removeEventListener = (type, handler) => {
    removed.push({ type, handler });
  };
  try {
    const events = [];
    const target = makeTarget("approval:ui-keys", "pwsh", events);
    const remote = eventRemote({ ok: true }, events);
    const renderer = mountDock({ target, remote });
    typeNote(renderer, "键盘测试");
    clickSync(findButton(renderer, "允许并说明"));
    const keydownAdds = added.filter((entry) => entry.type === "keydown");
    equal("confirm view subscribes to keydown on globalThis", keydownAdds.length, 1);
    check("keydown subscription receives a handler", typeof keydownAdds[0]?.handler === "function");

    let prevented = 0;
    const event = (key, extra) => ({ key, preventDefault: () => (prevented += 1), ...extra });

    // A held Enter must not answer: the repeat flag is ignored.
    act(() => {
      keydownAdds[0].handler(event("Enter", { repeat: true }));
    });
    equal("repeated Enter answers nothing", answerOutcomes(events), []);
    check("repeated Enter keeps the confirm view open", textOf(renderer).includes("确认允许这次执行？"));

    await act(async () => {
      keydownAdds[0].handler(event("Enter"));
    });
    equal("Enter answers the allow", answerOutcomes(events), ["allowed-once"]);
    check("Enter closes the confirm view", !textOf(renderer).includes("确认允许这次执行？"));
    equal("Enter is preventDefaulted", prevented, 1);
    check(
      "keydown listener is removed after the answer",
      removed.some((entry) => entry.type === "keydown" && entry.handler === keydownAdds[0].handler),
    );

    // Esc still cancels from a fresh confirm view and never answers.
    const escapes = [];
    const escapeTarget = makeTarget("approval:ui-keys-esc", "pwsh", escapes);
    const escapeRemote = eventRemote({ ok: true }, escapes);
    const escapeRenderer = mountDock({ target: escapeTarget, remote: escapeRemote });
    typeNote(escapeRenderer, "键盘测试");
    clickSync(findButton(escapeRenderer, "允许并说明"));
    const escapeAdds = added.filter((entry) => entry.type === "keydown");
    const escapeHandler = escapeAdds[escapeAdds.length - 1].handler;
    act(() => {
      escapeHandler(event("Escape"));
    });
    equal("Escape throws the confirmation away", answerOutcomes(escapes), []);
    check("Escape returns to the input view", findTextarea(escapeRenderer) !== undefined);
    equal("Escape keeps the draft", findTextarea(escapeRenderer).props.value, "键盘测试");
    equal("Escape sends no prompt", escapeRemote.calls.length, 0);
    check(
      "keydown listener is removed when the view changes",
      removed.some((entry) => entry.type === "keydown" && entry.handler === keydownAdds[0].handler),
    );
  } finally {
    globalThis.addEventListener = originalAdd;
    globalThis.removeEventListener = originalRemove;
  }
}

// --- new approval / session switch resets the view -----------------------
{
  const eventsA = [];
  const eventsB = [];
  const targetA = makeTarget("approval:ui-switch-a", "pwsh", eventsA);
  const targetB = makeTarget("approval:ui-switch-b", "edit", eventsB);
  const remoteA = eventRemote({ ok: true }, eventsA);
  const remoteB = eventRemote({ ok: true }, eventsB);
  const renderer = mountDock({ target: targetA, remote: remoteA, currentSessionId: "session-1" });
  typeNote(renderer, "甲草稿");
  clickSync(findButton(renderer, "允许并说明"));
  check("dispatch: confirm view is open before switching", textOf(renderer).includes("确认允许这次执行？"));

  rerenderDock(renderer, { target: targetB, remote: remoteB, currentSessionId: "session-2" });
  check("session switch returns to the input view", findTextarea(renderer) !== undefined);
  equal("session switch loads the other approval's empty draft", findTextarea(renderer).props.value, "");
  includes("session switch shows the other session's tool", textOf(renderer), "工具：edit");

  rerenderDock(renderer, { target: targetA, remote: remoteA, currentSessionId: "session-1" });
  equal("switching back restores the draft by approval key", findTextarea(renderer).props.value, "甲草稿");
  check("switching back restores the input view", !textOf(renderer).includes("确认允许这次执行？"));
}

// --- the note box: Enter newline, Ctrl+Enter reject, Ctrl+Y allow -------
{
  const events = [];
  const target = makeTarget("approval:keys", "pwsh", events);
  const renderer = mountDock({ target, remote: eventRemote({ ok: true }, events) });
  typeNote(renderer, "组词中的说明");
  const area = findTextarea(renderer);
  let prevented = 0;
  const press = (extra) => ({ key: "Enter", shiftKey: false, preventDefault: () => { prevented += 1; }, ...extra });

  act(() => {
    area.props.onKeyDown(press({}));
  });
  equal("plain Enter answers nothing", answerOutcomes(events), []);
  equal("plain Enter is not preventDefaulted", prevented, 0);
  check("plain Enter keeps the draft", findTextarea(renderer).props.value === "组词中的说明");

  act(() => {
    area.props.onKeyDown(press({ ctrlKey: true, isComposing: true }));
  });
  equal("composing Ctrl+Enter answers nothing", answerOutcomes(events), []);
  act(() => {
    area.props.onKeyDown(press({ ctrlKey: true, keyCode: 229, nativeEvent: { keyCode: 229 } }));
  });
  equal("IME keyCode 229 Ctrl+Enter answers nothing", answerOutcomes(events), []);

  check("the allow button shows its shortcut", textOf(renderer).includes("Ctrl+Y"));
  check("the reject button shows its shortcut", textOf(renderer).includes("Ctrl+Enter"));
}
{
  const events = [];
  const target = makeTarget("approval:ctrl-enter", "pwsh", events);
  const renderer = mountDock({ target, remote: eventRemote({ ok: true }, events) });
  typeNote(renderer, "拒绝理由");
  const area = findTextarea(renderer);
  let prevented = 0;
  await act(async () => {
    area.props.onKeyDown({ key: "Enter", ctrlKey: true, preventDefault: () => { prevented += 1; } });
  });
  equal("Ctrl+Enter rejects", answerOutcomes(events), ["rejected"]);
  equal("Ctrl+Enter is preventDefaulted", prevented, 1);
}
{
  const events = [];
  const target = makeTarget("approval:ctrl-y", "pwsh", events);
  const renderer = mountDock({ target, remote: eventRemote({ ok: true }, events) });
  typeNote(renderer, "允许理由");
  const area = findTextarea(renderer);
  act(() => {
    area.props.onKeyDown({ key: "y", ctrlKey: true, preventDefault: () => {} });
  });
  check("Ctrl+Y opens the allow confirmation", textOf(renderer).includes("确认允许这次执行？"));
  equal("Ctrl+Y alone answers nothing", answerOutcomes(events), []);
  await clickAsync(findButton(renderer, "确认允许"));
  equal("Ctrl+Y confirms an allow", answerOutcomes(events), ["allowed-once"]);
}

// --- an answer landing after a session switch keeps the other draft ------
{
  const events = [];
  let releaseAnswer;
  const deferred = new Promise((resolve) => {
    releaseAnswer = () => resolve({ ok: true });
  });
  const targetA = {
    sessionId: "session-1",
    pending: {
      kind: "approval",
      key: "approval:flight-a",
      toolName: "pwsh",
      answerable: true,
      answer: () => deferred,
    },
  };
  const targetB = makeTarget("approval:flight-b", "edit", events);
  const statusMap = new Map([
    ["session-1", { pendingInteraction: targetA.pending }],
    ["session-2", { pendingInteraction: targetB.pending }],
  ]);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target: targetB, remote, currentSessionId: "session-2", statusMap });
  typeNote(renderer, "乙草稿");
  equal("B starts with its draft", findTextarea(renderer).props.value, "乙草稿");

  rerenderDock(renderer, { target: targetA, remote, currentSessionId: "session-1", statusMap });
  equal("switching to A loads A's empty draft", findTextarea(renderer).props.value, "");
  clickSync(findButton(renderer, "拒绝"));
  check("A's plain reject is in flight", findButton(renderer, "拒绝").props.disabled === true);

  rerenderDock(renderer, { target: targetB, remote, currentSessionId: "session-2", statusMap });
  equal("switching back shows B's draft while A is in flight", findTextarea(renderer).props.value, "乙草稿");

  await act(async () => {
    releaseAnswer();
    await deferred;
  });
  equal("A's success keeps B's draft", findTextarea(renderer).props.value, "乙草稿");
  check("B keeps its note buttons", hasButton(renderer, "拒绝并说明") && hasButton(renderer, "允许并说明"));
  equal("A's stored draft is cleared", internals.recallDraft("approval:flight-a"), "");
}

/* ------------------------------------------------------- settings store */

console.log("settings store");

function fakeStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

/** Change settings from a test without tripping act() warnings. */
function setSettings(patch) {
  act(() => {
    internals.updateSettings(patch);
  });
}

/** Full settings object with the given overrides (schema v2). */
const settingsWith = (patch) => ({ ...internals.DEFAULT_SETTINGS, ...patch });

{
  const scriptedStorage = fakeStorage();
  const originalLocalStorage = globalThis.localStorage;
  let storageInstalled = false;
  try {
    equal("settings default to the schema v2 object", internals.getSettings(), settingsWith({}));
    equal("reading settings without localStorage returns defaults", internals.readStoredSettings(), settingsWith({}));

    globalThis.localStorage = scriptedStorage;
    storageInstalled = true;
    equal("missing stored settings fall back to defaults", internals.readStoredSettings(), settingsWith({}));

    scriptedStorage.map.set(internals.SETTINGS_KEY, "{not json");
    equal("malformed JSON falls back to defaults", internals.readStoredSettings(), settingsWith({}));

    scriptedStorage.map.set(internals.SETTINGS_KEY, "[]");
    equal("non-object JSON falls back to defaults", internals.readStoredSettings(), settingsWith({}));

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNote":"yes","confirmAllow":0}');
    equal("non-boolean fields fall back to defaults", internals.readStoredSettings(), settingsWith({}));

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNote":false,"extra":1}');
    equal("partial stored settings merge with defaults and ignore extras", internals.readStoredSettings(), settingsWith({ allowNote: false }));

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNote":false,"confirmAllow":false}');
    equal("0.2.0 stored settings migrate to 0.3.0 defaults", internals.readStoredSettings(), settingsWith({ allowNote: false, confirmAllow: false }));

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNoticeMs":20000}');
    equal("stored notice duration above range is clamped", internals.readStoredSettings().allowNoticeMs, 10000);

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNoticeMs":500}');
    equal("stored notice duration below range is clamped", internals.readStoredSettings().allowNoticeMs, 1000);

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNoticeMs":"3000"}');
    equal("stored notice duration must be a number", internals.readStoredSettings().allowNoticeMs, 3000);

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"approvalLog":true,"updateCheck":true}');
    equal("stored 0.3.0 switches are read", [internals.readStoredSettings().approvalLog, internals.readStoredSettings().updateCheck], [true, true]);

    equal("normalizeNoticeMs keeps 3 s", internals.normalizeNoticeMs(3000), 3000);
    equal("normalizeNoticeMs rounds to whole seconds", internals.normalizeNoticeMs(2500), 3000);
    equal("normalizeNoticeMs clamps low", internals.normalizeNoticeMs(0), 1000);
    equal("normalizeNoticeMs clamps high", internals.normalizeNoticeMs(999999), 10000);
    equal("normalizeNoticeMs falls back for strings", internals.normalizeNoticeMs("7"), 3000);
    equal("normalizeNoticeMs falls back for NaN", internals.normalizeNoticeMs(Number.NaN), 3000);

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNote":true,"confirmAllow":true}');
    equal("updateSettings patches one field", internals.updateSettings({ allowNote: false }), settingsWith({ allowNote: false }));
    equal("updateSettings keeps the new memory value", internals.getSettings(), settingsWith({ allowNote: false }));
    equal("updateSettings persists all six fields", JSON.parse(scriptedStorage.map.get(internals.SETTINGS_KEY)), settingsWith({ allowNote: false }));

    equal("updateSettings clamps the duration patch", internals.updateSettings({ allowNoticeMs: 12000 }).allowNoticeMs, 10000);
    equal("updateSettings keeps other fields on a duration patch", internals.getSettings(), settingsWith({ allowNote: false, allowNoticeMs: 10000 }));
    equal("updateSettings accepts the 0.3.0 switches", internals.updateSettings({ approvalLog: true, updateCheck: true }), settingsWith({ allowNote: false, allowNoticeMs: 10000, approvalLog: true, updateCheck: true }));

    let notified = 0;
    const unsubscribe = internals.subscribe(() => {
      notified += 1;
    });
    internals.updateSettings({ confirmAllow: false });
    equal("subscribers are notified on update", notified, 1);
    unsubscribe();
    internals.updateSettings({ confirmAllow: true });
    equal("unsubscribed listeners stop being notified", notified, 1);

    scriptedStorage.map.set(internals.SETTINGS_KEY, '{"allowNote":false,"confirmAllow":false}');
    let synced = 0;
    const unsubscribeSync = internals.subscribe(() => {
      synced += 1;
    });
    const beforeOtherKey = internals.getSettings();
    const afterOtherKey = internals.handleStorageEvent({ key: "some-other-key" });
    check("storage events for other keys are ignored", afterOtherKey === beforeOtherKey && synced === 0);
    internals.handleStorageEvent({ key: internals.SETTINGS_KEY });
    equal("storage event syncs settings from localStorage", internals.getSettings(), settingsWith({ allowNote: false, confirmAllow: false }));
    equal("storage event notifies subscribers once", synced, 1);
    internals.handleStorageEvent({ key: internals.SETTINGS_KEY });
    equal("unchanged storage data does not re-notify", synced, 1);
    unsubscribeSync();

    globalThis.localStorage = {
      getItem: () => null,
      setItem() {
        throw new Error("quota exceeded");
      },
      removeItem() {},
    };
    equal("persistence failure keeps the in-memory value", internals.updateSettings({ allowNote: true, confirmAllow: true }), settingsWith({ allowNote: true, confirmAllow: true }));
    equal("persistence failure still notifies memory readers", internals.getSettings(), settingsWith({ allowNote: true, confirmAllow: true }));
  } finally {
    if (storageInstalled) {
      if (originalLocalStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = originalLocalStorage;
    }
    internals.updateSettings(internals.DEFAULT_SETTINGS);
  }
}

/* -------------------------------------------------- settings section UI */

console.log("settings section");

{
  setSettings(internals.DEFAULT_SETTINGS);
  let zhSettings;
  act(() => {
    zhSettings = TestRenderer.create(React.createElement(internals.SettingsSection, { t: zhText }));
  });
  const zhSettingsText = textOf(zhSettings);
  includes("settings section shows the title", zhSettingsText, "审批说明浮层");
  includes("settings section shows the intro", zhSettingsText, "拒绝带理由始终可用");
  includes("settings section shows the allow-note label", zhSettingsText, "允许时带话");
  includes("settings section shows the allow-note description", zhSettingsText, "作为 steering 用户消息");
  includes("settings section shows the allow-note on-risk", zhSettingsText, "开启时：说明会写入会话日志");
  includes("settings section shows the allow-note off-risk", zhSettingsText, "关闭时：允许不能附带条件");
  includes("settings section shows the confirmation label", zhSettingsText, "允许二次确认");
  includes("settings section shows the confirmation description", zhSettingsText, "点允许后先在面板内二次确认");
  includes("settings section shows the confirmation on-risk", zhSettingsText, "开启时：每次允许多一步操作");
  includes("settings section shows the confirmation off-risk", zhSettingsText, "关闭时：点允许会立即执行工具调用");
  includes("settings section shows the delivered-notice label", zhSettingsText, "允许说明送达提醒");
  includes("settings section shows the delivered-notice risk copy", zhSettingsText, "恢复 0.2.0 行为");
  includes("settings section shows the notice duration label", zhSettingsText, "提示显示时长（秒）");
  includes("settings section shows the approval-log label", zhSettingsText, "审批日志");
  includes("settings section shows the approval-log risk copy", zhSettingsText, "不上传");
  includes("settings section shows the update-check label", zhSettingsText, "检查新版本");
  includes("settings section shows the update-disabled hint", zhSettingsText, "不会联网检查");
  includes("settings section shows the complete-log label", zhSettingsText, "完整审批日志");
  includes("settings section shows the complete-log disabled hint", zhSettingsText, "开启「完整审批日志」后可按会话查看。");
  includes("settings section shows the default note", zhSettingsText, "0.2.0 两项与送达提醒默认开启");
  check("settings section hides the log panel while logging is off", !zhSettingsText.includes("暂无记录") && !zhSettingsText.includes("导出 JSON"));
  const zhInputs = zhSettings.root.findAllByType("input");
  const zhCheckboxes = zhInputs.filter((node) => node.props.type === "checkbox");
  equal("settings section renders six checkboxes", zhCheckboxes.length, 6);
  equal("settings section renders one duration input", zhInputs.length, 7);
  check(
    "0.2.0 switches and delivered notices default to checked",
    zhCheckboxes[0]?.props.checked === true && zhCheckboxes[1]?.props.checked === true && zhCheckboxes[2]?.props.checked === true,
  );
  check(
    "approval log and update check default to unchecked",
    zhCheckboxes[3]?.props.checked === false && zhCheckboxes[4]?.props.checked === false && zhCheckboxes[5]?.props.checked === false,
  );
  equal("allow-note checkbox aria label", zhCheckboxes[0]?.props["aria-label"], "允许时带话 开关");
  equal("confirmation checkbox aria label", zhCheckboxes[1]?.props["aria-label"], "允许二次确认 开关");
  equal("delivered-notice checkbox aria label", zhCheckboxes[2]?.props["aria-label"], "允许说明送达提醒 开关");
  equal("duration input starts at 3 seconds", zhInputs[3]?.props.value, "3");
  equal("duration input is enabled while notices are on", zhInputs[3]?.props.disabled, false);
  equal("approval-log checkbox aria label", zhCheckboxes[3]?.props["aria-label"], "审批日志 开关");
  equal("host-log checkbox aria label", zhCheckboxes[4]?.props["aria-label"], "完整审批日志（只读宿主会话） 开关");
  equal("update-check checkbox aria label", zhCheckboxes[5]?.props["aria-label"], "检查新版本 开关");

  let enSettings;
  act(() => {
    enSettings = TestRenderer.create(React.createElement(internals.SettingsSection, { t: enText }));
  });
  const enSettingsText = textOf(enSettings);
  includes("en settings section shows the title", enSettingsText, "Approval Note Dock");
  includes("en settings section shows the allow-note label", enSettingsText, "Allow with note");
  includes("en settings section shows the confirmation label", enSettingsText, "Allow confirmation");
  includes("en settings section shows risk copy", enSettingsText, "no second line of defense against misclicks");
  includes("en settings section shows the delivered-notice label", enSettingsText, "Delivered-notice feedback");
  includes("en settings section shows the approval-log label", enSettingsText, "Approval log");
  includes("en settings section shows the update-check label", enSettingsText, "Check for updates");
  includes("en settings section shows the default note", enSettingsText, "delivered notices default to on");
  equal("en confirmation checkbox aria label", enSettings.root.findAllByType("input")[1]?.props["aria-label"], "Allow confirmation toggle");

  act(() => {
    zhSettings.update(React.createElement(internals.SettingsSection, { t: zhText }));
  });
  setSettings({ allowNotice: false });
  act(() => {
    zhSettings.update(React.createElement(internals.SettingsSection, { t: zhText }));
  });
  equal("duration input is disabled when notices are off", zhSettings.root.findAllByType("input")[3]?.props.disabled, true);
  setSettings(internals.DEFAULT_SETTINGS);
}

{
  const scriptedStorage = fakeStorage();
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = scriptedStorage;
  try {
    setSettings(internals.DEFAULT_SETTINGS);
    let settingsRenderer;
    act(() => {
      settingsRenderer = TestRenderer.create(React.createElement(internals.SettingsSection, { t: zhText }));
    });
    const inputs = () => settingsRenderer.root.findAllByType("input");

    let boxes = inputs();
    act(() => {
      boxes[0].props.onChange({ target: { checked: false } });
    });
    equal("toggling allow-note updates the store", internals.getSettings().allowNote, false);
    equal("toggling allow-note persists", JSON.parse(scriptedStorage.map.get(internals.SETTINGS_KEY)).allowNote, false);
    check("allow-note checkbox re-renders unchecked", inputs()[0].props.checked === false);

    act(() => {
      inputs()[1].props.onChange({ target: { checked: false } });
    });
    equal("toggling confirmation updates the store", internals.getSettings().confirmAllow, false);
    equal("toggling confirmation persists", JSON.parse(scriptedStorage.map.get(internals.SETTINGS_KEY)).confirmAllow, false);
    check("confirmation checkbox re-renders unchecked", inputs()[1].props.checked === false);

    act(() => {
      inputs()[2].props.onChange({ target: { checked: false } });
    });
    equal("toggling delivered notices updates the store", internals.getSettings().allowNotice, false);
    equal("toggling delivered notices persists", JSON.parse(scriptedStorage.map.get(internals.SETTINGS_KEY)).allowNotice, false);
    check("duration input disables with notices off", inputs()[3].props.disabled === true);

    act(() => {
      inputs()[2].props.onChange({ target: { checked: true } });
    });
    check("duration input re-enables with notices on", inputs()[3].props.disabled === false);

    act(() => {
      inputs()[3].props.onChange({ target: { value: "7" } });
    });
    equal("changing the duration stores milliseconds", internals.getSettings().allowNoticeMs, 7000);
    equal("changing the duration persists", JSON.parse(scriptedStorage.map.get(internals.SETTINGS_KEY)).allowNoticeMs, 7000);
    equal("duration input re-renders the new value", inputs()[3].props.value, "7");

    act(() => {
      inputs()[3].props.onChange({ target: { value: "99" } });
    });
    equal("out-of-range duration is clamped on write", internals.getSettings().allowNoticeMs, 10000);
    act(() => {
      inputs()[3].props.onChange({ target: { value: "" } });
    });
    equal("empty duration input keeps the stored value", internals.getSettings().allowNoticeMs, 10000);

    act(() => {
      inputs()[4].props.onChange({ target: { checked: true } });
    });
    equal("toggling the approval log updates the store", internals.getSettings().approvalLog, true);
    equal("toggling the approval log persists", JSON.parse(scriptedStorage.map.get(internals.SETTINGS_KEY)).approvalLog, true);
    check("enabling the log reveals the viewer", textOf(settingsRenderer).includes("暂无记录"));

    act(() => {
      inputs()[4].props.onChange({ target: { checked: false } });
    });
    check("disabling the log hides the viewer", !textOf(settingsRenderer).includes("暂无记录"));

    act(() => {
      inputs()[0].props.onChange({ target: { checked: true } });
    });
    equal("toggling allow-note back updates the store", internals.getSettings().allowNote, true);
    check("allow-note checkbox re-renders checked", inputs()[0].props.checked === true);
  } finally {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
    setSettings(internals.DEFAULT_SETTINGS);
  }
}

/* ------------------------------------------------------- delivered notices */

console.log("delivered notices");

equal("pushNotice adds to an empty queue", internals.pushNotice([], { id: "1", mode: "steer" }).length, 1);
{
  const queued = ["1", "2", "3"].reduce((list, id) => internals.pushNotice(list, { id, mode: "steer" }), []);
  equal("pushNotice keeps only the newest two", queued.map((item) => item.id), ["2", "3"]);
}
equal("noticeTextKey maps steer", internals.noticeTextKey("steer"), "deliveredSteer");
equal("noticeTextKey maps queue", internals.noticeTextKey("queue"), "deliveredQueue");
equal("NOTICE_MAX is two", internals.NOTICE_MAX, 2);
equal("NOTICE_WARN_ICON is the warning sign", internals.NOTICE_WARN_ICON, "⚠️");

const steerNoticeMarkup = renderToStaticMarkup(React.createElement(React.Fragment, null, internals.deliveredNoticeBlock(zhText, { id: "n1", mode: "steer" })));
includes("steer notice uses the next-step copy", steerNoticeMarkup, "当前步骤结束后插入对话");
includes("steer notice marks its mode", steerNoticeMarkup, 'data-notice-mode="steer"');
const queueNoticeMarkup = renderToStaticMarkup(React.createElement(React.Fragment, null, internals.deliveredNoticeBlock(zhText, { id: "n2", mode: "queue" })));
includes("queue notice shows the warning icon", queueNoticeMarkup, "⚠️");
includes("queue notice names the downgrade", queueNoticeMarkup, "steer 降级");
includes("queue notice marks its mode", queueNoticeMarkup, 'data-notice-mode="queue"');

{
  setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:n-steer", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  await clickAsync(findButton(renderer, "允许并说明"));
  rerenderDock(renderer, { target, remote, statusMap: new Map() });
  let text = textOf(renderer);
  includes("allow with note shows the delivered notice", text, "已送达");
  includes("the delivered notice is the steer variant", text, "当前步骤结束后插入对话");
  check("the delivered notice replaced the approval card", !text.includes("审批待处理"));
  equal("the allow answered once", answerOutcomes(events), ["allowed-once"]);
}

{
  // A queue downgrade renders the warning variant.
  setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:n-queue", "pwsh", events);
  const remote = eventRemote((request, index) => (index === 1 ? { ok: false, error: { code: "session/steer-unavailable" } } : { ok: true }), events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "先 dry-run");
  await clickAsync(findButton(renderer, "允许并说明"));
  rerenderDock(renderer, { target, remote, statusMap: new Map() });
  const text = textOf(renderer);
  includes("the queue fallback still shows a delivered notice", text, "已排队");
  includes("the queue fallback warns with the icon", text, "⚠️");
  includes("the queue fallback names the downgrade", text, "steer 降级");
}

{
  // allowNotice off restores the 0.2.0 behavior: no notice at all.
  setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false, allowNotice: false });
  const events = [];
  const target = makeTarget("approval:n-off", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  await clickAsync(findButton(renderer, "允许并说明"));
  rerenderDock(renderer, { target, remote, statusMap: new Map() });
  check("notices stay off when the switch is off", !textOf(renderer).includes("已送达") && !textOf(renderer).includes("已排队"));
  equal("the allow still answers with notices off", answerOutcomes(events), ["allowed-once"]);
}

{
  // Reject side is untouched: no delivered notice after a reject-with-note.
  setSettings({ ...internals.DEFAULT_SETTINGS });
  const events = [];
  const target = makeTarget("approval:n-reject", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "先别发截图");
  await clickAsync(findButton(renderer, "拒绝并说明"));
  rerenderDock(renderer, { target, remote, statusMap: new Map() });
  check("rejects never queue a delivered notice", !textOf(renderer).includes("已送达") && !textOf(renderer).includes("已排队"));
  equal("the reject still answers", answerOutcomes(events), ["rejected"]);
}

{
  // Delivery failure blocks the answer and never enters the queue.
  setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:n-fail", "pwsh", events);
  const remote = eventRemote({ ok: false, error: { code: "session/denied" } }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  await clickAsync(findButton(renderer, "允许并说明"));
  const text = textOf(renderer);
  includes("failed delivery keeps the panel notice", text, "说明发送失败");
  check("failed delivery never becomes a delivered notice", !text.includes("已送达"));
  equal("failed delivery answers nothing", answerOutcomes(events), []);
}

{
  // Notices outlive a new approval card and a session switch.
  setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:n-keep", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  await clickAsync(findButton(renderer, "允许并说明"));
  const next = makeTarget("approval:n-next", "edit", []);
  rerenderDock(renderer, {
    target: next,
    remote,
    currentSessionId: "session-2",
    statusMap: new Map([["session-2", { pendingInteraction: next.pending }]]),
  });
  const text = textOf(renderer);
  includes("a new approval card is shown after the switch", text, "工具：edit");
  includes("the earlier delivered notice survives the new card", text, "已送达");
  check("the delivered notice is still the steer variant", text.includes("当前步骤结束后插入对话"));
}

{
  // The duration setting drives the auto-close timer.
  setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false, allowNoticeMs: 1000 });
  const events = [];
  const target = makeTarget("approval:n-timer", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  await clickAsync(findButton(renderer, "允许并说明"));
  rerenderDock(renderer, { target, remote, statusMap: new Map() });
  includes("the notice is visible before the timer", textOf(renderer), "已送达");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
  });
  check("the notice auto-closes after the configured duration", !textOf(renderer).includes("已送达"));
  act(() => {
    renderer.unmount();
  });
}

/* ----------------------------------------------------------- approval log */

console.log("approval log");

{
  const scriptedStorage = fakeStorage();
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = scriptedStorage;
  try {
    setSettings(internals.DEFAULT_SETTINGS);
    internals.clearLog();
    internals.recordLogAsked({ id: "k0", sessionId: "s1", toolName: "pwsh" });
    equal("the log switch off records nothing", internals.getLogEntries().length, 0);

    setSettings({ approvalLog: true });
    internals.recordLogAsked({ id: "approval:k1", sessionId: "s1", toolName: "pwsh", reason: "权限升级 → danger-full-access", sessionTitle: "会话甲" });
    const askedEntry = internals.getLogEntries()[0];
    equal("asked entries start unknown", [askedEntry.outcome, askedEntry.via, askedEntry.decidedAt], ["unknown", "unknown", undefined]);
    equal("asked entries keep the approval key", askedEntry.id, "approval:k1");
    equal("asked entries keep tool and title", [askedEntry.toolName, askedEntry.sessionTitle], ["pwsh", "会话甲"]);
    equal("asked entries persist", JSON.parse(scriptedStorage.map.get(internals.LOG_KEY)).entries.length, 1);

    internals.recordLogDecided("approval:k1", { outcome: "allowed-once", via: "panel", note: "只改 docs/", noteMode: "steer" });
    const decidedEntry = internals.getLogEntries()[0];
    equal("decided entries record outcome and via", [decidedEntry.outcome, decidedEntry.via], ["allowed-once", "panel"]);
    check("decided entries get a latency", typeof decidedEntry.latencyMs === "number" && decidedEntry.latencyMs >= 0);
    equal("decided entries keep the delivered note", [decidedEntry.note, decidedEntry.noteMode], ["只改 docs/", "steer"]);

    internals.recordLogDecided("approval:k1", { outcome: "unknown", via: "unknown" });
    equal("a decided entry is never overwritten", internals.getLogEntries()[0].outcome, "allowed-once");

    // Real-machine race: the host may push the status change synchronously
    // inside `await answer()`, so a bogus "unknown" record can land first. A
    // later panel decision must upgrade it instead of being dropped.
    internals.recordLogAsked({ id: "approval:race", sessionId: "s1", toolName: "pwsh" });
    internals.recordLogDecided("approval:race", { outcome: "unknown", via: "unknown" });
    internals.recordLogDecided("approval:race", { outcome: "allowed-once", via: "panel", note: "计时测试", noteMode: "steer" });
    const raceEntry = internals.getLogEntries().find((entry) => entry.id === "approval:race");
    equal("a panel decision upgrades an unknown entry", [raceEntry.outcome, raceEntry.via], ["allowed-once", "panel"]);
    equal("the upgraded entry keeps the note", [raceEntry.note, raceEntry.noteMode], ["计时测试", "steer"]);
    internals.recordLogDecided("approval:race", { outcome: "rejected", via: "panel" });
    equal("an upgraded entry is not overwritten again", internals.getLogEntries().find((entry) => entry.id === "approval:race").outcome, "allowed-once");

    check("lost approvals skip the approval being answered", internals.shouldRecordLostApproval("approval:3", "approval:3") === false);
    check("lost approvals still record other approvals", internals.shouldRecordLostApproval("approval:3", "approval:4") === true);
    check("lost approvals need a key", internals.shouldRecordLostApproval(undefined, undefined) === false);

    internals.recordLogAsked({ id: "approval:k2", sessionId: "s1", toolName: "edit" });
    internals.recordLogDecided("approval:k2", { outcome: "rejected", via: "panel", note: "先别发" });
    equal("rejections are recorded", internals.getLogEntries().find((entry) => entry.id === "approval:k2").outcome, "rejected");

    internals.recordLogSessionTitle("approval:k2", "会话乙");
    equal("session titles can be filled in later", internals.getLogEntries().find((entry) => entry.id === "approval:k2").sessionTitle, "会话乙");

    internals.recordLogAsked({ id: "approval:long", sessionId: "s1", toolName: "pwsh", reason: "x".repeat(700) });
    equal("reasons are capped at 500 characters", internals.getLogEntries().find((entry) => entry.id === "approval:long").reason.length, 500);

    internals.clearLog();
    for (let index = 0; index < 105; index += 1) internals.recordLogAsked({ id: "cap-a-" + index, sessionId: "session-a", toolName: "pwsh" });
    const capped = internals.getLogEntries();
    equal("the per-session cap keeps 100 entries", capped.length, 100);
    equal("the per-session cap drops the oldest", capped[0].id, "cap-a-5");

    internals.clearLog();
    for (const session of ["session-a", "session-b", "session-c"]) {
      for (let index = 0; index < 80; index += 1) internals.recordLogAsked({ id: session + "-" + index, sessionId: session, toolName: "pwsh" });
    }
    equal("the total cap keeps 200 entries", internals.getLogEntries().length, 200);

    const filtered = internals.filterLogEntries([{ outcome: "allowed-once" }, { outcome: "rejected" }, { outcome: "unknown" }], "rejected");
    equal("filterLogEntries selects one outcome", filtered.length, 1);
    equal("filterLogEntries keeps everything for all", internals.filterLogEntries([{ outcome: "allowed-once" }], "all").length, 1);

    const exported = JSON.parse(internals.formatLogExport([{ id: "x" }], 123));
    equal("the export carries the schema", exported.schema, internals.LOG_SCHEMA_VERSION);
    equal("the export keeps the caller timestamp", exported.exportedAt, 123);
    equal("the export includes entries", exported.entries.length, 1);

    equal("formatLogTime renders a local timestamp", internals.formatLogTime(new Date(2026, 0, 2, 3, 4, 5).getTime()), "2026-01-02 03:04");

    scriptedStorage.map.set(internals.LOG_KEY, "{broken");
    equal("corrupted log storage degrades to empty", internals.readStoredLog().length, 0);
    internals.clearLog();
    equal("clearLog empties the store", internals.getLogEntries().length, 0);
    equal("clearLog persists an empty log", JSON.parse(scriptedStorage.map.get(internals.LOG_KEY)).entries.length, 0);
  } finally {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
    setSettings(internals.DEFAULT_SETTINGS);
    internals.clearLog();
  }
}

{
  const scriptedStorage = fakeStorage();
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = scriptedStorage;
  try {
    setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false, approvalLog: true });
    internals.clearLog();
    const events = [];
    const target = makeTarget("approval:log-1", "pwsh", events);
    const remote = eventRemote({ ok: true }, events);
    const renderer = mountDock({ target, remote });
    equal("the overlay records a seen approval", internals.getLogEntries().length, 1);
    equal("the overlay records the tool name", internals.getLogEntries()[0].toolName, "pwsh");
    await clickAsync(findButton(renderer, "允许一次"));
    const entry = internals.getLogEntries()[0];
    equal("the overlay records the plugin outcome", [entry.outcome, entry.via], ["allowed-once", "panel"]);

    internals.clearLog();
    const eventsB = [];
    const targetB = makeTarget("approval:log-2", "edit", eventsB);
    const rendererB = mountDock({ target: targetB, remote: eventRemote({ ok: true }, eventsB) });
    equal("a second approval is logged", internals.getLogEntries().length, 1);
    rerenderDock(rendererB, { target: targetB, remote: eventRemote({ ok: true }, eventsB), statusMap: new Map() });
    const lostEntry = internals.getLogEntries().find((item) => item.id.startsWith("approval:log-2"));
    equal("an approval handled elsewhere records unknown", [lostEntry.outcome, lostEntry.via], ["unknown", "unknown"]);
    check("the unknown entry has a decided time", typeof lostEntry.decidedAt === "number");

    internals.clearLog();
    const eventsC = [];
    const targetC = makeTarget("approval:log-3", "pwsh", eventsC);
    const rendererC = mountDock({ target: targetC, remote: eventRemote({ ok: true }, eventsC) });
    rerenderDock(rendererC, {
      target: targetC,
      remote: eventRemote({ ok: true }, eventsC),
      currentSessionId: "session-2",
      statusMap: new Map([["session-2", { pendingInteraction: makeTarget("approval:log-4", "write", []).pending }]]),
    });
    const switched = internals.getLogEntries().find((item) => item.id.startsWith("approval:log-3"));
    check("switching sessions leaves the entry pending", switched !== undefined && switched.decidedAt === undefined);
  } finally {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
    setSettings(internals.DEFAULT_SETTINGS);
    internals.clearLog();
  }
}

{
  // DSH restarts reset approval keys (`approval:1` again). A remounted panel
  // (new run) must append a fresh log entry instead of merging the previous
  // run's entry — approval keys are only unique within one client run.
  const scriptedStorage = fakeStorage();
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = scriptedStorage;
  try {
    setSettings({ ...internals.DEFAULT_SETTINGS, confirmAllow: false, approvalLog: true });
    internals.clearLog();
    const mountOnce = (key) => {
      const events = [];
      const target = makeTarget(key, "pwsh", events);
      const remote = eventRemote({ ok: true }, events);
      return { renderer: mountDock({ target, remote }), target, remote, events };
    };
    const first = mountOnce("approval:1");
    await clickAsync(findButton(first.renderer, "允许一次"));
    act(() => {
      first.renderer.unmount();
    });
    const second = mountOnce("approval:1");
    await clickAsync(findButton(second.renderer, "允许一次"));
    const entries = internals.getLogEntries();
    equal("a key reset after a restart appends a new entry", entries.length, 2);
    check("the two runs have distinct log ids", entries[0].id !== entries[1].id);
    check(
      "both runs are recorded as panel decisions",
      entries.every((entry) => entry.outcome === "allowed-once" && entry.via === "panel"),
    );
  } finally {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
    setSettings(internals.DEFAULT_SETTINGS);
    internals.clearLog();
  }
}

/* --------------------------------------------------------- update checker */

console.log("update checker");

equal("parseSemver splits the parts", internals.parseSemver("1.2.3"), { major: 1, minor: 2, patch: 3, pre: "" });
check("parseSemver rejects junk", internals.parseSemver("latest") === undefined);
equal("compareSemver equal", internals.compareSemver("0.3.0", "0.3.0"), 0);
equal("compareSemver patch", internals.compareSemver("0.3.1", "0.3.0"), 1);
equal("compareSemver minor", internals.compareSemver("0.4.0", "0.3.9"), 1);
equal("compareSemver major", internals.compareSemver("1.0.0", "0.9.9"), 1);
equal("compareSemver older", internals.compareSemver("0.2.0", "0.3.0"), -1);
equal("prerelease is lower than release", internals.compareSemver("1.0.0-alpha", "1.0.0"), -1);
equal("prerelease order is lexical", internals.compareSemver("1.0.0-alpha", "1.0.0-beta"), -1);
equal("numeric prerelease identifiers compare numerically", internals.compareSemver("1.0.0-alpha.2", "1.0.0-alpha.10"), -1);
equal("numeric prerelease is lower than alpha", internals.compareSemver("1.0.0-1", "1.0.0-alpha"), -1);
check("compareSemver tolerates a leading v", internals.compareSemver("v0.3.0", "0.3.0") === 0);
check("compareSemver returns undefined for junk", internals.compareSemver("x", "1.0.0") === undefined);
check("semverGt is strict", internals.semverGt("0.3.0", "0.3.0") === false && internals.semverGt("0.3.1", "0.3.0") === true);

{
  const stub = (value) => async () => ({ ok: true, json: async () => value });
  const available = await internals.checkForUpdate("0.3.0", { fetchImpl: stub({ version: "0.3.1" }) });
  equal("a newer registry version is reported", available.status, "available");
  equal("the available result carries the command", available.command, internals.UPDATE_COMMAND);
  const latest = await internals.checkForUpdate("0.3.0", { fetchImpl: stub({ version: "0.3.0" }) });
  equal("the same version is up to date", latest.status, "latest");
  const olderRegistry = await internals.checkForUpdate("0.3.0", { fetchImpl: stub({ version: "0.2.0" }) });
  equal("a stale registry version is not offered", olderRegistry.status, "latest");
  const httpError = await internals.checkForUpdate("0.3.0", { fetchImpl: async () => ({ ok: false, status: 503 }) });
  equal("http failures are reported", httpError.status, "failed");
  includes("http failures keep the status", httpError.error, "503");
  const noVersion = await internals.checkForUpdate("0.3.0", { fetchImpl: stub({}) });
  equal("a response without a version fails", noVersion.status, "failed");
  const thrown = await internals.checkForUpdate("0.3.0", {
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  equal("network errors are reported", thrown.status, "failed");
  includes("network errors keep the message", thrown.error, "offline");
}

{
  const originalFetch = globalThis.fetch;
  try {
    delete globalThis.fetch;
    const unavailable = await internals.checkForUpdate("0.3.0", {});
    equal("a missing fetch implementation fails", unavailable.status, "failed");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

{
  const originalFetch = globalThis.fetch;
  const originalLocalStorage = globalThis.localStorage;
  let updateError;
  globalThis.fetch = async (_url, options) => options?.method === "POST"
    ? { ok: false, status: 500, json: async () => updateError }
    : { ok: true, json: async () => ({ version: "9.9.9" }) };
  globalThis.localStorage = fakeStorage();
  try {
    setSettings({ ...internals.DEFAULT_SETTINGS, updateCheck: true });
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(internals.SettingsSection, { t: zhText }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const text = textOf(renderer);
    includes("the update check reports the newer version", text, "有新版本 9.9.9");
    includes("the update check shows the command", text, internals.UPDATE_COMMAND);
    for (const [body, expected] of [
      [{ error: "update-download-timeout" }, "更新失败：update-download-timeout"],
      [{ error: "disk full", rolledBack: true }, "更新失败：disk full（原文件已恢复）"],
      [{ error: "disk full", rolledBack: false }, "更新失败：disk full；未能完整回滚，备份在插件目录旁的 .bak-update-* 里"],
    ]) {
      updateError = body;
      const button = renderer.root.findAllByType("button").find((node) => node.children.includes("立即更新"));
      await act(async () => { button.props.onClick(); });
      const status = renderer.root.findAllByType("div").find((node) =>
        typeof node.children[0] === "string" && node.children[0].startsWith("更新失败："),
      );
      equal("the update panel displays the exact failure message", status?.children[0], expected);
    }
    await act(async () => { renderer.unmount(); });
  } finally {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
    globalThis.fetch = originalFetch;
    setSettings(internals.DEFAULT_SETTINGS);
  }
}

{
  const originalFetch = globalThis.fetch;
  const originalLocalStorage = globalThis.localStorage;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  globalThis.localStorage = fakeStorage();
  try {
    setSettings({ ...internals.DEFAULT_SETTINGS, updateCheck: true });
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(internals.SettingsSection, { t: zhText }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    check("an automatic update failure stays silent", !textOf(renderer).includes("检查失败"));
  } finally {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
    globalThis.fetch = originalFetch;
    setSettings(internals.DEFAULT_SETTINGS);
  }
}

/* ---------------------------------------------------- overlay behaviour matrix */

console.log("behaviour matrix");

{
  // allowNote off: the note can no longer ride along on an allow, but the
  // reject-with-note label and flow are untouched.
  setSettings({ allowNote: false, confirmAllow: true });
  const events = [];
  const target = makeTarget("approval:m-allow-label", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/");
  check("allowNote off shows the plain allow label", hasButton(renderer, "允许一次"));
  check("allowNote off hides allow-with-note", !hasButton(renderer, "允许并说明"));
  check("allowNote off keeps the reject-with-note label", hasButton(renderer, "拒绝并说明"));
}

{
  // allowNote off + confirmation on: confirming answers without delivering a note.
  setSettings({ allowNote: false, confirmAllow: true });
  const events = [];
  const target = makeTarget("approval:m-allow-confirm", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "别动别的文件");
  clickSync(findButton(renderer, "允许一次"));
  const text = textOf(renderer);
  check("confirmation still opens when notes are off", text.includes("确认允许这次执行？"));
  check("confirmation shows the note-disabled hint", text.includes("已在设置中关闭"));
  check("confirmation hides the note preview when notes are off", !text.includes("将附上说明"));
  await clickAsync(findButton(renderer, "确认允许"));
  equal("confirmed allow without note answers allowed-once", answerOutcomes(events), ["allowed-once"]);
  equal("confirmed allow without note sends no prompt", remote.calls.length, 0);
}

{
  // confirmAllow off: one click allows immediately, no confirmation view.
  setSettings({ allowNote: true, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:m-no-confirm", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  check("confirmation off keeps the plain allow label on an empty draft", hasButton(renderer, "允许一次"));
  check("confirmation off keeps the plain reject label on an empty draft", hasButton(renderer, "拒绝"));
  clickSync(findButton(renderer, "允许一次"));
  check("confirmation off skips the confirm view", !textOf(renderer).includes("确认允许这次执行？"));
  check("confirmation off reports progress instead", textOf(renderer).includes("正在把说明送进当前对话"));
  await act(async () => {});
  equal("confirmation off answers allowed-once immediately", answerOutcomes(events), ["allowed-once"]);
  equal("confirmation off sends no prompt for an empty draft", remote.calls.length, 0);
}

{
  // confirmAllow off + allowNote on: still prompt-before-answer, just no confirm view.
  setSettings({ allowNote: true, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:m-no-confirm-note", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "只改 docs/ 下的文件");
  check("confirmation off keeps the allow-with-note label", hasButton(renderer, "允许并说明"));
  await clickAsync(findButton(renderer, "允许并说明"));
  equal("direct allow with note answers allowed-once", answerOutcomes(events), ["allowed-once"]);
  equal("direct allow with note prompts before answering", answerKinds(events), ["prompt", "answer"]);
  equal("direct allow note uses the allow prefix", remote.calls[0].content[0].text, "（审批同意说明）只改 docs/ 下的文件");
  equal("direct allow note is steered", remote.calls[0].mode, "steer");
}

{
  // Both switches off: an allow carries neither a note nor a confirmation.
  setSettings({ allowNote: false, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:m-both-off", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "这句话不会送出去");
  check("both switches off show the plain allow label", hasButton(renderer, "允许一次"));
  await clickAsync(findButton(renderer, "允许一次"));
  equal("both switches off answer allowed-once", answerOutcomes(events), ["allowed-once"]);
  equal("both switches off send no prompt", remote.calls.length, 0);
}

{
  // Reject path is independent of both switches.
  setSettings({ allowNote: false, confirmAllow: false });
  const events = [];
  const target = makeTarget("approval:m-reject", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "先别发截图");
  check("reject-with-note label ignores the switches", hasButton(renderer, "拒绝并说明"));
  await clickAsync(findButton(renderer, "拒绝并说明"));
  equal("reject with note still prompts before answering", answerKinds(events), ["prompt", "answer"]);
  equal("reject note uses the rejection prefix", remote.calls[0].content[0].text, "（审批拒绝理由）先别发截图");
  equal("reject still answers rejected with switches off", answerOutcomes(events), ["rejected"]);
}

{
  // Live settings changes reach the mounted overlay and reset a stale confirm view.
  setSettings({ allowNote: true, confirmAllow: true });
  const events = [];
  const target = makeTarget("approval:m-live", "pwsh", events);
  const remote = eventRemote({ ok: true }, events);
  const renderer = mountDock({ target, remote });
  typeNote(renderer, "即时生效测试");
  check("dock starts with the allow-with-note label", hasButton(renderer, "允许并说明"));
  setSettings({ allowNote: false });
  check("disabling allow-note updates the open dock", hasButton(renderer, "允许一次"));
  setSettings({ allowNote: true });
  check("re-enabling allow-note restores the open dock", hasButton(renderer, "允许并说明"));

  clickSync(findButton(renderer, "允许并说明"));
  check("confirm view is open before the switch changes", textOf(renderer).includes("确认允许这次执行？"));
  setSettings({ confirmAllow: false });
  check("disabling confirmation exits the confirm view", findTextarea(renderer) !== undefined);
  check("disabling confirmation hides the confirm title", !textOf(renderer).includes("确认允许这次执行？"));
  equal("disabling confirmation answers nothing", answerOutcomes(events), []);
  setSettings({ allowNote: true, confirmAllow: true });
}

/* --------------------------------------------------------------- wiring */

console.log("wiring");
{
  const dictionaries = {};
  const registrations = [];
  const disposers = [];
  const injectedNames = [];
  const remote = fakeRemote([{ ok: true }]);
  const ctx = {
    effect(fn) {
      disposers.push(fn());
    },
    locale: {
      register(namespace, dict) {
        dictionaries[namespace] = dict;
        return () => {};
      },
      bind: () => zhText,
    },
    get(name) {
      return name === "remote:session" ? remote.session : undefined;
    },
    slots: {
      inject(name, install) {
        injectedNames.push(name);
        install();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
    remote,
    uiSession: {
      current: {
        getSnapshot: () => ({ key: "session-1" }),
        subscribe: () => () => {},
      },
    },
  };
  bundle.apply(ctx);
  equal("dictionaries registered under the plugin namespace", Object.keys(dictionaries), ["approval-reason-dock"]);
  equal("slots injected by the plugin", injectedNames, ["shell.overlay", "settings.section"]);
  equal("two slot registrations", registrations.length, 2);
  const overlay = registrations.find((entry) => entry.options?.name === "shell.overlay");
  equal("registered overlay slot", overlay?.options?.name, "shell.overlay");
  equal("registered overlay id", overlay?.options?.id, "approval-reason-dock");
  equal("overlay locale namespace", overlay?.options?.locale, "approval-reason-dock");
  equal("overlay component", overlay?.component, internals.ApprovalReasonDock);
  const injected = overlay?.options?.inject?.();
  equal("overlay inject exposes the remote session namespace", injected?.remote?.session, remote.session);
  equal("overlay inject exposes the uiSession service", injected?.uiSession, ctx.uiSession);
  const settingsEntry = registrations.find((entry) => entry.options?.name === "settings.section");
  equal("registered settings section", settingsEntry?.options?.name, "settings.section");
  equal("registered settings section id", settingsEntry?.options?.id, "approval-reason-dock");
  equal("registered settings section order", settingsEntry?.options?.order, 60);
  equal("settings section locale namespace", settingsEntry?.options?.locale, "approval-reason-dock");
  equal("settings section component", settingsEntry?.component, internals.SettingsSection);
  equal("settings nav label is localized", settingsEntry?.options?.label?.(), "审批说明浮层");
  const settingsInjected = settingsEntry?.options?.inject?.();
  equal("settings section inject exposes the session seat", settingsInjected?.uiSession, ctx.uiSession);
  check("settings section inject reserves the workspace seat", settingsInjected !== undefined && "uiWorkspace" in settingsInjected);
}

{
  // DSH 0.4 renamed remote.session to remote:session. Neither spelling may be a
  // static dependency; ctx.get is asked for the modern name first and the old
  // dotted name is the fallback for 0.2/0.3.
  const modernNamespace = { prompt: async () => ({ ok: true, value: { accepted: true } }) };
  const legacyNamespace = { prompt: async () => ({ ok: true, value: { accepted: true } }) };
  const modernCtx = { get(name) { return name === "remote:session" ? modernNamespace : undefined; } };
  equal("modern Cordis resolves remote:session", internals.remoteSessionNamespace(modernCtx), modernNamespace);
  const legacyCtx = { get(name) { return name === "remote.session" ? legacyNamespace : undefined; } };
  equal("legacy Cordis resolves remote.session", internals.remoteSessionNamespace(legacyCtx), legacyNamespace);
  let current = modernNamespace;
  const facade = internals.remoteNamespaceOf({ get(name) { return name === "remote:session" ? current : undefined; } });
  equal("remote facade reads the live namespace", facade.session, modernNamespace);
  current = legacyNamespace;
  equal("remote facade follows a later namespace", facade.session, legacyNamespace);
  equal("missing namespace is undefined", internals.remoteSessionNamespace({ get() { return undefined; } }), undefined);
  equal("context without ctx.get is safe", internals.remoteSessionNamespace({}), undefined);
  const result = await internals.deliverReason(internals.remoteNamespaceOf(modernCtx), "session-1", "（审批同意说明）", "facade", "facade-delivery-test");
  equal("a facade delivers through the resolved namespace", result.mode, "steer");
}

{
  const adapterSource = { getSnapshot: () => ({ key: "adapter" }), subscribe: () => () => {} };
  const legacySource = { getSnapshot: () => ({ key: "legacy" }), subscribe: () => () => {} };
  equal("currentSessionSourceOf prefers uiSession.adapter.current", internals.currentSessionSourceOf({ adapter: { current: adapterSource }, current: legacySource }), adapterSource);
  equal("currentSessionSourceOf falls back to uiSession.current", internals.currentSessionSourceOf({ current: legacySource }), legacySource);
  check("currentSessionSourceOf tolerates missing uiSession", internals.currentSessionSourceOf(undefined) === undefined);
  const throwingAdapter = {
    get adapter() {
      throw new Error("blocked");
    },
    current: legacySource,
  };
  equal("currentSessionSourceOf falls back when adapter read throws", internals.currentSessionSourceOf(throwingAdapter), legacySource);
  equal("currentSessionSourceOf accepts a null adapter", internals.currentSessionSourceOf({ adapter: null, current: legacySource }), legacySource);
}

{
  // The nav label must never throw when the locale seat has no bind().
  const fallbackRegistrations = [];
  const fallbackCtx = {
    effect(fn) {
      fn();
    },
    locale: { register: () => () => {} },
    slots: {
      inject(name, install) {
        install();
      },
      register(options, component) {
        fallbackRegistrations.push({ options, component });
        return () => {};
      },
    },
  };
  bundle.apply(fallbackCtx);
  const settingsEntry = fallbackRegistrations.find((entry) => entry.options?.name === "settings.section");
  equal("settings nav label falls back to the key name", settingsEntry?.options?.label?.(), "settingsNav");

  const throwingRegistrations = [];
  const throwingCtx = {
    effect(fn) {
      fn();
    },
    locale: {
      register: () => () => {},
      bind() {
        throw new Error("no locale seat");
      },
    },
    slots: {
      inject(name, install) {
        install();
      },
      register(options, component) {
        throwingRegistrations.push({ options, component });
        return () => {};
      },
    },
  };
  bundle.apply(throwingCtx);
  const throwingEntry = throwingRegistrations.find((entry) => entry.options?.name === "settings.section");
  equal("settings nav label survives a broken locale seat", throwingEntry?.options?.label?.(), "settingsNav");
}

/* ------------------------------------------------------- host half (0.4.0) */

/* ------------------------------------------------ 0.4.0 complete log UI */

{
	equal("host url keeps the route and query", internals.hostUrl("log", { sessionId: "s1", limit: 5 }), "/dsh-approval-reason-dock/log?sessionId=s1&limit=5");
	equal("host url omits undefined params", internals.hostUrl("sessions", { limit: undefined }), "/dsh-approval-reason-dock/sessions");

	const sample = {
		approvalId: "ap-1",
		toolName: "pwsh",
		turn: 2,
		outcome: "rejected",
		outcomeLabel: "拒绝",
		title: "拒绝执行：执行命令：Remove-Item D:\\tmp\\a.txt",
		cause: { kind: "sandbox-escalation", label: "权限升级 → danger-full-access", detail: "需要写工作区外的备份目录" },
		operation: { tool: "pwsh", summary: "执行命令：Remove-Item D:\\tmp\\a.txt", command: "Remove-Item D:\\tmp\\a.txt" },
		result: { status: "未执行", preview: "", length: 0, long: false },
		note: undefined,
		latencyMs: 1234,
	};

	check("entry search matches the reason detail", internals.hostEntryMatches(sample, "备份"));
	check("entry search matches the command", internals.hostEntryMatches(sample, "REMOVE-ITEM"));
	check("entry search matches the readable title", internals.hostEntryMatches(sample, "拒绝执行"));
	check("entry search stays case-insensitive", internals.hostEntryMatches(sample, "danger-full-access"));
	check("entry search rejects a miss", internals.hostEntryMatches(sample, "完全不存在") === false);
	check("entry search treats an empty query as a match", internals.hostEntryMatches(sample, "") && internals.hostEntryMatches(sample, "   "));

	check("filter keeps a rejected entry", internals.hostEntryPassesFilter(sample, "rejected"));
	check("filter drops a rejected entry from allowed", internals.hostEntryPassesFilter(sample, "allowed") === false);
	check("filter keeps entries without notes out of the note filter", internals.hostEntryPassesFilter(sample, "note") === false);
	check("all filter keeps everything", internals.hostEntryPassesFilter(sample, "all"));

	const turnSample = { turn: 1, userMessages: [{ text: "帮我跑一下命令" }], finalReply: { text: "跑完了" }, approvals: [sample] };
	check("turn search matches a user message", internals.hostTurnMatches(turnSample, "帮我跑"));
	check("turn search matches the final reply", internals.hostTurnMatches(turnSample, "跑完了"));
	check("turn search matches a nested approval", internals.hostTurnMatches(turnSample, "拒绝执行"));
	check("turn search rejects a miss", internals.hostTurnMatches(turnSample, "不存在") === false);

	equal("snippet prefers the note", internals.pickSearchSnippet({ ...sample, note: "顺便看看大小" }), "顺便看看大小");
	equal("snippet falls back to the cause detail", internals.pickSearchSnippet(sample), "需要写工作区外的备份目录");
	equal(
		"snippet falls back to the command",
		internals.pickSearchSnippet({ ...sample, cause: { kind: "other", label: "审批原因", detail: "短" } }),
		"Remove-Item D:\\tmp\\a.txt",
	);
	equal(
		"snippet falls back to the summary",
		internals.pickSearchSnippet({ title: "t", cause: { detail: "" }, operation: { summary: "执行命令：dir" } }),
		"执行命令：dir",
	);

	equal("latency renders milliseconds", internals.formatLatency(850), "850 ms");
	equal("latency renders seconds with one decimal", internals.formatLatency(1234), "1.2 s");
	equal("latency renders long runs in whole seconds", internals.formatLatency(90000), "90 s");
	equal("latency ignores unknowns", internals.formatLatency(undefined), "");

	const exported = JSON.parse(internals.formatHostLogExport({ session: { id: "s1" }, totals: { approvals: 1 }, entries: [sample], turns: [turnSample] }, 1700000000000));
	equal("json export is schema 1", exported.schema, 1);
	equal("json export marks the host source", exported.source, "host");
	equal("json export keeps entries", exported.entries.length, 1);
	equal("json export keeps turns", exported.turns.length, 1);
	equal("json export stamps a time", exported.exportedAt, new Date(1700000000000).toISOString());

	const html = internals.buildHtmlExport({
		session: { id: "s1", title: "<b>话题</b>", cwd: "D:\\日常" },
		totals: { approvals: 1, turns: 1, tools: 2 },
		entries: [sample],
		turns: [turnSample],
		labels: { title: "审批日志", all: "全部", rejected: "拒绝", search: "搜索", turn: "第 {turn} 轮", approvals: "审批清单" },
	});
	check("html export embeds the data", html.includes("ap-1") && html.includes("DATA = "));
	check("html export ships a script", html.includes("<script>") && html.includes("function applyFilter"));
	check("html export needs no network", html.includes("http://") === false && html.includes("https://") === false);
	check("html export escapes the session title", html.includes("&lt;b&gt;话题&lt;/b&gt;"));
	check("html export anchors approvals", html.includes("'ap-'+e.approvalId"));

	equal("complete log defaults to off", internals.getSettings().hostLog, false);
	equal("complete log setting round-trips", internals.updateSettings({ hostLog: true }).hostLog, true);
	internals.updateSettings({ hostLog: false });
	equal("complete log setting resets", internals.getSettings().hostLog, false);

	const panelLog = {
		schema: 1,
		source: "host",
		fidelity: "full",
		session: { id: "s1", title: "会话标题", cwd: "D:\\日常" },
		totals: { approvals: 1, turns: 1, tools: 2, allowed: 0, rejected: 1, cancelled: 0, unknown: 0, notes: 0 },
		decode: { frames: 2, badFrames: 0, parseErrors: 0, ms: 12 },
		entries: [sample],
	};
	const panelTree = {
		schema: 1,
		source: "host",
		fidelity: "full",
		session: { id: "s1", title: "会话标题", cwd: "D:\\日常" },
		totals: panelLog.totals,
		turns: [
			{
				turn: 1,
				durationMs: 2000,
				endReason: "completed",
				userMessages: [{ time: 1, text: "帮我跑一下命令" }],
				finalReply: { time: 2, text: "跑完了" },
				process: { tools: 1, thinking: 0, system: 0 },
				approvals: [{ ...sample, reasonPreview: "原因" }],
			},
		],
		autoTurns: [],
	};
	let panel;
	act(() => {
		panel = TestRenderer.create(
			React.createElement(internals.HostLogPanel, {
				t: zhText,
				initialData: { sessions: [{ id: "s1", approvals: 3 }], sessionId: "s1", log: panelLog, tree: panelTree },
			}),
		);
	});
	const panelText = textOf(panel);
	includes("complete-log panel shows the session title", panelText, "会话标题");

	includes("complete-log panel renders the turn", panelText, "第 1 轮");
	includes("complete-log panel renders the user message", panelText, "帮我跑一下命令");
	includes("complete-log panel renders the final reply", panelText, "跑完了");
	includes("complete-log panel renders the approval card", panelText, "拒绝执行");
	includes("complete-log panel renders the totals", panelText, "共 1 条审批 · 1 轮 · 工具 2 次");
	const panelOptions = panel.root.findAllByType("option");
	check("complete-log session picker uses the known session title", panelOptions.length === 1 && String(panelOptions[0].props.children).includes("会话标题"));
	check("complete-log session picker shows the approval count", panelOptions.length === 1 && String(panelOptions[0].props.children).includes("3 条审批"));
	equal("complete-log tab id is stable", internals.LOG_TAB_ID, "dsh-approval-reason-dock:approval-log");
	equal("complete-log tab kind is stable", internals.LOG_TAB_KIND, "approval-log");
	let sidebarOpened = 0;
	internals.setLogTabOpener(() => { sidebarOpened += 1; });
	internals.setSidebarLogAvailable(true);
	equal("approval log prefers the right sidebar", internals.openApprovalLog(), "sidebar");
	equal("approval log calls the sidebar opener once", sidebarOpened, 1);
	internals.setLogTabOpener(undefined);
	internals.setSidebarLogAvailable(false);
	equal("approval log falls back to the window", internals.openApprovalLog(), "window");
	check("fallback opens the built-in window", internals.getLogWindowState().open === true);
	internals.setLogWindowState({ open: false });
	check("complete-log user bubbles align to the right", internals.hostStyles.userRow.justifyContent === "flex-end");
	check("complete-log surfaces follow DSH theme tokens", internals.hostStyles.window.background.includes("--dsw-alias-bg-layer-1") && internals.hostStyles.card.background.includes("--dsw-alias-bg-layer-1"));
	check("complete-log backdrop blocks the page behind it", internals.hostStyles.backdrop.position === "fixed" && internals.hostStyles.backdrop.zIndex > 10);

	act(() => internals.setLogWindowState({ open: true, sessionId: "s1" }));
	let logWindow;
	act(() => {
		logWindow = TestRenderer.create(React.createElement(internals.HostLogWindow, { t: zhText }));
	});
	const windowText = textOf(logWindow);
	includes("complete-log window shows its own title", windowText, "审批日志");
	includes("complete-log window marks the full source", windowText, "完整 · 宿主");
	includes("complete-log window has a close control", windowText, "关闭");
	act(() => logWindow.unmount());
	act(() => internals.setLogWindowState({ open: false }));
	check("complete-log window state closes", internals.getLogWindowState().open === false);

	const panelSearch = panel.root.findAllByType("input").find((node) => node.props.type === "search");
	check("complete-log panel owns a search box", panelSearch !== undefined);
	act(() => {
		panelSearch.props.onChange({ target: { value: "绝对不存在的词" } });
	});
	includes("complete-log search hides non-matching turns", textOf(panel), "这个会话还没有审批记录。");
	act(() => {
		panelSearch.props.onChange({ target: { value: "备份" } });
	});
	includes("complete-log search keeps the matching turn", textOf(panel), "帮我跑一下命令");

	act(() => {
		panel.update(
			React.createElement(internals.HostLogPanel, {
				t: zhText,
				initialView: "list",
				initialData: { sessions: [{ id: "s1", approvals: 3 }], sessionId: "s1", log: panelLog, tree: panelTree },
			}),
		);
	});
	includes("complete-log list view renders the entry", textOf(panel), "拒绝执行");
	act(() => panel.unmount());
}

{
  for (const structure of ["aria", "details", "unmarked"]) {
    const clicks = [];
    const control = (kind) => ({ textContent: kind, closest: () => null, click: () => clicks.push(kind) });
    const root = {
      querySelectorAll: (selector) => {
        if (selector === '[aria-expanded="false"]') return structure === "aria" ? [control("aria")] : [];
        if (selector === "details:not([open]) > summary:first-of-type") return structure === "details" ? [control("details")] : [];
        return [control("unmarked")];
      },
    };
    internals.openDisclosures(root, 1);
    equal("approval location only clicks known disclosures: " + structure, clicks, structure === "unmarked" ? [] : [structure]);
  }
}

await runHostChecks({ check, equal });

console.log("");
console.log(`${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exitCode = 1;
