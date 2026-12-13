# Project structure

DiskManager uses an Electron desktop host, a React/TypeScript renderer and a separate .NET worker.

| Path | Responsibility |
| --- | --- |
| `src/` | UI assembly, feature pages and renderer state |
| `src/features/` | Analysis, cleanup, duplicates, history, settings and task flows |
| `src/shared/` | Renderer contracts, controls, tables, charts and native-bridge client |
| `desktop/` | Electron entry point, preload, validated IPC, windows, tray and native dialogs |
| `desktop/win32/` | Windows frame integration and its build identity |
| `native/` | Scanning, indexes, history, content verification and file-operation plans |
| `scripts/` | Development, builds, packaging and colocated tooling/integration tests |
| `assets/` | Application identity and derived icons |
| `installer/inno/` | Installer transaction, product metadata and native installer UI |
| `docs/` | Development and verification guidance |

The renderer uses the fixed preload API. The host validates the calling frame and command before passing it to the worker. File operations keep their reviewed plans and execution-time checks in the worker.

| Command | Result |
| --- | --- |
| `pnpm dev` | Build the native worker and open Electron with the local Vite renderer |
| `pnpm dev:renderer` | Run the renderer development server |
| `pnpm check` | Type checks, lint and existing behavior tests |
| `pnpm build` | Production renderer |
| `pnpm build:native` | Native worker and Windows frame dependency checks |
| `pnpm build:app` | Complete Electron application payload |
| `pnpm desktop` | Open the built renderer in Electron |
| `pnpm package` | Build and validate the Inno installer |

Generated frontend output stays in `dist/`, native compiler output in `native/bin/` and `native/obj/`, and the current worker in `native/publish/`. Packaging records, candidate payloads and previous worker outputs stay under `.packaging/`. Isolated fixtures and UI profiles use `.runtime/`. User-facing installers use `installers/`.

Normal data remains under `%APPDATA%\DiskManager`. `--qa-data` selects an isolated absolute directory under `.runtime`; interactive QA uses the real worker with fixture data and leaves NTFS elevation to the explicit authorization case. Development server URLs are accepted only by unpackaged applications on their loopback origin.
