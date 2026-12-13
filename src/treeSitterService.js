import { Parser, Language } from 'web-tree-sitter'
import { getWasmPath } from 'tree-sitter-wasm'

const LANGUAGE_MAP = {
  javascript: 'javascript', jsx: 'tsx', typescript: 'typescript', tsx: 'tsx',
  python: 'python', java: 'java', c: 'c', cpp: 'cpp', csharp: 'c_sharp',
  go: 'go', rust: 'rust', css: 'css', html: 'html', json: 'json',
  bash: 'bash', sh: 'bash', ruby: 'ruby', php: 'php', kotlin: 'kotlin',
  dart: 'dart', yaml: 'yaml', toml: 'toml',
}
let runtimePromise
const parserCache = new Map()

async function getRuntime() {
  if (!runtimePromise) runtimePromise = Parser.init()
  await runtimePromise
}

export async function parseWithTreeSitter(source, language) {
  const grammar = LANGUAGE_MAP[String(language || '').toLowerCase()]
  if (!grammar) return null
  await getRuntime()
  let parser = parserCache.get(grammar)
  if (!parser) {
    const wasmPath = getWasmPath(grammar)
    const loadedLanguage = await Language.load(wasmPath)
    parser = new Parser()
    parser.setLanguage(loadedLanguage)
    parserCache.set(grammar, parser)
  }
  const tree = parser.parse(String(source || ''))
  const folds = []
  const errors = []
  const symbols = []
  const visit = node => {
    if (!node) return
    const start = node.startPosition
    const end = node.endPosition
    const nodeType = String(node.type || '')
    if (end.row > start.row && (
      /block|body|class|function|method|object|array|arguments|parameters|import|switch|if_statement|for_statement|while_statement|try_statement/i.test(nodeType)
    )) {
      folds.push({ startLine: start.row + 1, endLine: end.row + 1, type: nodeType })
    }
    if (nodeType === 'ERROR' || node.isMissing) {
      errors.push({ startLine: start.row + 1, startColumn: start.column + 1, endLine: end.row + 1, endColumn: Math.max(start.column + 2, end.column + 1), message: node.isMissing ? `Missing ${node.type}` : 'Syntax error' })
    }
    if (/(function|class|method|interface|struct|enum|type_alias|module)_?(declaration|definition)?/i.test(nodeType)) {
      const nameNode = node.childForFieldName?.('name')
      if (nameNode) symbols.push({ name: nameNode.text, type: nodeType, line: start.row + 1, column: start.column + 1 })
    }
    for (let i = 0; i < node.childCount; i++) visit(node.child(i))
  }
  visit(tree.rootNode)
  folds.sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine)
  return { tree, folds, errors, symbols, grammar }
}

export function disposeTreeSitterParsers() {
  for (const parser of parserCache.values()) parser.delete()
  parserCache.clear()
}
