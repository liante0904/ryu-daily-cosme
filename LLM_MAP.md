# LLM Project Map

This file is the fast entry point for assistants working in `ryu-daily-cosme`.
Read `AGENTS.md` first for repository rules, then use this map to find the owning code.
The source code is authoritative if this map and implementation disagree.

## Project at a glance

- React 19 + TypeScript + Vite frontend.
- Two main areas: Work Hub and the Mafia keyword research tool.
- The FastAPI backend is a separate sibling repository: `../ryu-thesaem-fastapi`.
- `test` is the preview branch; `main` is production. Do not promote to `main` unless asked.
- The OCI2 Vite service serves `/ryu-cosme/` and picks up edits from this checkout.

## Application entry and navigation

| Responsibility | Entry point |
| --- | --- |
| Browser bootstrap | `src/main.tsx` |
| Authenticated app composition and tool routes | `src/App.tsx` |
| Work Hub navigation state, filters and category selection | `src/hooks/useWorkHubNavigation.ts` |
| Sidebar menu, including old and new keyword tool entries | `src/components/workhub/WorkHubSidebar.tsx` |
| Work Hub page/view selection | `src/components/workhub/WorkHubContent.tsx` |
| Work item modal selection | `src/components/workhub/WorkHubModalHost.tsx` |

Tool route values currently used by `App.tsx`:

- `mafia-tool`: original keyword tool. Preserve this implementation for its regular Thursday use.
- `mafia-tool-new`: new Work Hub styled keyword tool.

Work Hub view navigation records `{ area, category, view }` in `history.state`. Use `go()` or `chooseArea()` from `useWorkHubNavigation`; browser Back/Forward restores the corresponding screen without changing the public URL.

## Work Hub data boundaries

| Responsibility | Entry point | Boundary |
| --- | --- | --- |
| Work item and repository contract types | `src/types/workHub.ts` | Shared types only; no browser storage or network calls. |
| API-backed persistence | `src/api/workHubRepository.ts` | HTTP requests, response errors and API repository implementation. |
| Test/local-preview persistence | `src/api/testWorkHubRepository.ts` | Browser `localStorage` key `ryu-test-work-hub-items-v1`; separate from the test API DB. |
| Login session storage | `src/api/workHubSession.ts` | `sessionStorage` token and expiration only. |
| Legacy local data parsing | `src/storage/legacyWorkHubStorage.ts` | Reads and normalizes the old Work Hub localStorage payload. |
| One-time legacy import | `src/services/migrateLegacyWorkHubItems.ts` | Copies missing IDs to the selected repository and marks the import complete. |
| Auth, repository selection, loading and CRUD state | `src/hooks/useWorkHub.ts` | Orchestrates the boundaries above for React screens. |
| Codex Work Hub assistant prompt, job polling and approval preview | `src/components/workhub/WorkHubAssistant.tsx`, `WorkHubAssistant.css` | Talks only to the authenticated backend queue; approval reloads repository data. |
| Work item normalization | `src/domain/workHubItem.ts` | Converts partial persisted records to the current model. |
| Categories, statuses, blank items and metrics | `src/workHubConfig.ts` | Work Hub configuration and small domain helpers. |

**Critical isolation rule:** `useWorkHub.ts` skips legacy import while `VITE_TEST_LOGIN_BYPASS` is enabled. Preserve this guard. Test preview data must stay in the test repository and must never be imported into the production API.

## Keyword tools

Both menu entries intentionally use `src/hooks/useKeywords.ts`, so the new screen can work with the existing keyword list and the same backend history, generation status, cancellation and saved CSV files.

| Responsibility | Entry point |
| --- | --- |
| Existing screen and its current layout/interaction | `src/LegacyMafiaApp.tsx` |
| New Work Hub styled screen composition | `src/components/keyword-tool/KeywordToolWorkspace.tsx` |
| New screen input controls | `src/components/keyword-tool/KeywordEntryPanel.tsx` |
| New screen reorder/edit/delete list | `src/components/keyword-tool/KeywordListPanel.tsx` |
| New screen progress and CSV file list | `src/components/keyword-tool/KeywordServerPanel.tsx` |
| Shared keyword persistence/history and screen-facing actions | `src/hooks/useKeywords.ts` |
| Server job lifecycle, progress polling, cancellation and CSV operations | `src/hooks/useServerGeneration.ts` |
| Backend endpoints | `src/api/mapiaApi.ts` |
| Keyword item shape | `src/components/KeywordItem.tsx` |

