# Editor services

Hyecode currently uses its built-in tokenizer and `@babel/parser` for JavaScript/TypeScript syntax analysis and diagnostics. Other supported languages use the local tokenizer and project-level checks.

Autocomplete and IntelliSense are powered by `src/suggestionEngine.js` and the offline `src/catalog.js` data. The same language catalog is exposed in Offline Help through `src/offlineCatalog.js`.

Tree-sitter and the WebSocket LSP client were removed from the frontend startup path. Multiline foldable-range detection is derived locally from bracket pairs, HTML/XML-style element pairs, and indentation-based blocks for supported indentation languages.
