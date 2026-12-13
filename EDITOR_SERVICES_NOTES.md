# Hyecode editor services: Tree-sitter and LSP

## Tree-sitter
Hyecode now has a lazy WebAssembly Tree-sitter service. Grammar loading is demand-driven and currently maps JavaScript, JSX/TSX, TypeScript, Python, Go, Java, C, C++, C#, Bash, Ruby, JSON, HTML, CSS, PHP, Kotlin, Dart, YAML and TOML. The parser returns syntax-tree error nodes, document symbols and candidate fold ranges. Existing editor tokenization remains as a compatibility fallback and is not yet replaced by Tree-sitter highlight queries.

## Code folding status
The Tree-sitter service now computes nested, multi-line fold ranges. The current textarea-backed editor still needs the visual fold projection and cursor/selection offset mapping before interactive collapse can safely be enabled. Hiding lines only in the highlight layer would desynchronize the native textarea caret, so the implementation deliberately does not fake a fold control that breaks editing.

## Language Server Protocol
`src/services/lspClient.js` implements JSON-RPC initialize, document open/change, diagnostics, completion, definition, references and document-symbol requests over WebSocket. Configure `VITE_LSP_WEBSOCKET_URL` to point to a WebSocket-to-LSP bridge. Hyecode does not bundle language-server processes; each language server and its workspace filesystem bridge must be hosted by that endpoint. Without the endpoint, the existing local editor features continue to work.

The bridge must accept JSON-RPC messages as WebSocket text frames and return JSON-RPC response/notification frames. A production bridge should isolate workspaces, enforce file access boundaries, and avoid exposing arbitrary filesystem paths or shell execution.

## Archive extraction
Android's `ZipExtraction` Capacitor plugin retains the existing `extractZip` method and adds `extractArchive` for ZIP, 7z, RAR, TAR, GZ and TAR.GZ/TGZ. Content URIs are staged to the app cache to support seekable 7z/RAR readers. Extraction rejects traversal paths, link entries for TAR/RAR, collisions and excessive entry/output sizes; failed extractions roll back files created by the operation. Password-protected RAR is explicitly rejected until a password UI is added. Browser fallback remains ZIP-only.
