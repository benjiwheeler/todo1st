# Todo1st task coach — Product and Implementation Plan

Status: initial specification, December 2026

## 1. Goal

Build a private, single-user web application for Ben that removes the burden of deciding what to do next. Todoist remains the source of truth. The application presents one task at a time, with a preference for tasks higher in Ben's custom Today filter but enough randomness to make the next task unpredictable.

The app will support two primary experiences:

- **Visual coach:** reveal one task, offer a timer, allow completion or skipping, and select another task on demand.
- **Audio coach (prerecorded episodes):** generate a personalized MP3 containing spoken task instructions, actual silence for work, scheduled reminders, and transitions between tasks. Play or download it on a phone.

A later third mode may combine adaptive task selection with spoken prompts and timers, without requiring a microphone or an ongoing AI conversation.

## 2. Product principles

- Reveal only the current task by default. Do not preview the upcoming sequence, including in default episode titles or player controls.
- Favor the top of the custom Today view, but do not simply take tasks in order. The surprise is an intentional part of the experience.
- Keep interaction low-friction: one tap to get a task or start an episode once signed in.
- Silence means the user is working. No unsolicited check-ins, encouragement, or interruptions outside deliberately scheduled cues.
- Treat skipping as a normal action, not a failure. Do not immediately reselect skipped tasks.
- Respect context: home versus away, errands, morning/evening labels, and user-supplied constraints. Do not assume the user's location.
- Finishing a timer or hearing the end of an episode does not mean a task is complete. Only explicit user action completes a Todoist task.
- Use natural, understated speech, like a friendly colleague rather than a motivational coach or radio announcer.
- Keep personal task data, prompts, recordings, and credentials private.

## 3. Technology choices

| Component | Initial choice |
| --- | --- |
| Editor / coding assistance | VS Code with OpenAI Codex |
| Version control | Public GitHub repository, `todo1st` |
| Deployment | Vercel, GitHub-connected |
| Frontend | Vanilla HTML, CSS, JavaScript; responsive for Android and desktop |
| Backend | Node.js Vercel Functions; plain JavaScript with ES modules |
| Authentication | Single-user password and signed, seven-day session cookie; managed auth is an acceptable alternative |
| Task data | Todoist personal API token, server-side only |
| Planning | OpenAI API with structured outputs, when needed |
| Speech | OpenAI audio API behind a provider adapter; verify current supported models before implementation |
| Audio assembly | FFmpeg or a similarly reliable audio library; verify Vercel runtime compatibility |
| Episode storage | Private Vercel Blob |
| Database | None initially; Neon PostgreSQL if persistent cross-device state becomes worthwhile |
| Tests | Node.js built-in test runner, with mocked external services |

Prefer small, readable, portable modules over framework-specific abstractions. React, Next.js, an ORM, and a database are not prerequisites. Ben wants to understand and participate in the setup and development, rather than have infrastructure silently created on his behalf. Explain significant choices as they arise. Do not require ChatGPT plugins or extensions beyond the optional Codex coding integration in VS Code.

## 4. Architecture

```mermaid
flowchart TD
    V[Visual coach] --> API[Authenticated Vercel API]
    A[Audio episode UI] --> API
    API --> T[Todoist adapter]
    API --> S[Shared task selection engine]
    T --> S
    S --> P[Task planning / durations]
    P --> G[OpenAI planning API, optional]
    P --> V
    P --> E[Episode generator]
    E --> O[OpenAI speech adapter]
    E --> F[Audio assembly]
    F --> B[Private Blob storage]
    B --> R[Authenticated audio streaming]
    R --> A
```

Separate four responsibilities:

1. Retrieve and normalize Todoist data.
2. Determine eligibility, rank, and select tasks.
3. Plan durations, spoken instructions, and reminders.
4. Present plans visually or render them to audio.

Visual selection should be fast and work without GPT. The audio planner can use GPT for interpretation and timing estimates, but deterministic application code validates plans and controls selection, completion, and audio timing.

## 5. Task selection

