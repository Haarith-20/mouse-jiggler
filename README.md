# Mouse Jiggler

A 100% free, zero-backend, cross-browser **Keep-Awake & Mouse/Keyboard Activity Simulator** built with React, TypeScript, and Vite.

## Features

- **Zero Cost & Zero Backend**: Pure client-side React + TypeScript static app, ready for Vercel or GitHub Pages.
- **Multi-Layer Keep-Awake Engine**:
  - **Screen Wake Lock API (`navigator.wakeLock`)** with automatic `visibilitychange` re-acquisition.
  - **Low-Overhead Silent Media Fallback** (`1 FPS` tiny looping video + silent `AudioBufferSourceNode`) for browsers without Wake Lock support.
  - **Picture-in-Picture (PiP) Mini-Window** (`Document Picture-in-Picture` with `<video>` PiP fallback) to keep the wake lock active while switching tabs or minimizing.
  - **Web Worker Background Timer + Web Locks (`navigator.locks`)** to avoid background-tab throttling.
- **Customizable Controls**:
  - **On / Off Master Control** with live elapsed time, remaining timer, and next-pulse countdown.
  - **Input Modes**: `Mouse`, `Keyboard` (`F15`, `Shift`, `ScrollLock`), or `Both`.
  - **Flexible Intervals**: `10s` to `30m` presets or custom seconds/minutes, plus optional `±15%` natural jitter.
  - **Session Time Limits**: `Unlimited`, `30m`, `1h`, `2h`, `4h`, `8h`, or custom hours/minutes auto-stop.
- **Optional Local OS Script Generator**: Generates tailored 1-click copyable/downloadable PowerShell (`Windows`), `caffeinate` (`macOS`), or `xdotool` (`Linux`) scripts when true physical OS cursor movement outside the browser sandbox is needed.

## Local Development & Testing

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

## Deploy to Vercel

1. Import this repository (`Haarith-20/Mouse-Jiggler`) in [Vercel](https://vercel.com/new).
2. Framework preset: **Vite** (`npm run build`, output directory: `dist`).
3. Click **Deploy** — zero environment variables or paid tiers required.
