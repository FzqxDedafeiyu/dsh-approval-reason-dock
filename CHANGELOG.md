# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.11] - 2026-12-29

### Changed

- **Verified on DSH 0.4.0-rc.2.** The running runtime reports `0.4.0-rc.2`
  through `Runtime.getVersion`, and its `app.asar` package manifest agrees. The
  only upgrade entry for `v0.4.0-rc.2` is the POSIX `0644` new-text-file
  permission change; the release notes also list the completed/stopped-turn
  fork-button fix. Neither reaches this plugin's surfaces. Source checks
  confirmed the `PendingApproval` contract (`kind`, `key`, `toolName`, `callId`,
  `reason`, `displayReason`, `result`, `answerable`, `answer(outcome)`),
  `SessionPromptRequest` / `SessionPromptValue`, `useSessionStatus`,
  `shell.overlay`, `settings.section`, `sidebar.right.pane.tab`,
  `sidebarRightTabs.register` / `openTabIn`, `uiWorkspace.openSession`,
  `locale.register` / `bind`, `remote:session` through `ctx.get`,
  WebServer's default `required` admission (still no
  `connection.requestRejection`), the `session.v4.jsonl.zstd` generation and
  the log/turn DOM anchors are unchanged. The plugin's own decoder read the
  five newest live 0.4.0-rc.2 session logs with 0 bad frames and 0 parse
  errors; the largest held 164 approvals across 78 turns.
- **Current-session binding prefers the public adapter.** The overlay, host log
  panel and sidebar opener now read `uiSession.adapter.current` first and fall
  back to the legacy `uiSession.current` needed on older DSH lines.
  `exports.inject` and the service keys it declares are unchanged.
- `package-lock.json` now carries the same `engines.dsh`
  (`>=0.2.2-rc.1 <0.5.0`) and `0.4.11` version as `package.json`.
  Harness 684 → **690 checks** (110 host-side).
- **Real-machine check after a full restart on DSH 0.4.0-rc.2.** The new DSH
  processes started after the installed files were written and loaded plugin
  `0.4.11`. A harmless `pwsh` probe that would only create a marker file in
  a temporary directory was rejected with the note
  `探针拒绝，拒绝快捷键同步测试，收到说明快捷键正常`. The marker was not
  created. The session log recorded `approval/asked` at seq 675, the
  `agent/inbox/spliced` steering note at seq 676, `approval/decided = rejected`
  at seq 677, and the rejected `tool/result` at seq 678; the visible
  `user/message` projection followed at seq 682.

## [0.4.10] - 2026-12-28

### Changed

- **Verified on DSH 0.4.0-rc.1** against its upgrade guides (`v0.3.0-rc.1` →
  `v0.4.0-alpha.3`). The approval contract (`PendingApproval.answer`,
  `pendingInteraction`, `useSessionStatus`), the three slots,
  `sidebarRightTabs.register` / `openTabIn`, `uiWorkspace.openSession`,
  `remote.session.prompt` and every DOM anchor the log view and turn jump rely
  on (`data-conversation-scroll`, `data-composer-seat`, `data-chat-turn`,
  `data-chat-call-id`, the turn rail's `button[data-index]` with its 10 px
  pitch) are unchanged. The host half still decodes `session.v4.jsonl.zstd`;
  against the live 0.4.0-rc.1 session log all 152 approvals and 73 turns
  resolved. WebServer still admits a route before its handler runs and has no
  `connection.requestRejection`, so the 0.4.9 host fix stays correct.
  Real-machine check after a full restart on 0.4.0-rc.1: a rejection with a note
  delivered the reason before `approval/decided = rejected` and the probe command
  did not run; two sessions holding approvals concurrently each got their own
  note with no cross-session leak.
- `engines.dsh` widened from `>=0.2.2-rc.1 <0.4.0` to **`>=0.2.2-rc.1 <0.5.0`**.
  DSH evaluates with `includePrerelease: true`, so 0.4.0-rc.1 was already
  accepted; the new bound keeps the plugin accepted on the 0.4.0 final line.
- **`remote.session` migration.** `exports.inject` no longer lists the dotted
  associated-service key that DSH 0.4 renamed to `remote:session`. The overlay
  gets a facade that reads the session remote namespace through `ctx.get` —
  `remote:session` first, then `remote.session` for the 0.2/0.3 Cordis that only
  knows the dotted name. No static dependency on either spelling and no change
  to note delivery. Harness 676 → **684 checks** (110 host-side).

## [0.4.9] - 2026-12-12

### Fixed

