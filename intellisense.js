/* Offline project-aware IntelliSense for Monaco. Suggestions are passive until the user selects one. */
import { buildRankedSuggestions, collectProjectSymbols } from './suggestionEngine.js'

const SUPPORTED = ['javascript','typescript','html','css','scss','less','json','jsonc','python','java','kotlin','c','cpp','csharp','go','rust','php','sql','xml','yaml','shell','powershell','ruby','swift','dart','markdown','graphql','groovy','lua','r','sol','hcl','dockerfile','makefile','toml','ini','bat','elixir','erlang','clojure','scala','astro','protobuf','vue','svelte']
const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const normalizePath = value => String(value || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '')
const basename = value => normalizePath(value).split('/').pop() || value
const isCodeFile = file => file?.type === 'file' && typeof file.content === 'string' && !file.binary && !file.unreadable
const languageForName = name => {
  const ext = String(name || '').toLowerCase().split('.').pop()
  const map = { js:'javascript',jsx:'javascript',mjs:'javascript',cjs:'javascript',ts:'typescript',tsx:'typescript',mts:'typescript',cts:'typescript',html:'html',htm:'html',css:'css',scss:'scss',sass:'scss',less:'less',json:'json',jsonc:'jsonc',py:'python',pyw:'python',java:'java',kt:'kotlin',kts:'kotlin',c:'c',h:'c',cc:'cpp',cpp:'cpp',cxx:'cpp',hpp:'cpp',cs:'csharp',go:'go',rs:'rust',php:'php',rb:'ruby',swift:'swift',dart:'dart',sql:'sql',xml:'xml',svg:'xml',yaml:'yaml',yml:'yaml',sh:'shell',bash:'shell',zsh:'shell',ps1:'powershell',md:'markdown',mdx:'markdown',graphql:'graphql',gql:'graphql',gradle:'groovy',groovy:'groovy',lua:'lua',r:'r',sol:'sol',tf:'hcl',hcl:'hcl',toml:'toml',ini:'ini',vue:'html',svelte:'html',bat:'bat',cmd:'bat',ex:'elixir',exs:'elixir',erl:'erlang',clj:'clojure',scala:'scala',astro:'astro',proto:'protobuf',dockerfile:'dockerfile',makefile:'makefile',mk:'makefile' }
  return map[ext] || (ext === 'dockerfile' || ext === 'makefile' ? ext : 'plaintext')
}

function getSymbols(file) {
  const language = file?.language || languageForName(file?.name)
  return collectProjectSymbols(file, file?.content || '', language)
}

export function getHyecodeModelUriPath(file, workspaceRoot = '') {
  const normalize = value => String(value || '').replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/$/, '')
  const root = normalize(workspaceRoot)
  const rawPath = String(file?.path || '')
  const isTemporaryPath = rawPath.startsWith('temporary://')
  const filePath = normalize(isTemporaryPath ? rawPath.slice('temporary://'.length) : rawPath)
  const name = String(file?.name || basename(filePath) || 'untitled').replace(/[\\/]/g, '_')
  let relative = ''

  if (file?.temporary || isTemporaryPath) {
    relative = `__temporary__/${String(file?.id || 'temp')}-${name}`
  } else if (root && filePath.startsWith(`${root}/`)) {
    relative = filePath.slice(root.length + 1)
  } else if (filePath && !filePath.startsWith('/') && !/^file:/i.test(filePath)) {
    relative = filePath
  } else if (file?.id) {
    relative = `__external__/${String(file.id)}-${name}`
  } else {
    relative = name
  }

  const encoded = relative.split('/').filter(Boolean).map(segment => encodeURIComponent(segment)).join('/')
  return `file:///hyecode/${encoded || 'untitled'}`
}

function modelUriFor(monaco, file, workspaceRoot = '') {
  return monaco.Uri.parse(getHyecodeModelUriPath(file, workspaceRoot))
}

