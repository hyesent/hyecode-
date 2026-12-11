import { SUGGESTION_CATALOG } from './catalog.js'

const code = value => String(value || '')
const languageAliases = { js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript', py: 'python', pyw: 'python', kt: 'kotlin', kts: 'kotlin', htm: 'html', scss: 'scss', sass: 'scss', yml: 'yaml', h: 'c', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hxx: 'cpp', cs: 'csharp', rs: 'rust', go: 'go', php: 'php', sql: 'sql', vue: 'vue', svelte: 'svelte', md: 'markdown', mdx: 'markdown', jsonc: 'jsonc', tf: 'hcl', sh: 'shell', bash: 'shell', zsh: 'shell', ps1: 'powershell', rb: 'ruby', swift: 'swift', dart: 'dart', gql: 'graphql', graphql: 'graphql', gradle: 'groovy', groovy: 'groovy', lua: 'lua', r: 'r', sol: 'sol', hcl: 'hcl', ex: 'elixir', exs: 'elixir', erl: 'erlang', clj: 'clojure', scala: 'scala', astro: 'astro', proto: 'protobuf', bat: 'bat', cmd: 'bat', toml: 'toml', ini: 'toml', dockerfile: 'dockerfile', makefile: 'makefile', mk: 'makefile' }
const languageForProjectFile = file => {
  const name = String(file?.name || file?.path || '').split('/').pop().toLowerCase()
  const extension = name.includes('.') ? name.split('.').pop() : name
  // Keep Monaco's HTML tokenizer for component files, but choose their framework catalog here.
  if (['vue','svelte','astro'].includes(extension)) return extension
  if (file?.language) return languageAliases[file.language] || file.language
  const map = {
    js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
    html: 'html', htm: 'html', css: 'css', scss: 'scss', sass: 'scss', less: 'less', py: 'python', pyw: 'python', kt: 'kotlin', kts: 'kotlin',
    java: 'java', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', cs: 'csharp', go: 'go', rs: 'rust', php: 'php', sql: 'sql',
    json: 'json', jsonc: 'json', yaml: 'yaml', yml: 'yaml', xml: 'xml', svg: 'xml', vue: 'vue', svelte: 'svelte', md: 'markdown', mdx: 'markdown',
    toml: 'toml', sh: 'shell', bash: 'shell', zsh: 'shell', ps1: 'powershell', rb: 'ruby', swift: 'swift', dart: 'dart', graphql: 'graphql', gql: 'graphql',
    gradle: 'groovy', groovy: 'groovy', lua: 'lua', r: 'r', sol: 'sol', tf: 'hcl', hcl: 'hcl', ex: 'elixir', exs: 'elixir', erl: 'erlang', clj: 'clojure',
    scala: 'scala', astro: 'astro', proto: 'protobuf', bat: 'bat', cmd: 'bat', mk: 'makefile'
  }
  if (name === 'dockerfile') return 'dockerfile'
  if (name === 'makefile' || name === 'gnumakefile') return 'makefile'
  return map[extension] || 'text'
}

export function collectProjectSymbols(file, content = file?.content || '', language = file?.language || 'javascript') {
  const found = new Map()
  const text = code(content)
  const add = (name, kind, line, exported = false, detail = '') => {
    const clean = String(name || '').trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop().replace(/^\*\s+as\s+/, '')
    if (!clean || !/^[\w$]+$/.test(clean) || found.has(clean) || clean === 'default') return
    found.set(clean, { name: clean, kind, line, exported, detail })
  }
  const patterns = [
    [/(?:^|\n)\s*(export\s+)?(?:default\s+)?(?:async\s+)?function\s+([\w$]+)/g, 'Function', 2],
    [/(?:^|\n)\s*(export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/g, 'Class', 2],
    [/(?:^|\n)\s*(?:(?:public|private|protected|internal|abstract|final|sealed|static)\s+)*(?:class|interface|enum|record|struct|trait|protocol|actor)\s+([\w$]+)/g, 'Class', 1],
    [/(?:^|\n)\s*(export\s+)?(?:interface|type|enum)\s+([\w$]+)/g, 'Type', 2],
    [/(?:^|\n)\s*(export\s+)?(?:const|let|var|val)\s+([\w$]+)\s*(?::[^=;\n]+)?\s*(?:=|;|$)/g, 'Variable', 2],
    [/(?:^|\n)\s*(?:async\s+)?def\s+([\w$]+)/g, 'Function', 1],
    [/\b(?:fun|fn|func)\s+(?:\([^)]*\)\s*)?([\w$]+)\s*(?=[<(]|$)/g, 'Function', 1],
    [/\b(?:pub\s+)?(?:struct|trait|record|enum|interface|type|protocol|actor)\s+([\w$]+)/g, 'Type', 1],
    [/\b(?:public|private|protected|internal)?\s*(?:(?:static|final|override|virtual|abstract|async|suspend|extern|inline)\s+)*(?:[\w$<>\[\],.?]+\s+)+([A-Za-z_$][\w$]*)\s*(?=\([^;{}]*\)\s*(?:\{|=>|:))/g, 'Function', 1],
  ]
  for (const [pattern, kind, nameIndex] of patterns) {
    let match
    while ((match = pattern.exec(text))) {
      const exported = /export/.test(match[1] || '') || /\bpub\b/.test(match[0])
      add(match[nameIndex], kind, text.slice(0, match.index).split('\n').length, exported, `${kind} · ${language}`)
    }
  }
  // Export lists make declarations in a source file available to other project files.
  const exportLists = /export\s*\{([^}]+)\}/g
  let listMatch
  while ((listMatch = exportLists.exec(text))) for (const item of listMatch[1].split(',')) add(item.trim().split(/\s+as\s+/)[0], 'Export', text.slice(0, listMatch.index).split('\n').length, true, 'Named export')
  // React component-style declarations and Python classes/functions not covered by typed syntax.
  const react = /(?:const|let|var)\s+([A-Z][\w$]+)\s*=\s*(?:\([^)]*\)|[\w$]+)\s*=>/g
  let match
  while ((match = react.exec(text))) add(match[1], 'Component', text.slice(0, match.index).split('\n').length, /export/.test(text.slice(Math.max(0, match.index - 30), match.index)), 'Component')
  // Capture names from imports too; they are useful suggestions but rank below declarations.
  const imports = /import\s+(?:type\s+)?(?:([\w$]+)|\{([^}]+)\}|\*\s+as\s+([\w$]+))\s+from\s+['"][^'"]+['"]/g
  while ((match = imports.exec(text))) {
    if (match[1]) add(match[1], 'Import', text.slice(0, match.index).split('\n').length, false, 'Imported project/dependency symbol')
    if (match[3]) add(match[3], 'Import', text.slice(0, match.index).split('\n').length, false, 'Imported namespace')
    if (match[2]) for (const item of match[2].split(',')) add(item.trim().split(/\s+as\s+/).pop(), 'Import', text.slice(0, match.index).split('\n').length, false, 'Imported symbol')
  }
  return [...found.values()]
}