- **The host routes no longer refuse their own requests on DSH 0.3.0.** DSH
  `0.2.2-rc.2` moved route admission into the web server (`register()` defaults
  `auth` to `required`, and the handler runs only after admission) and removed
  `connection.requestRejection`. The plugin treated a missing
  `requestRejection` as a refusal, so every authenticated request answered 403 —
  the right-sidebar approval log showed `读取失败：unauthorized`. A missing
  `requestRejection` now means "the web server already admitted this request"
  and the request is served; releases that still have the method keep the explicit
  check.
- Regression tests: a connection without `requestRejection` still serves
  `/sessions` and `/log`. Harness 674 → **676 checks**.

## [0.4.8] - 2026-12-12

### Changed

- **Verified on DSH 0.3.0, and the requirement widened to match.** A compatibility
  pass against DSH `0.3.0-rc.1` (upgrade guides `v0.2.3-alpha.1` → `v0.3.0-alpha.1`)
  found no changed surface this plugin touches: the `shell.overlay`,
  `settings.section` and `sidebar.right.pane.tab` slots, the `sidebarRight`,
  `sidebarRightTabs`, `uiSession`, `uiWorkspace`, `remote` and `remote.session`
  services, the `SessionPromptRequest` shape (`requestId`/`sessionId`/`mode`/
  `content`/`clientTimeZone`), `pendingInteraction` and `answer(outcome)` are all
  unchanged, and the transcript scrollport still carries `data-conversation-scroll`.
  `engines.dsh` is now `>=0.2.2-rc.1 <0.4.0` (was `<0.3.0`), so DSH 0.3.x no longer
  refuses the plugin.
- Real machine: on DSH 0.3.0-rc.1 the host row reports `fiberPhase: active`, the
  authenticated routes answer 401 without a cookie, and an approval answered with a
  note delivered exactly once.
- Harness stays at **674 checks** (the requirement assertion checks shape, not range).

## [0.4.7] - 2026-12-05

### Fixed

- Skip session paths redirected through Windows junctions even when filesystem metadata reports them as directories.
- Add coverage for redirected session directories and workspaces. Harness 671 → **674 checks** (108 host-side).

## [0.4.6] - 2026-12-05

### Fixed

- Bound session-log reads and decompression, skip linked session paths, and handle a fresh installation without logs.
- Limit update download and extraction sizes, verify the npm tarball's integrity and identity, and require same-origin JSON requests.
- Limit approval-location clicks to recognized disclosure controls.
- Request the GitHub Actions OIDC permission required for npm provenance, and scope the npm token to the publish step.
- Harness 652 → **671 checks** (105 host-side).

## [0.4.5] - 2026-12-03

### Fixed

- Self-update uses a single 30-second deadline for registry metadata and the tarball, including both response bodies. The next queued update can proceed after a timeout.
- Rollback restores the backup even if scanning for newly added paths encounters an unreadable directory. It verifies the full path sets and compares the original manifest, server and client modules, and Cordis patch against the backup.
- Update errors before writing display the error without a rollback or backup message.
- Harness 648 → **652 checks**, including rollback faults, the three update failure messages, and queue recovery after timeouts in both response bodies.

## [0.4.4] - 2026-12-03

### Fixed

- **A failed update now restores the exact previous file tree.** The old rollback
  copied the backup back but left files that the new version had added (and their
  directories) in place. The update now snapshots the tree, removes anything the
  update created on failure, restores the backup, and verifies the result; the
  response reports `rolledBack` so the UI only says "previous files restored" when
  that is actually true (otherwise it points at the backup directory).
- **Concurrent updates are serialized.** Two overlapping `POST /update` requests
  could let a slower, older download overwrite a newer install. Requests now run
  through one queue, and the installed version is re-read after the download and
  immediately before writing, so a stale request is refused.
- Harness 628 → **635 checks** (rollback removes added files, exact tree compare,
  rollback flag, two concurrent installs).

## [0.4.3] - 2026-12-03

### Added

- **Background update check and one-click self-update.** While *Check for updates*
  is on, the client asks the registry once at load and then every six hours; a new
  version shows as a small overlay notice and as an **Update now** button next to
  the manual check. Clicking it POSTs `/dsh-approval-reason-dock/update`, and the
  host half downloads that exact published version from npm, verifies the tarball
  manifest and required files, copies the current plugin files to a
  `.bak-update-<timestamp>` directory first, then overwrites them. Anything that
  fails during the copy restores the backup, so a partial update rolls back. The
  response asks for a full DSH restart.

### Changed

