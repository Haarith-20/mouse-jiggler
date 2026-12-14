# Mouse Jiggler

A 100% free, zero-database, **cross-OS** Keep-Awake & Mouse/Keyboard Jiggler tool that actually moves your **physical OS cursor** across **Windows, macOS, and Linux**, and also runs as a standalone **Vercel web app**.

## How Cross-OS Physical Cursor Movement Works

| Mode | How to Run | What It Controls |
| :--- | :--- | :--- |
| **Desktop / Connected Hybrid (Windows, macOS, Linux)** | `npm run desktop` (or `npm run agent` alongside the Vercel web URL) | Moves the **actual physical OS cursor**, dispatches OS keys (`F15` / `Shift` / `ScrollLock`), and holds OS sleep assertions via `koffi` FFI (`user32.dll` `SendInput` on Windows, `CoreGraphics` + `caffeinate` on macOS, `XTest` / `xdotool` / `ydotool` + `systemd-inhibit` on Linux). |
| **Headless CLI (All OSes)** | `npm run headless -- --mode both --interval 300 --duration 3600` | Runs the cross-OS cursor/keyboard jiggler directly in terminal with no browser window. |
| **Pure Browser / Vercel Web Mode** | Open the Vercel site (no local agent needed) | Uses **Screen Wake Lock API**, **1 FPS Silent Media Fallback**, **Picture-in-Picture**, and **Web Worker + Web Locks** anti-throttling to keep devices awake on any browser or mobile device. |

## Features

- **Zero C++ Compilation**: Uses `koffi` prebuilt FFI binaries for Windows (`x64`/`arm64`), macOS (`Intel`/`Apple Silicon`), and Linux (`x64`/`arm64`).
- **Customizable Controls**:
  - **On / Off Master Switch** with live elapsed time, remaining limit countdown, and next-pulse countdown.
  - **Input Modes**: `Mouse`, `Keyboard` (`F15`, `Shift`, `ScrollLock`), or `Both`.
  - **Flexible Intervals**: `10s` to `30m` presets or custom seconds/minutes, plus optional `±15%` natural jitter.
  - **Session Time Limits**: `Unlimited`, `30m`, `1h`, `2h`, `4h`, `8h`, or custom hours/minutes auto-stop.
- **PWA + Vercel Ready**: Static Vite build with `vercel.json` and Chrome Private Network Access (`Access-Control-Allow-Private-Network: true`) so the hosted Vercel UI can control your local OS cursor bridge on `http://127.0.0.1:47891`.

## Local Setup & Commands

```bash
npm install
npm run desktop    # Build + start cross-OS cursor bridge + open UI in browser
npm run agent      # Start only the cross-OS cursor bridge (pair with Vercel URL)
npm run headless   # Run pure terminal cross-OS jiggler
npm run typecheck
npm test
npm run build
```

## Deploy Web UI to Vercel

1. Import `Haarith-20/Mouse-Jiggler` in [Vercel](https://vercel.com/new).
2. Framework preset: **Vite** (`npm run build`, output directory: `dist`).
3. Click **Deploy** — zero environment variables or paid tiers required.
