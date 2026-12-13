import React, { useEffect, useMemo, useRef, useState } from 'react'
import { parse as parseJavaScript } from '@babel/parser'
import { buildRankedSuggestions, collectProjectSymbols } from './suggestionEngine.js'
import { parseWithTreeSitter } from './services/treeSitterService.js'
import { HyecodeLspClient } from './services/lspClient.js'

const PAIRS = { '(': ')', '[': ']', '{': '}' }
const CLOSERS = new Set(Object.values(PAIRS))
const INDENT = '  '
const languageFromFileName = name => {
  const base = String(name || '').toLowerCase().split('/').pop()
  const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : base
  const map = { js:'javascript',jsx:'javascript',mjs:'javascript',cjs:'javascript',ts:'typescript',tsx:'typescript',mts:'typescript',cts:'typescript',py:'python',pyw:'python',html:'html',htm:'html',css:'css',scss:'scss',less:'less',json:'json',jsonc:'json',xml:'xml',svg:'xml',yaml:'yaml',yml:'yaml',sh:'shell',bash:'shell',zsh:'shell',ps1:'powershell',rb:'ruby',r:'r',java:'java',kt:'kotlin',kts:'kotlin',c:'c',h:'c',cc:'cpp',cpp:'cpp',cxx:'cpp',hpp:'cpp',cs:'csharp',go:'go',rs:'rust',php:'php',swift:'swift',dart:'dart',sql:'sql',vue:'html',svelte:'html',astro:'html',sol:'sol',tf:'hcl',hcl:'hcl',toml:'ini',ini:'ini',lua:'lua',ex:'elixir',exs:'elixir',erl:'erlang',clj:'clojure',scala:'scala',groovy:'groovy',gradle:'groovy',graphql:'graphql',gql:'graphql',proto:'protobuf',bat:'bat',cmd:'bat'}
  return map[ext] || (['dockerfile','makefile'].includes(base) ? base : 'plaintext')
}
const KEYWORDS = new Set(('abstract as async await break case catch class const continue debugger default delete do else enum export extends finally for from function get if implements import in instanceof interface let new of package private protected public return set static super switch this throw try typeof var void while with yield true false null undefined NaN Infinity type declare namespace module keyof infer is satisfies readonly unknown never any string number boolean object symbol bigint').split(/\s+/))
const BUILTINS = new Set(('Array Object String Number Boolean Date Math JSON Promise Map Set WeakMap WeakSet RegExp Error Symbol BigInt Intl Reflect Proxy Function parseInt parseFloat isNaN console window document fetch localStorage sessionStorage').split(/\s+/))

function lineStartOffsets(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  return starts
}
function offsetToPosition(text, offset) {
  const safe = Math.max(0, Math.min(text.length, Number(offset) || 0))
  const starts = lineStartOffsets(text)
  let low = 0, high = starts.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (starts[middle] <= safe) low = middle + 1
    else high = middle - 1
  }
  const index = Math.max(0, high)
  return { lineNumber: index + 1, column: safe - starts[index] + 1 }
}
function positionToOffset(text, position) {
  const starts = lineStartOffsets(text)
  const line = Math.max(1, Math.min(starts.length, Number(position?.lineNumber) || 1))
  const start = starts[line - 1]
  const end = line < starts.length ? starts[line] - 1 : text.length
  return Math.max(start, Math.min(end, start + Math.max(0, (Number(position?.column) || 1) - 1)))
}
function normalizeRange(text, range) {
  if (!range) return { start: 0, end: 0 }
  if (Number.isInteger(range.start) && Number.isInteger(range.end)) return { start: Math.max(0, Math.min(text.length, range.start)), end: Math.max(0, Math.min(text.length, range.end)) }
  const start = positionToOffset(text, { lineNumber: range.startLineNumber ?? range.lineNumber, column: range.startColumn ?? range.column })
  const end = positionToOffset(text, { lineNumber: range.endLineNumber ?? range.lineNumber, column: range.endColumn ?? range.column })
  return { start: Math.min(start, end), end: Math.max(start, end) }
}
function makeRange(text, start, end = start) {
  const a = offsetToPosition(text, start)
  const b = offsetToPosition(text, end)
  return {
    startLineNumber: a.lineNumber, startColumn: a.column,
    endLineNumber: b.lineNumber, endColumn: b.column,
    isEmpty: () => start === end,
    getStartPosition: () => a,
    getEndPosition: () => b,
  }
}
function wordAt(text, offset) {
  const safe = Math.max(0, Math.min(text.length, offset))
  let start = safe, end = safe
  while (start > 0 && /[\w$]/.test(text[start - 1])) start--
  while (end < text.length && /[\w$]/.test(text[end])) end++
  return start === end ? null : { word: text.slice(start, end), start, end, ...offsetToPosition(text, start), startColumn: offsetToPosition(text, start).column, endColumn: offsetToPosition(text, end).column }
}