- The host half is no longer purely read-only: it now also serves that single
  authenticated `POST /update` route (GET routes stay read-only). The route only
  installs the registry's *latest* version and refuses anything that is not newer
  than the installed one, so it cannot downgrade or fetch arbitrary URLs.
- Harness 619 → **628 checks** (tarball reader, version comparison, real
  overwrite and rollback against a temp plugin copy).

## [0.4.2] - 2026-12-03

### Fixed

- **The delivery cache keys on the approval instance, not just its key string.**
  Approval keys restart at 1 and can repeat inside one client load (and a pending
  approval without a key falls back to the session id), so two different approvals
  with the same key, outcome and note could share one cache entry and the second
  note was silently swallowed. The key now includes a per-instance id taken from
  the host's pending object (WeakMap), so repeats of one approval stay a no-op
  while different approvals each deliver. Regression tests cover instance keys,
  missing-key approvals and two same-text deliveries (harness 614 → **619**).

## [0.4.1] - 2026-12-03

### Fixed

- **An approval note can no longer be injected twice.** Delivery is now
  idempotent per approval and note: the request id is derived from the client
  mount, session, approval key, outcome and note text (so the host's own
  request-id dedup applies), a delivered note is cached in memory, and an
  approval object that was already answered is ignored. A note is also only
  re-sent through the queue when the host *explicitly* rejects steering — a bare
  acceptance value used to be misread as a failure and produced a second queued
  copy. Regression tests cover repeated delivery, bare acceptance and a repeated
  decision (harness 605 → **614 checks**).

## [0.4.0] - 2026-11-26

### Added

- **Complete approval log in the right sidebar.** *Complete approval log* (default off)
  adds a read-only host half and an "Approval log" tab docked in the right sidebar:
  a session tree (turn → user message → approval node → final reply), a searchable
  and filterable approval list, expanded details (raw reason, command, full result),
  "switch to session" (bounded, best effort), "copy search snippet", and single-file HTML /
  JSON export. The session picker lists only sessions that contain approvals.
  The session tree also shows mid-turn assistant text between tool cards, and each
  row of the local *Approval log* in Settings opens a small details dialog (time,
  tool, outcome, source, latency, session, reason and the note) with a copy button,
  plus the surrounding turn (one turn either side) when the complete log is enabled.
- **Theme-aware HTML export.** The exported single file follows the system light/dark
  preference and carries a ◐ toggle that remembers the reader's choice.
- **Read-only host routes.** `index.js` registers five same-origin GET routes
  (`/sessions`, `/log`, `/tree`, `/detail`, `/stat`) that decode this machine's
  `session.v4.jsonl.zstd` on demand. Nothing is written, watched, or scanned in the
  background, and every request reuses DSH's browser authentication (no cookie → 401).

### Changed

- **Note box keyboard rules.** Enter inserts a newline; Ctrl+Enter rejects and Ctrl+Y
  allows (both labelled on the buttons). The allow confirmation confirms with Enter
  and cancels with Esc, held keys are ignored, and cancelling returns focus to the
  note box with the caret at the end.
- The README positioning changed from "client-only, no host code" to "read-only host
  half that is only used by the opt-in complete log".

### Fixed

- Enter while an IME is composing no longer rejects the approval.
- An answer that lands after a session switch no longer clears the other session's
  draft or reverts its buttons.
- Harness: 460 → **605 checks** (58 host-side; Node 20 without zstd skips that group).

## [0.3.0] - 2026-11-17

### Added

- **Delivered notices (allow side).** After an allow-with-note is actually
  delivered and the approval is answered, the overlay shows a short notice:
  `Delivered; it is inserted after the current step and is visible to the model next step.`
  When steering was unavailable and the note was queued, the notice is
  warn-tinted with a `⚠️` prefix:
  `Queued (steer downgraded); visible to the model next round.` Up to two
  notices stack (the newest at the bottom, older ones dropped); they live in
  memory only (lost on reload), a new approval card or a session switch does
  not clear them, and every new delivery restarts the auto-close timer.
  Controlled by *Delivered-notice feedback* (default on) and *Notice duration
  (seconds)* (default 3 s, whole seconds 1–10, out-of-range values clamped).
- **Approval log (basic, local only).** *Approval log* (default off) records
  the approvals this plugin can see — time, session, tool, the offered
  reason/note text and the outcome — into this browser's `localStorage`
  (`dsh-approval-reason-dock:log:v1`, schema v1; at most 200 records total and
  100 per session, oldest dropped; text fields capped at 500 characters). The
  settings section lists the newest first, filters by Allowed / Rejected /
  Unknown, exports the log as JSON and clears it locally. Decisions taken in
  the built-in card are recorded as *Unknown outcome / Built-in card or
  external* because the plugin never sees that `answer()`; no tool parameter
  contents are stored and nothing is uploaded.
