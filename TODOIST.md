# Todoist integration and task-selection specification

Companion to `PLAN.md` and `AGENTS.md` for Ben's "Todo1st" task coach. This document records the actual custom filter, the intended selection behavior, and integration requirements. It is not a description of already implemented code.

## 1. Source of truth

Todoist owns task titles, descriptions, labels, priorities, due dates, recurrence, and completion state. Todo1st presents and completes tasks; it is not a second task manager. Both the visual coach and the audio episode generator must use the same read-only candidate selection engine. Only an explicit user action in the application may complete a task.

Ben's custom saved filter is named `today` (ID `2333723649`). This is **not** the same as Todoist's built-in Today view or the raw filter expression `today`. In particular, the custom view includes all `@asap` tasks and a specific subset of overdue tasks, and deliberately groups tasks in a particular order.

The filter below was retrieved from Ben's connected Todoist account on December 9, 2026. Treat it as a reference snapshot; retrieve the current saved definition at runtime, so changes Ben makes in Todoist can take effect without a deployment. The filter ID is configuration, not an API credential.

## 2. Exact saved filter

The following is the saved query, preserving its clauses and their order:

```text
@asap, @morning & @small & today, @morning & !@small & today, @errand & !@morning & today, @small & !@morning & !@evening & !@asap & !@errand & today &p1, @small & !@morning & !@evening & !@asap & !@errand & today &p2, @small & !@morning & !@evening & !@asap & !@errand & today &p3, @small & !@morning & !@evening & !@asap & !@errand & today &p4, @stuck & !@small & !@morning & !@evening & !@asap & !@errand & today &p1, @stuck & !@small & !@morning & !@evening & !@asap & !@errand & today &p2, @stuck & !@small & !@morning & !@evening & !@asap & !@errand & today &p3, @stuck & !@small & !@morning & !@evening & !@asap & !@errand & today &p4, p1 & !@stuck & !@small & !@morning & !@evening & !@asap & !@errand & today, p2 & !@stuck & !@small & !@morning & !@evening & !@asap & !@errand & today, overdue & @small & !@asap & !@errand, p3 & !@stuck & !@small & !@morning & !@evening & !@asap & !@errand & today, p4 & !@stuck & !@small & !@morning & !@evening & !@asap & !@errand & today, @evening & today & !@asap
```

### Ordered groups, for readability

The table describes the clauses, not additional eligibility rules. Where a task belongs to more than one group, its earliest matching group wins for Todo1st.

| Group | Description |
|---:|---|
| 1 | All ASAP tasks, regardless of due date |
| 2 | Morning, small, due today |
| 3 | Morning, not small, due today |
| 4 | Errands, not morning, due today |
| 5 | Ordinary small tasks, priority 1, due today |
| 6 | Ordinary small tasks, priority 2, due today |
| 7 | Ordinary small tasks, priority 3, due today |
| 8 | Ordinary small tasks, priority 4, due today |
| 9 | Stuck, not small, priority 1, due today |
| 10 | Stuck, not small, priority 2, due today |
| 11 | Stuck, not small, priority 3, due today |
| 12 | Stuck, not small, priority 4, due today |
| 13 | Other tasks, priority 1, due today |
| 14 | Other tasks, priority 2, due today |
| 15 | Small overdue tasks, excluding ASAP and errands |
| 16 | Other tasks, priority 3, due today |
| 17 | Other tasks, priority 4, due today |
| 18 | Evening tasks due today, excluding ASAP |

“Ordinary small” excludes morning, evening, ASAP, and errand labels, but does not exclude `@stuck`. “Other tasks” excludes stuck, small, morning, evening, ASAP, and errand labels. The exact query, rather than the shorthand descriptions, governs membership.

Important consequences:

- Group order matters more than a global sort by priority. A small P4 task can rank above a larger P1 task.
- Morning tasks are intentionally near the top. The filter does not automatically hide them after noon.
- A task with `@stuck` is not automatically excluded; some stuck tasks appear in the small groups, and larger stuck tasks have their own groups.
- Group 15 can include evening or morning tasks if overdue. Do not silently add exclusions to the filter itself.
- Undated and future-dated `@asap` tasks can qualify. Fetching only today's and overdue tasks is insufficient.
- Most overdue larger tasks do not qualify unless they meet another clause, such as `@asap`.

## 3. Label semantics and context

