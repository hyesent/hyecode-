/* Offline project-aware IntelliSense for Monaco. Suggestions are passive until the user selects one. */
import { buildRankedSuggestions } from './suggestions/suggestionEngine.js'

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

function getSymbols(content = '', language = 'javascript') {
  const text = String(content)
  const found = new Map()
  const add = (name, kind, line, detail = '') => {
    if (!name || !/^[\w$]+$/.test(name) || found.has(name)) return
    found.set(name, { name, kind, line, detail })
  }
  const patterns = [
    [/\b(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([\w$]+)/g,'Function'],
    [/\b(?:export\s+)?(?:abstract\s+)?class\s+([\w$]+)/g,'Class'],
    [/\b(?:export\s+)?(?:interface|type|enum)\s+([\w$]+)/g,'Type'],
    [/\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=;\n]+)?\s*=/g,'Variable'],
    [/\bdef\s+([\w$]+)\s*\(/g,'Function'],
    [/\b(?:fun|fn|func)\s+([\w$]+)\s*[<(]/g,'Function'],
    [/\b(?:struct|record|trait|protocol|interface|enum)\s+([\w$]+)/g,'Type'],
  ]
  for (const [pattern, kind] of patterns) {
    let match
    while ((match = pattern.exec(text))) add(match[1], kind, text.slice(0, match.index).split('\n').length, `${kind} · ${language}`)
  }
  const imports = /import\s+(?:type\s+)?(?:([\w$]+)|\{([^}]+)\}|\*\s+as\s+([\w$]+))\s+from\s+['"][^'"]+['"]/g
  let match
  while ((match = imports.exec(text))) {
    if (match[1]) add(match[1], 'Import', text.slice(0, match.index).split('\n').length, 'Imported symbol')
    if (match[3]) add(match[3], 'Import', text.slice(0, match.index).split('\n').length, 'Imported namespace')
    if (match[2]) for (const part of match[2].split(',')) add(part.trim().split(/\s+as\s+/).pop(), 'Import', text.slice(0, match.index).split('\n').length, 'Imported symbol')
  }
  return [...found.values()]
}

function modelUriFor(monaco, file) {
  return monaco.Uri.parse(`file:///hyecode/${encodeURIComponent(String(file.id || file.path || file.name))}`)
}

export function registerHyecodeIntelliSense(monaco, { getFiles, getActiveFile, setActiveFile }) {
  const disposables = []
  const push = disposable => { if (disposable?.dispose) disposables.push(disposable) }
  const completionKind = monaco.languages.CompletionItemKind
  const knownLanguages = new Set(monaco.languages.getLanguages().map(item => item.id))
  for (const language of SUPPORTED) {
    if (!knownLanguages.has(language)) {
      try { monaco.languages.register({ id: language }); knownLanguages.add(language) } catch { /* A language may have been registered by another editor extension. */ }
    }
  }
  const allFiles = () => (getFiles() || []).filter(isCodeFile)
  const fileForUri = uri => allFiles().find(file => modelUriFor(monaco, file).toString() === uri.toString())
  const sourceEntries = () => allFiles().map(file => ({ file, symbols: getSymbols(file.content, file.language || languageForName(file.name)) }))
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
      const uri = modelUriFor(monaco, file)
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
      const ranked = buildRankedSuggestions({
        language, prefix, word: word.word || '', currentFile: active,
        files: allFiles(), limit: 70,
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

  for (const language of SUPPORTED) push(monaco.languages.registerDefinitionProvider(language, {
    provideDefinition(model, position) {
      const word = wordAt(model, position)
      if (!word) return null
      const candidates = sourceEntries().flatMap(entry => entry.symbols.filter(symbol => symbol.name === word.name).map(symbol => ({ ...entry, symbol })))
      const currentFile = fileForUri(model.uri) || getActiveFile()
      const match = candidates.find(entry => entry.file.id === currentFile?.id) || candidates.find(entry => entry.file.id !== currentFile?.id)
      if (!match) return null
      const targetModel = monaco.editor.getModel(modelUriFor(monaco, match.file))
      if (!targetModel) return null
      const line = Math.max(1, match.symbol.line)
      const text = targetModel.getLineContent(line)
      const column = Math.max(1, text.indexOf(word.name) + 1)
      if (match.file.id !== currentFile?.id) setActiveFile?.(match.file)
      return { uri: targetModel.uri, range: new monaco.Range(line, column, line, column + word.name.length) }
    },
  }))

  for (const language of SUPPORTED) push(monaco.languages.registerReferenceProvider(language, {
    provideReferences(model, position) {
      const word = wordAt(model, position)
      if (!word) return []
      const results = []
      for (const file of allFiles()) {
        const target = monaco.editor.getModel(modelUriFor(monaco, file))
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

  for (const language of SUPPORTED) push(monaco.languages.registerHoverProvider(language, {
    provideHover(model, position) {
      const word = wordAt(model, position)
      if (!word) return null
      const match = sourceEntries().flatMap(entry => entry.symbols.map(symbol => ({ ...entry, symbol }))).find(entry => entry.symbol.name === word.name)
      if (!match) return null
      return { range: word.range, contents: [{ value: `**${match.symbol.kind}: \`${word.name}\`**` }, { value: `${match.file.path || match.file.name}:${match.symbol.line}` }, { value: match.symbol.detail || 'Workspace symbol (offline source analysis)' }] }
    },
  }))

  for (const language of ['javascript','typescript']) push(monaco.languages.registerRenameProvider(language, {
    provideRenameEdits(model, position, newName) {
      if (!/^[A-Za-z_$][\w$]*$/.test(newName)) return { edits: [], rejectReason: 'Use a valid identifier.' }
      const word = wordAt(model, position)
      if (!word) return { edits: [], rejectReason: 'Place the cursor on an identifier.' }
      const edits = []
      for (const file of allFiles()) {
        const target = monaco.editor.getModel(modelUriFor(monaco, file))
        if (!target) continue
        const regex = new RegExp(`\\b${escapeRegExp(word.name)}\\b`, 'g')
        let match
        const value = target.getValue()
        while ((match = regex.exec(value))) {
          const before = value.slice(0, match.index)
          const lineNumber = before.split('\n').length
          const column = match.index - before.lastIndexOf('\n')
          edits.push({ resource: target.uri, versionId: target.getVersionId(), textEdit: { range: new monaco.Range(lineNumber, column, lineNumber, column + word.name.length), text: newName } })
        }
      }
      return { edits }
    },
    resolveRenameLocation(model, position) {
      const word = wordAt(model, position)
      return word ? { range: word.range, text: word.name } : { rejectReason: 'Place the cursor on an identifier.' }
    },
  }))

  return { syncWorkspaceModels, dispose() { for (const item of disposables) item.dispose() } }
}
