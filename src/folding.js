const PAIRS = { '(': ')', '[': ']', '{': '}' }

function lineStartsFor(text) {
  const starts = [0]
  for (let index = 0; index < text.length; index++) if (text[index] === '\n') starts.push(index + 1)
  return starts
}

function lineAt(starts, offset) {
  let low = 0, high = starts.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (starts[middle] <= offset) low = middle + 1
    else high = middle
  }
  return Math.max(1, low)
}

export function getBracketFoldingRanges(text, tokens = [], language = '') {
  const ignored = tokens.filter(token => token.kind === 'string' || token.kind === 'comment').sort((a, b) => a.start - b.start)
  const isIgnored = offset => {
    let low = 0, high = ignored.length - 1
    while (low <= high) {
      const middle = (low + high) >> 1
      const token = ignored[middle]
      if (offset < token.start) high = middle - 1
      else if (offset >= token.end) low = middle + 1
      else return true
    }
    return false
  }
  const ranges = []
  const lineStarts = lineStartsFor(text)
  const stack = []
  const closeToOpen = { ')': '(', ']': '[', '}': '{' }
  for (let index = 0; index < text.length; index++) {
    if (isIgnored(index)) continue
    const char = text[index]
    if (PAIRS[char]) stack.push({ char, start: index })
    else if (closeToOpen[char] && stack.length && stack[stack.length - 1].char === closeToOpen[char]) {
      const open = stack.pop()
      const startLine = lineAt(lineStarts, open.start)
      const endLine = lineAt(lineStarts, index)
      if (endLine - startLine >= 1) ranges.push({ start: open.start, end: index + 1, startLine, endLine, kind: open.char === '{' ? 'block' : open.char === '[' ? 'collection' : 'group' })
    }
  }

  // HTML/XML/JSX-like files can fold paired elements as well as bracketed expressions.
  if (['html','xml','svg','vue','svelte','astro','javascript','typescript'].includes(String(language).toLowerCase())) {
    const tagStack = []
    const tagPattern = /<\s*(\/?)\s*([A-Za-z][\w:.-]*)\b[^>]*>/g
    const voidTags = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])
    let match
    while ((match = tagPattern.exec(text))) {
      if (isIgnored(match.index)) continue
      const closing = Boolean(match[1])
      const name = match[2].toLowerCase()
      const selfClosing = /\/\s*>$/.test(match[0]) || voidTags.has(name)
      if (closing) {
        let openIndex = tagStack.length - 1
        while (openIndex >= 0 && tagStack[openIndex].name !== name) openIndex--
        if (openIndex >= 0) {
          const open = tagStack[openIndex]
          tagStack.length = openIndex
          const startLine = lineAt(lineStarts, open.start)
          const endLine = lineAt(lineStarts, tagPattern.lastIndex - 1)
          if (endLine - startLine >= 1) ranges.push({ start: open.start, end: tagPattern.lastIndex, startLine, endLine, kind: 'element', name })
        }
      } else if (!selfClosing) tagStack.push({ name, start: match.index })
    }
  }

  // Indentation-based blocks (notably Python and YAML) do not require braces.
  if (['python','yaml','makefile','hcl'].includes(String(language).toLowerCase())) {
    const lines = text.split('\n')
    const starts = lineStarts
    const indentOf = line => (line.match(/^[\t ]*/) || [''])[0].replace(/\t/g, '    ').length
    for (let index = 0; index < lines.length - 1; index++) {
      if (!lines[index].trim() || /^\s*#/.test(lines[index])) continue
      const indent = indentOf(lines[index])
      let next = index + 1
      while (next < lines.length && !lines[next].trim()) next++
      if (next >= lines.length || indentOf(lines[next]) <= indent) continue
      let last = next
      while (last + 1 < lines.length) {
        const candidate = lines[last + 1]
        if (candidate.trim() && indentOf(candidate) <= indent) break
        last++
      }
      if (last > index) ranges.push({ start: starts[index], end: starts[last] + lines[last].length, startLine: index + 1, endLine: last + 1, kind: 'indentation' })
    }
  }
  return ranges.sort((a, b) => a.start - b.start || b.end - a.end)
}


export function createFoldedView(text, ranges = [], foldedRangeKeys = []) {
  const lines = String(text ?? '').split('\n')
  const folded = new Set(foldedRangeKeys)
  const starts = new Map()
  ranges.forEach(range => {
    const key = `${range.start}:${range.end}`
    const current = starts.get(range.startLine)
    if (!current || range.endLine > current.endLine) starts.set(range.startLine, { ...range, key })
  })
  const rows = []
  for (let index = 0; index < lines.length; index++) {
    const sourceLine = index + 1
    const range = starts.get(sourceLine)
    if (range && folded.has(range.key) && range.endLine > sourceLine) {
      const hiddenCount = Math.max(1, range.endLine - sourceLine - 1)
      rows.push({ number: sourceLine, text: `${lines[index]}  … ${hiddenCount} lines folded`, range, collapsed: true })
      index = Math.min(lines.length - 1, range.endLine - 2)
      continue
    }
    rows.push({ number: sourceLine, text: lines[index], range: range || null, collapsed: false })
  }
  return rows
}