const symbolCache = new WeakMap()
function cachedProjectSymbols(file, content, language) {
  if (!file || typeof file !== 'object') return collectProjectSymbols(file, content, language)
  const previous = symbolCache.get(file)
  if (previous && previous.content === content && previous.language === language) return previous.rows
  const rows = collectProjectSymbols(file, content, language)
  symbolCache.set(file, { content, language, rows })
  return rows
}

function collectMarkupIdentifiers(file, content = file?.content || '') {
  const found = new Map()
  const text = code(content)
  const add = (name, kind, index) => {
    const value = String(name || '').trim()
    if (!/^[a-zA-Z_][\w-]*$/.test(value) || found.has(value)) return
    found.set(value, { name: value, kind, line: text.slice(0, index).split('\n').length, exported: false, detail: kind === 'ClassName' ? 'Project CSS class' : 'Project markup id' })
  }
  const extension = String(file?.name || file?.path || '').split('.').pop().toLowerCase()
  const isStylesheet = ['css','scss','sass','less'].includes(extension)
  if (isStylesheet) {
    const selector = /(?:^|[\s,>+~])\.([a-zA-Z_][\w-]*)/g
    const idSelector = /(?:^|[\s,>+~])#([a-zA-Z_][\w-]*)/g
    let match
    while ((match = selector.exec(text))) add(match[1], 'ClassName', match.index)
    while ((match = idSelector.exec(text))) add(match[1], 'Id', match.index)
  } else {
    const classAttribute = /(?:class|className)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    const idAttribute = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let match
    while ((match = classAttribute.exec(text))) for (const name of (match[1] || match[2] || '').split(/\s+/)) add(name, 'ClassName', match.index)
    while ((match = idAttribute.exec(text))) add(match[1] || match[2], 'Id', match.index)
  }
  return [...found.values()]
}