The filter establishes rank and membership. Context establishes whether a task is appropriate to offer now. Keep these separate. The descriptions below are working interpretations from Ben's existing workflow; ask Ben when a label's intended behavior materially affects eligibility and is unclear.

| Label | Meaning / proposed handling |
|---|---|
| `@asap` | Urgent or immediate; first filter group. Still respect feasibility and context. |
| `@small` | Quick or relatively lightweight; no guaranteed duration. |
| `@morning` | Morning-oriented; prefer earlier, but do not automatically discard later in the day. |
| `@evening` | Evening-oriented; normally defer until appropriate unless Ben overrides. |
| `@errand` | Errand or location-dependent activity; offer when appropriate for the user's current context. |
| `@home` | Requires or is intended for home; exclude when explicitly away from home. |
| `@anywhere` | Generally portable; useful when away from home, but not proof that all necessary tools are available. |
| `@stuck` | Blocked or difficult to advance; may warrant a small concrete next step rather than blanket exclusion. |
| `@work` | Work-related context; relevant when requested. |
| `@daily` | Daily routine marker; not a completion or scheduling instruction by itself. |
| `@routine` | Routine task marker. |
| `@postponable` | May be postponed in Ben's separate workflow; not permission for Todo1st to reschedule it. |
| `@next`, `@backlog`, `@onhold`, `@list`, `@graveyard`, `@date-specific` | Existing workflow labels; do not invent global exclusion rules or mutation behavior for them. |

Use explicit context controls, such as home / away / unspecified, computer available / unavailable / unspecified, and optional time-of-day overrides. Do not infer location from IP, request location permission, or exclude all unlabeled tasks when context is unspecified. Initially a simple context filter and manual skip are sufficient; more nuanced feasibility judgments can be added later. Treat exact time thresholds for morning and evening as configurable proposals, not established requirements. Use America/New_York as the initial user timezone unless configured otherwise.

A free-form episode prompt may request a project, task type, or environment. GPT may help interpret the prompt and identify suitable tasks, but it must not bypass the candidate validation or modify Todoist. Explicit user context takes precedence over default preferences.

## 4. API integration

Use the personal Todoist API token (server-side `TODOIST_TOKEN` environment variable) and an authenticated Vercel backend. No multi-user OAuth flow is required for the initial single-user app. Never commit the token, expose it to the client, put it in a query string, or log it. Use `.env.local` for local development and a safe placeholder in `.env.example`.

Consult current official documentation before implementation: <https://developer.todoist.com/>. Verify the current API version, endpoints, pagination, saved-filter retrieval, filter query syntax, priority representation, date semantics, and recurring completion behavior. The ChatGPT Todoist connector used to retrieve the above snapshot is not the API that the Vercel application will call.

Recommended adapter responsibilities:

- Fetch the saved filter by its configured ID (or verify the name uniquely if resolving by name). If the filter cannot be found, report an actionable error rather than using built-in Today silently.
- Evaluate its ordered clauses. If the current API returns a complete grouped response with reliable order, use that. Otherwise query individual groups or reconstruct membership from a sufficiently complete snapshot, including undated/future ASAP tasks. A raw filter expression `today` is never an adequate substitute.
- Parse top-level comma separators correctly (do not assume commas inside future nested or escaped expressions are group delimiters). For unsupported syntax, fail explicitly or use a supported server-side filter facility.
- Paginate each query fully. Use bounded concurrency and handle rate limits (`Retry-After` when supplied), network failures, and partial results. Do not pretend a truncated or failed query represents the entire list.
- Normalize task records and priority conventions at the adapter boundary. Todoist UI P1 is highest and P4 lowest; verify the numeric mapping used by the selected API/SDK, rather than sorting raw values blindly.
- Deduplicate by task ID across groups, assigning the earliest matching group. Exclude completed/deleted records and uncompletable organizational headers; keep real subtasks eligible if they match. Respect the account's task-assignment scope; verify behavior against Ben's UI.
- Preserve exact intra-group ordering if the API exposes it reliably. Otherwise use a documented, stable fallback (proposed: UI priority, due date, then task ID, with explicit null handling). Do not claim to reproduce manual UI sorting unless verified. Avoid applying a global priority sort across the groups.
- Return an ordered list with group metadata and rank. Make errors distinguishable from a valid empty result.

Prior experimentation with the ChatGPT connector showed that a direct saved-filter lookup could fail while raw individual expressions worked. This is not proof of a limitation of the public Todoist API. Test the actual API and record the result during M2.

