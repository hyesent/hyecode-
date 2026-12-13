import { SUGGESTION_CATALOG } from './catalog.js'
import { parse as parseJavaScript } from '@babel/parser'

const code = value => String(value || '')
const languageAliases = { js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript', py: 'python', pyw: 'python', kt: 'kotlin', kts: 'kotlin', htm: 'html', scss: 'scss', sass: 'scss', yml: 'yaml', h: 'c', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hxx: 'cpp', cs: 'csharp', rs: 'rust', go: 'go', php: 'php', sql: 'sql', vue: 'vue', svelte: 'svelte', md: 'markdown', mdx: 'markdown', jsonc: 'jsonc', tf: 'hcl', sh: 'shell', bash: 'shell', zsh: 'shell', ps1: 'powershell', rb: 'ruby', swift: 'swift', dart: 'dart', gql: 'graphql', graphql: 'graphql', gradle: 'groovy', groovy: 'groovy', lua: 'lua', r: 'r', sol: 'sol', hcl: 'hcl', ex: 'elixir', exs: 'elixir', erl: 'erlang', clj: 'clojure', scala: 'scala', astro: 'astro', proto: 'protobuf', bat: 'bat', cmd: 'bat', toml: 'toml', ini: 'toml', dockerfile: 'dockerfile', makefile: 'makefile', mk: 'makefile' }
const languageForProjectFile = file => {
  const name = String(file?.name || file?.path || '').split('/').pop().toLowerCase()
  const extension = name.includes('.') ? name.split('.').pop() : name
  // Choose framework-aware catalogs for component files; editor tokenization is handled separately.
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

function bindingNames(node, output = []) {
  if (!node) return output
  if (node.type === 'Identifier') output.push(node.name)
  else if (node.type === 'RestElement') bindingNames(node.argument, output)
  else if (node.type === 'AssignmentPattern') bindingNames(node.left, output)
  else if (node.type === 'TSParameterProperty') bindingNames(node.parameter, output)
  else if (node.type === 'ObjectPattern') {
    for (const property of node.properties || []) {
      if (property.type === 'RestElement') bindingNames(property.argument, output)
      else bindingNames(property.value || property.argument, output)
    }
  } else if (node.type === 'ArrayPattern') {
    for (const element of node.elements || []) bindingNames(element, output)
  }
  return output
}

function collectParsedJavaScriptSymbols(file, content, language) {
  const text = code(content)
  const isTypeScript = ['typescript','tsx'].includes(language) || /\.(?:ts|tsx|mts|cts)$/i.test(String(file?.name || file?.path || ''))
  let ast
  try {
    const plugins = ['jsx','decorators-legacy','classProperties','classPrivateProperties','classPrivateMethods','dynamicImport','importMeta','topLevelAwait','explicitResourceManagement']
    if (isTypeScript) plugins.push('typescript')
    ast = parseJavaScript(text, {
      sourceType: 'unambiguous',
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      errorRecovery: true,
      plugins,
    })
  } catch {
    // A malformed or not-yet-finished file should still receive the conservative fallback.
    return null
  }

  const found = new Map()
  const add = (name, kind, node, exported = false, detail = '') => {
    const clean = String(name || '').trim()
    if (!clean || !/^[\w$]+$/.test(clean) || clean === 'default') return
    const previous = found.get(clean)
    const row = {
      name: clean,
      kind,
      line: node?.loc?.start?.line || 1,
      exported: Boolean(exported || previous?.exported),
      detail: detail || `${kind} · ${language}`,
      start: Number.isInteger(node?.start) ? node.start : -1,
      end: Number.isInteger(node?.end) ? node.end : -1,
    }
    if (!previous || (exported && !previous.exported)) found.set(clean, row)
  }
  const addVariable = (declaration, exported) => {
    for (const declarator of declaration.declarations || []) {
      for (const name of bindingNames(declarator.id)) {
        const initializer = declarator.init
        const isCallable = initializer && ['ArrowFunctionExpression','FunctionExpression'].includes(initializer.type)
        // React components conventionally use PascalCase names. Avoid serializing
        // entire AST subtrees just to look for JSX nodes on every file scan.
        const kind = /^[A-Z]/.test(name) && isCallable ? 'Component' : isCallable ? 'Function' : 'Variable'
        add(name, kind, declarator.id, exported, kind === 'Component' ? 'React component' : `${kind} · ${declaration.kind || 'const'}`)
      }
    }
  }

  for (const statement of ast.program.body || []) {
    let node = statement
    let exported = false
    if (statement.type === 'ExportNamedDeclaration') {
      exported = true
      node = statement.declaration
      for (const specifier of statement.specifiers || []) {
        const local = specifier.exported?.name || specifier.local?.name
        if (local) add(local, 'Export', specifier, true, 'Named export')
      }
      if (!node) continue
    } else if (statement.type === 'ExportDefaultDeclaration') {
      exported = true
      node = statement.declaration
      if (node?.id?.name) add(node.id.name, node.type === 'ClassDeclaration' ? 'Class' : 'Function', node.id, true, 'Default export')
      if (node?.type === 'FunctionDeclaration' || node?.type === 'ClassDeclaration') continue
    }

    if (!node) continue
    if (node.type === 'VariableDeclaration') addVariable(node, exported)
    else if (node.type === 'FunctionDeclaration' && node.id?.name) add(node.id.name, 'Function', node.id, exported)
    else if (node.type === 'ClassDeclaration' && node.id?.name) add(node.id.name, 'Class', node.id, exported)
    else if (node.type === 'ImportDeclaration') {
      for (const specifier of node.specifiers || []) if (specifier.local?.name) add(specifier.local.name, 'Import', specifier.local, false, `Imported from ${node.source?.value || 'module'}`)
    } else if (['TSInterfaceDeclaration','TSTypeAliasDeclaration','TSEnumDeclaration','EnumDeclaration'].includes(node.type) && node.id?.name) {
      add(node.id.name, 'Type', node.id, exported, `${node.type.replace('TS','')} · ${language}`)
    } else if (node.type === 'TSDeclareFunction' && node.id?.name) add(node.id.name, 'Function', node.id, exported)
  }
  return [...found.values()]
}

const visibleSymbolCache = new Map()
function collectVisibleJavaScriptSymbols(file, content, language, cursorOffset) {
  const text = code(content)
  const cacheKey = String(file?.id || file?.path || file?.name || 'active')
  const cached = visibleSymbolCache.get(cacheKey)
  if (cached && cached.content === text && cached.language === language && cached.cursorOffset === cursorOffset) return cached.rows
  const isTypeScript = ['typescript','tsx'].includes(language) || /\.(?:ts|tsx|mts|cts)$/i.test(String(file?.name || file?.path || ''))
  let ast
  try {
    const plugins = ['jsx','decorators-legacy','classProperties','classPrivateProperties','classPrivateMethods','dynamicImport','importMeta','topLevelAwait','explicitResourceManagement']
    if (isTypeScript) plugins.push('typescript')
    ast = parseJavaScript(text, { sourceType: 'unambiguous', allowAwaitOutsideFunction: true, errorRecovery: true, plugins })
  } catch { return [] }

  const scopeTypes = new Set(['Program','BlockStatement','FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod','ClassPrivateMethod','CatchClause','ForStatement','ForInStatement','ForOfStatement','SwitchStatement','StaticBlock'])
  const functionTypes = new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod','ClassPrivateMethod','TSDeclareFunction'])
  const isNode = value => value && typeof value === 'object' && typeof value.type === 'string' && Number.isInteger(value.start) && Number.isInteger(value.end)
  let cursorScopes = null
  const findCursorPath = (node, scopes = []) => {
    if (!isNode(node) || cursorOffset < node.start || cursorOffset > node.end) return null
    const next = scopeTypes.has(node.type) ? [...scopes, node] : scopes
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) {
          if (isNode(child) && child.start <= cursorOffset && child.end >= cursorOffset) {
            const found = findCursorPath(child, next)
            if (found) return found
          }
        }
      } else if (isNode(value) && value.start <= cursorOffset && value.end >= cursorOffset) {
        const found = findCursorPath(value, next)
        if (found) return found
      }
    }
    return next
  }
  cursorScopes = new Set(findCursorPath(ast.program) || [])
  if (!cursorScopes.size) return []

  const found = new Map()
  const add = (name, kind, node, owner, detail) => {
    if (!cursorScopes.has(owner) || !node || node.start > cursorOffset) return
    const clean = String(name || '').trim()
    if (!clean || !/^[\w$]+$/.test(clean)) return
    const previous = found.get(clean)
    const row = { name: clean, kind, line: node.loc?.start?.line || text.slice(0, node.start).split('\n').length, exported: false, detail: detail || `${kind} · current scope`, start: node.start, end: node.end, scope: 'current' }
    // Keep the closest declaration when a name is shadowed in a nested scope.
    if (!previous || row.start >= previous.start) found.set(clean, row)
  }
  const nearest = (scopes, predicate) => [...scopes].reverse().find(predicate)
  const visit = (node, scopes = [], parent = null) => {
    if (!isNode(node)) return
    const currentScopes = scopeTypes.has(node.type) ? [...scopes, node] : scopes
    if (node.type === 'VariableDeclaration') {
      const owner = node.kind === 'var'
        ? nearest(currentScopes, value => functionTypes.has(value.type) || value.type === 'Program')
        : nearest(currentScopes, value => ['BlockStatement','ForStatement','ForInStatement','ForOfStatement','SwitchStatement','Program','CatchClause'].includes(value.type))
      for (const declaration of node.declarations || []) for (const name of bindingNames(declaration.id)) add(name, 'Variable', declaration.id, owner, `${node.kind || 'variable'} · current scope`)
    } else if (node.type === 'FunctionDeclaration' && node.id?.name) {
      const owner = nearest(scopes, value => ['BlockStatement','Program'].includes(value.type))
      add(node.id.name, 'Function', node.id, owner, 'Function · current scope')
    } else if (node.type === 'ClassDeclaration' && node.id?.name) {
      const owner = nearest(scopes, value => ['BlockStatement','Program'].includes(value.type))
      add(node.id.name, 'Class', node.id, owner, 'Class · current scope')
    } else if (node.type === 'ImportDeclaration') {
      const owner = nearest(scopes, value => value.type === 'Program')
      for (const specifier of node.specifiers || []) if (specifier.local?.name) add(specifier.local.name, 'Import', specifier.local, owner, `Imported from ${node.source?.value || 'module'}`)
    }
    if (functionTypes.has(node.type)) {
      const owner = node
      for (const parameter of node.params || []) for (const name of bindingNames(parameter)) add(name, 'Variable', parameter, owner, 'Parameter · current scope')
    }
    if (node.type === 'CatchClause' && node.param) for (const name of bindingNames(node.param)) add(name, 'Variable', node.param, node, 'Catch parameter · current scope')
    if (isTypeScript && ['TSInterfaceDeclaration','TSTypeAliasDeclaration','TSEnumDeclaration'].includes(node.type) && node.id?.name) {
      const owner = nearest(scopes, value => ['BlockStatement','Program'].includes(value.type))
      add(node.id.name, 'Type', node.id, owner, `Type · current scope`)
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra' || key === 'comments' || key === 'tokens') continue
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) visit(child, currentScopes, node)
      } else if (isNode(value)) {
        visit(value, currentScopes, node)
      }
    }
  }
  visit(ast.program)
  const rows = [...found.values()]
  visibleSymbolCache.delete(cacheKey)
  visibleSymbolCache.set(cacheKey, { content: text, language, cursorOffset, rows })
  if (visibleSymbolCache.size > 80) visibleSymbolCache.delete(visibleSymbolCache.keys().next().value)
  return rows
}