- **Update check.** *Check for updates* (default off): opening the settings
  section queries the npm registry for this package's latest version (package
  name only) and compares it with the bundled version; if a newer version
  exists it shows `dsh plugin --profile web add dsh-approval-reason-dock@latest`.
  Automatic checks reuse a result for one hour and fail silently; **Check
  now** always rechecks and shows a manual failure. It never installs, writes
  files or restarts DSH.
- The settings section now has six controls: the two 0.2.0 switches, delivered
  notices + duration, the approval log and the update check. Existing 0.2.0
  storage keeps the user's choices; missing fields fall back to defaults.
- The test harness grew from 309 to **460 checks**, covering the notice queue,
  the log store/filters/export, the update checker and semver comparison.

### Changed

- Copy fix: the steer success notice now reads
  `Delivered; it is inserted after the current step and is visible to the model next step.`
  and the input hint no longer claims the note enters the current turn
  immediately (`Add a note (optional); it is delivered to the running turn before the approval is answered.`).
  The queue notice reads
  `⚠️ Queued (steer downgraded); visible to the model next round.`
- A successful allow-with-note no longer always closes the overlay
  immediately: with delivered notices on (default), the card is cleared and its
  notice stays until the duration ends; with notices off, the overlay closes
  immediately (0.2.0 behavior). The reject path is unchanged.
- Internal: new `__internals` exports for notices, the log and the update
  checker; the settings store now persists six fields under the same
  localStorage key. `engines.dsh`, `exports.inject`, `dsh.client.inject` and
  the empty host half (`index.js`) are unchanged — still client-only.

### Notes

- Delivered notices are **allow-side only**. The reject path (delivery,
  answer, failure blocking) is unchanged.
- The approval log is **off by default** and **local only**: it is written to
  this browser's localStorage and never uploaded; exports are the user's to
  keep and may contain paths or command details from note text.
- The update check is **off by default** and **never installs anything**; it
  only reads registry metadata and prints a command.

## [0.2.0] - 2026-11-12

### Added

- **Allow with a note.** The panel now also attaches a note to `allow once`:
  `(approval allow note) <text>` is delivered into the running turn as a
  steering user message (falling back to a queued message when the turn no
  longer accepts steering), and only then is the approval answered as
  `allowed-once`. With an empty input the allow stays native (no message).
- **Allow confirmation.** Clicking either allow button no longer runs the tool
  call immediately. A confirmation view explains that allowing executes the
  call right away, that the plugin only delivers the note and does not change
  the authorization scope, and that partial or conditional approval should use
  “Reject with note”; it previews the note and requires **Confirm allow**.
  `Cancel` / `Esc` return to the input view with the draft kept and the
  approval unanswered; `Enter` does not confirm; repeated clicks submit only
  once.
- Both decisions are now **blocked on note delivery failure**: the approval is
  not answered, the panel stays open with a retryable error, and the draft is
  kept — so a note can no longer be lost while the action already ran.
- **Settings section.** The plugin registers a `settings.section` entry in DSH
  settings with two switches — *Allow with note* and *Allow confirmation* —
  both defaulting to on and stored in the browser (`localStorage`), with
  explicit on/off risk copy for each switch. Settings are exposed through a
  small subscribable store, so the panel reacts on the next render.

### Changed

- **Allow behavior follows the settings switches**: with *Allow with note* off
  the allow button stays native (`allowPlain`) and a typed draft is not sent
  (the confirmation view shows a disabled hint instead); with *Allow
  confirmation* off clicking allow skips the confirmation view and answers
  immediately. The reject path and empty-input behavior are unchanged, and
  reject with a note is never affected by the switches.
- The buttons follow the draft: an empty input offers native `Allow once` /
  `Reject`; a non-empty draft switches to `Allow with note` / `Reject with
  note`. The old rejection-only keys (`send` / `plain`) were replaced by
  `rejectWithNote` / `rejectPlain`.
- The panel hint is now generic — “Add a note (optional; it enters the running
  turn immediately)” — instead of rejection-only wording.
- Internal: `rejectApproval(target, remote, prefix, reason)` was generalized
  into `answerApproval(target, remote, prefix, reason, outcome)` (note prompt
  strictly before `answer()`), with `allowApproval(...)` as the
  `allowed-once` wrapper; both are exposed through `exports.__internals`. The
  note length cap stays 500 characters.