export function registerHyecodeIntelliSense(monaco, { getFiles, getActiveFile, getWorkspacePath, setActiveFile }) {
  const disposables = []
  const push = disposable => { if (disposable?.dispose) disposables.push(disposable) }
  const completionKind = monaco.languages.CompletionItemKind
  const knownLanguages = new Set(monaco.languages.getLanguages().map(item => item.id))
  const typescriptApi = monaco.languages.typescript
  if (typescriptApi?.typescriptDefaults && typescriptApi?.javascriptDefaults) {
    const ts = typescriptApi
    const compilerOptions = {
      target: ts.ScriptTarget.ES2022,
      allowJs: true,
      checkJs: false,
      allowNonTsExtensions: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.NodeJs ?? ts.ModuleResolutionKind.Node10,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      strict: false,
      noEmit: true,
      baseUrl: '/hyecode',
      paths: { '*': ['*'] },
    }
    ts.typescriptDefaults.setCompilerOptions(compilerOptions)
    ts.javascriptDefaults.setCompilerOptions(compilerOptions)
    ts.typescriptDefaults.setEagerModelSync(true)
    ts.javascriptDefaults.setEagerModelSync(true)
    ts.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false, noSuggestionDiagnostics: false })
    ts.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false, noSuggestionDiagnostics: false })
  }
  for (const language of SUPPORTED) {
    if (!knownLanguages.has(language)) {
      try { monaco.languages.register({ id: language }); knownLanguages.add(language) } catch { /* A language may have been registered by another editor extension. */ }
    }
  }
  const allFiles = () => (getFiles() || []).filter(isCodeFile)
  const rootPath = () => getWorkspacePath?.() || ''
  const fileForUri = uri => allFiles().find(file => modelUriFor(monaco, file, rootPath()).toString() === uri.toString())
  const sourceEntries = () => allFiles().map(file => ({ file, symbols: getSymbols(file) }))
  const wordAt = (model, position) => {
    const word = model.getWordAtPosition(position)
    return word ? { name: word.word, range: new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn) } : null
  }
  const kindFor = kind => ({
    Keyword: completionKind.Keyword, Operator: completionKind.Operator, Function: completionKind.Function,
    API: completionKind.Method, Snippet: completionKind.Snippet, Tag: completionKind.Struct,
    Attribute: completionKind.Property, Property: completionKind.Property, Value: completionKind.Value,
    Type: completionKind.Class, Class: completionKind.Class, Variable: completionKind.Variable,
    Import: completionKind.Module, Component: completionKind.Class, File: completionKind.File,
    Export: completionKind.Reference, Declaration: completionKind.Variable,
  }[kind] || completionKind.Text)

  const syncWorkspaceModels = () => {
    const active = getActiveFile()
    const keep = new Set()
    for (const file of allFiles()) {
      const uri = modelUriFor(monaco, file, rootPath())
      keep.add(uri.toString())
      let model = monaco.editor.getModel(uri)
      if (!model) {
        try { model = monaco.editor.createModel(file.content || '', file.language || languageForName(file.name), uri) } catch { model = monaco.editor.getModel(uri) }
      } else if (file.id !== active?.id && model.getValue() !== (file.content || '')) model.setValue(file.content || '')
    }
    for (const model of monaco.editor.getModels()) if (model.uri.path.startsWith('/hyecode/') && !keep.has(model.uri.toString())) model.dispose()
  }
  syncWorkspaceModels()

  for (const language of SUPPORTED) push(monaco.languages.registerCompletionItemProvider(language, {
    triggerCharacters: ['.','/','"',"'",'<','@',':'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position)
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn)
      const active = fileForUri(model.uri) || getActiveFile()
      const prefix = model.getValueInRange(new monaco.Range(position.lineNumber, 1, position.lineNumber, position.column))
      const currentFile = active ? { ...active, content: model.getValue() } : active
      const projectFiles = allFiles().map(file => file.id === currentFile?.id ? currentFile : file)
      const ranked = buildRankedSuggestions({
        language, prefix, word: word.word || '', currentFile,
        files: projectFiles, limit: 70, cursorOffset: model.getOffsetAt(position),
      })
      const suggestions = ranked.map(item => ({
        label: item.label,
        kind: kindFor(item.kind),
        detail: item.detail || item.kind,
        filterText: item.filterText || item.label,
        sortText: item.sortText,
        insertText: item.insertText,
        insertTextRules: item.kind === 'Snippet' ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
        range,
        // Deliberately no additionalTextEdits or automatic edits: selecting a row is the only insertion path.
        preselect: false,
      }))
      return { suggestions }
    },
  }))

  // Monaco already ships the TypeScript language service for JavaScript and
  // TypeScript. Use it for semantic definitions/references/rename; the local
  // regex fallback is only used for languages without that service.
  const fallbackLanguages = SUPPORTED.filter(language => !['javascript','typescript'].includes(language))
  for (const language of fallbackLanguages) push(monaco.languages.registerDefinitionProvider(language, {
    provideDefinition(model, position) {
      const word = wordAt(model, position)
      if (!word) return null
      const candidates = sourceEntries().flatMap(entry => entry.symbols.filter(symbol => symbol.name === word.name).map(symbol => ({ ...entry, symbol })))
      const currentFile = fileForUri(model.uri) || getActiveFile()
      const match = candidates.find(entry => entry.file.id === currentFile?.id) || candidates.find(entry => entry.file.id !== currentFile?.id)
      if (!match) return null
      const targetModel = monaco.editor.getModel(modelUriFor(monaco, match.file, rootPath()))
      if (!targetModel) return null
      const line = Math.max(1, match.symbol.line)
      const text = targetModel.getLineContent(line)
      const column = Math.max(1, text.indexOf(word.name) + 1)
      if (match.file.id !== currentFile?.id) setActiveFile?.(match.file)
      return { uri: targetModel.uri, range: new monaco.Range(line, column, line, column + word.name.length) }
    },
  }))

  for (const language of fallbackLanguages) push(monaco.languages.registerReferenceProvider(language, {
    provideReferences(model, position) {
      const word = wordAt(model, position)
      if (!word) return []
      const results = []
      for (const file of allFiles()) {
        const target = monaco.editor.getModel(modelUriFor(monaco, file, rootPath()))
        if (!target) continue
        const regex = new RegExp(`\\b${escapeRegExp(word.name)}\\b`, 'g')
        let match
        const value = target.getValue()
        while ((match = regex.exec(value))) {
          const before = value.slice(0, match.index)
          const lineNumber = before.split('\n').length
          const column = match.index - before.lastIndexOf('\n')
          results.push({ uri: target.uri, range: new monaco.Range(lineNumber, column, lineNumber, column + word.name.length) })
        }
      }
      return results
    },
  }))

  for (const language of fallbackLanguages) push(monaco.languages.registerHoverProvider(language, {
    provideHover(model, position) {
      const word = wordAt(model, position)
      if (!word) return null
      const match = sourceEntries().flatMap(entry => entry.symbols.map(symbol => ({ ...entry, symbol }))).find(entry => entry.symbol.name === word.name)
      if (!match) return null
      return { range: word.range, contents: [{ value: `**${match.symbol.kind}: \`${word.name}\`**` }, { value: `${match.file.path || match.file.name}:${match.symbol.line}` }, { value: match.symbol.detail || 'Workspace symbol (offline source analysis)' }] }
    },
  }))

  // Do not install a text-wide rename implementation. Monaco's TypeScript
  // service handles JavaScript/TypeScript scope and references; for other
  // languages, omission is safer than renaming same-spelled words in comments,
  // strings, or unrelated scopes.


  return { syncWorkspaceModels, dispose() { for (const item of disposables) item.dispose() } }
}
