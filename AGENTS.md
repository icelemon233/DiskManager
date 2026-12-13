# DiskManager

Cinna-series Windows disk-space analyzer. Product name DiskManager, developer Cinna, app ID local.cinna.diskmanager. Use uni-your-app with existing private preferences; this project's design conventions and configuration take precedence. Follow natural-writing for prose.

## Boundaries

- React and strict TypeScript render the interface. Electron owns window, tray, dialogs and IPC validation.
- The .NET worker owns scanning, SQLite indexes, history, duplicate verification, cache rules and file-operation plans. Startup and ordinary scans run without elevation. Only the explicit NTFS fast-scan action requests UAC for a read-only helper, reused for the application session through authenticated current-user named pipes.
- All displayed scan data is real. Report partial scans and unsupported metadata. Keep immutable historical snapshots separate from the current index.
- File mutations use a preview plan, native confirmation and execution-time identity checks. Protect system locations, app data and link traversal. Permanent deletion is a separate confirmed action. Test mutations only on disposable fixtures.
- Keep large indexes in the worker. UI queries are bounded and virtualized. Jobs have cancellation and terminal states.
- User-visible tasks group explicit parent/child job IDs. Scan results become usable before persistence finishes; final completion waits for required child stages. Failed tasks stay in the current session list after acknowledgement, and errors are acknowledged only when their expanded details are actually visible.
- Use Cinna semantic theme tokens and shared shell/installer implementations. Identity artwork shows Cinna with disk-analysis equipment.
- Avoid unnecessary secondary labels and descriptions. Let layout and primary controls communicate structure. Keep information needed for scope, permissions, destructive actions and failure recovery at the relevant action.

## Validation

工程目录与统一开发、构建和打包入口见 `docs/project-structure.md`。`pnpm dev` 打开真实 Electron 宿主，`pnpm build:app` 生成完整载荷，`pnpm package` 生成安装包。隔离 UI 资料使用 `.runtime/` 下的 `--qa-data`，NTFS 提权通过显式授权用例验证。

`pnpm typecheck`, `pnpm build`, `dotnet build native/DiskManager.Native.csproj`, native `--self-test`, `node scripts/integration.mjs`, real Electron window QA and installer tests. Development .NET SDK is discovered via DOTNET_ROOT or installed SDK paths. No machine-specific SDK path in published runtime.

First release implements the complete scope in docs/specification.md. The public repository is icelemon233/DiskManager, with Windows installers distributed through Releases. Remote publication follows the user's authorization for the active task. Preserve user files and unrelated projects.
