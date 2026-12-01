# 05 — Development, test, and measurement plan

## 1. Running heavy jobs

The tests were developed on a machine shared with other heavy workloads.

- Light work is fine at any time: editing, docs, unit tests of `detector.js`
  under plain gjs, `gnome-extensions pack`, `make shexli`.
- A headless or nested gnome-shell run, a performance measurement or a soak
  test is heavy. Schedule it so it doesn't overlap other heavy work, both for
  their sake and so the timings mean something.
- Run one heavy job at a time. Run long jobs detached
  (`nohup setsid … > log 2>&1 & disown`) and poll the log file, not the
  process list.
- Bound every shell run with
  `scripts/watchdog -s WALL -m RSS_KB -c CPU -S label -- cmd`.
- Kill only with `scripts/safekill PID`, never with `pkill -f`: a pattern can
  match processes that aren't yours to kill.
- `run-spike.sh` puts its throwaway XDG dirs under `SCRATCH` (default
  `/tmp/mt-$UID`). The directory must belong to you, and its path must be
  short, because the Wayland socket path has to fit in 108 bytes.

## 2. Spikes, before writing the real code

Each spike is a throwaway headless run that answers one question.

| Spike | Question | Pass criterion |
|---|---|---|
| S1 | Does `position-invalidated` fire for **virtual-device** motion in a headless shell, and how often? | The signal count roughly equals the number of injected events, and nothing fires when idle. |
| S2 | Do `get_sprite()` and `get_hot()` return a texture in headless mode, and does `inhibit_cursor_visibility` change `get_pointer_visible()`? | A non-null texture, and the visibility state toggles. |
| S3 | What texture size does the sprite have, and how does it look at 4× with trilinear filtering? Is a higher-resolution source available? | A screenshot is produced, and the decision is recorded. |
| S4 | Can an automation script inject pointer motion? (`Clutter.get_default_backend().get_default_seat().create_virtual_device(POINTER_DEVICE)` then `notify_absolute_motion`) | A scripted shake triggers the extension. |

## 3. Test layers

1. **Unit tests (`make test-unit`).** `gjs -m tests/detector_test.js`. Pure
   math and fast. Run them freely.
   - A sine shake at different amplitudes and frequencies must trigger, and
     the scale must increase monotonically with speed.
   - A straight fast flick, slow circles, tremor under MIN_LEG, and a slow
     back-and-forth must not trigger.
   - Hostile input must not throw and must not loop: dt=0, time going
     backwards, NaN, coordinates of ±1e9, negative coordinates.
2. **Integration tests (`make test-shell`, heavy, see §1).**
   `gnome-shell-test-tool --headless --extension build/mouse-tickler.zip
   tests/shell/shake.js`. The script injects motion through a virtual pointer
   and asserts the following:
   - the actor appears, the scale goes above 1, and the hotspot stays on the
     pointer position to within 1 px;
   - after the shake stops, the extension deactivates within STILL + 1 s;
   - `get_pointer_visible()` is true again after every scenario (R1);
   - nothing triggers while a button is held, while the cursor is hidden, or
     during a fullscreen test window;
   - the safety cap fires during an artificial 10 s shake.
3. **Soak test (`make soak`, long and heavy).** 1,000 enable/disable
   cycles plus 10 minutes of random motion. Assert that RSS growth is under
   1 MB, that there are no journal errors, and that the cursor ends visible.

## 4. Performance measurement (doc 03 §6 budget)

Compare against the same scenario with Jiggle (GNOME 46 port, metadata
patched to 50) and with no extension. Run all three in the headless shell.

| Metric | How |
|---|---|
| Idle wake-ups | Leave the pointer still for 60 s. Use `perf stat -e sched:sched_switch` on the gnome-shell PID if it is permitted; otherwise compare per-thread `/proc/PID/stat` utime+stime deltas. Also count our callbacks with a debug counter. |
| CPU while shaking | Script 30 s of shaking and record the utime/stime delta of the shell process. |
| Frame timing | Use the `gnome-shell-test-tool` perf events (`--perf-output`), which include frame-time statistics. |
| Memory | Gnome-shell RSS before and after the soak test. |

Caveat: a headless shell may render with llvmpipe (on the CPU), which
inflates rendering cost. Compare the three configurations against each other,
not against an absolute number. Record which renderer was used.

## 5. Milestones

