# KioskLens Studio Desktop

Electron + React + TypeScript desktop workspace for KioskLens. The default
provider is a simulated Kiosk IV so the UI can be developed without hardware;
set `KIOSKLENS_SOURCE=physical` to use the read-only `node-hid` adapter in
Electron Main. Native APIs are never exposed to the renderer.

## Run

From the repository root, preferably from WSL when the Windows path contains
`&`:

```powershell
npm install
npm run dev
```

Create a production bundle with `npm run build:desktop`. The renderer receives only the
typed methods exposed by `preload.ts`; `contextIsolation`, `sandbox` and
`nodeIntegration: false` are enabled.

## Current screens

The dashboard shows masked device information, RKI/KSN state, response-time
chart, automatic diagnostics and captured TX/RX command logs. All simulator
responses are synthetic and contain no production credentials or payment data.
