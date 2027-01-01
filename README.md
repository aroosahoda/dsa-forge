# DSA Forge 2.0

A local-first DSA learning and practice workspace with an original six-chapter progression path, 27 modules, 288 curated problems, 54 concept questions, 27 original runnable drills, spaced review, timed practice and account-scoped records. Built with a dependency-free Python server and browser JavaScript/CSS. No cloud database, paid API key, or platform credentials required.

## Quick start (Windows / macOS / Linux)

Install **Python 3.10 or newer**. Node.js is optional, for executing original JavaScript drills.

1. Clone this repository using GitHub Desktop (**File → Clone repository**, select `aroosahoda/dsa-forge`) or:

   ```bash
   git clone https://github.com/aroosahoda/dsa-forge.git
   cd dsa-forge
   ```

2. Open the repository in VS Code. Start the built-in server:

   ```bash
   python server.py
   ```

   On Windows, use `py server.py` if `python` is not recognized.

3. Visit **http://127.0.0.1:8765**. Keep the terminal open. Ctrl+C stops the server. There is no installation step or required dependency.

4. Under **Settings**, set your language, daily target, and priority topics. Under **Accounts**, add your handles.

### Optional local code runner

```bash
python server.py --enable-runner
```

Only enable this on your own computer for code you wrote and trust. The runner executes your Python or JavaScript under your OS account, with temporary working directories and three-second per-test timeouts. **It is not a security sandbox.** Do not expose it to a network or run code copied from strangers. Node.js must be installed to run JavaScript. Python-only users do not need Node.

## Training workflow

