# mouse-tickler: a lean "shake to find cursor" GNOME Shell extension

A clean-room rewrite of github.com/mattpass/jiggle for GNOME Shell 50
(Wayland only). The design is in `docs/design/` (README.md is the index).
Machine-specific rules, if any, are in `CLAUDE.local.md` (untracked).

## Situation index: when you are about to X, read or do Y first

| about to… | do / read |
|---|---|
| kill any process | `scripts/safekill PID` (it kills the process group and the tree). Never use `pkill -f` or `pgrep -f`. |
| run a gnome-shell (headless or nested), a soak test, or anything that could hang or allocate without limit | docs/design/05-dev-and-test-plan.md §1, then run it under `scripts/watchdog`, detached (`nohup setsid … > log 2>&1 & disown`), and poll the log |
| touch the hot path (motion handler, frame callback, detector) | docs/design/03-architecture.md §6 budget: no allocation, no loops that depend on input, no GSettings reads |
| inhibit or hide the cursor | docs/design/04-risk-assessment.md R1: exactly one guarded inhibit, released in `finally` and in `disable()` |
| add a feature or setting | check it against the non-goals in doc 03 §1 and the 400-line target |
| ship a zip to EGO | `make test-unit`, `make test-shell`, `make shexli` (must be clean) |
| `cd` somewhere | use absolute paths or `git -C`. A `cd` persists between commands. |

## Conventions

- ES modules, GNOME 45+ extension API, and EGO review guidelines (doc 02 §2).
- Commit when the user asks. Branch off `main` for feature work.
