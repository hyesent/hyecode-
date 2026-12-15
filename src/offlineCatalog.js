import { SUGGESTION_CATALOG } from './catalog.js'

// The editor's language-aware completion catalog is also available as a searchable,
// fully offline quick-reference library. Keep one entry per language + insertion form.
const seen = new Set()
export const offlineCatalog = Object.entries(SUGGESTION_CATALOG).flatMap(([language, entries]) =>
  entries.flatMap((entry, index) => {
    const label = String(entry.label || '').trim()
    const code = String(entry.insertText ?? entry.label ?? '')
    const identity = `${language}\u0000${label}\u0000${code}`
    if (!label || seen.has(identity)) return []
    seen.add(identity)
    return [{
      name: label,
      code,
      desc: `${entry.detail || 'Offline language reference'} · Language: ${language}. Type: ${entry.kind || 'Reference'}.`,
      language,
      kind: entry.kind || 'Reference',
      category: language,
      source: 'offline-catalog',
      id: `${language}-${index}-${label}`,
    }]
  })
)

export const offlineCatalogLanguages = [...new Set(offlineCatalog.map(item => item.language))].sort()