- **Overview:** See your current chapter, real local activity, XP, daily practice and due reviews.
- **Practice sprint:** 25-minute foundations (three easy problems), 55-minute interview drill (one easy, two medium), or 90-minute mastery mock (two medium, two hard). Timers persist across navigation/reload; record a post-sprint reflection.
- **Learning path:** Six original chapters — Foundry, Trailblazer, Architect, Strategist, Specialist and Mastery — cover 27 modules and 288 problems (27 original runnable drills + 261 external references). Learn the concept, practice, pass a two-question checkpoint, and work toward mastery. Star weak areas or reorder your daily queue without changing the curriculum order.
- **XP and milestones:** Easy/medium/hard curated completions earn 10/20/35 XP; passing a module checkpoint earns 25 XP. Levels increase every 100 XP. XP is derived from unique curriculum completions and checkpoints; repeating a click does not earn more. A module clears at 60% of curated problems rounded up, at least one non-easy problem if available, and a passed checkpoint. Mastery requires all curated problems plus the checkpoint. Every module remains accessible. Custom/imported non-curriculum problems do not alter the curated mastery denominator.
- **Themes:** Ember Forge, Winter Lodge, Summer Studio, Web District (superhero-inspired), Arcane Library (wizard-school-inspired), Orbital Station and Noir Detective. All are original palettes and geometric motifs, not licensed artwork. Native staggered transitions and progress motion take inspiration from [Motion Primitives](https://motion-primitives.com), [Magic UI](https://magicui.design), and [Animate UI](https://animate-ui.com). Reduced-motion preferences are respected.
- **Problem bank:** Filter by platform, topic, difficulty or progress; bookmark problems; add an official problem URL with your own hints.
- **Workspace:** Original pattern briefings, three progressively revealed hints, local drafts for Python/JS/Java/C/C++, personal mistake notes, and explicit official submission handoff. The 27 original Forge drills have Python and JavaScript tests and teaching reference solutions.
- **Review queue:** Confidence-based review dates at 1, 3 and 7 days. Choose a lower confidence after an attempt when uncertain. A solved problem can be reviewed without losing its completion.
- **Accounts:** Manage more than one handle per platform; select a handle in an external problem workspace. Each account has independent drafts, verdicts and review dates. Unlinked practice is separate; selecting "Unlinked practice" restores those drafts.
- **Backups:** Export or import a full JSON workspace. No tracking data is committed to GitHub.

## Platform integration — honest boundaries

| Platform | Account tracking | Read results | Write submissions |
| --- | --- | --- | --- |
| LeetCode | Public profile handle, separate local drafts | Self-reported or user-supplied JSON/CSV | Official site only |
| Codeforces | Public handle | Official `user.status` API, up to the latest 1,000 submissions per explicit sync | Official site only |
| GeeksforGeeks | Public handle | Self-reported or user-supplied JSON/CSV | Official site only |
| CodeChef | Public handle | Self-reported or user-supplied JSON/CSV | Official site only |
| AtCoder | Public handle | Self-reported or user-supplied JSON/CSV | Official site only |

LeetCode does not expose a verified supported public API for third-party submissions. Forge does **not** scrape the platform, use session cookies, automatically submit, or claim to alter its official streak. Other platforms without a verified supported submission API use the same manual handoff. A linked profile is not authenticated ownership.

**To have work appear on your platform:** open the official problem, copy your saved draft, paste into the native editor with the required function signature, and submit while signed in. The platform's own judge is the authority. In Forge, record the accepted verdict only after confirming it. For Codeforces, press **Sync history** to import public verdicts automatically. Official streaks are maintained on the original platforms; Forge's heatmap measures local activity and imported events independently.

Codeforces uses [documented API](https://codeforces.com/apiHelp/methods#user.status) with a rate limit. The app makes network requests only on manual Codeforces sync, sends your public handle, and keeps success/failure separate. Upstream errors do not clear your stored progress. It does not download private source code. The public response may contain other tag values; imported problems are mapped to the most relevant available topic.

LeetCode's [Terms of Service](https://leetcode.com/terms/) restrict scraping. Problem statements, tests, and editorial solutions stay on the original platform; Forge uses factual titles, hyperlinks, and independently written pattern guidance. No affiliation with any platform or Striver is implied. Forge's curriculum is independently authored.

### Import your own submission records

Accounts → Import results. Paste JSON/CSV or choose a local file under 1 MB. Paste an array of records such as:

```json
[
  {
    "title": "Two Sum",
    "url": "https://leetcode.com/problems/two-sum/",
    "verdict": "Accepted",
    "timestamp": "2026-01-01T12:00:00Z"
  }
]
```

CSV example (header names are required; quote values containing commas):

```csv
title,url,verdict,timestamp,submissionId
Two Sum,https://leetcode.com/problems/two-sum/,Accepted,2026-01-01T12:00:00Z,sample-1
```

Accepted verdicts ("Accepted", "AC", "OK") are marked completed. Others are attempted. Optional `submissionId` helps deduplicate records. Include timestamp to deduplicate repeated imports reliably; an omitted timestamp uses the import time. Official URLs must match the chosen platform. Imports are self-supplied evidence, not API verification. New references join the problem bank.

## Architecture

```text
Browser (HTML/CSS/JS)                          Python server
 ├─ roadmap / pattern lessons             ┌── GET static catalog and config
 ├─ account-scoped draft editor ───────────┤
 ├─ progress + confidence reviews         ├── POST /api/codeforces/sync
 ├─ local storage + JSON backup           │     └─ Codeforces official API
 └─ optional drill tests ──────────────────└── POST /api/run
                                                └─ trusted local subprocess
External problem link → browser tab → native judge → self-log / sync
```

The server binds to loopback only. POSTs require the same-origin localhost header and JSON; no CORS access is granted. Runner execution is disabled by default.

### Data model

Local storage key `dsa-forge-v1` (preserved for backward compatibility): preferences and selected theme, checkpoints, timed sprint, active account IDs, account list, account+problem verdict records, account+problem+language draft text, notes, bookmarks, custom problem references, local activity events, and imported submission fingerprints. Curriculum updates migrate overlapping custom references to the new canonical problem where possible without overwriting an existing canonical draft/note. Legacy keys remain in exported backups; XP is recalculated from selected profiles. Local browser storage is origin-specific: use the same URL/port and export backups before clearing browsing data. For a different port use `python server.py --port 8766`, but existing browser data is scoped to the original origin.

### Extending the project

- Edit `web/catalog.json` to add topics, original teaching hints, and official links.
- Platform metadata is defined in `web/app.js`. Add adapters only for documented/authorized APIs and keep imported result provenance visible.
- `server.py` contains the standard-library HTTP server, Codeforces adapter and optional test runner.
- Original drills have an explicit `solve(...)` signature, labeled cases, starters and reference solutions. The runner executes only entries from the shipped original catalog.

## Development and verification

```bash
python -m unittest discover -s tests -v
node tests/state.test.cjs
node --check web/app.js
```

Python tests exercise the full original solution bank, wrong-answer handling, the API adapter with mocked upstream results, and same-origin/disabled-runner checks. Node tests check view rendering functions, profile isolation, URL safety, CSV imports, import deduplication and verdict provenance, themes, six-stage progress, checkpoint scoring, XP, timed sessions and custom-reference migration. No real account is needed for these tests. Live Codeforces availability and official-platform submission must be tested from the user's own environment.

## Project limitations

This is a deliberately local-first MVP, not a complete online judge or an automatic platform submission client. The 288-problem curriculum is independently curated, not a copied A-Z sheet and not an exhaustive collection of every interview topic. Titles/reference URLs are curated and may change on their respective platforms. The external judge is authoritative. Java/C/C++ drafts can be saved and submitted on the native platform, but only Python and JavaScript have local runnable drills. The app uses a simple code editor rather than a full language server. Custom external problems require a user-provided official URL. Imported historical records may be incomplete. No personal data is uploaded by default. A sprint counts completions recorded within its time window on its selected profiles; it is not a proctored official contest. Theme palettes are independently designed; the project is not affiliated with any film franchise or training platform.

## License

MIT for this project's original software and curriculum guidance. Third-party platforms retain ownership of their own content and branding.