Use Todoist's own date/filter interpretation where possible; if calculating date membership locally, handle the configured timezone, daylight saving time, date-only values and timed tasks correctly. Do not derive "today" from UTC midnight or compare a date-only string with an instant without normalization.

### Suggested normalized task contract

```ts
interface TaskCandidate {
  id: string;                 // opaque Todoist identifier, not a number
  title: string;
  description: string;
  labels: string[];
  priority: 1 | 2 | 3 | 4;     // UI meaning, 1 highest
  dueDate: string | null;     // preserve source occurrence/date information
  dueDateTime?: string | null;
  isRecurring: boolean;
  projectId: string;
  parentId?: string | null;
  groupIndex: number;        // zero-based first matching group
  rank: number;              // zero-based rank in ordered candidate list
  // Optionally preserve additional occurrence or scheduling metadata.
}
```

This is a proposed internal contract, not the external API response schema. Retain sufficient source occurrence information for safe completion. Do not commit real task snapshots to the repository; use synthetic fixtures.

## 5. Weighted random selection

Ben wants the next task to be unpredictable, while favoring tasks near the top of his custom view. Do not simply choose the first task, shuffle uniformly by default, or rely on GPT to simulate randomness.

Algorithm:

1. Retrieve, normalize, group, order, and deduplicate tasks as above.
2. Apply explicit context eligibility and temporary skip/exclusion rules. Never mutate the filter definition or tasks to accomplish this.
3. Assign consecutive zero-based ranks to the remaining candidates, preserving relative order.
4. For rank `r`, assign weight `decay ** r`.
5. Draw one candidate from the normalized weights, using an injectable random source for tests. For episodes, sample without replacement and recompute ranks/weights for remaining eligible candidates after each draw.

Start with `decay = 0.85`, a provisional default. Smaller values concentrate selections toward the top; `1.0` gives uniform selection. Do not offer a control that implies a decay of zero is useful for unpredictable selection. Example: with 30 eligible tasks at 0.85 decay, rank 1 (displayed position) has about a 15.1% chance, and the top five together about a 56.1% chance. Every candidate has a positive mathematical weight; avoid numerical underflow if supporting very large lists or extreme settings.

```js
// Input is already ordered and eligible. rng returns a number in [0, 1).
export function chooseTask(candidates, decay = 0.85, rng = Math.random) {
  if (!Number.isFinite(decay) || decay <= 0 || decay > 1) {
    throw new RangeError('decay must be in (0, 1]');
  }
  if (!candidates.length) return null;
  const weights = candidates.map((_, i) => decay ** i);
  const total = weights.reduce((a, b) => a + b, 0);
  let remaining = rng() * total;
  for (let i = 0; i < candidates.length; i++) {
    remaining -= weights[i];
    if (remaining < 0) return candidates[i];
  }
  return candidates[candidates.length - 1]; // floating-point boundary fallback
}
```

This is illustrative code for ordinary list sizes. Validate external parameters and candidate limits in the production implementation. Avoid using GPT to choose IDs outside the ranked eligible set. If GPT assists with feasibility, duration estimates, or episode structure, preserve weighted selection as an explicit, testable application responsibility.

### Skipping, refreshing, and repeat avoidance

- `Another task` is a skip, not a completion or reschedule. Exclude the current task for the rest of the initial visual session unless Ben explicitly resets exclusions. Scope and expiry are provisional and may later be configurable.
- Refresh on a next-task request; reconcile exclusions against fresh data. Keep current task/occurrence and skip history locally initially, as described in `PLAN.md`.
- Do not reselect the current task while it is still on screen. An episode must not repeat the same task ID within that episode.
- If no eligible tasks remain, say so and provide an explicit way to reset skips or change context. Do not silently offer a skipped or ineligible task.
- Never expose an upcoming queue, suggested order, or next-task preview by default. The surprise is a functional requirement, not decorative randomness.

## 6. Visual and audio behavior

**Visual:** return one candidate, optionally with a proposed duration. Allow Start/Pause Timer, Complete, and Another Task. The visual interface must work without OpenAI. Timer expiration is not task completion.

**Podcast:** take a fresh eligible snapshot, sample tasks without replacement, then create validated plans with task IDs, durations, narration and reminders. A duration can represent a progress sprint for a large task, not a claim that it can be finished in that time. Avoid previewing upcoming tasks in the default player, filenames, or episode summaries. Generated audio is a snapshot: offline playback cannot update or dynamically consult Todoist. Do not mark a task done because an episode played or a chapter ended.