- Documentation: documented the plugin's core positioning — **non-invasive by
  design**. README (EN/ZH) has a dedicated section, the GitHub About text and
  the `locale/*.json` display metadata were updated: client-only bundle (no
  host half, routes or `tools/*` hooks), the built-in approval card, approval
  protocol, audit events and sandbox policy stay untouched, fail-soft when the
  panel cannot render, and subagent approvals are left entirely to DSH
  (auto-rejected there). This entry was carried over from the former
  `Unreleased` section.
- README (EN/ZH) behavior sections, `docs/MAINTENANCE.md`,
  `docs/ALLOW-WITH-NOTE.md` status and both preview images were updated for the
  new two-decision flow.
- `engines.dsh` and the client inject set are unchanged; no host half, routes
  or `tools/*` hooks were added.

## [0.1.2] - 2026-11-10

### Changed

- Documentation / market-sync release, no runtime code changes: the tagged
  release now carries the dsh-plugin.org listing badge, the explicit
  `dsh-approval-reason-dock@0.1.0` fallback install for DSH 0.2.1, the split
  English/Chinese preview images and `screenshots.json`, so the tag matches
  `main` again after the 0.1.1 publish.
- Repo hygiene: the local probe build and the rollback script moved out of the
  release branch; `.gitattributes` marks such local-only tooling `export-ignore`
  for local archives. (GitHub source archives ignore that attribute; keeping the
  files off the release branch is the actual fix.)
- `engines.dsh` is unchanged (`>=0.2.2-rc.1 <0.3.0`); DSH 0.2.1 users stay on
  plugin `0.1.0`.

## [0.1.1] - 2026-11-09

### Fixed

- The panel now follows the session shown in the main view: it subscribes to
  `uiSession.current` and only offers that session's approval. Switching
  sessions hides the panel instead of showing another session's approval;
  approvals in other sessions stay quiet until you switch to them.
- Reason drafts are kept per approval: with several sessions or approvals
  pending at once, switching between them no longer wipes the text of the
  other one.
- The panel moved to the top-right corner and got slightly narrower so it no
  longer covers the built-in approval card or the header buttons in a narrow
  window.
- The panel header now shows the session title, so the owner of a pending
  approval is identifiable even if the visible-session filter fails.
- The panel can be collapsed to a semi-transparent “Pending review” pill; it
  starts expanded for every new approval.
- Rejection closes the panel immediately on success. A failed reason delivery
  still keeps a dismissible error notice.
- Client activation, two independent failures fixed:
  - `dsh.client.inject` now lists only real client packages (no host API
    packages). The old list mixed transport/API layers into the client
    activation graph; on DSH 0.2.2 that left UI entries waiting and the loader
    treated it as fatal (`N entries did not activate`, boot dialog). This was
    the 2026-11-09 web-boot crash.
  - `exports.inject` now declares the dotted client services the bundle reads
    (`remote.session`, `uiSession`). A missing declaration throws inside the
    slot inject callback (`cannot get property ... without inject`), the slot
    entry dies, and the panel silently never renders. This was the separate
    "plugin installed but nothing appears" failure found with the probe build.
- Kept `dsh.client.immediately: true`: verified on DSH 0.2.2, and the
  prerequisites are now explicit in `dsh.client.inject` while `apply()` guards
  for a missing slots service, so activation order cannot strand the UI.
- Only the visible session's status/title are subscribed, so updates in other
  sessions no longer re-render the frame-wide panel.
- Compatibility is now explicit: `engines.dsh` is `>=0.2.2-rc.1 <0.3.0` for
  0.1.1 (verified there); DSH `0.2.1-rc.2` users should stay on `0.1.0`, which
  was verified on that line.

## [0.1.0] - 2026-11-08

### Added

- A `shell.overlay` panel that appears while the active session has a pending
  approval, letting the user type an optional rejection reason.
- `Reject with reason` sends `（审批拒绝理由）<text>` as a steering user message
  into the running turn (falling back to a queued message when the turn no
  longer accepts steering), then answers the approval as `rejected`.
- Localized copy for English and Chinese, following the host locale.
- Display metadata (`locale/*.json`) and an original `icon.svg` for the DSH
  plugin inventory.

### Compatibility

- Built and tested against DSH `0.2.1-rc.2` (`engines.dsh: >=0.2.1-rc.2 <0.3.0`).
- The panel relies on the `shell.overlay` slot, `uiSession.sessionStatus`
  interactions, and `remote.session.prompt`; a DSH upgrade may require an
  update to this plugin.