| M | Deliverable | Gate |
|---|---|---|
| M0 | Design docs (this set) | User review |
| M1 | Spikes S1–S4, results added to doc 02 | **Done 2026-10-07** (doc 02 §6) |
| M2 | `detector.js` with unit tests | **Done 2026-10-07**: 23 tests, each one checked by sabotage |
| M3 | `extension.js`, `sprite.js`, schema; integration tests | **Done 2026-10-07**: 20 shell checks, including a 600-cycle enable/disable soak |
| M4 | `prefs.js`, packaging, lint | **Done**: the prefs window opens in a headless shell with no errors from our code (spike `s6-prefs.js`). `make shexli` (the EGO review linter) is clean. ESLint is not set up. |
| M5 | Performance comparison and soak test | **Done 2026-10-07**, see §7 |
| M6 | The user installs it on their own desktop | Recovery playbook (doc 04 §3) acknowledged |

## 6. Lessons from the first integration runs (2026-10-07)

- `ClutterVirtualInputDevice.notify_button()` takes **Clutter** button
  numbers (`Clutter.BUTTON_PRIMARY`), not evdev codes. With `0x110` the press
  was silently dropped. Once the button number was right, `global.get_pointer()`
  returned the button masks correctly (spike `s5-buttons.js`).
- `GLib.timeout_add_seconds` is deliberately coarse and fired the safety cap
  at 5.6 s. `timeout_add(5000)` is exact.
- The shell's exit code is unreliable: the perf helper's teardown can race.
  `make test-shell` judges success from the script's own `RESULT OK` line.
- RSS after GC across 800 enable/disable cycles grows about 5.7 MB over the
  first ~400 cycles and then stays flat (+0.2 MB over the last 400). The same
  shaking without enable/disable (`MT_CONTROL=1`) stays flat. This is one-time
  warm-up in GJS/GObject, not a leak. The soak check therefore looks only at
  the last 300 of 600 cycles. Later runs showed that the shell's allocator
  sometimes steps up 1–2 MB once in that stretch, with or without this
  change, so the check takes the median of the three 100-cycle increments
  and requires it to be under 512 kB (a steady leak of 5 kB per cycle
  fails).
- Size: the JS totals 518 lines (detector 183, extension 188, sprite 99,
  prefs 48). That is over the 400-line target in doc 03 §1, mostly because of
  comments and defensive code. Accepted for now and to be revisited in review.

## 7. Performance results (M5, 2026-10-07)

Raw data: `docs/results/perf-2026-10-07.txt`. Produced by
`tests/perf-compare.sh`: 3 interleaved rounds of {no extension,
mouse-tickler, Jiggle}, each a headless gnome-shell 50.1 running
`tests/shell/perf.js` with 20 s phases. "Shaking" means 1 s of shaking
followed by 1 s still, repeated. CPU is gnome-shell's utime+stime across all
threads. Wake-ups are context switches of the main thread.

| Phase | No extension | mouse-tickler | Jiggle (GNOME 46 port) |
|---|---|---|---|
| Idle | 6.0 ms/s, 3.3 wake-ups/s | **4.0 ms/s, 2.3/s** | 20.0 ms/s, **132.6/s** |
| Moving, no shake | 61.5 ms/s, 237/s | **58.5 ms/s, 233/s** | 86.0 ms/s, 472/s |
| Shaking (50 % of the time) | 26.4 ms/s, 111/s | 37.9 ms/s, 147/s | 45.4 ms/s, 295/s |
| Idle after use | 0.5 ms/s, 0.5/s | 1.0 ms/s, 0.9/s | 4.0 ms/s, 30.9/s |

What the numbers show:

- **Idle and plain motion:** mouse-tickler cannot be told apart from having
  no extension; the differences are smaller than the run-to-run noise. Jiggle
  adds about 130 wake-ups per second at idle, forever. This confirms the
  survey's diagnosis (doc 01 §3).
- **While the effect is showing:** mouse-tickler adds about 11 ms/s (about 1 %
  of one core, median). The spread is wide (22–58 ms/s). This is mostly
  compositing the enlarged cursor, which the headless shell does **on the
  CPU** (llvmpipe, "surfaceless renderer without GPU"). On real hardware that
  work moves to the GPU.
- **Jiggle is broken on GNOME 50.** As soon as a shake is detected it throws
  `TypeError: CursorTracker.get_for_display is not a function`, so its
  "shaking" number does not include any drawing at all.
- **Caveats:** the machine was running other heavy workloads at the same time,
  and the clock-tick resolution is 0.5 ms/s per 20 s phase. Compare the columns
  with each other, not with absolute numbers.