function tokenize(text, language) {
  const lang = String(language || '').toLowerCase()
  if (['javascript','typescript'].includes(lang)) {
    try {
      const plugins = ['jsx','decorators-legacy','classProperties','classPrivateProperties','classPrivateMethods','dynamicImport','importMeta','topLevelAwait','explicitResourceManagement']
      if (lang === 'typescript' || /\.(?:ts|tsx|mts|cts)$/i.test(String(language || ''))) plugins.push('typescript')
      const parsed = parseJavaScript(text, { sourceType: 'unambiguous', allowAwaitOutsideFunction: true, errorRecovery: true, tokens: true, plugins })
      const rows = []
      const tokens = (parsed.tokens || []).filter(token => token.start < token.end)
      tokens.forEach((token, index) => {
        const label = String(token.type?.label || '')
        const value = text.slice(token.start, token.end)
        let kind = ''
        if (token.type?.keyword || KEYWORDS.has(value)) kind = 'keyword'
        else if (label === 'name' || label === 'jsxName') {
          const next = tokens[index + 1]
          if (BUILTINS.has(value)) kind = 'builtin'
          else if (next?.type?.label === '(') kind = 'function'
          else if (label === 'jsxName') kind = 'tag'
          else kind = 'identifier'
        } else if (['string','template','regexp'].includes(label)) kind = 'string'
        else if (['num','bigint','decimal'].includes(label)) kind = 'number'
        else if (/^(?:jsxTagStart|jsxTagEnd|braceL|braceR|parenL|parenR|bracketL|bracketR|comma|semi|colon|dot)$/.test(label)) kind = 'punctuation'
        else if (value && /[=+*/%!?&|<>~-]/.test(value[0])) kind = 'operator'
        if (kind) rows.push({ start: token.start, end: token.end, kind })
      })
      ;(parsed.comments || []).forEach(comment => rows.push({ start: comment.start, end: comment.end, kind: 'comment' }))
      return rows.sort((a, b) => a.start - b.start)
    } catch { /* An incomplete edit can temporarily make the parser reject the document. */ }
  }
  const hashComments = ['python','shell','bash','yaml','ruby','r','toml','ini','powershell','dockerfile','makefile'].includes(lang)
  const dashComments = ['sql','lua','haskell'].includes(lang)
  const htmlLike = ['html','xml','svg','vue','svelte','astro','php'].includes(lang)
  const cssLike = ['css','scss','less'].includes(lang)
  const commentPattern = hashComments ? /(?:\/\*[\s\S]*?\*\/|#[^\n]*)/y : /(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*)/y
  const stringPattern = /(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/y
  const numberPattern = /(?:\b0[xob][\da-f]+n?\b|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?n?\b)/iy
  const wordPattern = /[A-Za-z_$][\w$-]*/y
  const result = []
  let index = 0
  let inTag = false
  const push = (start, end, kind) => { if (end > start) result.push({ start, end, kind }) }
  while (index < text.length) {
    let match
    if (dashComments && text.startsWith('--', index)) {
      const end = text.indexOf('\n', index)
      const commentEnd = end < 0 ? text.length : end
      push(index, commentEnd, 'comment')
      index = commentEnd
      continue
    }
    if (htmlLike && text.startsWith('<!--', index)) {
      const close = text.indexOf('-->', index + 4)
      const end = close < 0 ? text.length : close + 3
      push(index, end, 'comment')
      index = end
      continue
    }
    commentPattern.lastIndex = index
    if ((match = commentPattern.exec(text))) { push(index, commentPattern.lastIndex, 'comment'); index = commentPattern.lastIndex; continue }
    stringPattern.lastIndex = index
    if ((match = stringPattern.exec(text))) { push(index, stringPattern.lastIndex, 'string'); index = stringPattern.lastIndex; continue }
    numberPattern.lastIndex = index
    if ((match = numberPattern.exec(text))) { push(index, numberPattern.lastIndex, 'number'); index = numberPattern.lastIndex; continue }
    if (htmlLike && text[index] === '<') { inTag = true; push(index, index + 1, 'punctuation'); index++; continue }
    if (htmlLike && inTag && text[index] === '>') { push(index, index + 1, 'punctuation'); inTag = false; index++; continue }
    wordPattern.lastIndex = index
    if ((match = wordPattern.exec(text))) {
      const word = match[0]
      let kind = 'identifier'
      if (htmlLike && inTag) kind = text[index - 1] === '<' || text[index - 1] === '/' ? 'tag' : 'attribute'
      else if (KEYWORDS.has(word)) kind = 'keyword'
      else if (BUILTINS.has(word)) kind = 'builtin'
      else if (cssLike && /^(?:display|position|color|background|margin|padding|width|height|border|font|transform|flex|grid|align|justify|gap|opacity|overflow|content)$/.test(word)) kind = 'property'
      else if (/^on[A-Z]/.test(word)) kind = 'function'
      else if (/^\s*\(/.test(text.slice(index + word.length))) kind = 'function'
      push(index, wordPattern.lastIndex, kind)
      index = wordPattern.lastIndex
      continue
    }
    const character = text[index]
    if (/[{}()[\].,;:]/.test(character)) push(index, index + 1, 'punctuation')
    else if (/[=+*/%!?&|<>~-]/.test(character)) push(index, index + 1, 'operator')
    index++
  }
  return result
}

function bracketColorMap(text, tokens = []) {
  const opening = new Set(Object.keys(PAIRS))
  const closing = Object.fromEntries(Object.entries(PAIRS).map(([left, right]) => [right, left]))
  const ignored = tokens.filter(token => token.kind === 'string' || token.kind === 'comment').sort((a, b) => a.start - b.start)
  let ignoredIndex = 0
  const stack = []
  const colors = new Map()
  for (let index = 0; index < text.length; index++) {
    while (ignoredIndex < ignored.length && ignored[ignoredIndex].end <= index) ignoredIndex++
    const ignoredToken = ignored[ignoredIndex]
    if (ignoredToken && index >= ignoredToken.start && index < ignoredToken.end) continue
    const character = text[index]
    if (opening.has(character)) stack.push({ character, index, level: stack.length % 3 })
    else if (closing[character] && stack.length && stack[stack.length - 1].character === closing[character]) {
      const pair = stack.pop()
      colors.set(pair.index, pair.level)
      colors.set(index, pair.level)
    }
  }
  return colors
}

function findMatchingBracket(text, caret, tokens = []) {
  const pairs = { ...PAIRS, ')': '(', ']': '[', '}': '{' }
  const ignored = tokens.filter(token => token.kind === 'string' || token.kind === 'comment').sort((a, b) => a.start - b.start)
  const isIgnored = position => {
    let low = 0, high = ignored.length - 1
    while (low <= high) {
      const middle = (low + high) >> 1
      const token = ignored[middle]
      if (position < token.start) high = middle - 1
      else if (position >= token.end) low = middle + 1
      else return true
    }
    return false
  }
  let index = caret < text.length && pairs[text[caret]] ? caret : caret > 0 && pairs[text[caret - 1]] ? caret - 1 : -1
  if (index < 0 || isIgnored(index)) return null
  const char = text[index]
  const opening = Boolean(PAIRS[char])
  const mate = pairs[char]
  let depth = 0
  const step = opening ? 1 : -1
  for (let cursor = index; cursor >= 0 && cursor < text.length; cursor += step) {
    if (isIgnored(cursor)) continue
    if (text[cursor] === char) depth++
    else if (text[cursor] === mate) {
      depth--
      if (depth === 0) return [index, cursor].sort((a, b) => a - b)
    }
  }
  return [index, -1]
}

function basicMarkers(text, fileId, language = '') {
  const stack = []
  const quote = { value: '', escaped: false }
  let line = 1, column = 1, lineComment = false, blockComment = false
  const open = new Set(['{','[','('])
  const close = { '}':'{', ']':'[', ')':'(' }
  const markers = []
  for (let i = 0; i < text.length; i++) {
    const char = text[i], next = text[i + 1]
    if (char === '\n') { line++; column = 1; lineComment = false; continue }
    if (lineComment) { column++; continue }
    if (['html','xml','svg','vue','svelte','astro'].includes(String(language).toLowerCase()) && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4)
      const boundary = end < 0 ? text.length : end + 3
      while (i < boundary) { if (text[i] === '\n') { line++; column = 1 } else column++; i++ }
      i--
      continue
    }
    if (blockComment) { if (char === '*' && next === '/') { blockComment = false; i++; column += 2; continue } column++; continue }
    if (quote.value) {
      if (quote.escaped) quote.escaped = false
      else if (char === '\\') quote.escaped = true
      else if (char === quote.value) quote.value = ''
      column++; continue
    }
    const hashComment = ['python','shell','bash','yaml','ruby','r','powershell'].includes(String(language).toLowerCase()) && char === '#'
    const dashComment = ['sql','lua','haskell'].includes(String(language).toLowerCase()) && char === '-' && next === '-'
    if ((char === '/' && next === '/') || hashComment || dashComment) { lineComment = true; column += char === '/' || dashComment ? 2 : 1; if (char === '/' || dashComment) i++; continue }
    if (char === '/' && next === '*') { blockComment = true; i++; column += 2; continue }
    if (char === '"' || char === "'" || char === '`') { quote.value = char; column++; continue }
    if (open.has(char)) stack.push({ char, line, column })
    else if (close[char]) {
      const previous = stack.pop()
      if (!previous || previous.char !== close[char]) markers.push({ fileId, startLineNumber: line, startColumn: column, severity: 8, message: `Unexpected closing '${char}'.`, source: 'Hyecode syntax check' })
    }
    column++
  }
  stack.forEach(item => markers.push({ fileId, startLineNumber: item.line, startColumn: item.column, severity: 8, message: `Missing closing '${PAIRS[item.char]}'.`, source: 'Hyecode syntax check' }))
  return markers
}

function javascriptMarkers(text, fileId, language = '') {
  if (!['javascript', 'typescript'].includes(String(language).toLowerCase())) return []
  const plugins = ['jsx', 'decorators-legacy', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'dynamicImport', 'importMeta', 'topLevelAwait', 'explicitResourceManagement']
  if (language === 'typescript') plugins.push('typescript')
  const makeMarker = error => {
    const position = Number.isInteger(error?.pos) ? offsetToPosition(text, error.pos) : null
    const line = Number(error?.loc?.line || position?.lineNumber || 1)
    const column = Number.isInteger(error?.loc?.column) ? error.loc.column + 1 : (position?.column || 1)
    return {
      fileId,
      startLineNumber: line,
      startColumn: column,
      endLineNumber: line,
      endColumn: column + 1,
      severity: 8,
      message: String(error?.message || 'Syntax error').replace(/ \(\d+:\d+\)$/, ''),
      source: 'Hyecode JavaScript parser',
    }
  }
  try {
    const parsed = parseJavaScript(text, {
      sourceType: 'unambiguous',
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      errorRecovery: true,
      plugins,
    })
    return (parsed.errors || []).map(makeMarker)
  } catch (error) {
    return [makeMarker(error)]
  }
}

function tokenNodes(text, tokens, bracketPositions, bracketColors, findMatches = [], activeFindIndex = -1) {
  if (!tokens.length && !bracketPositions?.size && !bracketColors?.size && !findMatches.length) return text
  const boundaries = new Set([0, text.length])
  tokens.forEach(token => { boundaries.add(token.start); boundaries.add(token.end) })
  bracketPositions?.forEach?.(position => { boundaries.add(position); boundaries.add(position + 1) })
  bracketColors?.forEach?.((_level, position) => { boundaries.add(position); boundaries.add(position + 1) })
  findMatches.forEach(match => { boundaries.add(match.start); boundaries.add(match.end) })
  const points = [...boundaries].sort((a, b) => a - b)
  let tokenIndex = 0
  let findMatchCursor = 0
  return points.slice(0, -1).map((start, index) => {
    const end = points[index + 1]
    if (end <= start) return null
    while (tokenIndex < tokens.length && tokens[tokenIndex].end <= start) tokenIndex++
    const token = tokens[tokenIndex] && start >= tokens[tokenIndex].start && start < tokens[tokenIndex].end ? tokens[tokenIndex] : null
    const bracketLevel = bracketColors?.get(start)
    const colorClass = Number.isInteger(bracketLevel) ? `hye-bracket-level-${bracketLevel}` : ''
    const bracketClass = bracketPositions?.has(start) ? ' hye-bracket-match' : ''
    while (findMatchCursor < findMatches.length && findMatches[findMatchCursor].end <= start) findMatchCursor++
    const findIndex = findMatches[findMatchCursor] && start >= findMatches[findMatchCursor].start && start < findMatches[findMatchCursor].end ? findMatchCursor : -1
    const findClass = findIndex >= 0 ? ` hye-find-hit${findIndex === activeFindIndex ? ' hye-find-active' : ''}` : ''
    const className = `${token ? `hye-token-${token.kind}` : ''} ${colorClass}${bracketClass}${findClass}`.trim()
    const content = text.slice(start, end)
    return className ? <span className={className} key={`${start}-${end}`}>{content}</span> : <React.Fragment key={`${start}-${end}`}>{content}</React.Fragment>
  })
}


const lspDocumentUri = (path, file) => {
  const raw = String(path || file?.path || file?.name || 'untitled').replace(/\\/g, '/')
  const safe = raw.split('/').map(part => encodeURIComponent(part)).join('/')
  return `file:///${safe.replace(/^\/+/, '')}`
}

const HyecodeEditor = ({
  path = '', value = '', language = 'plaintext', file = null, files = [], onChange,
  onMount, onUnmount, onOpenFile, onSelectionAction, onTreeSitterData, showMinimap = false, wordWrap = false, fontSize = 12, customKeyboardEnabled = false, selectionMode = false, lspEndpoint = import.meta.env.VITE_LSP_WEBSOCKET_URL || '',
}) => {
  const [draft, setDraft] = useState(String(value ?? ''))
  const [treeSitterData, setTreeSitterData] = useState(null)
  const treeSitterDataRef = useRef(null)
  const [lspDiagnostics, setLspDiagnostics] = useState([])
  const lspRef = useRef(null)
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [scroll, setScroll] = useState({ top: 0, left: 0 })
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [suggestionIndex, setSuggestionIndex] = useState(0)
  const [referenceTarget, setReferenceTarget] = useState('')
  const [referencesOpen, setReferencesOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findExpanded, setFindExpanded] = useState(false)
  const [findValue, setFindValue] = useState('')
  const [replaceValue, setReplaceValue] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const findInputRef = useRef(null)
  const [inputMode, setInputMode] = useState(customKeyboardEnabled ? 'none' : 'text')
  const [selectionReplaceOpen, setSelectionReplaceOpen] = useState(false)
  const [selectionReplaceValue, setSelectionReplaceValue] = useState('')
  const [goToLineOpen, setGoToLineOpen] = useState(false)
  const [goToLineValue, setGoToLineValue] = useState('')
  const rootRef = useRef(null)
  const inputRef = useRef(null)
  const scrollRef = useRef(null)
  const gutterRef = useRef(null)
  const draftRef = useRef(draft)
  const selectionRef = useRef(selection)
  const propsRef = useRef({ onChange, onMount, onUnmount, onOpenFile, file, files, language, path })
  const optionsRef = useRef({ inputMode: customKeyboardEnabled ? 'none' : 'text' })
  const historyRef = useRef({ undo: [], redo: [], lastAt: 0, lastValue: String(value ?? '') })
  const listenersRef = useRef({ focus: new Set(), blur: new Set() })
  const changeListenersRef = useRef(new Set())
  const markersRef = useRef([])
  const fileMarkerCacheRef = useRef(new WeakMap())
  const apiRef = useRef(null)

  propsRef.current = { onChange, onMount, onUnmount, onOpenFile, onSelectionAction, onTreeSitterData, file, files, language, path }
  draftRef.current = draft
  selectionRef.current = selection

  useEffect(() => {
    const next = String(value ?? '')
    if (next !== draftRef.current) {
      setDraft(next)
      draftRef.current = next
      historyRef.current.lastValue = next
      requestAnimationFrame(() => {
        const input = inputRef.current
        if (input) {
          const cursor = Math.min(input.selectionStart || 0, next.length)
          input.setSelectionRange(cursor, cursor)
          setSelection({ start: cursor, end: cursor })
        }
      })
    }
  }, [value])

  useEffect(() => { setInputMode(customKeyboardEnabled ? 'none' : 'text') }, [customKeyboardEnabled])

  // Tree-sitter parses supported files asynchronously so parsing never blocks a keystroke.
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const result = await parseWithTreeSitter(draft, language)
        if (!cancelled) {
          setTreeSitterData(result)
          treeSitterDataRef.current = result
          propsRef.current.onTreeSitterData?.(result)
        }
      } catch (error) {
        if (!cancelled) { setTreeSitterData(null); treeSitterDataRef.current = null }
      }
    }, 120)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [draft, language])

  // LSP is activated only when a WebSocket language-server bridge is configured.
  useEffect(() => {
    if (!lspEndpoint) return undefined
    let cancelled = false
    const client = new HyecodeLspClient(lspEndpoint, {
      onDiagnostics: params => {
        if (cancelled || params?.uri !== lspDocumentUri(propsRef.current.path, propsRef.current.file)) return
        setLspDiagnostics((params.diagnostics || []).map(item => ({
          fileId: propsRef.current.file?.id,
          startLineNumber: (item.range?.start?.line || 0) + 1,
          startColumn: (item.range?.start?.character || 0) + 1,
          endLineNumber: (item.range?.end?.line || 0) + 1,
          endColumn: (item.range?.end?.character || 0) + 1,
          severity: item.severity === 1 ? 8 : item.severity === 2 ? 4 : 2,
          message: item.message,
          source: item.source || 'LSP'
        })))
      }
    })
    lspRef.current = client
    client.connect().then(() => {
      if (cancelled) return client.shutdown()
      const uri = lspDocumentUri(propsRef.current.path, propsRef.current.file)
      client.openDocument(uri, String(propsRef.current.language || 'plaintext').toLowerCase(), draftRef.current)
    }).catch(() => { if (!cancelled) setLspDiagnostics([]) })
    return () => { cancelled = true; client.shutdown(); if (lspRef.current === client) lspRef.current = null }
  }, [lspEndpoint, path, file?.id, language])

  useEffect(() => {
    if (lspRef.current?.opened) lspRef.current.changeDocument(draft)
  }, [draft])


  const lines = useMemo(() => draft.split('\n'), [draft])
  const tokens = useMemo(() => tokenize(draft, language), [draft, language])
  const bracketPair = useMemo(() => findMatchingBracket(draft, selection.end, tokens), [draft, selection.end, tokens])
  const bracketColors = useMemo(() => bracketColorMap(draft, tokens), [draft, tokens])
  const bracketPositions = useMemo(() => new Set((bracketPair || []).filter(index => index >= 0)), [bracketPair])
  const projectMarkers = useMemo(() => {
    const active = propsRef.current.file
    const rows = (propsRef.current.files || []).filter(item => item?.type === 'file' && !item.binary && typeof item.content === 'string')
    const includesActive = rows.some(item => item.id === active?.id)
    const allFiles = includesActive ? rows : [...rows, active].filter(Boolean)
    return allFiles.flatMap(item => {
      const isActive = item.id === active?.id
      const content = isActive ? draft : item.content
      const itemLanguage = isActive ? language : (item.language || languageFromFileName(item.name))
      let cached = fileMarkerCacheRef.current.get(item)
      if (!cached || cached.content !== content || cached.language !== itemLanguage) {
        const isJavaScript = ['javascript', 'typescript'].includes(String(itemLanguage).toLowerCase())
        cached = {
          content,
          language: itemLanguage,
          markers: isJavaScript
            ? javascriptMarkers(content, item.id, itemLanguage)
            : basicMarkers(content, item.id, itemLanguage),
        }
        fileMarkerCacheRef.current.set(item, cached)
      }
      return cached.markers
    })
  }, [draft, files, file?.id, language])
  const treeSitterMarkers = useMemo(() => (treeSitterData?.errors || []).map(item => ({
    fileId: file?.id, startLineNumber: item.startLine, startColumn: item.startColumn,
    endLineNumber: item.endLine, endColumn: item.endColumn, severity: 8,
    message: item.message, source: `Tree-sitter (${treeSitterData.grammar})`
  })), [treeSitterData, file?.id])
  const allMarkers = useMemo(() => [...projectMarkers, ...treeSitterMarkers, ...lspDiagnostics], [projectMarkers, treeSitterMarkers, lspDiagnostics])
  markersRef.current = allMarkers
  const findMatches = useMemo(() => {
    if (!findValue) return []
    const haystack = draft.toLowerCase()
    const needle = findValue.toLowerCase()
    const matches = []
    let cursor = 0
    while (cursor <= haystack.length - needle.length) {
      const start = haystack.indexOf(needle, cursor)
      if (start < 0) break
      matches.push({ start, end: start + needle.length })
      cursor = start + Math.max(needle.length, 1)
      if (matches.length >= 2000) break
    }
    return matches
  }, [draft, findValue])
  const highlight = useMemo(() => tokenNodes(draft, tokens, bracketPositions, bracketColors, findMatches, findIndex), [draft, tokens, bracketPositions, bracketColors, findMatches, findIndex])
  const activePosition = useMemo(() => offsetToPosition(draft, selection.end), [draft, selection.end])
  const lineCount = lines.length
  const gutterWidth = Math.max(34, String(lineCount).length * 7 + 12)
  const lineHeight = Math.round(fontSize * 1.4 * 100) / 100
  const charWidth = fontSize * 0.602
  const longestLine = useMemo(() => lines.reduce((longest, line) => Math.max(longest, line.length), 1), [lines])
  const minimapLines = useMemo(() => {
    if (lines.length <= 700) return lines.map((line, index) => ({ line, index }))
    return Array.from({ length: 700 }, (_, index) => {
      const sourceIndex = Math.round(index * (lines.length - 1) / 699)
      return { line: lines[sourceIndex], index: sourceIndex }
    })
  }, [lines])
  const contentWidth = wordWrap ? '100%' : `max(100%, ${Math.ceil(longestLine * charWidth + 26)}px)`
  const suggestions = useMemo(() => {
    if (!suggestionsOpen || !inputRef.current) return []
    const caret = selection.end
    const position = offsetToPosition(draft, caret)
    const lineStart = draft.lastIndexOf('\n', Math.max(0, caret - 1)) + 1
    const prefix = draft.slice(lineStart, caret)
    const word = wordAt(draft, caret)?.word || ''
    const ranked = buildRankedSuggestions({
      language, prefix, word, currentFile: file ? { ...file, content: draft } : { name: 'untitled', content: draft },
      files: (files || []).map(item => item.id === file?.id ? { ...item, content: draft } : item),
      limit: 10, cursorOffset: caret,
    })
    return ranked.map(item => ({ ...item, lineNumber: position.lineNumber }))
  }, [suggestionsOpen, selection.end, draft, language, file, files])
  const references = useMemo(() => {
    if (!referencesOpen || !referenceTarget) return []
    const projectFiles = (files || []).filter(item => item?.type === 'file' && !item.binary && !item.unreadable && typeof item.content === 'string')
    const active = file ? { ...file, content: draft } : null
    const allFiles = active
      ? [active, ...projectFiles.filter(item => item.id !== active.id)]
      : projectFiles
    const escaped = referenceTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const matcher = new RegExp(`\\b${escaped}\\b`, 'g')
    const found = []
    for (const item of allFiles) {
      const content = item.content || ''
      let match
      while ((match = matcher.exec(content)) && found.length < 100) {
        const position = offsetToPosition(content, match.index)
        found.push({ file: item, lineNumber: position.lineNumber, column: position.column, text: content.split('\n')[position.lineNumber - 1] || '' })
      }
      if (found.length >= 100) break
    }
    return found
  }, [referencesOpen, referenceTarget, files, file, draft])

  const emitChange = (next, nextSelection, source = 'edit') => {
    const previous = draftRef.current
    if (next === previous) return
    const history = historyRef.current
    const now = Date.now()
    if (source === 'external') {
      history.undo = []
      history.redo = []
      history.lastAt = 0
      history.lastValue = next
    } else {
      const grouped = source === 'type' && now - history.lastAt < 850 && history.lastValue === previous
      if (!grouped) history.undo.push({ value: previous, selection: { ...selectionRef.current } })
      if (history.undo.length > 300) history.undo.shift()
      history.redo = []
      history.lastAt = now
      history.lastValue = next
    }
    draftRef.current = next
    setDraft(next)
    const safeSelection = nextSelection || { start: next.length, end: next.length }
    selectionRef.current = safeSelection
    setSelection(safeSelection)
    propsRef.current.onChange?.(next)
    changeListenersRef.current.forEach(listener => listener({ changes: [{ text: next }] }))
    const input = inputRef.current
    if (input) {
      if (input.value !== next) input.value = next
      input.setSelectionRange(safeSelection.start, safeSelection.end)
    }
  }

  const getModel = () => modelRef.current
  const modelRef = useRef(null)
  modelRef.current = {
    uri: { path: (() => { try { return new URL(path || 'file:///hyecode/untitled').pathname } catch { return '/hyecode/untitled' } })(), toString: () => path || 'file:///hyecode/untitled' },
    getValue: () => draftRef.current,
    setValue: next => emitChange(String(next ?? ''), { start: 0, end: 0 }, 'external'),
    getLineCount: () => draftRef.current.split('\n').length,
    getLineContent: line => draftRef.current.split('\n')[Math.max(0, Math.min(draftRef.current.split('\n').length - 1, line - 1))] || '',
    getLineMaxColumn: line => (draftRef.current.split('\n')[Math.max(0, line - 1)] || '').length + 1,
    getValueInRange: range => { const { start, end } = normalizeRange(draftRef.current, range); return draftRef.current.slice(start, end) },
    getOffsetAt: position => positionToOffset(draftRef.current, position),
    getPositionAt: offset => offsetToPosition(draftRef.current, offset),
    getWordAtPosition: position => wordAt(draftRef.current, positionToOffset(draftRef.current, position)),
    getWordUntilPosition: position => {
      const offset = positionToOffset(draftRef.current, position)
      const word = wordAt(draftRef.current, offset)
      return word ? { word: draftRef.current.slice(word.start, offset), startColumn: word.startColumn, endColumn: position.column } : { word: '', startColumn: position.column, endColumn: position.column }
    },
    getWordAt: position => wordAt(draftRef.current, positionToOffset(draftRef.current, position)),
  }

  const setSelectionOffsets = (start, end = start, focus = false) => {
    const length = draftRef.current.length
    const next = { start: Math.max(0, Math.min(length, start)), end: Math.max(0, Math.min(length, end)) }
    selectionRef.current = next
    setSelection(next)
    const input = inputRef.current
    if (input) {
      if (focus) input.focus({ preventScroll: true })
      input.setSelectionRange(next.start, next.end)
    }
  }
  const getOffsets = () => {
    const input = inputRef.current
    return input ? { start: input.selectionStart, end: input.selectionEnd } : selectionRef.current
  }
  const selectFindMatch = (index, focusEditor = false) => {
    if (!findMatches.length) return
    const safeIndex = (index + findMatches.length) % findMatches.length
    setFindIndex(safeIndex)
    const match = findMatches[safeIndex]
    setSelectionOffsets(match.start, match.end, focusEditor)
  }
  const openFind = (withReplace = false) => {
    const { start, end } = getOffsets()
    const selected = draftRef.current.slice(start, end)
    setFindExpanded(withReplace)
    setFindIndex(0)
    setFindOpen(true)
    setSuggestionsOpen(false)
    setReferencesOpen(false)
    if (selected && !selected.includes('\n')) setFindValue(selected)
    requestAnimationFrame(() => findInputRef.current?.focus())
  }
  const replaceFindMatch = () => {
    const match = findMatches[findIndex]
    if (!match) return
    replaceOffsets(match.start, match.end, replaceValue, 'edit')
    setFindIndex(Math.min(findIndex, Math.max(0, findMatches.length - 2)))
  }
  const replaceAllFindMatches = () => {
    if (!findMatches.length) return
    let next = draftRef.current
    for (let index = findMatches.length - 1; index >= 0; index--) {
      const match = findMatches[index]
      next = next.slice(0, match.start) + replaceValue + next.slice(match.end)
    }
    emitChange(next, { start: 0, end: 0 }, 'edit')
    setFindIndex(0)
  }
  const replaceOffsets = (start, end, inserted, source = 'programmatic') => {
    const current = draftRef.current
    const next = current.slice(0, start) + inserted + current.slice(end)
    const cursor = start + inserted.length
    emitChange(next, { start: cursor, end: cursor }, source)
  }
  const indentSelection = (outdent = false) => {
    const input = inputRef.current
    if (!input) return
    const valueNow = draftRef.current
    const { start, end } = getOffsets()
    const firstLineStart = valueNow.lastIndexOf('\n', Math.max(0, start - 1)) + 1
    const lastLineEndIndex = valueNow.indexOf('\n', end)
    const lastLineEnd = lastLineEndIndex < 0 ? valueNow.length : lastLineEndIndex
    const block = valueNow.slice(firstLineStart, lastLineEnd)
    const changed = block.split('\n').map(line => outdent ? (line.startsWith(INDENT) ? line.slice(INDENT.length) : line.startsWith('\t') ? line.slice(1) : line.replace(/^ {1,2}/, '')) : INDENT + line).join('\n')
    const delta = changed.length - block.length
    emitChange(valueNow.slice(0, firstLineStart) + changed + valueNow.slice(lastLineEnd), { start: Math.max(firstLineStart, start + (outdent ? -Math.min(2, start - firstLineStart) : INDENT.length)), end: Math.max(firstLineStart, end + delta) }, 'edit')
  }
  const selectedLineRange = (text, start, end) => {
    const first = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1
    const nextBreak = text.indexOf('\n', end)
    const last = nextBreak < 0 ? text.length : nextBreak
    return { first, last, block: text.slice(first, last) }
  }
  const toggleLineComment = () => {
    const text = draftRef.current
    const { start, end } = getOffsets()
    const range = selectedLineRange(text, start, end)
    const prefixByLanguage = {
      javascript: '//', typescript: '//', java: '//', kotlin: '//', c: '//', cpp: '//', csharp: '//', go: '//', rust: '//', swift: '//', dart: '//',
      scss: '//', less: '//', php: '//', sql: '--', lua: '--', haskell: '--',
      python: '#', shell: '#', bash: '#', powershell: '#', ruby: '#', r: '#', yaml: '#', toml: '#', ini: '#', hcl: '#', elixir: '#',
    }
    const prefix = prefixByLanguage[String(propsRef.current.language || '').toLowerCase()]
    if (!prefix) return
    const rows = range.block.split('\n')
    const allCommented = rows.filter(line => line.trim()).every(line => line.slice(line.length - line.trimStart().length).startsWith(prefix))
    const changed = rows.map(line => {
      if (!line.trim()) return line
      const indent = line.match(/^\s*/)?.[0] || ''
      const body = line.slice(indent.length)
      if (allCommented) return indent + body.replace(new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s?`), '')
      return `${indent}${prefix} ${body}`
    }).join('\n')
    const next = text.slice(0, range.first) + changed + text.slice(range.last)
    emitChange(next, { start: range.first, end: range.first + changed.length }, 'edit')
  }
  const duplicateLines = () => {
    const text = draftRef.current
    const { start, end } = getOffsets()
    if (start !== end) {
      const selected = text.slice(start, end)
      replaceOffsets(end, end, selected, 'edit')
      return
    }
    const range = selectedLineRange(text, start, end)
    const insertion = `\n${range.block}`
    const point = range.last
    emitChange(text.slice(0, point) + insertion + text.slice(point), { start: point + insertion.length, end: point + insertion.length }, 'edit')
  }
  const deleteLines = () => {
    const text = draftRef.current
    const { start, end } = getOffsets()
    let range = selectedLineRange(text, start, end)
    let from = range.first
    let to = range.last
    if (to < text.length && text[to] === '\n') to++
    else if (from > 0) from--
    const next = text.slice(0, from) + text.slice(to)
    emitChange(next, { start: from, end: from }, 'edit')
  }
  const moveLines = direction => {
    const text = draftRef.current
    const { start, end } = getOffsets()
    const range = selectedLineRange(text, start, end)
    const linesNow = text.split('\n')
    const firstLine = offsetToPosition(text, range.first).lineNumber - 1
    const lastLine = offsetToPosition(text, range.last).lineNumber - 1
    const targetLine = firstLine + direction
    if (targetLine < 0 || targetLine >= linesNow.length) return
    const block = linesNow.splice(firstLine, lastLine - firstLine + 1)
    linesNow.splice(direction < 0 ? targetLine : targetLine, 0, ...block)
    const next = linesNow.join('\n')
    const newFirst = positionToOffset(next, { lineNumber: firstLine + direction + 1, column: 1 })
    const newLast = newFirst + range.block.length
    emitChange(next, { start: newFirst, end: newLast }, 'edit')
  }
  const undo = () => {
    const history = historyRef.current
    const previous = history.undo.pop()
    if (!previous) return
    history.redo.push({ value: draftRef.current, selection: getOffsets() })
    draftRef.current = previous.value
    history.lastValue = previous.value
    setDraft(previous.value)
    setSelection(previous.selection)
    selectionRef.current = previous.selection
    propsRef.current.onChange?.(previous.value)
    changeListenersRef.current.forEach(listener => listener({ changes: [{ text: previous.value }] }))
    if (inputRef.current) { inputRef.current.value = previous.value; inputRef.current.setSelectionRange(previous.selection.start, previous.selection.end) }
  }
  const redo = () => {
    const history = historyRef.current
    const next = history.redo.pop()
    if (!next) return
    history.undo.push({ value: draftRef.current, selection: getOffsets() })
    draftRef.current = next.value
    history.lastValue = next.value
    setDraft(next.value)
    setSelection(next.selection)
    selectionRef.current = next.selection
    propsRef.current.onChange?.(next.value)
    changeListenersRef.current.forEach(listener => listener({ changes: [{ text: next.value }] }))
    if (inputRef.current) { inputRef.current.value = next.value; inputRef.current.setSelectionRange(next.selection.start, next.selection.end) }
  }
  const executeEdits = (_source, edits = []) => {
    if (!Array.isArray(edits) || !edits.length) return false
    let next = draftRef.current
    const normalized = edits.map(edit => ({ ...normalizeRange(next, edit.range), text: String(edit.text ?? '') })).sort((a, b) => b.start - a.start)
    let cursor = getOffsets().start
    normalized.forEach(edit => { next = next.slice(0, edit.start) + edit.text + next.slice(edit.end); cursor = edit.start + edit.text.length })
    emitChange(next, { start: cursor, end: cursor }, 'programmatic')
    return true
  }

  const trigger = (_source, action, payload) => {
    const input = inputRef.current
    if (!input) return
    const { start, end } = getOffsets()
    const valueNow = draftRef.current
    switch (action) {
      case 'undo': undo(); break
      case 'redo': redo(); break
      case 'cursorLeft': setSelectionOffsets(Math.max(0, start - 1), Math.max(0, start - 1), true); break
      case 'cursorRight': setSelectionOffsets(Math.min(valueNow.length, end + 1), Math.min(valueNow.length, end + 1), true); break
      case 'cursorUp': {
        const pos = offsetToPosition(valueNow, start); setSelectionOffsets(positionToOffset(valueNow, { lineNumber: Math.max(1, pos.lineNumber - 1), column: pos.column }), undefined, true); break
      }
      case 'cursorDown': {
        const pos = offsetToPosition(valueNow, start); setSelectionOffsets(positionToOffset(valueNow, { lineNumber: Math.min(valueNow.split('\n').length, pos.lineNumber + 1), column: pos.column }), undefined, true); break
      }
      case 'deleteLeft': if (start !== end) replaceOffsets(start, end, ''); else if (start > 0) replaceOffsets(start - 1, start, ''); break
      case 'editor.action.selectAll': input.select(); setSelection({ start: 0, end: valueNow.length }); selectionRef.current = { start: 0, end: valueNow.length }; break
      case 'editor.action.indentLines': indentSelection(false); break
      case 'editor.action.outdentLines': indentSelection(true); break
      case 'editor.action.commentLine': toggleLineComment(); break
      case 'editor.action.duplicateLines': duplicateLines(); break
      case 'editor.action.deleteLines': deleteLines(); break
      case 'editor.action.moveLinesUp': moveLines(-1); break
      case 'editor.action.moveLinesDown': moveLines(1); break
      case 'editor.action.formatDocument': propsRef.current.onFormat?.(); break
      case 'editor.action.startFind': setFindOpen(true); setFindExpanded(false); requestAnimationFrame(() => findInputRef.current?.focus()); break
      case 'editor.action.startReplace': setFindOpen(true); setFindExpanded(true); requestAnimationFrame(() => findInputRef.current?.focus()); break
      case 'editor.action.triggerSuggest': setSuggestionsOpen(true); setSuggestionIndex(0); break
      case 'editor.action.addSelectionToNextFindMatch': {
        const selected = valueNow.slice(start, end) || wordAt(valueNow, end)?.word || ''
        if (selected) {
          const nextIndex = valueNow.indexOf(selected, Math.max(end, start) + (start === end ? 0 : 1))
          if (nextIndex >= 0) setSelectionOffsets(nextIndex, nextIndex + selected.length, true)
        }
        break
      }
      case 'editor.action.goToLine': setGoToLineOpen(true); setGoToLineValue(String(offsetToPosition(valueNow, end).lineNumber)); requestAnimationFrame(() => rootRef.current?.querySelector('.hye-editor-goto-line input')?.focus()); break
      case 'editor.action.marker.next':
      case 'editor.action.marker.prev': {
        const issueList = markersRef.current.filter(item => item.fileId === propsRef.current.file?.id).sort((a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn)
        if (issueList.length) {
          const currentPosition = offsetToPosition(draftRef.current, getOffsets().end)
          const isAfter = item => item.startLineNumber > currentPosition.lineNumber || (item.startLineNumber === currentPosition.lineNumber && item.startColumn > currentPosition.column)
          const isBefore = item => item.startLineNumber < currentPosition.lineNumber || (item.startLineNumber === currentPosition.lineNumber && item.startColumn < currentPosition.column)
          const target = action.endsWith('next') ? (issueList.find(isAfter) || issueList[0]) : ([...issueList].reverse().find(isBefore) || issueList[issueList.length - 1])
          const offset = positionToOffset(draftRef.current, { lineNumber: target.startLineNumber, column: target.startColumn })
          setSelectionOffsets(offset, offset, true)
        }
        break
      }
      default: if (payload?.text) replaceOffsets(start, end, payload.text)
    }
  }

  if (!apiRef.current) {
    const listen = (type, callback) => { listenersRef.current[type]?.add(callback); return { dispose: () => listenersRef.current[type]?.delete(callback) } }
    apiRef.current = {
      getModel,
      getValue: () => draftRef.current,
      setValue: next => modelRef.current.setValue(next),
      getSelection: () => makeRange(draftRef.current, getOffsets().start, getOffsets().end),
      getSelections: () => [makeRange(draftRef.current, getOffsets().start, getOffsets().end)],
      getPosition: () => offsetToPosition(draftRef.current, getOffsets().end),
      setPosition: position => { const offset = positionToOffset(draftRef.current, position); setSelectionOffsets(offset, offset, true) },
      setSelection: range => { const next = normalizeRange(draftRef.current, range); setSelectionOffsets(next.start, next.end, true) },
      executeEdits,
      trigger,
      focus: () => inputRef.current?.focus({ preventScroll: true }),
      hasTextFocus: () => document.activeElement === inputRef.current,
      getDomNode: () => rootRef.current,
      updateOptions: options => {
        optionsRef.current = { ...optionsRef.current, ...options }
        if ('inputMode' in options) setInputMode(options.inputMode === 'none' ? 'none' : 'text')
        if ('wordWrap' in options) propsRef.current.onWordWrap?.(options.wordWrap === 'on')
      },
      revealPositionInCenter: position => {
        const target = positionToOffset(draftRef.current, position)
        const line = offsetToPosition(draftRef.current, target).lineNumber
        const top = Math.max(0, (line - 2) * lineHeight)
        if (scrollRef.current) scrollRef.current.scrollTop = top
      },
      onDidFocusEditorText: callback => listen('focus', callback),
      onDidBlurEditorText: callback => listen('blur', callback),
      onDidChangeModelContent: callback => { changeListenersRef.current.add(callback); return { dispose: () => changeListenersRef.current.delete(callback) } },
      getMarkers: () => markersRef.current,
      getFoldingRanges: () => treeSitterDataRef.current?.folds || [],
      dispose: () => {},
    }
  }

  useEffect(() => {
    const editor = apiRef.current
    propsRef.current.onMount?.(editor)
    return () => { propsRef.current.onUnmount?.(editor); listenersRef.current.focus.clear(); listenersRef.current.blur.clear(); changeListenersRef.current.clear() }
  }, [])

  const handleSelection = event => {
    const next = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }
    selectionRef.current = next
    setSelection(next)
    if (gutterRef.current) gutterRef.current.scrollTop = scroll.top
  }
  const handleScroll = event => {
    const target = event.currentTarget
    setScroll({ top: target.scrollTop, left: target.scrollLeft })
    if (gutterRef.current) gutterRef.current.scrollTop = target.scrollTop
  }
  const handleChange = event => {
    const input = event.currentTarget
    const next = input.value
    const nextSelection = { start: input.selectionStart, end: input.selectionEnd }
    const old = draftRef.current
    const typed = next.length >= old.length && input.selectionStart >= selectionRef.current.end && next.slice(0, selectionRef.current.start) === old.slice(0, selectionRef.current.start)
    emitChange(next, nextSelection, typed ? 'type' : 'edit')
    setSuggestionsOpen(Boolean(typed && (/[\w$./\"'@:<]$/.test(next.slice(0, nextSelection.end))) && (next.slice(0, nextSelection.end).split('\n').pop().length >= 2 || /[./\"'@:<]$/.test(next))))
    setSuggestionIndex(0)
  }
  const handleKeyDown = event => {
    const { start, end } = getOffsets()
    const current = draftRef.current
    const key = event.key
    const modifier = event.ctrlKey || event.metaKey
    if (modifier && key.toLowerCase() === 'f') { event.preventDefault(); openFind(false); return }
    if (modifier && key.toLowerCase() === 'h') { event.preventDefault(); openFind(true); return }
    if (key === 'F12' && event.shiftKey) {
      event.preventDefault()
      const word = wordAt(current, end)
      if (word) { setReferenceTarget(word.word); setReferencesOpen(true); setSuggestionsOpen(false) }
      return
    }
    if (key === 'F12') { event.preventDefault(); goToDefinition(); return }
    if (suggestionsOpen && suggestions.length && key === 'ArrowDown') { event.preventDefault(); setSuggestionIndex(value => (value + 1) % suggestions.length); return }
    if (suggestionsOpen && suggestions.length && key === 'ArrowUp') { event.preventDefault(); setSuggestionIndex(value => (value - 1 + suggestions.length) % suggestions.length); return }
    if (suggestionsOpen && suggestions.length && key === 'Enter') { event.preventDefault(); chooseSuggestion(suggestions[suggestionIndex]); return }
    if (key === 'Escape' && referencesOpen) { event.preventDefault(); setReferencesOpen(false); return }
    if (key === 'Escape' && suggestionsOpen) { event.preventDefault(); setSuggestionsOpen(false); return }
    if (modifier && event.code === 'Space') { event.preventDefault(); setSuggestionsOpen(true); setSuggestionIndex(0); return }
    if (modifier && key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); return }
    if (modifier && key.toLowerCase() === 'y') { event.preventDefault(); redo(); return }
    if (modifier && key === '/') { event.preventDefault(); toggleLineComment(); return }
    if (modifier && event.shiftKey && key.toLowerCase() === 'd') { event.preventDefault(); duplicateLines(); return }
    if (modifier && event.shiftKey && key.toLowerCase() === 'k') { event.preventDefault(); deleteLines(); return }
    if (event.altKey && key === 'ArrowUp') { event.preventDefault(); moveLines(-1); return }
    if (event.altKey && key === 'ArrowDown') { event.preventDefault(); moveLines(1); return }
    if (key === 'Tab') { event.preventDefault(); indentSelection(event.shiftKey); return }
    if (key === 'Enter') {
      event.preventDefault()
      const lineStart = current.lastIndexOf('\n', Math.max(0, start - 1)) + 1
      const before = current.slice(lineStart, start)
      const indentation = before.match(/^\s*/)?.[0] || ''
      const previous = current[start - 1] || ''
      const nextChar = current[end] || ''
      const extra = PAIRS[previous] && nextChar === PAIRS[previous] ? INDENT : PAIRS[previous] ? INDENT : ''
      const insertion = `\n${indentation}${extra}${extra ? `\n${indentation}` : ''}`
      replaceOffsets(start, end, insertion)
      if (extra) setSelectionOffsets(start + 1 + indentation.length + extra.length, start + 1 + indentation.length + extra.length, true)
      return
    }
    if (key === 'Backspace' && start === end && start > 0 && PAIRS[current[start - 1]] && current[start] === PAIRS[current[start - 1]]) {
      event.preventDefault(); replaceOffsets(start - 1, start + 1, ''); return
    }
    if (key.length === 1 && !modifier && !event.altKey) {
      if (CLOSERS.has(key) && current[start] === key && start === end) { event.preventDefault(); setSelectionOffsets(start + 1, start + 1, true); return }
      if (PAIRS[key] || ['"', "'", '`'].includes(key)) {
        const closing = PAIRS[key] || key
        event.preventDefault()
        const selected = current.slice(start, end)
        const insertion = key + selected + closing
        replaceOffsets(start, end, insertion)
        if (selected) setSelectionOffsets(start + 1, start + 1 + selected.length, true)
        else setSelectionOffsets(start + 1, start + 1, true)
        return
      }
    }
  }
  const goToDefinition = () => {
    const caret = getOffsets().end
    const word = wordAt(draftRef.current, caret)
    if (!word) return
    const currentFile = propsRef.current.file ? { ...propsRef.current.file, content: draftRef.current } : null
    const candidates = []
    if (currentFile) {
      const own = collectProjectSymbols(currentFile, draftRef.current, language).filter(item => item.name === word.word)
      own.forEach(item => candidates.push({ file: currentFile, symbol: item }))
    }
    for (const candidate of propsRef.current.files || []) {
      if (!candidate || candidate.id === currentFile?.id || candidate.type !== 'file' || candidate.binary || typeof candidate.content !== 'string') continue
      const candidateLanguage = candidate.language || languageFromFileName(candidate.name)
      const symbols = collectProjectSymbols(candidate, candidate.content, candidateLanguage)
      symbols.filter(item => item.name === word.word && (item.exported || !['javascript','typescript'].includes(candidateLanguage))).forEach(item => candidates.push({ file: candidate, symbol: item }))
    }
    const target = candidates.find(item => item.file.id === currentFile?.id) || candidates[0]
    if (!target) return
    const targetLine = Math.max(1, Number(target.symbol.line) || 1)
    const targetText = String(target.file.content || '').split('\n')[targetLine - 1] || ''
    const targetColumn = Number.isInteger(target.symbol.start) && target.symbol.start >= 0
      ? offsetToPosition(String(target.file.content || ''), target.symbol.start).column
      : Math.max(1, targetText.indexOf(word.word) + 1)
    propsRef.current.onOpenFile?.(target.file, { lineNumber: targetLine, column: targetColumn })
  }
  const openReference = reference => {
    if (!reference) return
    setReferencesOpen(false)
    const position = { lineNumber: reference.lineNumber, column: reference.column }
    if (reference.file?.id === propsRef.current.file?.id) {
      const offset = positionToOffset(draftRef.current, position)
      setSelectionOffsets(offset, offset, true)
      apiRef.current?.revealPositionInCenter(position)
    } else propsRef.current.onOpenFile?.(reference.file, position)
  }

  const chooseSuggestion = suggestion => {
    if (!suggestion) return
    const { start, end } = getOffsets()
    const word = wordAt(draftRef.current, end)
    const from = word ? word.start : start
    const to = word ? word.end : end
    const insertText = String(suggestion.insertText || suggestion.label || '').replace(/\$\{\d+:([^}]+)\}|\$\{\d+\}|\$\d+/g, '$1')
    replaceOffsets(from, to, insertText, 'programmatic')
    setSuggestionsOpen(false)
  }

  const gutterRows = useMemo(() => {
    const available = Math.max(1, (scrollRef.current?.clientWidth || 360) - 28)
    return lines.map((line, index) => ({ number: index + 1, wraps: wordWrap ? Math.max(1, Math.ceil(line.length * charWidth / available)) : 1 }))
  }, [lines, wordWrap, charWidth, scroll.width])
  const activeLineTop = (gutterRows.slice(0, Math.max(0, activePosition.lineNumber - 1)).reduce((total, row) => total + row.wraps, 0) * lineHeight) + 8

  return (
    <div className={`hyecode-editor ${showMinimap ? 'has-minimap' : ''} ${selectionMode ? 'selection-mode' : ''}`} ref={rootRef} data-language={language} data-tree-sitter={treeSitterData?.grammar || "unavailable"} data-fold-ranges={treeSitterData?.folds?.length || 0} style={{ gridTemplateColumns: `${gutterWidth}px minmax(0, 1fr)` }}>
      <div className="hye-editor-gutter" ref={gutterRef} aria-hidden="true">
        <div className="hye-editor-gutter-inner" style={{ transform: `translateY(${-scroll.top}px)` }}>
          {gutterRows.map(row => <div className={`hye-editor-gutter-line ${activePosition.lineNumber === row.number ? 'active' : ''}`} key={row.number} style={{ height: lineHeight * row.wraps, lineHeight: `${lineHeight}px` }} onMouseDown={event => { event.preventDefault(); const offset = positionToOffset(draftRef.current, { lineNumber: row.number, column: 1 }); setSelectionOffsets(offset, positionToOffset(draftRef.current, { lineNumber: row.number, column: draftRef.current.split('\n')[row.number - 1].length + 1 }), true) }}>{row.number}</div>)}
        </div>
      </div>
      <div className="hye-editor-main">
        <div className="hye-editor-viewport" ref={scrollRef} onScroll={handleScroll}>
          <div className="hye-editor-content" style={{ width: contentWidth, minHeight: '100%', fontSize: `${fontSize}px`, lineHeight: `${lineHeight}px` }}>
            <div className="hye-editor-active-line" style={{ top: `${activeLineTop}px`, height: `${lineHeight}px` }} />
            <pre className={`hye-editor-highlight ${wordWrap ? 'wrapped' : ''}`} aria-hidden="true" style={{ fontSize: `${fontSize}px`, lineHeight: `${lineHeight}px` }}><code>{highlight}{draft.endsWith('\n') ? '\u200b' : ''}</code></pre>
            <textarea
              ref={inputRef}
              className="inputarea hye-editor-input"
              value={draft}
              onChange={handleChange}
              onSelect={handleSelection}
              onClick={event => { handleSelection(event); if ((event.ctrlKey || event.metaKey) && wordAt(draftRef.current, event.currentTarget.selectionStart)) goToDefinition() }}
              onKeyUp={handleSelection}
              onKeyDown={handleKeyDown}
              onScroll={event => { if (scrollRef.current) { scrollRef.current.scrollTop = event.currentTarget.scrollTop; scrollRef.current.scrollLeft = event.currentTarget.scrollLeft } }}
              onFocus={() => listenersRef.current.focus.forEach(listener => listener())}
              onBlur={() => { setSuggestionsOpen(false); listenersRef.current.blur.forEach(listener => listener()) }}
              onCopy={event => { /* The app-level clipboard handler owns persistence. */ }}
              onPaste={() => {}}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              inputMode={inputMode}
              readOnly={selectionMode}
              wrap={wordWrap ? 'soft' : 'off'}
              aria-label="Code editor"
              style={{ fontSize: `${fontSize}px`, lineHeight: `${lineHeight}px`, minHeight: `calc(100% - 16px)` }}
            />
          </div>
        </div>
        {showMinimap && <div className="hye-editor-minimap" onClick={event => { const bounds = event.currentTarget.getBoundingClientRect(); const ratio = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)); if (scrollRef.current) scrollRef.current.scrollTop = ratio * Math.max(0, scrollRef.current.scrollHeight - scrollRef.current.clientHeight) }} title="Click to navigate through the file">
          {minimapLines.map(({ line, index }) => <div key={index} className={index + 1 === activePosition.lineNumber ? 'active' : ''} style={{ width: `${Math.max(5, Math.min(100, line.length / longestLine * 100))}%` }} />)}
        </div>}
        {selectionMode && selection.start !== selection.end && <div className="hye-selection-actions" onMouseDown={event => event.preventDefault()}>
          <button onClick={() => propsRef.current.onSelectionAction?.('copy', draftRef.current.slice(selection.start, selection.end))}>Copy</button>
          <button onClick={() => { propsRef.current.onSelectionAction?.('cut', draftRef.current.slice(selection.start, selection.end)); replaceOffsets(selection.start, selection.end, '', 'programmatic') }}>Cut</button>
          <button onClick={() => replaceOffsets(selection.start, selection.end, '', 'programmatic')}>Delete</button>
          <button onClick={() => { setSelectionReplaceValue(''); setSelectionReplaceOpen(true); requestAnimationFrame(() => rootRef.current?.querySelector('.hye-selection-replace input')?.focus()) }}>Replace</button>
        </div>}
        {selectionMode && selectionReplaceOpen && selection.start !== selection.end && <div className="hye-selection-replace" onMouseDown={event => event.stopPropagation()}><input value={selectionReplaceValue} onChange={event => setSelectionReplaceValue(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); replaceOffsets(selection.start, selection.end, selectionReplaceValue, 'programmatic'); setSelectionReplaceOpen(false) } }} placeholder="Replace selected code with…" inputMode={inputMode}/><button onClick={() => { replaceOffsets(selection.start, selection.end, selectionReplaceValue, 'programmatic'); setSelectionReplaceOpen(false) }}>Apply</button><button onClick={() => setSelectionReplaceOpen(false)}>×</button></div>}
        {goToLineOpen && <div className="hye-editor-goto-line" onMouseDown={event => event.stopPropagation()}><input value={goToLineValue} onChange={event => setGoToLineValue(event.target.value.replace(/[^0-9]/g, ''))} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); const line = Math.max(1, Math.min(lines.length, Number(goToLineValue) || 1)); const offset = positionToOffset(draftRef.current, { lineNumber: line, column: 1 }); setSelectionOffsets(offset, offset, true); apiRef.current?.revealPositionInCenter({ lineNumber: line, column: 1 }); setGoToLineOpen(false); inputRef.current?.focus({ preventScroll: true }) } }} inputMode={inputMode} placeholder="Line number"/><button onClick={() => { const line = Math.max(1, Math.min(lines.length, Number(goToLineValue) || 1)); const offset = positionToOffset(draftRef.current, { lineNumber: line, column: 1 }); setSelectionOffsets(offset, offset, true); apiRef.current?.revealPositionInCenter({ lineNumber: line, column: 1 }); setGoToLineOpen(false); inputRef.current?.focus({ preventScroll: true }) }}>Go</button><button onClick={() => setGoToLineOpen(false)}>×</button></div>}
        {suggestionsOpen && suggestions.length > 0 && <div className="hye-editor-suggestions" role="listbox">
          {suggestions.map((item, index) => <button key={`${item.label}-${index}`} className={index === suggestionIndex ? 'active' : ''} onMouseDown={event => event.preventDefault()} onClick={() => chooseSuggestion(item)} role="option" aria-selected={index === suggestionIndex}><span>{item.label}</span><small>{item.detail || item.kind}</small></button>)}
        </div>}
        {findOpen && <div className={`hye-editor-find-panel ${findExpanded ? 'expanded' : ''}`} onMouseDown={event => event.stopPropagation()}>
          <div className="hye-editor-find-row">
            <input ref={findInputRef} inputMode={inputMode} value={findValue} onChange={event => { setFindValue(event.target.value); setFindIndex(0) }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); selectFindMatch(findIndex + (event.shiftKey ? -1 : 1)) } else if (event.key === 'Escape') { event.preventDefault(); setFindOpen(false); inputRef.current?.focus({ preventScroll: true }) } }} placeholder="Find in file" aria-label="Find in file" />
            <span>{findMatches.length ? `${Math.min(findIndex + 1, findMatches.length)} / ${findMatches.length}` : '0 / 0'}</span>
            <button title="Previous match" onClick={() => selectFindMatch(findIndex - 1)}>↑</button>
            <button title="Next match" onClick={() => selectFindMatch(findIndex + 1)}>↓</button>
            <button title={findExpanded ? 'Hide replace' : 'Show replace'} onClick={() => setFindExpanded(value => !value)}>{findExpanded ? '−' : '↔'}</button>
            <button title="Close find" onClick={() => { setFindOpen(false); inputRef.current?.focus({ preventScroll: true }) }}>×</button>
          </div>
          {findExpanded && <div className="hye-editor-find-row replace">
            <input inputMode={inputMode} value={replaceValue} onChange={event => setReplaceValue(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); replaceFindMatch() } }} placeholder="Replace with" aria-label="Replace with" />
            <button onClick={replaceFindMatch} disabled={!findMatches.length}>Replace</button>
            <button onClick={replaceAllFindMatches} disabled={!findMatches.length}>Replace all</button>
          </div>}
        </div>}
        {referencesOpen && <div className="hye-editor-references" role="listbox">
          <div className="hye-editor-references-head"><strong>References: {referenceTarget}</strong><button onMouseDown={event => event.preventDefault()} onClick={() => setReferencesOpen(false)} aria-label="Close references">×</button></div>
          {references.length ? references.map((item, index) => <button key={`${item.file.id}-${item.lineNumber}-${item.column}-${index}`} onMouseDown={event => event.preventDefault()} onClick={() => openReference(item)} role="option"><small>{item.file.name}:{item.lineNumber}</small><span>{item.text.trim()}</span></button>) : <p>No references found in the loaded workspace files.</p>}
        </div>}
      </div>
    </div>
  )
}

export default HyecodeEditor
