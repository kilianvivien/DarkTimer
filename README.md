<div align="center">

<img src="public/pwa-192x192.png" alt="DarkTimer icon" width="88" height="88" />

# DarkTimer

**A darkroom timer for developing film at home.**

Build or look up a recipe, then run a guided multi-phase timer with agitation cues.
Install the PWA for offline use. Live recipe requests are optional.

[**Open DarkTimer →**](https://darktimer.vercel.app)

[![License: MIT](https://img.shields.io/badge/license-MIT-ff4a36?style=flat-square)](LICENSE)
![PWA](https://img.shields.io/badge/PWA-installable-111111?style=flat-square)
![Offline](https://img.shields.io/badge/works-offline-111111?style=flat-square)
![No account](https://img.shields.io/badge/account-none-111111?style=flat-square)

<br />

<img src=".github/assets/screenshots.png" alt="DarkTimer screenshots: the running timer in the safelight theme, the full-screen agitation cue, the recipe library, and the visual guide" width="820" />

</div>

## Features

| | |
|---|---|
| **Timer** | Multi-phase countdowns with agitation and phase-end cues by sound, a screen that lights up red, vibration, and notification. Keeps the screen awake, runs fullscreen, and resumes an interrupted session. |
| **Safelight theme** | Switches the whole interface to deep red on black, from the **Safelight** switch in the header or the timer controls. |
| **Recipes** | Build one by hand, search the built-in development chart, or ask Gemini or Mistral with your own API key. |
| **Library** | Save presets, each shown as a small dial of its baths, and share them as a link. Filter History by film and developer. New runs show the base recipe, scheduled times, batch and phase events. Older records show only the base recipe. |
| **Roll notes** | Rate the negatives from each session (thin, good, dense), add notes, and re-run or save the recipe. |
| **Chemistry** | Track developer and fixer batches by mix date, expiry, capacity, and roll count, with optional reuse compensation. |
| **On your phone** | End-time notification when you leave a running bath, optional lock screen controls, share sheet, and app shortcuts. See [what works where](#on-your-phone). |
| **Backup** | Export presets, history, chemistry, and settings to a JSON file and restore them on another device. |

## The timer

DarkTimer runs any sequence of phases, such as Developer, Stop Bath, Fixer, Blix, and Wash.

- **A dial per bath:** the ring empties as the bath runs, and a hand crosses a mark each time agitation is due
- **Agitation** every minute, every 30 seconds, or stand, changeable mid-phase
- **An agitation cue you cannot miss:** the whole screen turns red for ten seconds, or only its border or the dial
- **Cues you can tell apart in the dark:** a 440 Hz beep and a short double pulse for agitation, an 880 Hz beep and one long pulse for phase end
- **Pre-start countdown** of 0, 5, or 10 seconds before each phase
- **Yolo Run** to move through every phase automatically
- **Controls** for immediate pause, mute, and confirmed reset or skip (also available by swiping left)
- **Developer compensation** from a custom percentage or a matching chemistry record

Use **Test cues** before starting. Beeps are scheduled on the browser audio clock. Screen lock, switching apps and power saving can interrupt timers or silence cues. Wake lock, vibration, fullscreen and notifications depend on the browser.

Start locks the schedule. Cancelling the first countdown returns to setup. Both exits offer **Continue**, **Save and leave** to pause for later, or **End run** to log an interruption. If a phase boundary passes while hidden or the timer is at least five seconds late, check the overrun and acknowledge the next step. The app cannot detect a chemical change.

Choose a matching developer batch or continue untracked. Automatic counting is optional and applies once on completion. Skipping Developer requires confirmation to count it. Rate negatives and add notes now or later in History. **Repeat these times** keeps compensation included, while **Recalculate from recipe** starts with base durations. Neither repeats pauses or skips.

## Recipes

**Manual builder.** Create black and white or colour (negative and slide) recipes with film, developer, dilution, ISO, temperature, phase durations, and agitation. Start one straight away or save it as a preset.

**Lookup.** In **Find**, **Find times** checks the bundled chart and both providers’ matching cached results without a key or a network request. On a miss, carry the details into Manual. With an unlocked key and a connection, **Ask Gemini** or **Ask Mistral** sends film, developer, dilution, ISO, process, temperature and relevant chart references to that provider. Live retries, including a labelled pull to retry, repeat that request. Verify estimates and cached results before use.

> [!WARNING]
> Chart and AI times are starting points, not authoritative processing instructions. Check anything that matters against the current datasheets from the film and chemistry manufacturers.

## Privacy and offline use

DarkTimer has no account and no backend. Recipes, settings, chemistry, history, and cached lookups live in IndexedDB on your device.

- **API keys** go straight from your browser to the provider you chose. Keep them for the current session only, or save them in a local vault encrypted with a passphrase.
- **Backups** exclude keys, lookup cache and active timers. Version 2 preserves run details and the importer still accepts version 1. Finish your run and export a copy before upgrading.
- **Offline**, everything works except a new live AI lookup. The built-in chart and previously cached results remain available.

> [!NOTE]
> On iOS, Safari and the Home Screen app use separate storage, and shared recipe links open in Safari. To move your data from one to the other, export a backup in Settings → History & Data and restore it on the other side.

## Install

DarkTimer runs in any modern browser, and installing it gives the most app-like timer.

| Platform | How |
|---|---|
| **iPhone, iPad** | Open the site in Safari, tap **Share → Add to Home Screen**, then launch it from the Home Screen. |
| **Android, desktop Chrome or Edge** | Use the browser's install button, or **Install DarkTimer** in its menu. |

### On your phone

Turn on notifications and lock screen controls in **Settings → Alerts & Cues**. Browsers differ, so try both before relying on them for a roll. Lock screen controls stop any music that is playing.

| Feature | iPhone and iPad | Android |
| --- | --- | --- |
| Notification with the end time when you leave the app | Home Screen app | Yes |
| Icon marked while a bath is running | Home Screen app | With the notification |
| Bath, progress and Pause on the lock screen (off by default) | Yes | Yes |
| Share a recipe as text and a link that opens it | Yes | Yes |
| Backup through the share sheet | Yes | If the browser accepts the file, otherwise a download |
| Hold the icon for New Timer, Repeat last run, Find, Library | No | Yes |
| Vibration cues | No | Yes |

A shared link carries the recipe after the `#`, which browsers do not send to the server.

## Development

Requires a current Node.js LTS release (22.12+ or 24). No API key is needed for manual recipes or the built-in chart.

```bash
npm ci
npm run dev
```

If `npm ci` reports that the lockfile is out of sync (seen with npm 10), run `npm install --no-package-lock` instead.

The dev server runs at [localhost:3000](http://localhost:3000) and is reachable from other devices on your network, which is handy for testing on a phone.

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run lint` | Type check with TypeScript |
| `npm run test` | Run the Vitest suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run build` | Build the production PWA into `dist/` |
| `npm run preview` | Serve the production build locally |

### Project layout

```
src/
  components/   UI: timer, recipe builder, library, chemistry, settings, assistant
  hooks/        React hooks: stored data, API key session, background alerts, lock screen
  services/     Storage (IndexedDB), backup, recipes, dev chart, sharing, notifications, AI providers, PWA
  lib/          Small utilities and shared motion presets
```

### Stack

React 19 · Vite 8 · TypeScript · Tailwind CSS v4 · Motion · IndexedDB (`idb`) · Vitest · vite-plugin-pwa

DarkTimer is a web-only PWA deployed on Vercel. There is no native wrapper and no server component.

## License

MIT. See [LICENSE](LICENSE).