function contextTokens(prefix, language) {
  const p = String(prefix || '').trimEnd()
  const lower = p.toLowerCase()
  const contexts = new Set()
  if (/\b(import|from)\s*['"]?[^'"]*$/.test(p)) contexts.add('import')
  if (/\b(await|async)\b/.test(lower)) contexts.add('async')
  if (/\b(return|=>)\s*$/.test(p)) contexts.add('expression')
  if (/\b(function|def|fun|class|interface|type)\s*$/.test(p)) contexts.add('declaration')
  if (language === 'html') {
    if (/<[\w:-]*$/.test(p)) contexts.add('tag')
    else if (/<[\w:-]+\s+[^>]*$/.test(p)) contexts.add('attribute')
  }
  if (['css','scss','less'].includes(language)) {
    if (/[{;]\s*[\w-]*$/.test(p)) contexts.add('property')
    if (/:[^;{}]*$/.test(p)) contexts.add('value')
    if (/@[\w-]*$/.test(p)) contexts.add('at-rule')
  }
  if (/\b(useState|useEffect|useMemo|useCallback)\s*\(/.test(p)) contexts.add('react')
  if (/\b(console|document|window|process|fs|path)\.$/.test(p)) contexts.add('member')
  if (language === 'sql') {
    if (/\b(select|where|having|order by|group by)\s+[^;]*$/i.test(p)) contexts.add('sql-select')
    if (/\b(from|join|update|into)\s+[^;]*$/i.test(p)) contexts.add('sql-table')
  }
  return contexts
}

function scoreSuggestion(item, { word, prefix, contexts, fileSymbols, projectSymbols, language }) {
  const label = String(item.label || '')
  const lowerLabel = label.toLowerCase()
  const lowerWord = word.toLowerCase()
  let score = Number(item.weight || 1) * 100
  if (lowerWord) {
    if (lowerLabel === lowerWord) score += 220
    else if (lowerLabel.startsWith(lowerWord)) score += 150 - Math.min(30, label.length - word.length)
    else if (lowerLabel.includes(lowerWord)) score += 45
    else return -1
  }
  if (item.contexts?.some(token => contexts.has(token))) score += 55
  if (item.contexts?.length && !item.contexts.some(token => contexts.has(token))) score -= 12
  if (contexts.has('tag') && item.kind === 'Tag') score += 130
  if (contexts.has('attribute') && item.kind === 'Attribute') score += 120
  if (contexts.has('property') && item.kind === 'Property') score += 120
  if (contexts.has('value') && item.kind === 'Value') score += 120
  if (contexts.has('react') && /^(use|memo|Suspense|create)/.test(label)) score += 85
  if (contexts.has('member') && item.kind === 'API') score += 35
  if (contexts.has('async') && /Promise|fetch|await|async|then|catch/.test(label)) score += 60
  if (contexts.has('import') && item.kind === 'File') score += 160
  if (item.kind === 'Snippet' && prefix.trim().length < 2 && !contexts.size) score -= 18
  if (item.symbolScope === 'current') score += 100
  if (item.symbolScope === 'project') score += item.exported ? 90 : 40
  if (fileSymbols?.has(label)) score += 60
  if (projectSymbols?.has(label)) score += 35
  if (item.language && item.language !== language) score -= 50
  return score
}

export function buildRankedSuggestions({ language = 'javascript', prefix = '', word = '', currentFile = null, files = [], limit = 70 } = {}) {
  const inferredActiveLanguage = languageForProjectFile(currentFile)
  const lang = ['vue','svelte','astro'].includes(inferredActiveLanguage) ? inferredActiveLanguage : (languageAliases[language] || language)
  const activeText = code(currentFile?.content)
  const staticEntries = [...(SUGGESTION_CATALOG[lang] || [])]
  const contexts = contextTokens(prefix, lang)
  const currentSymbolRows = cachedProjectSymbols(currentFile, activeText, lang)
  const markupLanguages = new Set(['html','css','scss','less','javascript','typescript','vue','svelte','astro'])
  const useMarkupIdentifiers = markupLanguages.has(lang)
  const currentMarkupRows = useMarkupIdentifiers ? collectMarkupIdentifiers(currentFile, activeText) : []
  const fileSymbols = new Set(currentSymbolRows.map(item => item.name))
  const projectRows = []
  const seenFiles = new Set()
  for (const file of files || []) {
    if (!file || file.type !== 'file' || file.binary || typeof file.content !== 'string' || file.id === currentFile?.id) continue
    const fileLanguage = languageForProjectFile(file)
    const compatible = fileLanguage === lang || (['javascript', 'typescript'].includes(fileLanguage) && ['javascript', 'typescript'].includes(lang))
    if (seenFiles.has(file.id)) continue
    seenFiles.add(file.id)
    if (compatible) {
      const symbols = cachedProjectSymbols(file, file.content, fileLanguage)
      for (const symbol of symbols) projectRows.push({ ...symbol, scope: 'project', filePath: file.path || file.name, sourceLanguage: fileLanguage })
    }
    if (useMarkupIdentifiers && markupLanguages.has(fileLanguage)) {
      const markupRows = collectMarkupIdentifiers(file, file.content)
      for (const symbol of markupRows) projectRows.push({ ...symbol, scope: 'project', filePath: file.path || file.name, sourceLanguage: fileLanguage })
    }
  }
  const candidates = []
  for (const symbol of currentSymbolRows) candidates.push({ label: symbol.name, insertText: symbol.name, kind: symbol.kind, detail: `${symbol.detail || symbol.kind} · current file`, symbolScope: 'current', filterText: symbol.name })
  for (const symbol of currentMarkupRows) candidates.push({ label: symbol.name, insertText: symbol.name, kind: 'Value', detail: `${symbol.detail} · current file`, symbolScope: 'current', filterText: symbol.name })
  for (const symbol of projectRows) candidates.push({ label: symbol.name, insertText: symbol.name, kind: ['ClassName','Id'].includes(symbol.kind) ? 'Value' : symbol.kind, detail: `${symbol.exported ? 'Exported' : 'Project'} symbol · ${symbol.filePath}`, symbolScope: 'project', exported: symbol.exported, filterText: symbol.name })
  const before = String(prefix || '')
  const projectSymbolNames = new Set(projectRows.map(symbol => symbol.name))
  if (contexts.has('import')) {
    for (const file of files || []) if (file?.type === 'file' && file.id !== currentFile?.id) {
      const name = String(file.name || '')
      if (!name || name.startsWith('.')) continue
      candidates.push({ label: name, insertText: name, kind: 'File', detail: `Workspace file · ${file.path || name}`, symbolScope: 'project' })
    }
  }
  candidates.push(...staticEntries)
  const deduped = new Map()
  for (const item of candidates) {
    const key = `${item.label}\u0000${item.insertText}`
    const existing = deduped.get(key)
    if (!existing || Number(item.weight || 1) > Number(existing.weight || 1) || item.symbolScope === 'current') deduped.set(key, item)
  }
  const ranked = [...deduped.values()].map(item => ({ ...item, score: scoreSuggestion(item, { word, prefix: before, contexts, fileSymbols, projectSymbols: projectSymbolNames, language: lang }) }))
    .filter(item => item.score >= 0)
    .sort((a, b) => b.score - a.score || String(a.label).localeCompare(String(b.label)))
  return ranked.slice(0, limit).map((item, index) => ({ ...item, sortText: String(9999 - Math.round(item.score)).padStart(4, '0') + String(index).padStart(3, '0') }))
}

export function getQuickSuggestions({ language = 'javascript', prefix = '', word = '', currentFile = null, files = [], limit = 7 } = {}) {
  const list = buildRankedSuggestions({ language, prefix, word, currentFile, files, limit: 50 })
  return list.filter(item => item.kind !== 'Snippet' && item.label && !/^(true|false|null|undefined)$/.test(item.label)).slice(0, limit).map(item => item.label)
}
