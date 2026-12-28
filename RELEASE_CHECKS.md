# DarkTimer release checks

Use a disposable browser profile with synthetic data. Export a backup before upgrade testing. Never clear a photographer's storage to recover a run.

## Local checks

With Node 24, run the following from the repository root. These commands do not call GitHub Actions.

```sh
set -e
npm ci
npm run lint
for pass in 1 2 3 4 5; do
  npm test -- --pool=vmThreads --maxWorkers=2
done
npm run build
npm run preview
```

Record failures by test name. Compare the build's FilmSearch size and Workbox precache count and size with the baseline. Investigate precache growth above 10%. Inspect the initial page's scripts separately from the service worker's downloads.

| Measurement | Baseline a1132dc | Release candidate |
| --- | ---: | ---: |
| FilmSearch, minified | 512.27 kB | 49.00 kB |
| Workbox precache | 33 files, 1221.89 KiB | 37 files, 1237.85 KiB |

TypeScript and the production build passed. Five consecutive full runs each passed 187 tests across 27 files with two VM workers.

At baseline, the full suite passed 174 tests while the isolated FilmSearch test “clears stale results on pull when offline instead of retrying” failed. A visible result could still be waiting for its IndexedDB write, during which the loading guard rejected the gesture. The regression test now controls the write promise and checks both orders. The provider modules are still precached for offline use. The Manual page loaded neither provider script on boot.

## Production rehearsal

Use the production service worker over HTTPS or local loopback. Wait until installation finishes, then disconnect and reload. Record the device, OS, browser, installation mode, expected result, observed result and pass or issue link for each row.

| Surface | Exercise | Status |
| --- | --- | --- |
| Debian 13, headless Chromium 156, browser tab | Offline reload, chart lookup, saved preset, duplicate batches, compensation, paused reload, rating, notes, draft preservation, repeat and recalculate | Passed with a simulated clock jump to finish |
| Same browser with reduced motion | Inspect phase, remaining time, next agitation and last-phase label after resizing to 390×844, 844×390, 768×1024 and 1024×768 | Within each viewport |
| iPhone, Safari and installed PWA | Gesture audio, sleep, interruption, relaunch, offline cold start, transfer backup across contexts | Pending |
| Android, Chrome and installed PWA | Sound, vibration, denied notifications, unavailable wake lock, rotation, process death and recovery | Pending |
| iPhone and Android, installed PWA | Alerts on: leave a running bath and check the end-time notification, icon mark and tap to return. Lock screen controls on: check progress, Pause and resume while locked, and cue sound. Share a recipe and a backup | Pending |
| Physical tablet | Both orientations, split view, enlarged text, long labels and touch reach in both themes | Pending |
| Assistive technology | Keyboard setup and exits, focus return, phase announcements without second-by-second speech, reduced motion, non-color status, contrast and 44 px controls | Pending |
| Upgrade from previous production | Seed a run, preset, history and chemistry. Defer update until completion, relaunch offline and compare restored records | Pending |

### Repeatability scenario

1. Without a key, find HP5 Plus and ID-11 offline. Check that the source and verification guidance are visible.
2. Use a synthetic 10-minute Developer preset and two identically named batches. Enable automatic counting, choose the second batch and add 10%. Confirm 11:00 before Start.
3. Pause, reload, resume and finish. Check that only the second batch increments, exactly once. Rate the negatives and save notes. Confirm one History entry showing 10:00 → 11:00 and the batch.
4. Type a Manual draft, repeat the last run and exit setup. Verify the draft survived. In History, repeat at 11:00 and recalculate at 10:00. Repeat after changing the preset, deleting the batch and restoring a backup.
5. On each supported device compare a 20-minute foreground run with an independent clock at sampled checkpoints. Target a display within one second and one cue per expected event on each supported, enabled channel. Record unavailable capabilities. Repeat with an app switch across a phase boundary and confirm an overrun appears before advancing.

### Remaining release gates

Observe three regular home developers and two occasional users without coaching. Ask them to find a local result without a key, identify the next action, recover and repeat a compensated run. Record completion, wrong taps, time and hesitation. Use synthetic data and obtain consent before screen capture. At least four of five should independently complete local lookup and repeat correctly. Retest failed tasks.

Block release for any lost or duplicate history, wrong batch, silent reset or repeated compensation. Test rollback only on a copy. Earlier readers can drop new fields, so prefer a forward fix and disable the affected action if necessary. Validate a preview before production.