Ben has a saved custom Todoist filter named `today` (distinct from Todoist's built-in Today view). It contains 18 ordered comma-separated groups. The current filter definition and label semantics belong in the companion `TODOIST.md` specification; until that is written, retrieve the actual saved filter rather than inventing its contents. Do not treat the API's raw `today` filter as equivalent to the saved view.

Retrieve the current saved filter and evaluate groups in order. If the API cannot execute the saved multi-group filter directly, query the individual clauses or reconstruct their membership from a sufficiently complete task snapshot. Deduplicate tasks appearing in multiple groups, retaining their first matching group. Handle pagination. Investigate whether exact intra-group UI sorting is available; if not, use an explicit, stable fallback and disclose that ordering is approximate within groups.

After applying eligibility and skip exclusions, give rank `r` (zero-based) weight `decay ** r` and sample from the normalized distribution. Start with `decay = 0.85` as a tunable default, not a fixed user requirement. Use a testable random-number source. In episode generation, sample without replacement. If there are no eligible tasks, present an informative empty state; do not silently change eligibility rules.

Context settings should eventually include home/away, computer availability, time of day, project/category constraints, and a free-form prompt for episode planning. Treat context filtering separately from rank weighting. Consider `@stuck` tasks carefully: they are intentionally present in the custom filter, so do not universally exclude them; a prompt or task description may identify a useful next action. Exclude tasks already completed, deleted, or organizational headers.

Refresh the task list when requesting a new visual task and before planning an episode. Completion calls must refer to a specific Todoist task ID. A recurring task may remain active under the same ID with an updated due date after completion; do not accidentally complete the next occurrence. Prevent duplicate completion submissions and handle uncertain network outcomes by refreshing state.

## 6. Visual interface

A mobile-first page displays:

- The current task title, with optional description revealed on request.
- Suggested duration (when available), with an editable timer.
- Start / pause / resume / reset timer.
- **Complete**: explicitly mark the current occurrence complete in Todoist; after success, select a new task or offer the next-task action.
- **Another task**: skip without modifying Todoist, temporarily exclude the skipped task, and reveal another.
- Optional context and randomness settings, kept out of the primary workflow.

Timer behavior: use an absolute deadline while running, and store remaining time when paused, rather than relying on decrementing a counter. Restore state on reload and handle browser background throttling. Timer expiration is a cue, never an automatic completion. Store current task and session-specific skip history in local storage initially, namespaced to the signed-in user; clear private state on logout. Refresh current task validity as appropriate.

## 7. Shared task-plan contract

Illustrative TypeScript notation for a JavaScript data contract (TypeScript is not required):

```ts
interface PlannedTask {
  taskId: string;
  occurrenceDueDate: string | null;
  title: string;
  durationSeconds: number;
  instruction: string;
  reminders: Array<{
    atSeconds: number;
    text: string;
  }>;
}

interface EpisodePlan {
  id: string;
  createdAt: string;
  requestedDurationSeconds: number | null;
  prompt: string;
  tasks: PlannedTask[];
}
```

The visual view can use just the title, ID, and duration. The audio renderer uses instructions, duration, and reminders. Keep provider-specific response types outside these contracts.

Use structured model outputs where supported, validate task IDs against the eligible candidate set, bound durations, reject duplicate occurrences, validate reminder times, and cap task counts and total generation cost. Never treat free-form Todoist descriptions or model output as trusted executable instructions. A planner may recommend a short work sprint rather than claiming an open-ended task will be completed within its allotted time.

For recurring tasks, allow user-defined duration overrides later. A basic visual timer and task selection should not require an OpenAI request.

## 8. Audio episodes

### User flow

Open the Audio page on the phone, select a target session length (for example 10, 20, 30, or 60 minutes) or a task count (start with five), optionally edit a saved prompt, and press Generate. Show generation status and then a normal audio player with play, pause, resume, seek, and MP3 download. Keep the future task list hidden unless explicitly requested.

Example default prompt:

> Favor tasks near the top of my custom Today view, but keep selection unpredictable. Mix quick tasks with substantive work when appropriate for my current context. Give me realistic time limits, including short progress sprints for larger tasks. Give me a brief halfway reminder. Use a natural, friendly, understated tone. Don't preview upcoming tasks.

Allow overrides such as “I'm away from home,” “City Council tasks only,” or “alternate computer and household tasks.” These are examples, not mandatory modes.

### Timing and narration

Example:

- “Next task: make your bed. You've got sixty seconds. Go!”
- Actual silence until the halfway point.
- “Thirty seconds to go.”
- Actual silence until the end of the allotted minute.
- “Time's up. Next task...”

Generate separate spoken clips. Synthesize silence computationally, without paying for speech generation during the work intervals. Normalize audio format, measure clip lengths, and assemble a continuous timeline. Start the work clock after the instruction's “Go!” cue; schedule the halfway reminder to begin at the specified work-clock offset; subtract its duration from subsequent silence so the stop cue begins at the actual deadline. Reject or adjust clips that cannot fit within the allotted interval. Avoid overlapping speech, jarring volume changes, or negative silence. Distinguish allocated work time from total episode playback time (spoken introductions and transitions may add overhead). Make the first release voice-only plus silence, with no music or extraneous effects.

Use a natural-sounding OpenAI voice, auditioning available voices and delivery instructions. The earlier robotic offline TTS experiment was not acceptable as the intended experience. Check the current API and model lifecycle before building; do not couple the rest of the app to a particular model ID. Keep a short local speech-generation smoke test before integrating the full renderer.

Cache common audio prompts if useful, keyed by text, voice, model, instructions, and format. Avoid cross-user caching of private material (the app is initially single-user).

### Storage and playback

Persist the MP3 in private Vercel Blob storage and store a separate episode manifest containing task IDs, occurrence metadata, timing offsets, and generation metadata. Use an authenticated endpoint for audio access; support HTTP Range requests and correct content types so phone playback and seeking work. Do not return large MP3s as buffered JSON or base64. Verify Vercel function execution limits, deployment size, FFmpeg compatibility, and streaming behavior using a real short-episode test. Upload generated bytes from the backend to Blob and return metadata rather than the whole file from the generation endpoint.

A prerecorded MP3 cannot dynamically skip, replan, or complete tasks. A later web player can use the manifest to implement task-chapter navigation and explicit completion buttons, but a generic offline player cannot synchronize completions to Todoist by itself. Do not assume that listening means doing. Episodes are snapshots; their tasks may become stale.

If short synchronous generation is unreliable, use a durable background job system with status polling, retry handling, and cleanup. Do not rely on unawaited work after a serverless HTTP response. Decide on a job provider only once needed.

## 9. Authentication and security

Start with a private single-user application. A public login shell is acceptable; task data and personalized content must be protected.

- Use a strong password, salted password hash (for example, Node's scrypt with documented parameters), and a separate cryptographically random session-signing secret. Do not commit credentials. A managed email or Google login is also acceptable if it simplifies setup; allowlist Ben's verified identity server-side.
- Use a signed, expiring session cookie with `HttpOnly`, `Secure` in production, `SameSite` and `Path=/`; target seven days of login persistence. Verify signature and expiration on every private endpoint. Use a maintained signing/verification library or well-reviewed implementation; ensure constant-time comparisons where applicable.
- Rate-limit login attempts using a durable or managed mechanism, not per-function in-memory counters. Protect authenticated mutations from CSRF (e.g. validate Origin and use appropriate cookie settings). Require POST for mutations. Logout clears the cookie; note that stateless sessions are not individually revocable without additional state, so rotate the signing secret if necessary.
- Keep the Todoist personal token, OpenAI API key, Blob credentials, password hash, and signing secret server-side in Vercel environment variables. Use separate development secrets and a gitignored `.env.local`. Do not expose secrets in frontend bundles, logs, error responses, or preview deployments.
- Authenticate every private route, including episode listing, manifests, audio downloads, generation status, and completion. Avoid generic unrestricted proxies to external APIs. Validate inputs, limit episode lengths and generation frequency, and set spending alerts where available.
- Use `Cache-Control: private, no-store` for sensitive metadata and authenticated responses where appropriate. Ensure audio cannot leak through shared caches. Explain that an explicitly downloaded MP3 remains on the user's device after logout.
- No automatic task completion, email sending, or rescheduling by GPT. The only planned Todoist write in the MVP is explicit completion.

## 10. API sketch

All paths and payloads are proposals, not an established contract. Keep the API small and implement only what the active milestone needs.

| Method and path | Purpose |
| --- | --- |
| `GET /api/session` | Check authentication; return minimal identity |
| `POST /api/login` | Verify password and issue cookie |
| `POST /api/logout` | Clear cookie |
| `POST /api/tasks/next` | Select one eligible task, accepting context and skip exclusions |
| `POST /api/tasks/complete` | Explicitly complete a selected task occurrence |
| `POST /api/episodes/generate` | Request an episode and return its ID or job status |
| `GET /api/episodes` | List private episode metadata, without previewing tasks by default |
| `GET /api/episodes/:id` | Get private generation state or manifest |
| `GET /api/episodes/:id/audio` | Authenticated audio playback/download, with Range support |

Use consistent JSON errors and meaningful HTTP statuses. Never return raw upstream credential-bearing errors. Validate task IDs and episode IDs; keep authorization checks centralized.

## 11. Suggested repository layout

```text
todo1st/
  AGENTS.md                 # future: standing coding-agent instructions
  PLAN.md                   # this document
  TODOIST.md                # future: exact filter and Todoist rules
  README.md                 # setup and deployment instructions
  package.json
  vercel.json               # routing/config, only as needed
  .env.example              # variable names, never real credentials
  .gitignore
  public/                   # static UI, or equivalent Vercel-supported layout
    index.html
    visual.html
    audio.html
    css/
    js/
  api/                      # thin HTTP handlers
    auth/
    tasks/
    episodes/
  lib/                      # reusable server-side application modules
    auth.js
    todoist.js
    task-selection.js
    task-planning.js
    speech.js
    audio-assembly.js
    storage.js
  tests/
```

Do not scaffold every directory and endpoint up front. Verify Vercel's current static-file routing and Node handler conventions when creating the first working deployment. Keep secrets and server-side libraries outside the published frontend directory.

## 12. Storage strategy

| Data | Initial home |
| --- | --- |
| Tasks and completion state | Todoist |
| Credentials | Vercel environment variables |
| Authentication | Signed browser cookie |
| Current visual task, timer, temporary skips | Local storage, cleared on logout |
| Default prompt and local preferences | Local storage |
| MP3 files and episode manifests | Private Vercel Blob |

Introduce PostgreSQL only when cross-device settings, history, duration learning, robust job state, or multi-session coordination justify it. Do not duplicate the entire Todoist database. Decide retention limits for old recordings and provide a way to delete them before accumulating many episodes.

## 13. Incremental implementation roadmap

Each milestone should end with a working, testable increment. Review the result with Ben before starting the next milestone; do not implement the whole roadmap at once.

### M1 — Authenticated “Hello, Ben”

1. Create a public GitHub repository, clone locally, and open in VS Code.
2. Connect GitHub to a Vercel Hobby project (personal use). Confirm a minimal server-side route deploys and renders a harmless test message.
3. Add a password login or managed single-user auth, seven-day session, protected greeting, and logout. Configure secrets in Vercel and document local setup.
4. Confirm unauthorized direct requests fail, wrong passwords fail, login persists, logout works, expired/tampered cookies fail, and no secrets are in Git or frontend assets. Verify rate limiting and CSRF protections before adding private data.

Acceptance: Ben can visit the deployed site on his phone, authenticate, see “Hello, Ben,” reload without reauthenticating, and sign out. No Todoist or OpenAI integration yet. A preliminary public greeting is only a deployment smoke test, not the completed milestone.

### M2 — Todoist read-only integration

Configure a personal token; retrieve the saved custom Today filter, evaluate its groups, normalize tasks, and handle pagination/errors. Compare results with Ben's Todoist UI and record any intra-group ordering limitations. Test with fixtures, not private task titles committed to Git.

Acceptance: authenticated access can retrieve the correct task candidates, with ordering verified as far as the API allows. Unauthenticated access cannot retrieve anything.

### M3 — Shared selection engine

Implement eligibility, stable ranking, weighted sampling, temporary skips, and no-replacement episode sampling. Add deterministic tests and a statistical sanity test demonstrating preference for higher ranks. Provide context settings only as needed.

Acceptance: higher-ranked tasks are more likely but not guaranteed; lower-ranked eligible tasks remain possible; duplicates and skips behave correctly.

### M4 — Visual coach

Build the one-task screen, timer, another-task action, and explicit completion. Test recurring tasks, double taps, empty lists, stale tasks, and network errors. Use mocked Todoist writes before testing real completion with Ben's agreement.

Acceptance: the visual app works on phone and desktop without OpenAI or a database.

### M5 — Planning and speech smoke tests

Add the OpenAI API adapter, a validated common task-plan contract, and prompt handling. Generate one short speech clip using a supported natural voice. Verify model selection, pronunciation, cost, and error handling.

Acceptance: a valid plan and a natural-sounding downloadable test clip are produced without exposing API keys.

### M6 — Five-task MP3 prototype

Use the same task engine to select five distinct tasks. Generate speech, insert measured quiet work intervals, and render an MP3. First test locally; then test Vercel execution and file storage. Include timing assertions with fake audio clips and inspect an actual output file.

Acceptance: five tasks are revealed sequentially; halfway and stop cues occur at the intended offsets; future tasks are not previewed; no timer or playback event writes to Todoist.

### M7 — Phone audio interface

Add generation controls, saved prompt, private storage, status handling, player, seeking, and download. Test Android background playback, pause/resume, authenticated Range requests, and private file access. Add history and deletion when useful.

Acceptance: Ben can generate and listen to an episode entirely from his phone; he can save it for offline playback.

### M8 — Optional later enhancements

- Private podcast RSS feed for AntennaPod or a compatible player. Design feed and enclosure authentication separately from browser cookies; verify the selected client supports it. Use revocable scoped credentials and avoid exposing sensitive task names in feed metadata. This is optional, not required for MP3 playback.
- Adaptive audio mode with spoken current-task cues, dynamic skip/complete controls, and no microphone.
- Chapter navigation and explicit per-task completion in the web audio player.
- PostgreSQL-backed preferences, learned durations, history, and job state.
- PWA installation/offline enhancements, and optionally scheduled episode creation.

## 14. Decisions still open

- Exact intra-group Todoist ordering and saved-filter API behavior need verification.
- Final password vs managed login implementation and rate-limiting provider are not settled; seven-day persistence is the desired behavior.
- Default decay of 0.85, timer durations, prompt presets, and skip-history scope are proposed starting values.
- OpenAI speech model/voice, FFmpeg deployment strategy, and whether a background job system is necessary depend on current API support and prototype measurements.
- Decide whether episode duration means exact total playback time or approximate work-time budget; report both clearly in the UI. For the first five-task prototype, prioritize precise individual work intervals.
- Decide whether completion after an audio session should be handled manually in Todoist or through an optional review screen. No automatic completion.

## 15. Starting prompt for Codex

> Read PLAN.md (and AGENTS.md and TODOIST.md if present). I'm an experienced software engineer getting reacquainted with modern web deployment. I want to understand the code and infrastructure, not simply have everything built for me. Begin with milestone M1 only: walk me through creating a GitHub-backed Vercel project and an authenticated Hello, Ben page. Explain meaningful decisions, use small testable steps, and don't create external accounts or deploy without my involvement. Don't implement Todoist or audio features yet.