function collectRegexProjectSymbols(file, content = file?.content || '', language = file?.language || 'javascript') {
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


export function collectProjectSymbols(file, content = file?.content || '', language = file?.language || 'javascript') {
  const text = code(content)
  const inferred = languageAliases[language] || language
  const isJavaScriptFamily = ['javascript','typescript','jsx','tsx','js','ts'].includes(inferred)
    || /\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts)$/i.test(String(file?.name || file?.path || ''))
  if (isJavaScriptFamily) {
    const parsed = collectParsedJavaScriptSymbols(file, text, inferred)
    if (parsed) return parsed
  }
  return collectRegexProjectSymbols(file, text, language)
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
  const line = p.split('\n').pop() || ''
  const lower = line.toLowerCase()
  const contexts = new Set()

  const inImportPath = /\b(?:import|from)\s*(?:type\s+)?[^\n]*?['"][^'"]*$/.test(line)
  const inImportSymbols = /\bimport\s+(?:type\s+)?\{[^}]*$/.test(line)
  if (inImportSymbols) contexts.add('import-symbol')
  if (inImportPath || /\b(?:import|export)\s*(?:type\s+)?(?:[^;]*?)$/.test(line) && /\bfrom\s*$/.test(line)) contexts.add('import')
  if (!inImportPath && /(?:^|\s)(?:\/\/|#).*$/.test(line)) contexts.add('comment')
  if (/\/\*.*$/.test(line) && !/\*\//.test(line.slice(line.lastIndexOf('/*') + 2))) contexts.add('comment')
  if (contexts.has('comment')) return contexts

  // Keep contexts cursor-local: an `await` earlier in the line should not
  // influence completions several expressions later.
  if (/\b(?:await|async)\s+[\w$]*$/.test(line) || /\bawait\s*$/.test(line)) contexts.add('async')
  if (/\b(?:return|yield)\s*$/.test(line) || /=>\s*$/.test(line)) contexts.add('expression')
  if (/\b(?:function|def|fun|class|interface|type|enum)\s*$/.test(line)) contexts.add('declaration')
  if (/\bnew\s+[\w$]*$/.test(line)) contexts.add('type')
  if (/\b(?:extends|implements|instanceof|as|satisfies)\s+[\w$]*$/.test(line)) contexts.add('type')
  if (/(?:\.|\?\.)\s*[\w$]*$/.test(line)) contexts.add('member')
  if (/\b(?:useState|useEffect|useMemo|useCallback|useReducer|useRef)\s*\([^)]*$/.test(line)) contexts.add('react')
  if (/\b(?:const|let|var)\s+[\w$]+\s*=\s*$/.test(line)) contexts.add('expression')
  if (/\{[^{}]*$/.test(line) && /(?:const|let|var|return|=>|=)\s*\{[^{}]*$/.test(line)) contexts.add('object')
  if (/\b(?:catch|function)\s*\([^)]*$/.test(line)) contexts.add('parameter')

  if (['html','vue','svelte','astro'].includes(language)) {
    if (/<[\w:-]*$/.test(line)) contexts.add('tag')
    else if (/<[\w:-]+\s+[^>]*$/.test(line)) contexts.add('attribute')
    if (/\b(?:class|className)\s*=\s*["'][^"']*$/.test(line)) contexts.add('class-value')
  }
  if (['css','scss','less','sass'].includes(language)) {
    if (/[{;]\s*[\w-]*$/.test(line)) contexts.add('property')
    if (/:\s*[^;{}]*$/.test(line)) contexts.add('value')
    if (/@[\w-]*$/.test(line)) contexts.add('at-rule')
    if (/[.#][\w-]*$/.test(line)) contexts.add('selector')
  }
  if (language === 'sql') {
    if (/\b(select|where|having|order by|group by)\s+[^;]*$/i.test(line)) contexts.add('sql-select')
    if (/\b(from|join|update|into)\s+[^;]*$/i.test(line)) contexts.add('sql-table')
  }
  if (['javascript','typescript','vue','svelte','astro'].includes(language) && /\b(?:useState|useEffect|useMemo|useCallback|useReducer|useRef)\s*\(/.test(line)) contexts.add('react')
  if (language === 'json' || language === 'jsonc') {
    if (/\{[^{}]*["'][^"']*$/.test(line)) contexts.add('json-key')
    if (/:[^,}]*$/.test(line)) contexts.add('json-value')
  }
  return contexts
}

function prefixMatchScore(label, word) {
  const lowerLabel = String(label || '').toLowerCase()
  const lowerWord = String(word || '').toLowerCase()
  if (!lowerWord) return 0
  if (lowerLabel === lowerWord) return 260
  if (lowerLabel.startsWith(lowerWord)) return 180 - Math.min(35, lowerLabel.length - lowerWord.length)
  if (lowerLabel.includes(lowerWord)) return 70
  // Camel-case and underscore initials make long API names easier to discover.
  const initials = String(label || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).map(part => part[0] || '').join('').toLowerCase()
  if (initials.startsWith(lowerWord)) return 55
  let cursor = 0
  for (const character of lowerLabel) if (character === lowerWord[cursor]) cursor += 1
  return cursor === lowerWord.length ? 18 : -1
}

function scoreSuggestion(item, { word, prefix, contexts, fileSymbols, projectSymbols, language }) {
  const label = String(item.label || '')
  const lowerLabel = label.toLowerCase()
  let score = Number(item.weight || 1) * 100
  if (word) {
    const matchScore = prefixMatchScore(label, word)
    if (matchScore < 0) return -1
    score += matchScore
  }
  const contextKinds = {
    tag: ['Tag'], attribute: ['Attribute'], property: ['Property'], value: ['Value'],
    member: ['API','Function','Method','Property','Variable'], type: ['Type','Class'],
    declaration: ['Function','Type','Class','Variable','Snippet'], expression: ['Function','Variable','API','Value','Snippet'],
    object: ['Property','Variable','Value'], parameter: ['Type','Variable'],
    'class-value': ['ClassName','Value'], selector: ['ClassName','Id','Value'],
    'sql-select': ['Keyword','Column','API'], 'sql-table': ['Table','Keyword','File'],
    'import-symbol': ['Function','Class','Type','Variable','Component','Export'],
    'json-key': ['Property','Value'], 'json-value': ['Value','Keyword'], 'at-rule': ['Keyword','AtRule'],
  }
  for (const [context, kinds] of Object.entries(contextKinds)) {
    if (!contexts.has(context)) continue
    if (kinds.includes(item.kind)) score += 105
    else score -= 24
  }
  if (item.contexts?.length) {
    if (item.contexts.some(token => contexts.has(token))) score += 65
    else score -= 22
  }
  if (contexts.has('react') && /^(use|memo|Suspense|create|lazy)/.test(label)) score += 95
  if (contexts.has('async') && /Promise|fetch|await|async|then|catch/.test(label)) score += 70
  if (contexts.has('import') && item.kind === 'File') score += 190
  if (contexts.has('import') && item.kind !== 'File' && item.kind !== 'Module') score -= 45
  if (contexts.has('import-symbol') && item.symbolScope === 'project' && item.exported) score += 180
  if (contexts.has('import-symbol') && item.symbolScope !== 'project') score -= 20
  if (contexts.has('comment')) return -1
  if (item.kind === 'Snippet' && prefix.trim().length < 2 && !contexts.size) score -= 30
  if (item.symbolScope === 'current') score += 115
  if (item.symbolScope === 'project') score += item.exported ? 95 : 42
  if (fileSymbols?.has(label)) score += 70
  if (projectSymbols?.has(label)) score += 45
  if (item.language && item.language !== language) score -= 65
  if (contexts.has('member') && ['Keyword','Snippet','Tag','Attribute'].includes(item.kind)) score -= 75
  if (contexts.has('tag') && item.kind === 'Tag') score += 45
  if (contexts.has('attribute') && item.kind === 'Attribute') score += 45
  if (contexts.has('property') && item.kind === 'Property') score += 45
  if (contexts.has('value') && item.kind === 'Value') score += 45
  if (lowerLabel === 'undefined' || lowerLabel === 'null' || lowerLabel === 'true' || lowerLabel === 'false') score -= 20
  return score
}

function relativeImportPath(currentFile, targetFile) {
  const normalize = value => String(value || '').replace(/\\/g, '/').split('/').filter(Boolean)
  const from = normalize(currentFile?.path || currentFile?.name)
  const to = normalize(targetFile?.path || targetFile?.name)
  const fromDir = from.slice(0, -1)
  let common = 0
  while (common < fromDir.length && common < to.length && fromDir[common] === to[common]) common += 1
  const segments = [...Array(fromDir.length - common).fill('..'), ...to.slice(common)]
  let result = segments.join('/')
  result = result.replace(/\.(?:tsx?|jsx?|mts|cts)$/i, '')
  result = result.replace(/\/index$/i, '')
  if (!result.startsWith('.')) result = `./${result}`
  return result || './'
}

function memberContextAtCursor(prefix) {
  const line = String(prefix || '').split('\n').pop() || ''
  const match = line.match(/(?:^|[^\w$])([\w$]+(?:\.[\w$]+)*)\s*(?:\?\.|\.)\s*([\w$]*)$/)
  return match ? { receiver: match[1], memberPrefix: match[2] || '' } : null
}

export function buildRankedSuggestions({ language = 'javascript', prefix = '', word = '', currentFile = null, files = [], limit = 70, cursorOffset = null } = {}) {
  const inferredActiveLanguage = languageForProjectFile(currentFile)
  const lang = ['vue','svelte','astro'].includes(inferredActiveLanguage) ? inferredActiveLanguage : (languageAliases[language] || language)
  const activeText = code(currentFile?.content)
  const staticEntries = [...(SUGGESTION_CATALOG[lang] || [])]
  const contexts = contextTokens(prefix, lang)
  const cursorSymbols = Number.isInteger(cursorOffset) && ['javascript','typescript'].includes(lang)
    ? collectVisibleJavaScriptSymbols(currentFile, activeText, lang, cursorOffset)
    : null
  const currentSymbolRows = cursorSymbols?.length
    ? cursorSymbols
    : cachedProjectSymbols(currentFile, activeText, lang)
  const memberContext = memberContextAtCursor(prefix)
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
      const jsModule = ['javascript','typescript'].includes(fileLanguage)
      for (const symbol of symbols) {
        // ES modules do not expose private declarations to another file.
        if (jsModule && !symbol.exported) continue
        projectRows.push({ ...symbol, scope: 'project', filePath: file.path || file.name, sourceLanguage: fileLanguage })
      }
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
    const seenImportPaths = new Set()
    for (const file of files || []) if (file?.type === 'file' && !file.binary && file.id !== currentFile?.id) {
      const name = String(file.name || '')
      if (!name || name.startsWith('.')) continue
      const specifier = relativeImportPath(currentFile, file)
      if (seenImportPaths.has(specifier)) continue
      seenImportPaths.add(specifier)
      candidates.push({ label: specifier, insertText: specifier, kind: 'File', detail: `Workspace import · ${file.path || name}`, symbolScope: 'project' })
    }
  }
  if (memberContext) {
    const receiver = memberContext.receiver.toLowerCase()
    for (const item of staticEntries) {
      const label = String(item.label || '')
      const dot = label.lastIndexOf('.')
      if (dot < 0 || label.slice(0, dot).toLowerCase() !== receiver) continue
      const member = label.slice(dot + 1)
      if (!member) continue
      candidates.push({ ...item, label: member, insertText: member, filterText: member, detail: `${item.detail || item.kind} · ${memberContext.receiver}`, weight: Number(item.weight || 1) + 0.2 })
    }
  }
  candidates.push(...staticEntries.filter(item => !memberContext || !String(item.label || '').toLowerCase().startsWith(`${memberContext.receiver.toLowerCase()}.`)))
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

export function getKeyboardSuggestions({ language = 'javascript', prefix = '', contextText = '', word = '', currentFile = null, files = [], limit = 7, cursorOffset = null } = {}) {
  const context = String(contextText || prefix || '')
  const list = buildRankedSuggestions({ language, prefix: context, word, currentFile, files, limit: 120, cursorOffset })
  const seen = new Set()
  return list.filter(item => {
    if (!item.label || item.kind === 'Snippet' || /^(true|false|null|undefined)$/.test(item.label)) return false
    const key = `${item.label}\u0000${item.insertText}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, limit)
}

export function getQuickSuggestions(options = {}) {
  return getKeyboardSuggestions(options).map(item => item.label)
}