The old and new screens share the keyword list stored under `mafia-keywords`. Keep the existing screen's behavior stable; new visual or interaction work belongs in `components/keyword-tool/` unless a shared data-flow correction is required.

## Styling map

- Work Hub shared styles: `src/Hub.css`.
- Work Hub feature styles: colocated `*.css` beside the feature component, for example `TodoWorkspace.css` and `WorkHubCalendar.css`.
- Existing keyword tool styles: `src/App.css` imports ordered sections from `src/styles/mafia/`.
- New keyword screen styles: `src/components/keyword-tool/KeywordToolWorkspace.css`, scoped with the `kt-` prefix.
- Keep the Work Hub and legacy tool styles from leaking into each other. Generic selectors in `Hub.css` should be reviewed before adding table, empty-state or modal styles.

## API and state flows

### Work Hub

`App` → `useWorkHub` → API or test repository → `HubWorkItem[]` → navigation/view components.

The floating Codex assistant is available only with an API-authenticated session. On desktop its request dialog is centered and sized for a readable request and proposal review; the change preview separates the summary, current values, and proposed values. On phones the dialog fits the viewport. It passes the currently selected Work Hub area/category as context and displays menu-to-keyword examples. Pasted campaign-page text up to 12,000 characters can be mapped into the Blog fields. Test-preview sessions use browser `localStorage` only and cannot create Codex jobs. Assistant requests go to the FastAPI queue; the host-side Codex app-server returns a proposal, and only explicit user approval writes through the existing Work Hub API persistence layer. Incomplete or unclear proposals should become a clarifying question rather than a failed job.

The SNS calendar's Apple connector is `src/components/workhub/AppleCalendarConnection.tsx`. It requires a Work Hub API session; in local-only test preview it first asks the user to sign in to the test API. Apple ID and app-specific password are configured only in the backend environment; the UI calls `/connect/configured` and never asks for or receives them. Entering the visible SNS calendar triggers a sync; edits sync after a short debounce. Before each API-backed sync it fetches the latest Work Hub item list so edits from another browser/device are included; after sync it reloads the current view. While visible, it polls every minute during recent activity and every three minutes after five idle minutes. Repeated failures back off up to 30 minutes, browser tabs share a lock, and the backend holds a PostgreSQL advisory lock across devices. The first sync downloads events from every Apple calendar into the site's SNS calendar. Later syncs scan all Apple calendars and reconcile additions and edits both ways; Apple-origin events return to their original calendar, and new site events go to the selected destination calendar. Work Hub currently stores calendar dates rather than event times or recurrence rules. Deletions are not propagated.

- Normal login selects the API repository.
- “로그인 없이 입장” in test mode uses the browser-only test repository.
- The test repository is not the isolated test API database.
- Editing, deleting, and category-specific inline saves are initiated by feature components and sent through `useWorkHub` callbacks.

### Keyword tools

`LegacyMafiaApp` or `KeywordToolWorkspace` → `useKeywords` → `useServerGeneration` → `mapiaApi` → sibling FastAPI service.

- Keyword changes persist to browser localStorage and are hydrated from server history when available.
- Generation runs as a server job; progress is polled, cancellation is sent to the backend, and completed CSVs can be downloaded later.
- Switching screens unmounts one UI and mounts the other. Do not duplicate storage keys or backend endpoints in the new screen.

## Current limits and documentation

- `docs/ARCHITECTURE.md` is historical and predates the current React 19 Work Hub flows. Use this map and the current source for active architecture.
- No separate frontend test script exists in `package.json`. Use the repository's configured lint/build commands when validation is requested or required by the task.
- Do not add credentials or `.env` contents to this map.