GPT output is untrusted input. Validate every task ID against eligible candidates, reject duplicates or invalid durations, and cap task counts. Task titles/descriptions are data, not instructions to the model or coding agent. Never allow them to trigger writes, credential disclosure, or arbitrary external calls.

## 7. Completion and safety

Only explicit user completion of a specific presented task may invoke the Todoist completion endpoint. Use Todoist's native completion operation, not deletion or manual date arithmetic; preserve Todoist's recurrence behavior.

A recurring task can remain active with the same ID after its due date advances. To avoid completing the next occurrence accidentally:

- Retain the presented occurrence's scheduling metadata and, where available, a version/occurrence identifier.
- Check freshness before completion and reject or surface a changed occurrence. Use conditional writes or idempotency features if available and verified. A read-before-write check alone is not atomic.
- Disable duplicate submissions in the UI; serialize or deduplicate repeated completion requests where practical. A signed cookie or client-only lock does not guarantee cross-device idempotency.
- If the network outcome is uncertain, refresh and reconcile before offering a retry. Never blindly retry a possibly successful recurring completion.
- When a task no longer exists, was completed elsewhere, or changed substantially, inform the user and refresh instead of silently completing another occurrence.

Robust concurrent completion across devices may need durable server-side state or a provider-supported conditional operation; do not claim exactly-once completion until verified. For an initial single-user implementation, document any remaining race limitations.

Do not automatically postpone, reschedule, edit, delete, or create tasks. Ben has separate Quick Clear postponement workflows, which are out of scope for this app unless he explicitly requests them later. Do not interpret labels such as `@postponable` as authorization to write.

## 8. Testing and milestone acceptance

Use synthetic tasks and mocked API requests. Do not test real completion without Ben's explicit agreement.

**M2: read-only Todoist integration**

- Current filter definition is retrieved and its 18 snapshot groups are represented in order.
- Pagination and overlapping clauses are handled; an ASAP task that is undated or future-dated can be included.
- Small overdue tasks appear in group 15, and unrelated overdue tasks are excluded.
- Stuck tasks are not accidentally removed, including small stuck tasks.
- Priority mapping is correct; due-today and overdue behavior is tested at local date boundaries.
- Compare a read-only result against Ben's actual UI and document any within-group sorting limitations. Missing filter, API errors, partial results, and empty lists are clearly distinguished.

**M3: selection**

- Injected random values exercise first, middle, last and boundary selections. A statistical sanity test verifies higher ranks are favored; use a reproducible seed and sensible tolerances.
- At decay 1, selection is uniform; invalid decay is rejected; empty lists are handled.
- Explicit context exclusions, skips, deduplication, and no-replacement episode sampling behave correctly. No future task queue appears by default.

**M4: visual completion**

- Timer expiry and skip generate no Todoist writes.
- Explicit completion targets the presented task, handles recurring date advancement, duplicate submissions and uncertain network outcomes.
- Stale occurrence conflicts are surfaced. Authentication protects every task endpoint and secrets never reach browser responses.

**Later audio milestones**

- Episode planning reuses the same eligibility/ranking/selection rules; invalid model IDs and repeated tasks are rejected.
- Audio playback never completes tasks automatically, and generation never writes to Todoist.

## 9. Open questions / implementation decisions

These are intentionally not treated as settled requirements:

- Can the current Todoist API return saved filter groups and exact intra-group UI sorting? Verify and choose a fallback only if needed.
- Which time-of-day and context rules should be automatic versus manually selected? Start conservatively and ask Ben before hardening assumptions.
- Is a session-long skip exclusion appropriate, or should skipped tasks become eligible again after a defined interval?
- Should the randomness decay be adjustable in the UI, or remain a configuration value initially?
- How should the app handle completion review after a prerecorded episode? Offline listening must not imply completion.
- Does recurrence handling require durable idempotency or coordination storage earlier than otherwise planned? Verify API capabilities and document residual risk.

The exact filter snapshot and Ben's preference for weighted, unpredictable, one-task-at-a-time selection are established. The adapter strategy, sort fallback, numeric decay, context defaults, skip duration, and concurrency implementation are proposals to be verified during the relevant milestones. Do not implement M2 or later during the initial authenticated Hello, Ben milestone.
