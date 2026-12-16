import React, { useState, useEffect, useRef, Component } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import HyecodeEditor from './HyecodeEditor.jsx'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import JSZip from 'jszip'
import {
  Menu, Plus, FolderPlus, Edit3, X, Search, Wand2, FileCode,
  BookOpen, HelpCircle, Terminal, Copy, AlertCircle, ChevronRight,
  ChevronDown, Upload, FolderOpen, Folder as FolderClosed, FolderTree,
  File, Bot, MoreVertical, Play, Save, ArrowUp, ArrowDown,
  Trash2, RotateCcw, ChevronUp, Clock, Check, FileJson, FileImage, FileAudio, FileVideo, FileArchive, FileText, FileCode2, Music2, Keyboard, ClipboardList, Undo2, Redo2, Move, Eye, GitBranch,
  PlayCircle,
  Replace, Command, Bug, FileSearch, Monitor, Smartphone, Tablet, ExternalLink, RefreshCw, CheckCircle2, Settings, Cloud, Download, Wifi, ShieldCheck, Link2, Unplug
} from 'lucide-react'
import { templates } from './templates.js'
import { syntaxHelp } from './syntaxHelp.js'
import { terms } from './terms.js'
import { offlineCatalog, offlineCatalogLanguages } from './offlineCatalog.js'
import { getKeyboardSuggestions as getRankedKeyboardSuggestions } from './suggestionEngine.js'
import GitCenter from './GitCenter.jsx'

const FILE_EXT = ['.js','.jsx','.mjs','.cjs','.ts','.tsx','.mts','.cts','.html','.htm','.env','.gitignore','.dockerignore','.editorconfig','.prettierrc','.eslintrc','.babelrc','.npmrc','.nvmrc','.htaccess','.css','.scss','.sass','.less','.json','.jsonc','.md','.mdx','.txt','.xml','.svg','.yaml','.yml','.toml','.ini','.py','.pyw','.ipynb','.java','.kt','.kts','.c','.h','.cc','.cpp','.cxx','.hpp','.cs','.go','.rs','.php','.rb','.swift','.dart','.sql','.sh','.bash','.zsh','.ps1','.bat','.cmd','.lua','.r','.R','.pl','.ex','.exs','.erl','.hrl','.clj','.cljs','.scala','.sc','.groovy','.gradle','.vue','.svelte','.astro','.graphql','.gql','.proto','.dockerfile','.makefile','.mk','.tf','.hcl','.sol','.wasm','.asm','.s','.v','.vhd','.vhdl']
const extensionOf = (name = '') => {
  const base = String(name).split('/').pop().toLowerCase()
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot) : ''
}
const mediaKindForFile = (name = '', mimeType = '') => {
  const ext = extensionOf(name)
  const mime = String(mimeType || '').toLowerCase()
  if (mime === 'image/svg+xml') return 'svg'
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  if (mime === 'application/pdf') return 'pdf'
  if (mime.includes('zip') || mime.includes('compressed')) return 'archive'
  if (['.png','.jpg','.jpeg','.gif','.webp','.avif','.bmp','.ico','.tif','.tiff'].includes(ext)) return 'image'
  if (['.mp3','.wav','.ogg','.oga','.m4a','.aac','.flac','.opus'].includes(ext)) return 'audio'
  if (['.mp4','.webm','.mov','.m4v','.avi','.mkv'].includes(ext)) return 'video'
  if (ext === '.pdf') return 'pdf'
  if (ext === '.svg') return 'svg'
  if (['.zip','.gz','.7z','.rar','.tar','.tgz'].includes(ext)) return 'archive'
  if (['.json','.jsonc'].includes(ext)) return 'json'
  if (['.md','.mdx','.txt','.log'].includes(ext)) return 'text'
  return 'code'
}
const mimeForFile = (name = '') => ({
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.bmp':'image/bmp','.ico':'image/x-icon','.tif':'image/tiff','.tiff':'image/tiff','.svg':'image/svg+xml',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.oga':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac','.opus':'audio/opus',
  '.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.m4v':'video/mp4','.avi':'video/x-msvideo','.mkv':'video/x-matroska','.pdf':'application/pdf','.zip':'application/zip','.gz':'application/gzip','.7z':'application/x-7z-compressed','.rar':'application/vnd.rar','.tar':'application/x-tar'
}[extensionOf(name)] || 'application/octet-stream')

const LAZY_WORKSPACE_DIRS = new Set(['node_modules', 'vendor', 'dist', 'build', '.next', '.nuxt', '.expo', '.gradle', '.idea', '.dart_tool', 'pods', 'coverage', 'target', '.turbo', '.cache'])
const BINARY_WORKSPACE_EXTS = new Set(['.png','.jpg','.jpeg','.gif','.webp','.avif','.ico','.bmp','.tif','.tiff','.mp3','.wav','.ogg','.oga','.m4a','.aac','.flac','.opus','.mp4','.webm','.mov','.m4v','.avi','.mkv','.pdf','.zip','.gz','.7z','.rar','.tar','.tgz','.exe','.dll','.so','.class','.jar','.pyc','.wasm','.woff','.woff2','.ttf','.otf','.eot','.sqlite','.db','.bin','.apk','.aab'])
const FileTypeIcon = ({ name, mimeType = '', size = 14 }) => {
  const kind = mediaKindForFile(name, mimeType)
  const ext = extensionOf(name)
  if (kind === 'image' || kind === 'svg') return <FileImage size={size} color={kind === 'svg' ? '#c792ea' : '#65b98a'} />
  if (kind === 'audio') return <FileAudio size={size} color="#b18be8" />
  if (kind === 'video') return <FileVideo size={size} color="#e6a15b" />
  if (kind === 'pdf') return <FileText size={size} color="#ef7777" />
  if (kind === 'archive') return <FileArchive size={size} color="#d6b65c" />
  if (kind === 'json') return <FileJson size={size} color="#e5c65b" />
  if (kind === 'text') return <FileText size={size} color="#8eabca" />
  if (['.html','.htm','.js','.jsx','.ts','.tsx','.css','.scss','.py','.java','.kt','.cpp','.c','.h','.php','.go','.rs'].includes(ext)) return <FileCode2 size={size} color="#63a9e8" />
  return <File size={size} color="#9299a3" />
}
const clipboardDb = () => new Promise((resolve, reject) => {
  if (!('indexedDB' in window)) return reject(new Error('IndexedDB is unavailable'))
  const request = indexedDB.open('hyecode-clipboard', 1)
  request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'id' }) }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error || new Error('Clipboard database could not be opened'))
})
const writeClipboardEntry = async entry => {
  const db = await clipboardDb()
  return new Promise((resolve, reject) => { const tx = db.transaction('entries', 'readwrite'); tx.objectStore('entries').put(entry); tx.oncomplete = () => resolve(entry); tx.onerror = () => reject(tx.error || new Error('Clipboard write failed')) })
}
const readClipboardEntries = async () => {
  const db = await clipboardDb()
  return new Promise((resolve, reject) => { const tx = db.transaction('entries', 'readonly'); const request = tx.objectStore('entries').getAll(); request.onsuccess = () => resolve((request.result || []).sort((a,b) => b.createdAt - a.createdAt)); request.onerror = () => reject(request.error || new Error('Clipboard read failed')) })
}
const deleteClipboardEntry = async id => {
  const db = await clipboardDb()
  return new Promise((resolve, reject) => { const tx = db.transaction('entries', 'readwrite'); tx.objectStore('entries').delete(id); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
}
const workspaceRecoveryDb = () => new Promise((resolve, reject) => {
  if (!('indexedDB' in window)) return reject(new Error('IndexedDB is unavailable'))
  const request = indexedDB.open('hyecode-workspace-recovery', 1)
  request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots') }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error || new Error('Recovery database could not be opened'))
})
const saveWorkspaceRecovery = async snapshot => {
  const db = await workspaceRecoveryDb()
  return new Promise((resolve, reject) => { const tx = db.transaction('snapshots', 'readwrite'); tx.objectStore('snapshots').put(snapshot, 'latest'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error || new Error('Recovery snapshot could not be saved')) })
}
const readWorkspaceRecovery = async () => {
  const db = await workspaceRecoveryDb()
  return new Promise((resolve, reject) => { const tx = db.transaction('snapshots', 'readonly'); const request = tx.objectStore('snapshots').get('latest'); request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error || new Error('Recovery snapshot could not be read')) })
}
const clearWorkspaceRecovery = async () => {
  const db = await workspaceRecoveryDb()
  return new Promise((resolve, reject) => { const tx = db.transaction('snapshots', 'readwrite'); tx.objectStore('snapshots').delete('latest'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error || new Error('Recovery snapshot could not be cleared')) })
}
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`
const getEditorPath = (file, workspaceRoot = '') => {
  const normalize = value => String(value || '').replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/$/, '')
  const root = normalize(workspaceRoot)
  const rawPath = String(file?.path || '')
  const temporaryPath = rawPath.startsWith('temporary://')
  const filePath = normalize(temporaryPath ? rawPath.slice('temporary://'.length) : rawPath)
  const name = String(file?.name || filePath.split('/').pop() || 'untitled').replace(/[\\/]/g, '_')
  let relative = ''
  if (file?.temporary || temporaryPath) relative = `__temporary__/${String(file?.id || 'temp')}-${name}`
  else if (root && filePath.startsWith(`${root}/`)) relative = filePath.slice(root.length + 1)
  else if (filePath && !filePath.startsWith('/') && !/^file:/i.test(filePath)) relative = filePath
  else if (file?.id) relative = `__external__/${String(file.id)}-${name}`
  else relative = name
  const encoded = relative.split('/').filter(Boolean).map(part => encodeURIComponent(part)).join('/')
  return `file:///hyecode/${encoded || 'untitled'}`
}

// Android folder-picker and older saved workspace paths can arrive as /ProjectName
// or ProjectName. Treat those as children of the primary shared-storage root.
const normalizeWorkspacePath = value => {
  const raw = String(value ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '')
  if (!raw || !Capacitor.isNativePlatform()) return raw
  if (/^file:\/\//i.test(raw)) { const value = raw.replace(/^file:\/\//i, ''); try { return decodeURIComponent(value.startsWith('/') ? value : `/${value}`) } catch { return value.startsWith('/') ? value : `/${value}` } }
  const storageRoot = '/storage/emulated/0'
  if (raw === 'primary:') return storageRoot
  if (raw.startsWith('primary:')) return `${storageRoot}/${raw.slice('primary:'.length).replace(/^\/+/, '')}`.replace(/\/+$/, '')
  if (raw === '/sdcard') return storageRoot
  if (raw.startsWith('/sdcard/')) return `${storageRoot}/${raw.slice('/sdcard/'.length)}`
  if (raw === storageRoot || raw.startsWith(`${storageRoot}/`)) return raw
  if (/^\/(storage|mnt|data|system|vendor|product|apex|proc|dev)(?:\/|$)/i.test(raw)) return raw
  return `${storageRoot}/${raw.replace(/^\/+/, '')}`.replace(/\/+$/, '')
}
// On Android 11+, Capacitor's Directory.ExternalStorage is not supported.
// Explicit file:// paths are supported by the Filesystem plugin and work with
// the app's All files access permission. Keep the Directory fallback for web.
const asFileUri = value => {
  const path = String(value ?? '').replace(/\\/g, '/')
  if (/^file:\/\//i.test(path)) return path
  return `file://${path.split('/').map(segment => encodeURIComponent(segment)).join('/')}`
}
const workspacePathOptions = path => Capacitor.isNativePlatform()
  ? { path: asFileUri(path) }
  : { path, directory: Directory.ExternalStorage }
const workspaceRenameOptions = (from, to) => Capacitor.isNativePlatform()
  ? { from: asFileUri(from), to: asFileUri(to) }
  : { from, to, directory: Directory.ExternalStorage }
const languageForFile = (name = '') => {
  const lower = name.toLowerCase(); const ext = lower.includes('.') ? `.${lower.split('.').pop()}` : lower
  const map = {'.js':'javascript','.jsx':'javascript','.mjs':'javascript','.cjs':'javascript','.ts':'typescript','.tsx':'typescript','.mts':'typescript','.cts':'typescript','.html':'html','.htm':'html','.css':'css','.scss':'scss','.sass':'scss','.less':'less','.json':'json','.jsonc':'json','.md':'markdown','.mdx':'markdown','.xml':'xml','.svg':'xml','.yaml':'yaml','.yml':'yaml','.toml':'ini','.py':'python','.pyw':'python','.java':'java','.kt':'kotlin','.kts':'kotlin','.c':'c','.h':'c','.cc':'cpp','.cpp':'cpp','.cxx':'cpp','.hpp':'cpp','.cs':'csharp','.go':'go','.rs':'rust','.php':'php','.rb':'ruby','.swift':'swift','.dart':'dart','.sql':'sql','.sh':'shell','.bash':'shell','.zsh':'shell','.ps1':'powershell','.bat':'bat','.cmd':'bat','.lua':'lua','.r':'r','.ex':'elixir','.exs':'elixir','.erl':'erlang','.clj':'clojure','.scala':'scala','.groovy':'groovy','.gradle':'groovy','.vue':'html','.svelte':'html','.astro':'html','.graphql':'graphql','.gql':'graphql','.proto':'protobuf','.tf':'hcl','.hcl':'hcl','.sol':'sol','.dockerfile':'dockerfile','.makefile':'makefile','.mk':'makefile','.dockerfile':'dockerfile'}
  return map[ext] || (lower === 'dockerfile' ? 'dockerfile' : lower === 'makefile' ? 'makefile' : 'plaintext')
}
// Conservative delimiter repair: only adds closing brackets when every closer seen so far
// is correctly paired. It deliberately refuses ambiguous/mismatched code instead of guessing.
const repairMissingDelimiters = (source = '', language = 'plaintext') => {
  const stack = []
  const pairs = { ')': '(', ']': '[', '}': '{' }
  const openers = new Set(['(', '[', '{'])
  let quote = ''
  let tripleQuote = false
  let escaped = false
  let lineComment = false
  let blockComment = false
  let htmlComment = false
  let regexLiteral = false
  let regexClass = false
  let lastSignificant = ''
  const jsLike = /javascript|typescript|json|css|scss|less|java|kotlin|csharp|cpp|c\b|go|rust|php|swift|dart|sol|groovy|graphql/.test(language)
  const markupLike = /^(html|xml|svg|vue|svelte|astro)$/.test(language)
  const supportsSlashComments = !markupLike
  const supportsHashComments = /^(python|shell|ruby|r|powershell|yaml|dockerfile|makefile|ini)$/.test(language)
  for (let i = 0; i < source.length; i++) {
    const ch = source[i], next = source[i + 1]
    if (htmlComment) { if (source.startsWith('-->', i)) { htmlComment = false; i += 2 } continue }
    if (lineComment) { if (ch === '\n') lineComment = false; continue }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++ } continue }
    if (markupLike && source.startsWith('<!--', i)) { htmlComment = true; i += 3; continue }
    if (quote) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (tripleQuote && source.startsWith(quote.repeat(3), i)) { quote = ''; tripleQuote = false; i += 2; lastSignificant = 'v'; continue }
      if (!tripleQuote && ch === quote) { quote = ''; lastSignificant = 'v' }
      continue
    }
    if (regexLiteral) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (ch === '[') regexClass = true
      else if (ch === ']') regexClass = false
      else if (ch === '/' && !regexClass) { regexLiteral = false; lastSignificant = 'v' }
      else if (ch === '\n') return { ok: false, reason: 'A regular-expression literal appears to be unfinished; no automatic change was made.' }
      continue
    }
    if (supportsSlashComments && ch === '/' && next === '/') { lineComment = true; i++; continue }
    if (supportsSlashComments && ch === '/' && next === '*') { blockComment = true; i++; continue }
    if (supportsHashComments && ch === '#') { lineComment = true; continue }
    if (ch === '"' || ch === "'" || (ch === '`' && /javascript|typescript/.test(language))) {
      quote = ch
      if (/^python$/.test(language) && (ch === '"' || ch === "'") && source.startsWith(ch.repeat(3), i)) { tripleQuote = true; i += 2 }
      continue
    }
    // Avoid treating common JavaScript regular expressions as code delimiters.
    if (jsLike && ch === '/' && /^(?:|[=(:,!&|?{};\[]|return|case|throw)$/.test(lastSignificant)) { regexLiteral = true; regexClass = false; continue }
    if (openers.has(ch)) stack.push({ ch, index: i })
    else if (Object.prototype.hasOwnProperty.call(pairs, ch)) {
      const top = stack[stack.length - 1]
      if (!top || top.ch !== pairs[ch]) return { ok: false, reason: `Found a mismatched “${ch}” near character ${i + 1}; automatic bracket repair was skipped to avoid changing the code incorrectly.` }
      stack.pop()
    }
    if (!/\s/.test(ch)) lastSignificant = /[A-Za-z_$]/.test(ch) ? 'v' : ch
  }
  if (quote || blockComment || htmlComment || regexLiteral) return { ok: false, reason: 'A string, comment, or regular expression appears unfinished; no automatic change was made.' }
  if (!stack.length) return { ok: true, code: source, added: '' }
  // Parentheses/brackets that remain open across statement boundaries are too ambiguous
  // to close automatically (e.g. `if (ready {` or `call(value;`).
  const unmatchedParen = stack.find(item => item.ch === '(')
  if (unmatchedParen) {
    const tail = source.slice(unmatchedParen.index + 1)
    const hasLaterBrace = stack.some(item => item.ch === '{' && item.index > unmatchedParen.index)
    if (tail.includes(';') || hasLaterBrace) return { ok: false, reason: 'An opening parenthesis crosses a statement or block boundary; automatic repair was skipped because the correct closing position is ambiguous.' }
  }
  const closers = stack.slice().reverse().map(item => ({ '(': ')', '[': ']', '{': '}' })[item.ch]).join('')
  // Put the missing closers on a new line when the file already has content.
  const separator = source.length && !source.endsWith('\n') ? '\n' : ''
  return { ok: true, code: `${source}${separator}${closers}\n`, added: closers }
}

const GitHubMark = ({ size = 16, style = {}, ...props }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ display: 'inline-block', flexShrink: 0, verticalAlign: 'middle', ...style }} {...props}>
    <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.76-.24.76-.54v-2.08c-3.1.67-3.76-1.32-3.76-1.32-.5-1.29-1.23-1.63-1.23-1.63-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15.99 1.7 2.6 1.21 3.23.92.1-.72.39-1.21.7-1.49-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.21 1.15-2.99-.12-.28-.5-1.42.11-2.95 0 0 .94-.3 3.05 1.14a10.6 10.6 0 0 1 5.55 0c2.11-1.44 3.05-1.14 3.05-1.14.61 1.53.23 2.67.11 2.95.72.78 1.15 1.77 1.15 2.99 0 4.29-2.61 5.24-5.1 5.51.4.35.75 1.03.75 2.08v3.06c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
  </svg>
)

const LocalLlama = registerPlugin('LocalLlama')
const ProjectFolder = registerPlugin('ProjectFolder')
const OpenFileBridge = registerPlugin('OpenFileBridge')
const GitBridge = registerPlugin('GitBridge')
const GitHubAuth = registerPlugin('GitHubAuth')
const ZipExtraction = registerPlugin('ZipExtraction')
const safeStorage = { get(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)) } catch { return fallback } }, set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} } }
const escapeRegExp = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null, resetKey: 0 } }
  static getDerivedStateFromError(error) { return { hasError: true, error } }
  componentDidCatch(error, errorInfo) { console.error('Hyecode:', error, errorInfo) }
  reset = () => this.setState(state => ({ hasError: false, error: null, resetKey: state.resetKey + 1 }))
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100dvh', background: '#050505', color: '#ddd', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'monospace' }}>
          <div style={{ maxWidth: 560, width: '100%', border: '1px solid #472323', background: '#100b0b', borderRadius: 14, padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#ff8178' }}><AlertCircle size={22} /><h2 style={{ margin: 0, fontSize: 17 }}>Application Error</h2></div>
            <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 180, overflow: 'auto', background: '#080808', padding: 12, borderRadius: 8, color: '#ffaaa4', fontSize: 11 }}>{this.state.error?.message}</pre>
            <button className="btn-main" onClick={this.reset}>Try again</button>
          </div>
        </div>
      )
    }
    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>
  }
}

const FilePlusFallback = () => <span style={{fontSize:15,lineHeight:1}}>＋</span>
const ScissorsFallback = () => <span style={{fontSize:15,lineHeight:1}}>✂</span>
const ProblemsNavIcon = ({ size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.25 22 20.5H2L12 3.25Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M12 9v5.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><circle cx="12" cy="17.2" r=".9" fill="currentColor"/></svg>

const BrandSplash = () => (
  <div role="presentation" style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000000', padding: 24 }}>
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', transform: 'translateY(-2vh)' }}>
      <img src="/hyecode-mark.png" alt="" style={{ display: 'block', width: 'min(54vw, 230px)', height: 'auto', maxHeight: '22vh', objectFit: 'contain', marginBottom: 18 }} />
      <div style={{ fontSize: 'clamp(30px, 8vw, 42px)', fontWeight: 800, letterSpacing: '-1.6px', lineHeight: 1.1, color: '#f4f7ff' }}>Hye <span style={{ color: '#4cbeff' }}>code</span></div>
      <div style={{ marginTop: 11, color: '#a4b0c8', fontSize: 13, letterSpacing: '.35px' }}>Seamless mobile coding</div>
    </div>
  </div>
)

const OFFLINE_LIBRARY_TOTAL = terms.length + syntaxHelp.length + templates.length + offlineCatalog.length
const OFFLINE_LANGUAGE_COUNT = offlineCatalogLanguages.length

const HyeEditorCore = () => {
  const [showBrandSplash, setShowBrandSplash] = useState(true)
  const [files, setFiles] = useState([])
  const [openFiles, setOpenFiles] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [status, setStatus] = useState('ready · local mode')
  const [isTyping, setIsTyping] = useState(false)
  const [showMinimap, setShowMinimap] = useState(false)
  const [wordWrap, setWordWrap] = useState(() => safeStorage.get('hye_word_wrap', false))
  const [workspacePath, setWorkspacePath] = useState('')
  const [activeOverlay, setActiveOverlay] = useState(null)
  const [treeActionItem, setTreeActionItem] = useState(null)
  const [botTab, setBotTab] = useState('offline')
  const [aiSettingsTab, setAiSettingsTab] = useState('local')
  const [cloudProvider, setCloudProvider] = useState(() => safeStorage.get('hye_cloud_provider', 'openrouter'))
  const [cloudBaseUrl, setCloudBaseUrl] = useState(() => safeStorage.get('hye_cloud_base_url', 'https://openrouter.ai/api/v1'))
  const [cloudModel, setCloudModel] = useState(() => safeStorage.get('hye_cloud_model', ''))
  const [cloudKey, setCloudKey] = useState('')
  const [cloudConnected, setCloudConnected] = useState(false)
  const [githubToken, setGithubToken] = useState('')
  const [githubPersistPat, setGithubPersistPat] = useState(true)
  const [githubDeviceFlow, setGithubDeviceFlow] = useState(null)
  const [githubAuthMode, setGithubAuthMode] = useState('device')
  const [githubConnected, setGithubConnected] = useState(false)
  const [githubUser, setGithubUser] = useState(null)
  const [githubRepos, setGithubRepos] = useState([])
  const [gitIdentity, setGitIdentity] = useState(() => safeStorage.get('hye_git_identity', { name: '', email: '' }))
  const [githubBusy, setGithubBusy] = useState(false)
  const [githubRepoQuery, setGithubRepoQuery] = useState('')
  const [temporaryDestination, setTemporaryDestination] = useState('')
  const [temporaryTargetId, setTemporaryTargetId] = useState(null)
  const [temporaryFileName, setTemporaryFileName] = useState('')
  const [temporaryProjectName, setTemporaryProjectName] = useState('')
  const [temporaryProjectPath, setTemporaryProjectPath] = useState('')
  const [temporaryOverwrite, setTemporaryOverwrite] = useState(false)
  const [clonePath, setClonePath] = useState('/storage/emulated/0/HyecodeProjects')

  const persistGitIdentity = identity => {
    const next = { name: String(identity?.name || '').trim(), email: String(identity?.email || '').trim() }
    safeStorage.set('hye_git_identity', next)
    setGitIdentity(next)
    return next
  }

  const mergeGitHubIdentity = user => {
    setGithubUser(user)
    setGitIdentity(previous => {
      const next = {
        name: String(previous?.name || user?.name || user?.login || '').trim(),
        email: String(previous?.email || user?.email || '').trim(),
      }
      safeStorage.set('hye_git_identity', next)
      return next
    })
  }

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let active = true
    ;(async () => {
      try {
        const user = await GitHubAuth.getUser({})
        const repos = await GitHubAuth.listRepos({})
        if (!active) return
        mergeGitHubIdentity(user); setGithubRepos(repos.repositories || []); setGithubConnected(true)
      } catch { /* No saved credential is a normal first-run state. */ }
    })()
    return () => { active = false }
  }, [])
  const [localModelStatus, setLocalModelStatus] = useState(() => safeStorage.get('hye_local_model_status', 'not-installed'))
  const [localModelProgress, setLocalModelProgress] = useState(0)
  const [localModelNote, setLocalModelNote] = useState('No model installed')
  const [localModelUrl, setLocalModelUrl] = useState(() => safeStorage.get('hye_local_model_url', ''))
  const [localModelFileName, setLocalModelFileName] = useState(() => safeStorage.get('hye_local_model_filename', 'hyecode-coder.gguf'))
  const [localModelSha256, setLocalModelSha256] = useState(() => safeStorage.get('hye_local_model_sha256', ''))
  const [localModelDownloadId, setLocalModelDownloadId] = useState(() => safeStorage.get('hye_local_model_download_id', ''))
  const [localModelBusy, setLocalModelBusy] = useState(false)
  const [localModelLoaded, setLocalModelLoaded] = useState(false)
  const localDownloadMonitorRef = useRef(false)
  const [projectInput, setProjectInput] = useState('')
  const [newItemName, setNewItemName] = useState('')
  const [newItemType, setNewItemType] = useState('file')
  const [selectedFolder, setSelectedFolder] = useState('')
  const [expandedFolders, setExpandedFolders] = useState(() => new Set(['']))
  const [localSearch, setLocalSearch] = useState('')
  const [offlineLanguageFilter, setOfflineLanguageFilter] = useState('all')
  const [treeSearch, setTreeSearch] = useState('')
  const [contextItemId, setContextItemId] = useState(null)
  const [askInput, setAskInput] = useState('')
  const [helpInput, setHelpInput] = useState('')
  const [templateInput, setTemplateInput] = useState('')
  const [aiResult, setAiResult] = useState(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [pendingFix, setPendingFix] = useState(null)
  const [aiFixMessage, setAiFixMessage] = useState('')
  const [previewErrors, setPreviewErrors] = useState([])
  const [projectHistory, setProjectHistory] = useState(() => safeStorage.get('hye_history', []))
  const [showPermissionNotice, setShowPermissionNotice] = useState(() => !safeStorage.get('hye_permission_notice_dismissed', false) && !window.Capacitor?.isNativePlatform?.())
  const [recoveryAvailable, setRecoveryAvailable] = useState(false)
  const [globalSearch, setGlobalSearch] = useState('')
  const [globalReplace, setGlobalReplace] = useState('')
  const [globalCaseSensitive, setGlobalCaseSensitive] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [previewViewport, setPreviewViewport] = useState('responsive')
  const [problemFilter, setProblemFilter] = useState('all')
  const [showCodingKeyboard, setShowCodingKeyboard] = useState(false)
  const showCodingKeyboardRef = useRef(showCodingKeyboard)
  showCodingKeyboardRef.current = showCodingKeyboard
  const [keyboardMode, setKeyboardMode] = useState('abc')
  const [keyboardShift, setKeyboardShift] = useState(false)
  const [ctrlPaletteOpen, setCtrlPaletteOpen] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [zipTarget, setZipTarget] = useState(null)
  const [zipExtractBusy, setZipExtractBusy] = useState(false)
  const [zipExtractProgress, setZipExtractProgress] = useState({ entriesProcessed: 0, filesExtracted: 0, bytesExtracted: 0, currentEntry: '' })
  const [zipExtractError, setZipExtractError] = useState('')
  const [zipExtractedPath, setZipExtractedPath] = useState('')
  const [svgPreview, setSvgPreview] = useState(false)
  const [dropTargetId, setDropTargetId] = useState(null)
  const [clipboardItems, setClipboardItems] = useState([])
  const [clipboardError, setClipboardError] = useState('')
  const clipboardItemsRef = useRef([])
  const recoverySnapshotRef = useRef(null)
  const longPressRef = useRef(null)
  const touchDragRef = useRef(null)
  const touchDragStartRef = useRef(null)
  const touchDragTimerRef = useRef(null)
  const suppressTreeClickRef = useRef(false)
  const pendingSharedTextRef = useRef('')
  const pendingSharedNameRef = useRef('shared-selection.txt')

  const [debugEntries, setDebugEntries] = useState([])
  const [consoleFilter, setConsoleFilter] = useState('all')
  const [consoleSearch, setConsoleSearch] = useState('')
  const [consoleInput, setConsoleInput] = useState('')
  const [consoleBusy, setConsoleBusy] = useState(false)
  const [preserveConsole, setPreserveConsole] = useState(true)
  const [previewRunning, setPreviewRunning] = useState(false)
  const [previewHtml, setPreviewHtml] = useState('')
  const [debugTab, setDebugTab] = useState('console')
  const [expandedEntryIds, setExpandedEntryIds] = useState(() => new Set())

  const editorRef = useRef(null)
  const filesRef = useRef(files)
  const workspaceScanGenerationRef = useRef(0)
  const scannedWorkspaceDirectoriesRef = useRef(new Set())
  const loadingWorkspaceDirectoriesRef = useRef(new Set())
  const workspaceTextLoadPromiseRef = useRef(null)
  const workspaceDirectoryIndexPromiseRef = useRef(null)
  const iframeRef = useRef(null)
  const typingTimeoutRef = useRef(null)
  const previewSessionRef = useRef('')
  const debugEntriesRef = useRef([])


  // Keep the editor as a normal frontend textarea. The custom keyboard only
  // changes inputMode, following the proven Lab.jsx pattern. Select mode can
  // temporarily make the textarea read-only so touch selection never opens an IME.
  const syncEditorInputMode = (customKeyboardEnabled, selectionModeEnabled = selectionMode) => {
    const inputMode = customKeyboardEnabled ? 'none' : 'text'
    editorRef.current?.updateOptions?.({ inputMode })
    const input = editorRef.current?.getDomNode?.()?.querySelector?.('textarea.inputarea')
    if (!input) return
    input.readOnly = Boolean(selectionModeEnabled)
    input.setAttribute('inputmode', inputMode)
    input.setAttribute('enterkeyhint', 'enter')
    input.setAttribute('autocomplete', 'off')
    input.setAttribute('autocorrect', 'off')
    input.setAttribute('autocapitalize', 'off')
  }

  const setCodingKeyboardVisible = visible => {
    showCodingKeyboardRef.current = visible
    syncEditorInputMode(visible, selectionMode)
    setShowCodingKeyboard(visible)
    if (!visible) setCtrlPaletteOpen(false)
  }

  const toggleCodingKeyboard = () => {
    setCodingKeyboardVisible(!showCodingKeyboardRef.current)
    setKeyboardMode('abc')
    setActiveOverlay(null)
  }

  useEffect(() => {
    const splashTimer = window.setTimeout(() => setShowBrandSplash(false), 1450)
    return () => window.clearTimeout(splashTimer)
  }, [])

  // Receive Android Open with / Share / Process Text requests into an independent temporary workspace.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let disposed = false
    let checking = false
    const receiveExternalFile = async () => {
      if (disposed || checking || document.visibilityState === 'hidden') return
      checking = true
      try {
        const result = await OpenFileBridge.consumePendingFile()
        if (disposed || !result?.available) return
        const name = String(result.name || (result.kind === 'text' ? 'shared-selection.txt' : 'opened-file.txt'))
        const incomingMime = result.mimeType || mimeForFile(name)
        const incomingKind = mediaKindForFile(name, incomingMime)
        const id = `temporary-${uid()}`
        const item = {
          id, name, path: `temporary://${id}`, type: 'file', temporary: true,
          origin: result.kind === 'text' ? 'Android text selection/share' : 'Android file manager',
          content: String(result.content ?? ''), mediaDataUrl: result.base64 ? `data:${result.mimeType || mimeForFile(name)};base64,${result.base64}` : '',
          externalUri: result.uri || '', mimeType: incomingMime, mediaKind: incomingKind,
          dirty: false, binary: Boolean(result.base64) || ['image','audio','video','pdf','archive'].includes(incomingKind), unreadable: false
        }
        if (result.kind === 'text') { pendingSharedTextRef.current = item.content; pendingSharedNameRef.current = item.name }
        setFiles(previous => [item, ...previous.filter(file => file.temporary !== true || file.externalUri !== item.externalUri)])
        filesRef.current = [item, ...filesRef.current.filter(file => file.temporary !== true || file.externalUri !== item.externalUri)]
        setOpenFiles(previous => [id, ...previous])
        setActiveId(id)
        setActiveOverlay(result.kind === 'text' ? 'shareDestination' : null)
        setCodingKeyboardVisible(false)
        setSvgPreview(false)
        setStatus(result.kind === 'text' ? `Received complete selection · ${item.content.length.toLocaleString()} characters` : `Opened ${name} in temporary workspace`)
      } catch (error) {
        if (!disposed) {
          setStatus(`Could not open shared content: ${error?.message || 'unsupported content'}`)
          addDebugEntry('warn', `Android file/share failed: ${error?.message || error}`)
        }
      } finally { checking = false }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') receiveExternalFile() }
    const timer = window.setInterval(receiveExternalFile, 1800)
    window.addEventListener('focus', receiveExternalFile)
    document.addEventListener('visibilitychange', onVisible)
    receiveExternalFile()
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener('focus', receiveExternalFile); document.removeEventListener('visibilitychange', onVisible) }
  }, [])

  useEffect(() => { debugEntriesRef.current = debugEntries }, [debugEntries])
  useEffect(() => { filesRef.current = files }, [files])
  useEffect(() => { clipboardItemsRef.current = clipboardItems }, [clipboardItems])
  useEffect(() => {
    let active = true
    readClipboardEntries().then(entries => { if (active) setClipboardItems(entries) }).catch(error => { if (active) setClipboardError(error.message || 'Clipboard history unavailable') })
    return () => { active = false }
  }, [])
  useEffect(() => { safeStorage.set('hye_word_wrap', wordWrap) }, [wordWrap])
  useEffect(() => {
    syncEditorInputMode(showCodingKeyboard, selectionMode)
    const input = editorRef.current?.getDomNode?.()?.querySelector?.('textarea.inputarea')
    if (!input) return
    // inputMode is applied before focus is restored. Select mode makes only the
    // editor textarea read-only; its Replace field can still use the active keyboard.
    input.blur()
    requestAnimationFrame(() => input.focus({ preventScroll: true }))
  }, [showCodingKeyboard, selectionMode, activeId])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let active = true
    const recoverModelState = async () => {
      if (localModelDownloadId) {
        monitorLocalDownload(localModelDownloadId, localModelFileName, localModelSha256)
        return
      }
      if (localModelStatus === 'installed') {
        try {
          const verified = await LocalLlama.validateModel({ fileName: localModelFileName, sha256: '' })
          if (active) setLocalModelNote(`Verified model available · ${(Number(verified.sizeBytes) / 1024 / 1024).toFixed(1)} MB`)
        } catch {
          if (active) { setLocalModelStatus('not-installed'); setLocalModelLoaded(false); setLocalModelNote('No verified model file found. Download the model to install it.'); safeStorage.set('hye_local_model_status', 'not-installed') }
        }
      }
    }
    recoverModelState()
    return () => { active = false }
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadRecovery = async () => {
      try {
        const snapshot = await readWorkspaceRecovery()
        const fallback = snapshot || safeStorage.get('hye_recovery', null)
        if (cancelled) return
        recoverySnapshotRef.current = fallback
        setRecoveryAvailable(Boolean(fallback?.files?.some(file => file.dirty)))
      } catch {
        const fallback = safeStorage.get('hye_recovery', null)
        if (cancelled) return
        recoverySnapshotRef.current = fallback
        setRecoveryAvailable(Boolean(fallback?.files?.some(file => file.dirty)))
      }
    }
    loadRecovery()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!files.length || (!workspacePath && !files.some(file => file.temporary && file.dirty))) return
    const recoveryFiles = files.map(file => ({ ...file, mediaDataUrl: file.temporary ? file.mediaDataUrl : undefined }))
    const snapshot = { workspacePath, files: recoveryFiles, openFiles, activeId, savedAt: Date.now() }
    const timer = window.setTimeout(async () => {
      try {
        await saveWorkspaceRecovery(snapshot)
        recoverySnapshotRef.current = snapshot
      } catch (error) {
        // Keep a best-effort legacy fallback if IndexedDB is unavailable.
        safeStorage.set('hye_recovery', snapshot)
      }
      setRecoveryAvailable(files.some(file => file.dirty))
    }, 650)
    return () => window.clearTimeout(timer)
  }, [files, workspacePath, openFiles, activeId])

  useEffect(() => {
    readClipboardEntries().then(setClipboardItems).catch(error => setClipboardError(error.message || 'Clipboard history unavailable'))
  }, [])

  useEffect(() => {
    const onKeys = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveDirtyFiles(); return }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') { event.preventDefault(); setPaletteQuery(''); setActiveOverlay('palette') }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); setGlobalSearch(''); setGlobalReplace(''); setActiveOverlay('search') }
    }
    window.addEventListener('keydown', onKeys)
    return () => window.removeEventListener('keydown', onKeys)
  }, [])

  const addDebugEntry = (kind, message, extra = {}) => {
    const entry = { id: uid(), kind, message: typeof message === 'string' ? message : safeFormat(message), time: new Date().toLocaleTimeString(), timestamp: Date.now(), ...extra }
    setDebugEntries(previous => [...previous, entry].slice(-1500))
    if (kind === 'error' || kind === 'exception') setPreviewErrors(previous => [...previous, entry.message])
  }

  const handleEditorFocus = () => {
    // Set the mode before Android decides whether to open the system IME.
    syncEditorInputMode(showCodingKeyboardRef.current)
    setIsTyping(true)
  }
  const handleEditorBlur = () => setIsTyping(false)
  const handleEditorChange = (val) => {
    setFiles(previous => previous.map(file => file.id === activeId ? { ...file, content: val ?? '' , dirty: true } : file))
    setIsTyping(true)
    clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => setIsTyping(false), 2000)
  }

  const loadWorkspace = async (path) => {
    let cleanPath
    try { cleanPath = normalizeWorkspacePath(path) }
    catch (error) { setStatus(`Invalid workspace path: ${error?.message || error}`); return false }
    if (!cleanPath) { setStatus('Choose a folder path first'); return false }
    if (cleanPath.startsWith('content://')) {
      setStatus('This folder provider returned a document URI instead of a filesystem path. Choose a folder under Internal storage.');
      return false
    }
    setStatus('Opening workspace…')
    const scanWarnings = []
    const normalizePath = value => (value || '').replace(/\\/g, '/').replace(/\/+$/, '')
    const generation = ++workspaceScanGenerationRef.current
    scannedWorkspaceDirectoriesRef.current = new Set()
    loadingWorkspaceDirectoriesRef.current = new Set()
    workspaceTextLoadPromiseRef.current = null
    workspaceDirectoryIndexPromiseRef.current = null

    // Index the root and its immediate folders only. Deeper folders are read
    // when expanded, keeping project startup responsive on large workspaces.
    const scan = async () => {
      const loaded = []
      const queue = [cleanPath]
      const visited = new Set()
      let nextDirectory = 0
      let activeScans = 0
      let rootError = null

      await new Promise(resolve => {
        let finished = false
        const finishIfDone = () => {
          if (!finished && activeScans === 0 && nextDirectory >= queue.length) {
            finished = true
            resolve()
          }
        }
        const pump = () => {
          while (activeScans < 5 && nextDirectory < queue.length) {
            const currentPath = queue[nextDirectory++]
            const normalizedCurrent = normalizePath(currentPath)
            if (visited.has(normalizedCurrent)) continue
            visited.add(normalizedCurrent)
            activeScans += 1
            ;(async () => {
              try {
                const listing = await Filesystem.readdir(workspacePathOptions(normalizedCurrent))
                const entries = [...(listing?.files || [])].sort((a, b) => {
                  const aDir = a.type === 'directory' ? 0 : 1
                  const bDir = b.type === 'directory' ? 0 : 1
                  return aDir - bDir || String(a.name).localeCompare(String(b.name))
                })
                for (const entry of entries) {
                  if (!entry?.name || entry.name === '.' || entry.name === '..' || entry.name === '.git') continue
                  const fullPath = `${normalizedCurrent}/${entry.name}`.replace(/\/{2,}/g, '/')
                  if (entry.type === 'directory') {
                    loaded.push({ id: `dir-${uid()}`, name: entry.name, path: fullPath, type: 'directory', content: '', unreadable: false })
                    if (normalizedCurrent === normalizePath(cleanPath) && !LAZY_WORKSPACE_DIRS.has(String(entry.name).toLowerCase())) queue.push(fullPath)
                    continue
                  }
                  const lowerName = entry.name.toLowerCase()
                  const dot = lowerName.lastIndexOf('.')
                  const extension = dot >= 0 ? lowerName.slice(dot) : ''
                  const binary = BINARY_WORKSPACE_EXTS.has(extension)
                  loaded.push({
                    id: uid(), name: entry.name, path: fullPath, type: 'file',
                    content: '', contentLoaded: binary, dirty: false, binary,
                    unreadable: false, mediaKind: mediaKindForFile(entry.name), mimeType: mimeForFile(entry.name)
                  })
                }
              } catch (error) {
                const warning = `Could not read folder ${normalizedCurrent}: ${error?.message || 'access denied'}`
                if (generation === workspaceScanGenerationRef.current) {
                  scanWarnings.push(warning)
                  addDebugEntry('warn', warning)
                }
                if (normalizedCurrent === cleanPath) rootError = new Error(warning)
                else visited.delete(normalizedCurrent)
              } finally {
                activeScans -= 1
                pump()
                finishIfDone()
              }
            })()
          }
          finishIfDone()
        }
        pump()
      })
      if (rootError) throw rootError
      return { loaded, visited }
    }

    try {
      const scanResult = await scan()
      if (generation !== workspaceScanGenerationRef.current) return false
      const loaded = scanResult.loaded
      scannedWorkspaceDirectoriesRef.current = new Set(scanResult.visited)
      loaded.sort((a, b) => a.path.localeCompare(b.path))
      // Temporary/external files are independent workspaces and must survive project switching.
      const retainedTemporary = filesRef.current.filter(file => file.temporary)
      const combined = [...loaded, ...retainedTemporary]
      filesRef.current = combined
      setFiles(combined)
      const firstFile = loaded.find(file => file.type === 'file' && !file.binary && !file.unreadable)
      setActiveId(firstFile?.id || retainedTemporary[0]?.id || null)
      setOpenFiles(firstFile ? [firstFile.id, ...retainedTemporary.map(file => file.id)] : retainedTemporary.map(file => file.id))
      setWorkspacePath(cleanPath)
      setProjectInput(cleanPath)
      setSelectedFolder(cleanPath)
      const normalizedRoot = normalizePath(cleanPath)
      // Keep the initial tree shallow. Nested folders are indexed when the user expands them.
      const autoExpand = new Set(['', normalizedRoot])
      setExpandedFolders(autoExpand)
      const newHistory = [cleanPath, ...projectHistory.filter(item => item !== cleanPath)].slice(0, 5)
      setProjectHistory(newHistory)
      safeStorage.set('hye_history', newHistory)
      setActiveOverlay(null)
      const fileCount = loaded.filter(item => item.type === 'file').length
      const folderCount = loaded.filter(item => item.type === 'directory').length
      setStatus(scanWarnings.length
        ? `Workspace opened · ${fileCount} files indexed · ${folderCount} folders · ${scanWarnings.length} warning(s)`
        : `Workspace opened · ${fileCount} files indexed · ${folderCount} folders`)
      if (firstFile) void openWorkspaceFile(firstFile)
      return true
    } catch (error) {
      setStatus(`Workspace error: ${error.message || 'Unable to read this path'}`)
      addDebugEntry('error', `Workspace could not be opened: ${error.message || error}`)
      return false
    }
  }


  const ensureWorkspaceFolderLoaded = async folderPath => {
    const normalizedFolder = String(folderPath || '').replace(/\\/g, '/').replace(/\/+$/, '')
    if (!normalizedFolder || scannedWorkspaceDirectoriesRef.current.has(normalizedFolder) || loadingWorkspaceDirectoriesRef.current.has(normalizedFolder)) return
    const generation = workspaceScanGenerationRef.current
    loadingWorkspaceDirectoriesRef.current.add(normalizedFolder)
    try {
      const listing = await Filesystem.readdir(workspacePathOptions(normalizedFolder))
      if (generation !== workspaceScanGenerationRef.current) return
      const entries = [...(listing?.files || [])].sort((a, b) => {
        const aDir = a.type === 'directory' ? 0 : 1
        const bDir = b.type === 'directory' ? 0 : 1
        return aDir - bDir || String(a.name).localeCompare(String(b.name))
      })
      const existingPaths = new Set(filesRef.current.map(file => String(file.path || '').replace(/\\/g, '/').replace(/\/+$/, '')))
      const additions = []
      for (const entry of entries) {
        if (!entry?.name || entry.name === '.' || entry.name === '..' || entry.name === '.git') continue
        const fullPath = `${normalizedFolder}/${entry.name}`.replace(/\/{2,}/g, '/')
        if (existingPaths.has(fullPath)) continue
        if (entry.type === 'directory') {
          additions.push({ id: `dir-${uid()}`, name: entry.name, path: fullPath, type: 'directory', content: '', unreadable: false })
        } else {
          const extension = extensionOf(entry.name)
          const binary = BINARY_WORKSPACE_EXTS.has(extension)
          additions.push({
            id: uid(), name: entry.name, path: fullPath, type: 'file', content: '',
            contentLoaded: binary, dirty: false, binary, unreadable: false,
            mediaKind: mediaKindForFile(entry.name), mimeType: mimeForFile(entry.name)
          })
        }
      }
      const current = filesRef.current
      const latestPaths = new Set(current.map(file => String(file.path || '').replace(/\\/g, '/').replace(/\/+$/, '')))
      const uniqueAdditions = additions.filter(file => !latestPaths.has(String(file.path || '').replace(/\\/g, '/').replace(/\/+$/, '')))
      const updated = [...current, ...uniqueAdditions]
      filesRef.current = updated
      setFiles(updated)
      scannedWorkspaceDirectoriesRef.current.add(normalizedFolder)
      if (additions.length) setStatus(`Loaded ${additions.length} items from ${normalizedFolder.split('/').pop() || 'folder'}`)
    } catch (error) {
      if (generation === workspaceScanGenerationRef.current) {
        setStatus(`Could not read folder ${normalizedFolder}: ${error?.message || 'access denied'}`)
        addDebugEntry('warn', `Folder expansion failed for ${normalizedFolder}: ${error?.message || error}`)
      }
    } finally {
      if (generation === workspaceScanGenerationRef.current) loadingWorkspaceDirectoriesRef.current.delete(normalizedFolder)
    }
  }


  const pickProjectFolder = async () => {
    if (!Capacitor.isNativePlatform()) {
      setStatus('Folder picking is available in the Android app. Use Open Path in the browser.')
      return
    }
    try {
      const result = await ProjectFolder.pickFolder()
      if (result?.path) {
        const selectedPath = normalizeWorkspacePath(result.path)
        setProjectInput(selectedPath)
        await loadWorkspace(selectedPath)
      }
    } catch (error) {
      const message = error?.message || 'Folder selection failed.'
      if (!/cancel|canceled|cancelled/i.test(message)) setStatus(`Could not open the selected folder: ${message}`)
    }
  }

  const openTab = (id) => { setActiveId(id); setOpenFiles(previous => previous.includes(id) ? previous : [...previous, id]) }
  const refreshClipboard = async () => { try { setClipboardItems(await readClipboardEntries()); setClipboardError('') } catch (error) { setClipboardError(error.message || 'Clipboard history unavailable') } }
  const clearRecoveryIfClean = async (currentFiles = filesRef.current) => {
    if (currentFiles.some(file => file.dirty)) return
    try { await clearWorkspaceRecovery() } catch {}
    safeStorage.set('hye_recovery', null)
    recoverySnapshotRef.current = null
    setRecoveryAvailable(false)
  }
  const storeInternalClipboard = async (text, action = 'copy') => {
    const value = String(text ?? '')
    if (!value.length) { setStatus('Select some text first'); return }
    const entry = { id: uid(), text: value, action, createdAt: Date.now(), characters: value.length }
    try { await writeClipboardEntry(entry); await refreshClipboard() }
    catch (error) { setClipboardItems(previous => [entry, ...previous]); setClipboardError(`This copy is available for this session, but persistent storage failed: ${error.message || 'storage unavailable'}`) }
    try { await navigator.clipboard?.writeText(value) } catch { /* Android/system clipboard access is optional; Hyecode's own clipboard remains authoritative. */ }
    setStatus(`Copied ${value.length.toLocaleString()} characters to Hyecode Clipboard`)
  }
  const copyCurrentSelection = async (cut = false) => {
    const editor = editorRef.current
    const model = editor?.getModel()
    const selection = editor?.getSelection()
    if (!editor || !model || !selection || selection.isEmpty()) { setStatus('Select code before copying'); return }
    const selected = model.getValueInRange(selection)
    await storeInternalClipboard(selected, cut ? 'cut' : 'copy')
    if (cut) editor.executeEdits('hyecode-cut', [{ range: selection, text: '' }])
    editor.focus()
  }
  const pasteInternalClipboard = async (entry = clipboardItemsRef.current[0]) => {
    if (!entry || typeof entry.text !== 'string') { setStatus('Hyecode Clipboard is empty'); return }
    insertCode(entry.text)
    setStatus(`Pasted ${entry.text.length.toLocaleString()} characters from Hyecode Clipboard`)
  }
  const handleEditorCopyEvent = event => {
    if (!event.target?.closest?.('.hyecode-editor')) return
    const editor = editorRef.current
    const model = editor?.getModel()
    const selection = editor?.getSelection()
    if (!model || !selection || selection.isEmpty()) return
    const value = model.getValueInRange(selection)
    try { event.clipboardData?.setData('text/plain', value) } catch {}
    event.preventDefault()
    storeInternalClipboard(value, 'copy')
  }
  const handleEditorCutEvent = event => {
    if (!event.target?.closest?.('.hyecode-editor')) return
    const editor = editorRef.current
    const model = editor?.getModel()
    const selection = editor?.getSelection()
    if (!model || !selection || selection.isEmpty()) return
    event.preventDefault()
    copyCurrentSelection(true)
  }
  const handleEditorPasteEvent = event => {
    if (!event.target?.closest?.('.hyecode-editor')) return
    const systemText = event.clipboardData?.getData('text/plain')
    const internalEntry = clipboardItemsRef.current[0]
    if (typeof systemText === 'string' && systemText.length) {
      event.preventDefault()
      storeInternalClipboard(systemText, 'paste')
      insertCode(systemText)
    } else if (internalEntry?.text) {
      event.preventDefault()
      pasteInternalClipboard(internalEntry)
    }
  }
  const getKeyboardSuggestions = (file, editor) => {
    const position = editor?.getPosition()
    const model = editor?.getModel()
    const word = position && model ? (model.getWordUntilPosition(position)?.word || '') : ''
    const prefix = position && model ? model.getValueInRange({ startLineNumber: position.lineNumber, startColumn: 1, endLineNumber: position.lineNumber, endColumn: position.column }) : ''
    const before = position && model && position.lineNumber > 1
      ? model.getValueInRange({ startLineNumber: Math.max(1, position.lineNumber - 3), startColumn: 1, endLineNumber: position.lineNumber, endColumn: position.column })
      : prefix
    const cursorOffset = position && model ? model.getOffsetAt(position) : null
    const currentFile = model ? { ...file, content: model.getValue() } : file
    const currentFiles = filesRef.current.map(item => item.id === currentFile?.id ? currentFile : item)
    return getRankedKeyboardSuggestions({ language: languageForFile(file?.name || ''), prefix, contextText: before, word, currentFile, files: currentFiles, limit: 7, cursorOffset })
  }
  const insertKeyboardSuggestion = suggestion => {
    const insertValue = typeof suggestion === 'string' ? suggestion : String(suggestion?.insertText ?? suggestion?.label ?? '')
    if (!insertValue) return
    const editor = editorRef.current
    const model = editor?.getModel()
    const position = editor?.getPosition()
    if (!editor || !model || !position) return insertEditorText(insertValue)
    const word = model.getWordAtPosition(position)
    const range = word
      ? { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn }
      : { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: position.column, endColumn: position.column }
    editor.executeEdits('hyecode-keyboard-suggestion', [{ range, text: insertValue, forceMoveMarkers: true }])
    editor.focus()
  }
  const getKeyboardAuxInput = () => {
    const target = document.activeElement
    return target instanceof HTMLInputElement && target.closest('.hye-selection-replace, .hye-editor-find-panel, .hye-editor-goto-line') ? target : null
  }
  const dispatchAuxInput = (target, nextValue, cursor) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    if (setter) setter.call(target, nextValue)
    else target.value = nextValue
    target.dispatchEvent(new Event('input', { bubbles: true }))
    requestAnimationFrame(() => { target.focus({ preventScroll: true }); target.setSelectionRange(cursor, cursor) })
  }
  const insertEditorText = (text, pair = false) => {
    const auxiliaryInput = getKeyboardAuxInput()
    const value = String(text)
    const closing = ({'(':')','[':']','{':'}','<':'>','"':'"',"'":"'",'`':'`'})[value]
    const insert = pair && closing ? value + closing : value
    if (auxiliaryInput) {
      if (value === '\n') { auxiliaryInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return }
      const start = auxiliaryInput.selectionStart ?? auxiliaryInput.value.length
      const end = auxiliaryInput.selectionEnd ?? start
      const next = auxiliaryInput.value.slice(0, start) + insert + auxiliaryInput.value.slice(end)
      const cursor = start + insert.length - (pair && closing ? closing.length : 0)
      dispatchAuxInput(auxiliaryInput, next, cursor)
      return
    }
    const editor = editorRef.current
    const model = editor?.getModel()
    if (!editor || !model) return
    const selection = editor.getSelection()
    editor.executeEdits('hyecode-coding-keyboard', [{ range: selection, text: insert, forceMoveMarkers: true }])
    if (pair && closing && selection.isEmpty()) {
      const position = editor.getPosition()
      editor.setPosition({ lineNumber: position.lineNumber, column: Math.max(1, position.column - closing.length) })
    }
    editor.focus()
  }
  const deleteKeyboardInputOrEditor = () => {
    const auxiliaryInput = getKeyboardAuxInput()
    if (auxiliaryInput) {
      const start = auxiliaryInput.selectionStart ?? 0
      const end = auxiliaryInput.selectionEnd ?? start
      const from = start === end ? Math.max(0, start - 1) : start
      dispatchAuxInput(auxiliaryInput, auxiliaryInput.value.slice(0, from) + auxiliaryInput.value.slice(end), from)
      return
    }
    editorRef.current?.trigger('keyboard', 'deleteLeft', null)
  }
  const moveKeyboardInputOrEditor = direction => {
    const auxiliaryInput = getKeyboardAuxInput()
    if (auxiliaryInput) {
      const current = auxiliaryInput.selectionStart ?? 0
      const next = Math.max(0, Math.min(auxiliaryInput.value.length, current + direction))
      auxiliaryInput.focus({ preventScroll: true })
      auxiliaryInput.setSelectionRange(next, next)
      return
    }
    editorRef.current?.trigger('keyboard', direction < 0 ? 'cursorLeft' : 'cursorRight', null)
  }
  const handleSelectionAction = async (action, selectedText) => {
    if (action === 'copy' || action === 'cut') await storeInternalClipboard(selectedText, action)
  }

  const runCtrlShortcut = key => {
    setCtrlPaletteOpen(false)
    const editor = editorRef.current
    switch (key) {
      case 'A': editor?.trigger('custom-keyboard', 'editor.action.selectAll', null); break
      case 'C': copyCurrentSelection(false); break
      case 'V': pasteInternalClipboard(); break
      case 'X': copyCurrentSelection(true); break
      case 'Z': editor?.trigger('custom-keyboard', 'undo', null); break
      case 'Y': editor?.trigger('custom-keyboard', 'redo', null); break
      case 'F': editor?.trigger('custom-keyboard', 'editor.action.startFind', null); break
      case 'H': editor?.trigger('custom-keyboard', 'editor.action.startReplace', null); break
      case 'S': saveDirtyFiles(); break
      case 'D': editor?.trigger('custom-keyboard', 'editor.action.addSelectionToNextFindMatch', null); break
      case '/': editor?.trigger('custom-keyboard', 'editor.action.commentLine', null); break
      case 'SPACE': editor?.trigger('custom-keyboard', 'editor.action.triggerSuggest', null); break
      case 'G': setKeyboardMode('numbers'); editor?.trigger('custom-keyboard', 'editor.action.goToLine', null); break
      case 'P': setPaletteQuery(''); setActiveOverlay('palette'); break
      case 'SHIFT+P': setPaletteQuery(''); setActiveOverlay('palette'); break
      case 'SHIFT+F': setCodingKeyboardVisible(false); setGlobalSearch(''); setGlobalReplace(''); setActiveOverlay('search'); break
      default: break
    }
  }

  const openZipExtraction = item => {
    setZipTarget(item)
    setZipExtractError('')
    setZipExtractProgress({ entriesProcessed: 0, filesExtracted: 0, bytesExtracted: 0, currentEntry: '' })
    setActiveOverlay('zipExtract')
  }

  const extractZipArchive = async destinationMode => {
    const item = zipTarget
    if (!item) return
    const archivePath = item.path && !String(item.path).startsWith('temporary://') ? normalizeWorkspacePath(item.path) : ''
    const archiveUri = item.externalUri || ''
    const archiveName = String(item.name || 'archive').replace(/\.(?:tar\.gz|tgz|7z|rar|tar|gz|zip)$/i, '') || 'extracted'
    let parent = archivePath ? archivePath.substring(0, archivePath.lastIndexOf('/')) : workspacePath
    if (!parent && destinationMode !== 'choose' && Capacitor.isNativePlatform()) {
      try {
        const picked = await ProjectFolder.pickFolder()
        if (!picked?.path) return
        parent = normalizeWorkspacePath(picked.path)
      } catch (error) {
        if (!/cancel|canceled|cancelled/i.test(String(error?.message || error))) setZipExtractError(error?.message || 'Could not choose the extraction folder.')
        return
      }
    }
    let destinationPath = destinationMode === 'new-folder' ? `${parent}/${archiveName}` : parent
    if (destinationMode === 'choose') {
      try {
        const picked = await ProjectFolder.pickFolder()
        if (!picked?.path) return
        destinationPath = normalizeWorkspacePath(picked.path)
      } catch (error) {
        if (!/cancel|canceled|cancelled/i.test(String(error?.message || error))) setZipExtractError(error?.message || 'Could not choose the extraction folder.')
        return
      }
    }
    if (!destinationPath) {
      setZipExtractError('Open a project folder or choose an extraction destination first.')
      return
    }
    setZipExtractBusy(true)
    setZipExtractError('')
    setZipExtractProgress({ entriesProcessed: 0, filesExtracted: 0, bytesExtracted: 0, currentEntry: '' })
    let progressHandle = null
    const browserCreatedPaths = []
    try {
      if (Capacitor.isNativePlatform()) {
        try { progressHandle = await ZipExtraction.addListener('extractProgress', event => setZipExtractProgress(event || {})) } catch {}
        const result = await ZipExtraction.extractArchive({ archivePath, archiveUri, archiveName: item.name || 'archive', destinationPath, mustBeNew: destinationMode === 'new-folder' })
        const extracted = result?.destinationPath || destinationPath
        setZipExtractedPath(extracted)
        setStatus(`Extracted ${result?.filesExtracted || 0} files to ${extracted}`)
        setActiveOverlay('zipExtracted')
      } else {
        if (!archivePath) throw new Error('Browser extraction requires an archive file in the current workspace.')
        if (!String(item.name || '').toLowerCase().endsWith('.zip')) throw new Error('7z, RAR, GZ and TAR extraction is available in the Android app only.')
        if (destinationMode === 'new-folder') {
          try { await Filesystem.stat(workspacePathOptions(destinationPath)); throw new Error('The destination folder already exists. Choose another name; nothing was extracted.') }
          catch (error) { if (/already exists/.test(String(error?.message || error))) throw error }
        }
        const raw = await Filesystem.readFile(workspacePathOptions(archivePath))
        const zip = await JSZip.loadAsync(raw.data, { base64: true, checkCRC32: true })
        const allEntries = Object.values(zip.files)
        if (allEntries.length > 20000) throw new Error('This archive contains too many entries (limit: 20,000).')
        const entries = allEntries.filter(entry => !entry.dir)
        for (const entry of allEntries) {
          const clean = entry.name.replace(/\\/g, '/')
          if (!clean || clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.includes('\0') || clean.split('/').includes('..')) throw new Error('The archive contains an unsafe path and was rejected.')
        }
        let count = 0
        let totalBytes = 0
        for (const entry of entries) {
          const relative = entry.name.replace(/\\/g, '/')
          const path = `${destinationPath}/${relative}`.replace(/\/{2,}/g, '/')
          try { await Filesystem.stat(workspacePathOptions(path)); throw new Error(`A file already exists at ${relative}. Nothing was overwritten.`) } catch (error) { if (/Nothing was overwritten/.test(String(error?.message || error))) throw error }
          const bytes = await entry.async('uint8array')
          if (bytes.length > 256 * 1024 * 1024) throw new Error(`Archive entry ${relative} exceeds the 256 MB safety limit.`)
          totalBytes += bytes.length
          if (totalBytes > 1024 * 1024 * 1024) throw new Error('The extracted data exceeds the 1 GB safety limit.')
          const base64 = await bytesToBase64(bytes)
          await Filesystem.writeFile({ ...workspacePathOptions(path), data: base64, recursive: true })
          browserCreatedPaths.push(path)
          count++
          setZipExtractProgress({ entriesProcessed: count, filesExtracted: count, bytesExtracted: totalBytes, currentEntry: relative })
        }
        setZipExtractedPath(destinationPath)
        setStatus(`Extracted ${count} files to ${destinationPath}`)
        setActiveOverlay('zipExtracted')
      }
    } catch (error) {
      if (!Capacitor.isNativePlatform()) { for (const path of browserCreatedPaths.reverse()) { try { await Filesystem.deleteFile(workspacePathOptions(path)) } catch {} } }
      setZipExtractError(error?.message || 'ZIP extraction failed.')
    } finally {
      progressHandle?.remove?.()
      setZipExtractBusy(false)
    }
  }

  const openExtractedProject = async () => {
    if (!zipExtractedPath) return
    setActiveOverlay(null)
    await loadWorkspace(zipExtractedPath)
  }

  const openWorkspaceFile = async item => {
    if (!item || item.type !== 'file') return
    if (item.unreadable) { setStatus(`Cannot read ${item.name}. Check its storage access and try reopening the project.`); return }
    let selectedItem = item

    // Load source text only when a file is actually opened. This keeps large
    // projects from serially reading every source file before the editor appears.
    if (!selectedItem.binary && selectedItem.contentLoaded === false && !selectedItem.temporary && !selectedItem.externalUri) {
      try {
        const result = await Filesystem.readFile({ ...workspacePathOptions(selectedItem.path), encoding: Encoding.UTF8 })
        const content = typeof result?.data === 'string' ? result.data : ''
        selectedItem = content.includes('\u0000')
          ? { ...selectedItem, content: '', contentLoaded: true, binary: true }
          : { ...selectedItem, content, contentLoaded: true, unreadable: false }
        const updatedFiles = filesRef.current.map(file => file.id === selectedItem.id ? selectedItem : file)
        filesRef.current = updatedFiles
        setFiles(updatedFiles)
      } catch (error) {
        const failedItem = { ...selectedItem, unreadable: true, readError: error?.message || 'read failed' }
        const updatedFiles = filesRef.current.map(file => file.id === selectedItem.id ? failedItem : file)
        filesRef.current = updatedFiles
        setFiles(updatedFiles)
        setStatus(`Could not read ${selectedItem.name}: ${error?.message || 'file read failed'}`)
        return
      }
    }

    if (selectedItem.binary && !selectedItem.mediaDataUrl && !selectedItem.temporary) {
      try {
        const result = await Filesystem.readFile(workspacePathOptions(selectedItem.path))
        const raw = typeof result?.data === 'string' ? result.data : ''
        selectedItem = { ...selectedItem, mediaDataUrl: raw ? `data:${selectedItem.mimeType || mimeForFile(selectedItem.name)};base64,${raw}` : '' }
        const updatedFiles = filesRef.current.map(file => file.id === selectedItem.id ? selectedItem : file)
        filesRef.current = updatedFiles
        setFiles(updatedFiles)
      } catch (error) { setStatus(`Could not open ${selectedItem.name}: ${error.message || 'media read failed'}`); return }
    }
    openTab(selectedItem.id)
    setSvgPreview(false)
    setSelectedFolder(selectedItem.temporary ? selectedFolder : getParentPath(selectedItem.path))
    setActiveOverlay(null)
    setCodingKeyboardVisible(false)
  }

  // Project-wide operations first complete the directory index. Normal project
  // opening and Explorer navigation read only folders the user expands.
  const ensureWorkspaceDirectoriesIndexed = async () => {
    if (workspaceDirectoryIndexPromiseRef.current) return workspaceDirectoryIndexPromiseRef.current
    const generation = workspaceScanGenerationRef.current
    const rootPath = workspacePath
    if (!rootPath) return filesRef.current

    const task = (async () => {
      setStatus('Indexing folders for project-wide search…')
      const normalizeEntryPath = value => String(value || '').replace(/\\/g, '/').replace(/\/+$/, '')
      const knownPaths = new Set(filesRef.current.filter(file => !file.temporary).map(file => normalizeEntryPath(file.path)))
      const initialFolders = filesRef.current.filter(file => file.type === 'directory' && !file.temporary && !LAZY_WORKSPACE_DIRS.has(String(file.name || '').toLowerCase())).map(file => file.path)
      const queue = [...new Set([rootPath, ...initialFolders].map(normalizeEntryPath))]
      const queued = new Set(queue)
      const newEntries = []
      let next = 0
      let active = 0
      const enqueue = path => {
        const key = normalizeEntryPath(path)
        const folderName = key.split('/').pop().toLowerCase()
        if (!key || queued.has(key) || LAZY_WORKSPACE_DIRS.has(folderName)) return
        queued.add(key)
        queue.push(key)
      }
      const scanDirectory = async currentPath => {
        const current = normalizeEntryPath(currentPath)
        if (!current || scannedWorkspaceDirectoriesRef.current.has(current) || LAZY_WORKSPACE_DIRS.has(current.split('/').pop().toLowerCase())) return
        scannedWorkspaceDirectoriesRef.current.add(current)
        try {
          const listing = await Filesystem.readdir(workspacePathOptions(current))
          if (generation !== workspaceScanGenerationRef.current) return
          for (const entry of listing?.files || []) {
            if (!entry?.name || entry.name === '.' || entry.name === '..' || entry.name === '.git') continue
            const fullPath = `${current}/${entry.name}`.replace(/\/{2,}/g, '/')
            const normalizedFullPath = normalizeEntryPath(fullPath)
            if (entry.type === 'directory') {
              if (!knownPaths.has(normalizedFullPath)) {
                knownPaths.add(normalizedFullPath)
                newEntries.push({ id: `dir-${uid()}`, name: entry.name, path: fullPath, type: 'directory', content: '', unreadable: false })
              }
              enqueue(fullPath)
            } else if (!knownPaths.has(normalizedFullPath)) {
              knownPaths.add(normalizedFullPath)
              const lowerName = entry.name.toLowerCase()
              const dot = lowerName.lastIndexOf('.')
              const extension = dot >= 0 ? lowerName.slice(dot) : ''
              const binary = BINARY_WORKSPACE_EXTS.has(extension)
              newEntries.push({
                id: uid(), name: entry.name, path: fullPath, type: 'file',
                content: '', contentLoaded: binary, dirty: false, binary,
                unreadable: false, mediaKind: mediaKindForFile(entry.name), mimeType: mimeForFile(entry.name)
              })
            }
          }
        } catch (error) {
          if (generation !== workspaceScanGenerationRef.current) return
          scannedWorkspaceDirectoriesRef.current.delete(current)
          addDebugEntry('warn', `Could not index folder ${current}: ${error?.message || 'access denied'}`)
        }
      }
      await new Promise(resolve => {
        let done = false
        const finish = () => {
          if (!done && active === 0 && next >= queue.length) { done = true; resolve() }
        }
        const pump = () => {
          while (active < 5 && next < queue.length) {
            const current = queue[next++]
            active += 1
            scanDirectory(current).finally(() => { active -= 1; pump(); finish() })
          }
          finish()
        }
        pump()
      })
      if (generation !== workspaceScanGenerationRef.current) return filesRef.current
      if (newEntries.length) {
        const currentPaths = new Set(filesRef.current.map(file => normalizeEntryPath(file.path)))
        const uniqueEntries = newEntries.filter(file => !currentPaths.has(normalizeEntryPath(file.path)))
        const updated = [...filesRef.current, ...uniqueEntries].sort((a, b) => a.path.localeCompare(b.path))
        filesRef.current = updated
        setFiles(updated)
      }
      return filesRef.current
    })()

    workspaceDirectoryIndexPromiseRef.current = task
    try { return await task }
    finally { if (workspaceDirectoryIndexPromiseRef.current === task) workspaceDirectoryIndexPromiseRef.current = null }
  }

  // Search/Replace and Problems explicitly read text only after the full index exists.
  const ensureWorkspaceTextContentsLoaded = async () => {
    if (workspaceTextLoadPromiseRef.current) return workspaceTextLoadPromiseRef.current
    const generation = workspaceScanGenerationRef.current
    const task = (async () => {
      await ensureWorkspaceDirectoriesIndexed()
      if (generation !== workspaceScanGenerationRef.current) return filesRef.current
      const pending = filesRef.current.filter(file => file.type === 'file' && !file.binary && file.contentLoaded === false && !file.temporary && !file.externalUri && !file.unreadable)
      setStatus(`Loading text from ${pending.length} project files for search…`)
      const updates = new Map()
      let next = 0
      const worker = async () => {
        while (next < pending.length) {
          const file = pending[next++]
          try {
            const result = await Filesystem.readFile({ ...workspacePathOptions(file.path), encoding: Encoding.UTF8 })
            const content = typeof result?.data === 'string' ? result.data : ''
            updates.set(file.id, content.includes('\u0000')
              ? { content: '', contentLoaded: true, binary: true }
              : { content, contentLoaded: true, unreadable: false })
          } catch (error) {
            updates.set(file.id, { unreadable: true, readError: error?.message || 'read failed' })
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(4, pending.length) }, () => worker()))
      if (generation !== workspaceScanGenerationRef.current) return filesRef.current
      const updated = filesRef.current.map(file => {
        const update = updates.get(file.id)
        if (!update || file.dirty || file.contentLoaded !== false) return file
        return { ...file, ...update }
      })
      filesRef.current = updated
      setFiles(updated)
      setStatus(`Project text ready · ${updates.size} files checked`)
      return updated
    })()

    workspaceTextLoadPromiseRef.current = task
    try { return await task }
    finally { if (workspaceTextLoadPromiseRef.current === task) workspaceTextLoadPromiseRef.current = null }
  }

  useEffect(() => {
    if ((activeOverlay === 'search' && globalSearch.trim()) || activeOverlay === 'problems') {
      void ensureWorkspaceTextContentsLoaded()
    }
  }, [activeOverlay, globalSearch])

  const openTemporaryMove = item => {
    if (!item?.temporary) return
    setTemporaryTargetId(item.id)
    setTemporaryFileName(item.name || 'untitled.txt')
    setTemporaryDestination(workspacePath || '/storage/emulated/0/Download')
    setTemporaryProjectName('')
    setTemporaryProjectPath('')
    setTemporaryOverwrite(false)
    setActiveOverlay('temporaryMove')
  }
  const pickTemporaryDestination = async () => {
    if (!Capacitor.isNativePlatform()) { setStatus('Folder selection is available in the Android app. Enter a destination path manually.'); return }
    try {
      const result = await ProjectFolder.pickFolder()
      if (result?.path) setTemporaryDestination(normalizeWorkspacePath(result.path))
    } catch (error) {
      if (!/cancel|canceled|cancelled/i.test(error?.message || '')) setStatus(`Could not select destination: ${error?.message || 'folder selection failed'}`)
    }
  }
  const createTemporaryProject = async () => {
    const parent = normalizeWorkspacePath(temporaryDestination)
    const name = temporaryProjectName.trim().replace(/^\/+|\/+$|[\\]/g, '')
    if (!parent || !name || name.includes('/')) { setStatus('Choose a parent folder and enter a valid project folder name.'); return }
    const path = `${parent}/${name}`
    try {
      try { await Filesystem.stat(workspacePathOptions(path)); throw new Error('A folder with that name already exists. Choose a different project name.') } catch (checkError) { if (String(checkError?.message || '').includes('already exists')) throw checkError }
      await Filesystem.mkdir({ ...workspacePathOptions(path), recursive: true })
      setTemporaryDestination(path)
      setTemporaryProjectPath(path)
      setTemporaryProjectName('')
      setStatus(`New project folder ready: ${path}`)
    } catch (error) { setStatus(`Could not create project folder: ${error?.message || 'folder creation failed'}`) }
  }
  const saveTemporaryAs = async (allowOverwrite = false) => {
    const item = filesRef.current.find(file => file.id === temporaryTargetId) || activeFile
    if (!item?.temporary) return
    const name = temporaryFileName.trim()
    const folder = normalizeWorkspacePath(temporaryDestination)
    if (!name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') { setStatus('Enter a valid filename without folder separators.'); return }
    if (!folder) { setStatus('Choose or enter a destination folder.'); return }
    const destination = `${folder}/${name}`
    const existingInMemory = filesRef.current.find(file => file.id !== item.id && file.path === destination)
    let destinationExists = Boolean(existingInMemory)
    if (!destinationExists && item.path !== destination) {
      try { await Filesystem.stat(workspacePathOptions(destination)); destinationExists = true }
      catch { destinationExists = false }
    }
    if (destinationExists && !allowOverwrite) { setTemporaryOverwrite(true); setStatus(`A file already exists at ${destination}. Confirm replacement to continue.`); return }
    try {
      let data = item.content || ''
      let binary = Boolean(item.binary)
      if (binary) {
        let base64 = ''
        const dataUrl = item.mediaDataUrl || ''
        if (dataUrl.includes(';base64,')) base64 = dataUrl.split(';base64,')[1]
        else if (item.path && !String(item.path).startsWith('temporary://')) {
          const read = await Filesystem.readFile(workspacePathOptions(item.path))
          base64 = typeof read?.data === 'string' ? read.data : ''
        }
        if (!base64) throw new Error('The temporary binary file has no readable content. The original was kept.')
        await Filesystem.writeFile({ ...workspacePathOptions(destination), data: base64, recursive: true })
        data = item.mediaDataUrl || `data:${item.mimeType || mimeForFile(name)};base64,${base64}`
      } else {
        await Filesystem.writeFile({ ...workspacePathOptions(destination), data, encoding: Encoding.UTF8, recursive: true })
      }
      // The destination is now safely written. Only now may the old persisted copy be removed.
      let cleanupWarning = ''
      if (item.path && !String(item.path).startsWith('temporary://') && item.path !== destination) {
        try { await Filesystem.deleteFile(workspacePathOptions(item.path)) }
        catch (error) { cleanupWarning = ` Destination is safe, but the old copy could not be removed (${error?.message || 'cleanup failed'}).` }
      }
      const root = String(workspacePath || '').replace(/\\/g, '/').replace(/\/+$/, '')
      const normalizedDestination = destination.replace(/\\/g, '/')
      const belongsToProject = Boolean(root && (normalizedDestination === root || normalizedDestination.startsWith(`${root}/`)))
      const collision = filesRef.current.find(file => file.id !== item.id && file.path === destination)
      const updated = { ...item, id: item.id, name, language: languageForFile(name), path: destination, content: binary ? '' : data, mediaDataUrl: binary ? data : '', temporary: !belongsToProject, externalUri: '', origin: belongsToProject ? 'Moved into workspace' : 'Saved outside workspace', dirty: false, binary }
      const updatedFiles = filesRef.current.filter(file => file.id !== item.id && file.id !== collision?.id).concat(updated)
      filesRef.current = updatedFiles
      setFiles(updatedFiles)
      setOpenFiles(previous => {
        const withoutCollision = previous.filter(id => id !== collision?.id)
        return withoutCollision.includes(item.id) ? withoutCollision : [...withoutCollision, item.id]
      })
      setActiveId(item.id)
      if (belongsToProject) {
        const parent = destination.slice(0, destination.lastIndexOf('/'))
        setSelectedFolder(parent)
        setExpandedFolders(previous => new Set([...previous, parent]))
      }
      await clearRecoveryIfClean(updatedFiles)
      setTemporaryOverwrite(false)
      if (temporaryProjectPath && folder === temporaryProjectPath) {
        const remainingTemporary = updatedFiles.filter(file => file.id !== item.id)
        filesRef.current = remainingTemporary
        setFiles(remainingTemporary)
        setActiveOverlay(null)
        const openedWorkspace = await loadWorkspace(temporaryProjectPath)
        const opened = filesRef.current.find(file => file.path === destination)
        setTemporaryProjectPath('')
        if (openedWorkspace && opened) {
          setActiveId(opened.id)
          setOpenFiles(previous => previous.includes(opened.id) ? previous : [...previous, opened.id])
          setStatus(`Created and opened new project · ${temporaryProjectPath}${cleanupWarning}`)
        } else {
          const fallbackFiles = [...filesRef.current.filter(file => file.id !== item.id), { ...updated, temporary: true, origin: 'Saved · project could not be opened' }]
          filesRef.current = fallbackFiles
          setFiles(fallbackFiles)
          setActiveId(item.id)
          setOpenFiles(previous => previous.includes(item.id) ? previous : [...previous, item.id])
          setStatus(`The file was saved safely at ${destination}, but Hyecode could not open that project folder. The file remains available in Temporary & External Files.${cleanupWarning}`)
        }
      } else {
        setActiveOverlay('tree')
        setStatus(`${belongsToProject ? 'Moved into Workspace' : 'Saved to device storage'}: ${destination}.${cleanupWarning}`)
      }
    } catch (error) {
      setStatus(`Move failed: ${error?.message || 'destination could not be written'}. The temporary file remains available.`)
    }
  }
  const renameTemporary = item => {
    if (!item?.temporary) return
    setTemporaryTargetId(item.id)
    setTemporaryFileName(item.name || 'untitled.txt')
    setTemporaryDestination(item.path && !String(item.path).startsWith('temporary://') ? item.path.slice(0, item.path.lastIndexOf('/')) : (workspacePath || '/storage/emulated/0/Download'))
    setTemporaryProjectName('')
    setTemporaryProjectPath('')
    setTemporaryOverwrite(false)
    setActiveOverlay('temporaryMove')
  }
  const moveItem = async (item, targetFolder) => {
    if (!item || !targetFolder || item.temporary) return
    const source = item.path.replace(/\\/g, '/').replace(/\/$/, '')
    const target = targetFolder.replace(/\\/g, '/').replace(/\/$/, '')
    const sourcePrefix = `${source}/`
    if (target === source || target.startsWith(sourcePrefix) || getParentPath(source) === target) { setStatus('Choose a different destination folder'); return }
    const newPath = `${target}/${item.name}`
    if (filesRef.current.some(file => file.id !== item.id && file.path === newPath)) { setStatus(`A file or folder named ${item.name} already exists there`); return }
    try {
      await Filesystem.rename(workspaceRenameOptions(item.path, newPath))
      setFiles(previous => previous.map(file => file.id === item.id ? { ...file, path: newPath } : file.path.startsWith(sourcePrefix) ? { ...file, path: file.path.replace(source, newPath) } : file))
      setSelectedFolder(target)
      setExpandedFolders(previous => new Set([...previous, target]))
      setStatus(`Moved ${item.name} to ${target}`)
    } catch (error) { setStatus(`Move failed: ${error.message || 'unable to move item'}`) }
  }
  const askMoveItem = item => {
    if (!workspacePath || !item) return
    const folders = [workspacePath, ...files.filter(file => file.type === 'directory').map(file => file.path)]
    const choices = folders.map((path, index) => `${index + 1}. ${path}`).join('\n')
    const answer = window.prompt(`Move “${item.name}” into which folder? Enter its number:\n${choices}`)
    const index = Number(answer) - 1
    if (Number.isInteger(index) && folders[index]) moveItem(item, folders[index])
  }
  const closeTab = (id, event) => {
    event?.stopPropagation()
    const remaining = openFiles.filter(fileId => fileId !== id)
    setOpenFiles(remaining)
    if (activeId === id) setActiveId(remaining.length ? remaining[remaining.length - 1] : null)
  }
  const closeAllSaved = () => {
    const unsaved = openFiles.filter(id => files.find(file => file.id === id)?.dirty)
    setOpenFiles(unsaved)
    setActiveId(unsaved[0] || null)
    setActiveOverlay(null)
  }
  const closeAll = () => { setOpenFiles([]); setActiveId(null); setActiveOverlay(null) }

  const safeFormat = (value) => {
    if (typeof value === 'string') return value
    if (value instanceof Error) return `${value.name}: ${value.message}`
    try {
      const seen = new WeakSet()
      return JSON.stringify(value, (_key, item) => {
        if (typeof item === 'bigint') return `${item}n`
        if (item && typeof item === 'object') { if (seen.has(item)) return '[Circular]'; seen.add(item) }
        if (typeof item === 'function') return `[Function ${item.name || 'anonymous'}]`
        return item
      }, 2) ?? String(value)
    } catch { return String(value) }
  }

  const runPreview = () => {
    const activeFile = files.find(file => file.id === activeId)
    if (!activeFile || !activeFile.path.toLowerCase().endsWith('.html')) {
      addDebugEntry('warn', 'Open an HTML file to run the preview.')
      setActiveOverlay('console')
      return
    }

    let html = activeFile.content || ''
    const cssLinks = [...html.matchAll(/<link\b[^>]*href=["']([^"']+\.css(?:\?[^"']*)?)["'][^>]*>/gi)]
    cssLinks.forEach(match => {
      const href = match[1].split('?')[0]
      const cssFile = files.find(file => file.type === 'file' && (file.path === href || file.path.endsWith(`/${href.split('/').pop()}`) || file.name === href.split('/').pop()))
      if (cssFile) html = html.replace(match[0], `<style data-hye-source="${cssFile.name}">\n${cssFile.content}\n</style>`)
      else addDebugEntry('warn', `Stylesheet not found in workspace: ${href}`)
    })

    const runId = uid()
    previewSessionRef.current = runId
    setPreviewRunning(true)
    if (!preserveConsole) setDebugEntries([])
    setPreviewErrors([])
    setStatus('Running HTML preview…')

    const bridge = `
<script>
(() => {
  const RUN_ID = ${JSON.stringify(runId)};
  const send = (kind, args, extra = {}) => {
    try { parent.postMessage({ __hyeDebug: true, runId: RUN_ID, kind, args: Array.from(args || []).map(format), ...extra }, '*'); } catch (_) {}
  };
  function format(value) {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.name + ': ' + value.message;
    if (typeof value === 'function') return '[Function ' + (value.name || 'anonymous') + ']';
    try { const seen = new WeakSet(); return JSON.stringify(value, (key, item) => { if (typeof item === 'bigint') return String(item) + 'n'; if (item && typeof item === 'object') { if (seen.has(item)) return '[Circular]'; seen.add(item); } if (typeof item === 'function') return '[Function ' + (item.name || 'anonymous') + ']'; return item; }, 2) ?? String(value); } catch (_) { return String(value); }
  }
  ['log','info','warn','error','debug','table','dir','assert','count','time','timeEnd','group','groupCollapsed','groupEnd','trace'].forEach(level => {
    const original = console[level] ? console[level].bind(console) : () => {};
    console[level] = (...args) => {
      try { original(...args); } catch (_) {}
      let kind = level === 'warn' ? 'warn' : (level === 'error' || level === 'assert') ? 'error' : level === 'info' ? 'info' : level === 'debug' ? 'debug' : 'log';
      if (level === 'assert' && args[0]) return;
      send(kind, level === 'assert' ? args.slice(1) : args, { level });
    };
  });
  window.addEventListener('error', event => {
    const target = event.target;
    if (target && target !== window && target.tagName) { const src = target.src || target.href || ''; send('resource', [target.tagName.toLowerCase() + ' failed to load' + (src ? ': ' + src : '')], { source: src, line: 0, column: 0 }); return; }
    send('exception', [event.message || 'Script error'], { source: event.filename || '', line: event.lineno || 0, column: event.colno || 0, stack: event.error && event.error.stack || '' });
  }, true);
  window.addEventListener('unhandledrejection', event => send('exception', [event.reason && (event.reason.stack || event.reason.message) || String(event.reason)], { stack: event.reason && event.reason.stack || '' }));
  window.addEventListener('message', event => {
    if (event.source !== parent || !event.data || event.data.__hyeCommand !== true || event.data.runId !== RUN_ID) return;
    if (event.data.command === 'evaluate') {
      try {
        const result = (0, eval)(String(event.data.expression));
        Promise.resolve(result).then(value => send('result', [value], { requestId: event.data.requestId })).catch(error => send('eval-error', [error && (error.stack || error.message) || String(error)], { requestId: event.data.requestId }));
      } catch (error) { send('eval-error', [error && (error.stack || error.message) || String(error)], { requestId: event.data.requestId }); }
    }
  });
  send('system', ['Preview started']);
})();
</script>`

    if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, match => `${match}${bridge}`)
    else if (/<html\b[^>]*>/i.test(html)) html = html.replace(/<html\b[^>]*>/i, match => `${match}<head>${bridge}</head>`)
    else html = `<!doctype html><html><head>${bridge}</head><body>${html}</body></html>`

    setPreviewHtml(html)
    setActiveOverlay('preview')
  }

 useEffect(() => {
    const handler = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return
      const data = event.data
      if (!data || data.__hyeDebug !== true || data.runId !== previewSessionRef.current) return
      const args = Array.isArray(data.args) ? data.args : []
      const message = args.map(value => typeof value === 'string' ? value : safeFormat(value)).join(' ')
      if (data.kind === 'exception') {
        const location = data.source ? ` (${data.source}${data.line ? `:${data.line}` : ''}${data.column ? `:${data.column}` : ''})` : ''
        addDebugEntry('exception', `${message || 'Uncaught exception'}${location}`, { stack: data.stack || '', source: data.source || '', line: data.line || 0, column: data.column || 0 })
        setStatus('Preview has runtime errors')
      } else if (data.kind === 'eval-error') {
        setConsoleBusy(false)
        addDebugEntry('error', message || 'Expression evaluation failed', { requestId: data.requestId, stack: message })
      } else if (data.kind === 'result') {
        setConsoleBusy(false)
        addDebugEntry('result', message || 'undefined', { requestId: data.requestId })
      } else if (data.kind === 'resource') {
        addDebugEntry('resource', message || 'Resource failed to load', { source: data.source || '' })
        setStatus('Preview resource issue detected')
      } else {
        addDebugEntry(data.kind || 'log', message || (data.kind === 'system' ? 'Preview event' : ''), { level: data.level || '', source: data.source || '', line: data.line || 0, column: data.column || 0, stack: data.stack || '' })
        if (data.kind === 'system') setStatus('Preview running')
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  useEffect(() => {
    const onFrameLoad = () => setPreviewRunning(true)
    const frame = iframeRef.current
    frame?.addEventListener('load', onFrameLoad)
    return () => frame?.removeEventListener('load', onFrameLoad)
  }, [activeOverlay])

  const sendConsoleCommand = (event) => {
    event.preventDefault()
    const expression = consoleInput.trim()
    if (!expression || !iframeRef.current?.contentWindow || !previewSessionRef.current) {
      if (expression) addDebugEntry('warn', 'Run an HTML preview before evaluating expressions.')
      return
    }
    addDebugEntry('command', `› ${expression}`)
    setConsoleInput('')
    setConsoleBusy(true)
    const requestId = uid()
    iframeRef.current.contentWindow.postMessage({ __hyeCommand: true, command: 'evaluate', expression, requestId, runId: previewSessionRef.current }, '*')
    window.setTimeout(() => setConsoleBusy(false), 5000)
  }

  const clearConsole = () => { setDebugEntries([]); setPreviewErrors([]); setExpandedEntryIds(new Set()) }
  const filteredEntries = debugEntries.filter(entry => {
    const matchesFilter = consoleFilter === 'all' || entry.kind === consoleFilter || (consoleFilter === 'errors' && ['error', 'exception'].includes(entry.kind))
    const matchesSearch = !consoleSearch.trim() || `${entry.message} ${entry.stack || ''} ${entry.source || ''}`.toLowerCase().includes(consoleSearch.toLowerCase())
    return matchesFilter && matchesSearch
  })
  const counts = {
    errors: debugEntries.filter(entry => ['error', 'exception'].includes(entry.kind)).length,
    warnings: debugEntries.filter(entry => entry.kind === 'warn').length,
    logs: debugEntries.filter(entry => ['log', 'info', 'debug', 'result'].includes(entry.kind)).length
  }

  const searchAI = async (type, inputOverride = null, taskOverride = false) => {
    const tab = type === 'templates' ? 'templates' : type
    const input = inputOverride == null ? (tab === 'ask' ? askInput : tab === 'help' ? helpInput : templateInput) : inputOverride
    if (!input.trim() || aiBusy) return
    const currentFile = files.find(file => file.id === activeId)
    const projectContext = currentFile
      ? `\n\nCurrent editor file: ${currentFile.name}\nLanguage: ${languageForFile(currentFile.name)}\n\nCurrent file content (may be incomplete):\n\`\`\`${languageForFile(currentFile.name)}\n${String(currentFile.content || '').slice(0, 14000)}\n\`\`\``
      : '\n\nNo file is currently open.'
    const prompt = (taskOverride
      ? `${input}\n\nIMPORTANT: Fix the current active file. Return the complete corrected file in exactly one fenced code block. Preserve the original language, purpose, and existing features; make only necessary fixes. Do not return a partial snippet. If a safe complete fix is not possible, explain why instead of inventing code.`
      : tab === 'ask'
        ? `${input}\nContext: answer as a practical programming tutor. Explain clearly and include code when useful.`
        : tab === 'help'
          ? `Provide syntax help, explain how it works, and give a clear code example for: ${input}`
          : `Generate a useful code template for: ${input}. Return code and a brief explanation.`) + projectContext
    // Cloud AI is opt-in and uses the user's own provider credentials. Only the active file is included.
    if (!cloudConnected || !cloudKey.trim() || !cloudModel.trim()) {
      if (taskOverride) {
        setAiFixMessage('Cloud AI is not configured yet. Add your provider and API key in Cloud settings, then run AI Fix again.')
        setActiveOverlay('aiFixWorking')
      } else {
        setAiResult({ name: 'Connect Cloud AI', source: 'local', type: tab, result: 'Cloud AI is not connected. Open the settings icon, choose Cloud, and configure a provider using your own API key. You can continue using Offline Help without connecting any service.' })
      }
      setStatus('Cloud AI not connected')
      return
    }
    setAiBusy(true); setStatus('Contacting your AI provider…'); setAiResult(null)
    try {
      const base = cloudBaseUrl.trim().replace(/\/+$/, '')
      const systemMessage = 'You are a concise, careful programming assistant inside Hyecode, a mobile code editor. If you provide code, separate it clearly from the explanation. Do not claim to have executed code unless a tool actually did so.'
      const isAnthropic = cloudProvider === 'anthropic'
      const endpoint = isAnthropic ? `${base}/messages` : `${base}/chat/completions`
      const headers = isAnthropic
        ? { 'Content-Type': 'application/json', 'x-api-key': cloudKey.trim(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
        : { 'Content-Type': 'application/json', Authorization: `Bearer ${cloudKey.trim()}` }
      const body = isAnthropic
        ? { model: cloudModel.trim(), max_tokens: 2048, system: systemMessage, messages: [{ role: 'user', content: prompt }] }
        : { model: cloudModel.trim(), messages: [{ role: 'system', content: systemMessage }, { role: 'user', content: prompt }], temperature: 0.2 }
      const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data?.error?.message || data?.message || `Provider returned HTTP ${response.status}`)
      const answer = isAnthropic
        ? (data?.content || []).filter(part => part.type === 'text').map(part => part.text).join('\n')
        : (typeof data?.choices?.[0]?.message?.content === 'string' ? data.choices[0].message.content : (data?.choices?.[0]?.message?.content || []).map(part => part.text || '').join('\n'))
      if (!answer) throw new Error('The provider returned an empty response')
      const codeMatch = String(answer).match(/```(?:[\w#+.-]+)?\s*\n([\s\S]*?)```/)
      const providerNames = { openrouter: 'OpenRouter', openai: 'OpenAI API', gemini: 'Google Gemini', groq: 'Groq', anthropic: 'Anthropic', custom: 'Custom provider' }
      if (taskOverride) {
        if (!codeMatch?.[1]?.trim()) {
          setAiFixMessage('The provider did not return a complete fenced code block, so nothing was changed. Try again or ask the model to return the entire corrected file in one code block.')
          setStatus('AI Fix returned no complete file')
        } else {
          setPendingFix({ fileId: currentFile?.id, fileName: currentFile?.name || 'active file', original: String(currentFile?.content || ''), proposed: codeMatch[1].trimEnd(), source: 'Cloud AI' })
          setAiFixMessage('')
          setActiveOverlay('aiFixReview')
          setStatus('AI Fix ready to review')
        }
      } else {
        setAiResult({ name: `${providerNames[cloudProvider] || 'Connected AI'} · ${cloudModel}`, result: String(answer).replace(/```[\w#+.-]*\s*\n[\s\S]*?```/g, '').trim(), code: codeMatch?.[1] || '', source: 'ai', type: tab })
        setStatus('Cloud AI response ready')
      }
    } catch (error) {
      const message = `${error.message || 'Could not reach the provider'}. Check your provider URL, model name, API key and internet connection.`
      if (taskOverride) setAiFixMessage(`Cloud AI Fix failed: ${message}`)
      else setAiResult({ name: 'Cloud AI request failed', source: 'local', type: tab, result: `${message} You can still use Offline Help.` })
      setStatus('Cloud AI unavailable')
    } finally { setAiBusy(false) }
  }

  const saveCloudSettings = () => {
    const base = cloudBaseUrl.trim().replace(/\/+$/, '')
    if (!/^https:\/\//i.test(base)) { setStatus('Provider URL must use HTTPS'); return }
    if (!cloudKey.trim() || !cloudModel.trim()) { setStatus('Enter an API key and model ID'); return }
    safeStorage.set('hye_cloud_provider', cloudProvider)
    safeStorage.set('hye_cloud_base_url', base)
    safeStorage.set('hye_cloud_model', cloudModel.trim())
    setCloudBaseUrl(base); setCloudConnected(true); setActiveOverlay('bot'); setBotTab('cloud')
    setStatus('Cloud provider configured for this session')
  }

  const disconnectCloud = () => { setCloudKey(''); setCloudConnected(false); setStatus('Cloud AI disconnected. API key cleared from memory.') }

  const finishNativeGitHubConnection = async () => {
    const user = await GitHubAuth.getUser({})
    const repoResult = await GitHubAuth.listRepos({})
    mergeGitHubIdentity(user)
    setGithubRepos(repoResult.repositories || [])
    setGithubToken('') // Native Git and API requests retrieve credentials inside Android.
    setGithubConnected(true)
    setGithubDeviceFlow(null)
    setStatus(user.email ? `Connected to GitHub as ${user.login}. Git author details were imported.` : `Connected to GitHub as ${user.login}. Add a Git author email in Git Center.`)
  }

  const connectGitHub = async () => {
    const token = githubToken.trim()
    if (!token) { setStatus('Enter a GitHub fine-grained or classic personal access token'); return }
    setGithubBusy(true)
    try {
      if (Capacitor.isNativePlatform()) {
        const saved = await GitHubAuth.savePat({ token, persist: githubPersistPat })
        const user = await GitHubAuth.getUser({ token: githubPersistPat ? undefined : token })
        const repoResult = await GitHubAuth.listRepos({ token: githubPersistPat ? undefined : token })
        mergeGitHubIdentity(user); setGithubConnected(true); setGithubRepos(repoResult.repositories || [])
        setGithubToken(githubPersistPat ? '' : token)
        setStatus(user.email
          ? `Connected to GitHub as ${saved.login}. Git author details were imported.`
          : `Connected to GitHub as ${saved.login}. Email permission may be missing; set your commit email in Git Center.`)
      } else {
        const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
        const response = await fetch('https://api.github.com/user', { headers })
        if (!response.ok) throw new Error(response.status === 401 ? 'GitHub token was rejected' : `GitHub returned HTTP ${response.status}`)
        const user = await response.json()
        try {
          const emailResponse = await fetch('https://api.github.com/user/emails', { headers })
          user.emailPermission = Boolean(emailResponse.ok)
          if (emailResponse.ok) {
            const emails = await emailResponse.json()
            const selected = emails.find(item => item.primary && item.verified) || emails.find(item => item.verified)
            if (selected?.email) Object.assign(user, { email: selected.email, emailVerified: true, emailSource: selected.primary ? 'verified-primary' : 'verified' })
          }
        } catch { user.emailPermission = false /* A public profile email or manual fallback is still usable. */ }
        mergeGitHubIdentity(user); setGithubConnected(true); setGithubToken(token)
        const repoResponse = await fetch('https://api.github.com/user/repos?sort=updated&per_page=100&visibility=all', { headers })
        if (!repoResponse.ok) throw new Error(`Connected, but repositories could not be loaded (HTTP ${repoResponse.status})`)
        setGithubRepos(await repoResponse.json())
        setStatus(user.email ? `Connected to GitHub as ${user.login}. Git author details were imported.` : `Connected to GitHub as ${user.login}. Add a commit email in Git Center.`)
      }
    } catch (error) { setGithubConnected(false); setGithubUser(null); setGithubRepos([]); setStatus(`GitHub connection failed: ${error.message}`) }
    finally { setGithubBusy(false) }
  }

  const beginGitHubDeviceFlow = async () => {
    if (!Capacitor.isNativePlatform()) { setStatus('GitHub Device Flow is available in the Android app.'); return }
    setGithubBusy(true)
    try {
      const flow = await GitHubAuth.startDeviceFlow({})
      setGithubDeviceFlow({ ...flow, expiresAt: Date.now() + flow.expiresIn * 1000, interval: Math.max(5, flow.interval || 5) })
      await GitHubAuth.openVerificationPage({ url: flow.verificationUri })
      setStatus('Enter the one-time code on GitHub, then return here. After entering the code, return here and tap “I entered the code” to check authorization.')
    } catch (error) { setStatus(error?.message || 'Could not start GitHub authorization.') }
    finally { setGithubBusy(false) }
  }

  const completeGitHubDeviceFlow = async () => {
    if (!githubDeviceFlow || githubBusy) return
    setGithubBusy(true)
    try {
      let interval = githubDeviceFlow.interval
      while (Date.now() < githubDeviceFlow.expiresAt) {
        await new Promise(resolve => window.setTimeout(resolve, interval * 1000))
        const result = await GitHubAuth.pollDeviceFlow({ deviceCode: githubDeviceFlow.deviceCode })
        if (result.status === 'authorization_pending') continue
        if (result.status === 'slow_down') { interval += 5; continue }
        if (result.status === 'expired_token') throw new Error('The device code expired. Start again to get a new code.')
        if (result.status === 'access_denied') throw new Error('GitHub authorization was denied.')
        if (result.status && result.status !== 'authorized') throw new Error(result.message || `GitHub authorization returned ${result.status}.`)
        await finishNativeGitHubConnection()
        return
      }
      throw new Error('The device code expired. Start again to get a new code.')
    } catch (error) { setGithubDeviceFlow(null); setStatus(error?.message || 'GitHub authorization failed.') }
    finally { setGithubBusy(false) }
  }

  const refreshGitHubRepos = async () => {
    setGithubBusy(true)
    try {
      if (Capacitor.isNativePlatform()) {
        const repoResult = await GitHubAuth.listRepos({ token: githubToken || undefined })
        setGithubRepos(repoResult.repositories || [])
      } else {
        if (!githubToken) return
        const response = await fetch('https://api.github.com/user/repos?sort=updated&per_page=100&visibility=all', { headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        setGithubRepos(await response.json())
      }
      setStatus('GitHub repositories refreshed')
    } catch (error) { setStatus(`Could not refresh repositories: ${error.message}`) }
    finally { setGithubBusy(false) }
  }

  const cloneGitHubRepo = async (repo) => {
    if (!repo || (!githubToken && !Capacitor.isNativePlatform())) return
    const parent = normalizeWorkspacePath(clonePath.trim().replace(/\/+$/, ''))
    if (!parent) { setStatus('Choose a destination path first'); return }
    const rootPath = `${parent}/${repo.name}`
    setGithubBusy(true); setStatus(`Cloning ${repo.full_name} with Git history…`)
    try {
      if (Capacitor.isNativePlatform()) {
        await GitBridge.clone({ path: rootPath, url: repo.clone_url, ...(githubToken ? { token: githubToken } : {}) })
        await loadWorkspace(rootPath)
        setStatus(`Cloned ${repo.full_name} into ${rootPath}. Full Git history and origin are available in Git Center.`)
      } else {
        // Keep the browser import path for previews, but do not present an archive snapshot as a Git clone.
        const response = await fetch(`https://api.github.com/repos/${repo.full_name}/zipball/${encodeURIComponent(repo.default_branch || 'HEAD')}`, { headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } })
        if (!response.ok) throw new Error(`Repository download failed (HTTP ${response.status})`)
        const zip = await JSZip.loadAsync(await response.arrayBuffer())
        const entries = Object.values(zip.files).filter(file => !file.dir)
        if (!entries.length) throw new Error('The repository archive contains no files')
        let written = 0
        for (const entry of entries) {
          const parts = entry.name.split('/'); const relative = parts.slice(1).join('/')
          if (!relative || relative.split('/').some(part => part === '..')) continue
          if (/(^|\/)(node_modules|\.git|dist|build|\.next|vendor)\//.test(relative)) continue
          const content = await entry.async('uint8array')
          const path = `${rootPath}/${relative}`
          await Filesystem.writeFile({ ...workspacePathOptions(path), data: await bytesToBase64(content), recursive: true })
          written++
        }
        await loadWorkspace(rootPath)
        setStatus(`Imported ${repo.full_name} as a file snapshot (${written} files). This browser import does not contain Git history; use the Android app to clone it as a real repository.`)
      }
    } catch (error) { setStatus(`Clone failed: ${error.message}`) }
    finally { setGithubBusy(false) }
  }

  const bytesToBase64 = async (bytes) => {
    let binary = ''; const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
    return btoa(binary)
  }

  const disconnectGitHub = async () => { try { if (Capacitor.isNativePlatform()) await GitHubAuth.clearCredential({}) } catch {} setGithubToken(''); setGithubDeviceFlow(null); setGithubConnected(false); setGithubUser(null); setGithubRepos([]); setStatus('GitHub disconnected and saved credential removed from this device.') }

  const monitorLocalDownload = async (downloadId, fileName, expectedHash = '') => {
    if (!Capacitor.isNativePlatform() || localDownloadMonitorRef.current) return
    localDownloadMonitorRef.current = true
    setLocalModelBusy(true)
    setLocalModelNote('Android download manager is handling the model download.')
    try {
      while (true) {
        const state = await LocalLlama.getDownloadStatus({ downloadId })
        const total = Number(state.totalBytes || 0)
        const received = Number(state.bytesDownloaded || 0)
        if (total > 0) setLocalModelProgress(Math.min(99, Math.floor(received / total * 100)))
        else if (received > 0) setLocalModelNote(`Downloaded ${formatBytes(received)} · total size is being discovered`)
        if (state.status === 'completed') {
          setLocalModelNote('Download complete. Verifying the GGUF file and checksum…')
          const verified = await LocalLlama.validateModel({ fileName, sha256: expectedHash.trim() })
          setLocalModelProgress(100)
          setLocalModelStatus('installed')
          setLocalModelNote(`Verified · ${formatBytes(verified.sizeBytes)} · SHA-256 ${verified.sha256.slice(0, 16)}…`)
          safeStorage.set('hye_local_model_status', 'installed')
          safeStorage.set('hye_local_model_hash', verified.sha256)
          safeStorage.set('hye_local_model_download_id', '')
          setLocalModelDownloadId('')
          setStatus('Local AI model downloaded and verified')
          return
        }
        if (state.status === 'failed' || state.status === 'missing') throw new Error(state.message || `Android download ${state.status}. Check the URL and network, then retry.`)
        await new Promise(resolve => setTimeout(resolve, 1200))
      }
    } catch (error) {
      setLocalModelStatus('not-installed')
      setLocalModelNote(error.message || 'Model download or verification failed')
      setStatus(`Local model: ${error.message || 'download failed'}`)
    } finally {
      localDownloadMonitorRef.current = false
      setLocalModelBusy(false)
    }
  }

  const startLocalModelDownload = async () => {
    const url = localModelUrl.trim()
    const fileName = localModelFileName.trim()
    if (!Capacitor.isNativePlatform()) { setLocalModelNote('Model downloads and inference require the Android APK.'); return }
    if (!/^https:\/\//i.test(url)) { setLocalModelNote('Enter a direct HTTPS URL to the .gguf file, not the Hugging Face repository page.'); return }
    if (!fileName.toLowerCase().endsWith('.gguf')) { setLocalModelNote('The model filename must end in .gguf'); return }
    if (localModelSha256.trim() && !/^[a-f0-9]{64}$/i.test(localModelSha256.trim())) { setLocalModelNote('SHA-256 must contain exactly 64 hexadecimal characters, or be left empty.'); return }
    safeStorage.set('hye_local_model_url', url)
    safeStorage.set('hye_local_model_filename', fileName)
    safeStorage.set('hye_local_model_sha256', localModelSha256.trim())
    if (localModelLoaded) { try { await LocalLlama.unloadModel(); setLocalModelLoaded(false) } catch (error) { setLocalModelNote(error.message || 'Unload the current model before replacing it'); return } }
    setLocalModelBusy(true); setLocalModelStatus('downloading'); safeStorage.set('hye_local_model_status', 'downloading'); setLocalModelProgress(0)
    setLocalModelNote('Starting Android DownloadManager…')
    try {
      const result = await LocalLlama.startDownload({ url, fileName })
      setLocalModelDownloadId(result.downloadId)
      safeStorage.set('hye_local_model_download_id', result.downloadId)
      await monitorLocalDownload(result.downloadId, fileName, localModelSha256)
    } catch (error) {
      setLocalModelStatus('not-installed'); safeStorage.set('hye_local_model_status', 'not-installed'); setLocalModelNote(error.message || 'Could not start download'); setLocalModelBusy(false)
    }
  }

  const cancelLocalModelDownload = async () => {
    if (!localModelDownloadId) return
    try { await LocalLlama.cancelDownload({ downloadId: localModelDownloadId }) } catch {}
    setLocalModelDownloadId(''); safeStorage.set('hye_local_model_download_id', '')
    setLocalModelBusy(false); setLocalModelStatus('not-installed'); safeStorage.set('hye_local_model_status', 'not-installed'); setLocalModelProgress(0)
    setLocalModelNote('Download cancelled. You can safely retry.')
  }

  const loadLocalModel = async () => {
    if (!Capacitor.isNativePlatform()) { setLocalModelNote('Local inference is available in the Android APK, not in a browser preview.'); return }
    setLocalModelBusy(true); setLocalModelNote('Loading the model into memory. This can take a little while on mobile.')
    try {
      const result = await LocalLlama.loadModel({ fileName: localModelFileName.trim() })
      setLocalModelLoaded(true); setLocalModelNote(`${result.fileName} is loaded and ready for offline coding help.`)
      setStatus('Local AI ready')
    } catch (error) { setLocalModelLoaded(false); setLocalModelNote(error.message || 'Model could not be loaded. Check available RAM and model compatibility.') }
    finally { setLocalModelBusy(false) }
  }

  const askLocalModel = async (inputOverride = null, taskOverride = false) => {
    const input = inputOverride == null ? askInput : inputOverride
    if (!input.trim() || aiBusy) return
    if (!localModelLoaded) { setLocalModelNote('Load the installed model before asking a question.'); setStatus('Load the local model first'); return }
    setAiBusy(true); setAiResult(null); setStatus('Generating on this device…')
    try {
      const currentFile = files.find(file => file.id === activeId)
      const activeContext = currentFile ? `\n\nActive file: ${currentFile.name} (${languageForFile(currentFile.name)})\n\`\`\`${languageForFile(currentFile.name)}\n${String(currentFile.content || '').slice(0, 10000)}\n\`\`\`` : ''
      const localPrompt = taskOverride
        ? `${input.trim()}\n\nIMPORTANT: Fix the current active file. Return the complete corrected file in exactly one fenced code block. Preserve the original language, purpose, and existing features; make only necessary fixes. Do not return a partial snippet. If a safe complete fix is not possible, explain why instead of inventing code.`
        : `${input.trim()}\n\nIf code is requested, provide a complete practical solution and explain important assumptions.`
      const result = await LocalLlama.generate({ prompt: `${localPrompt}${activeContext}\n\nWork offline and do not claim to have run or tested code.` })
      const answer = String(result.text || '').trim()
      const codeMatch = answer.match(/```(?:[\w#+.-]+)?\s*\n([\s\S]*?)```/)
      if (taskOverride) {
        if (!codeMatch?.[1]?.trim()) {
          setAiFixMessage('Local AI did not return a complete fenced code block, so nothing was changed. Try again with a more capable model.')
          setStatus('AI Fix returned no complete file')
        } else {
          setPendingFix({ fileId: currentFile?.id, fileName: currentFile?.name || 'active file', original: String(currentFile?.content || ''), proposed: codeMatch[1].trimEnd(), source: 'Local AI' })
          setAiFixMessage('')
          setActiveOverlay('aiFixReview')
          setStatus('AI Fix ready to review · offline')
        }
      } else {
        setAiResult({ name: 'Hyecode Local AI', result: answer.replace(/```[\w#+.-]*\s*\n[\s\S]*?```/g, '').trim(), code: codeMatch?.[1] || '', source: 'ai', type: 'ask' })
        setStatus('Local AI response ready · offline')
      }
    } catch (error) {
      if (taskOverride) setAiFixMessage(`Local AI Fix failed: ${error.message || 'Generation failed'}`)
      else setAiResult({ name: 'Local AI error', result: error.message || 'Generation failed', source: 'local', type: 'ask' })
      setStatus('Local AI generation failed')
    }
    finally { setAiBusy(false) }
  }

  const deleteLocalModel = async () => {
    if (!Capacitor.isNativePlatform()) return
    setLocalModelBusy(true)
    try {
      await LocalLlama.deleteModel({ fileName: localModelFileName.trim() })
      setLocalModelLoaded(false); setLocalModelStatus('not-installed'); setLocalModelProgress(0)
      setLocalModelNote('Model deleted from device storage. You can download it again at any time.')
      safeStorage.set('hye_local_model_status', 'not-installed'); safeStorage.set('hye_local_model_hash', '')
      setStatus('Local model deleted')
    } catch (error) { setLocalModelNote(error.message || 'Could not delete model') }
    finally { setLocalModelBusy(false) }
  }

  const chooseLocalModel = () => { setActiveOverlay('aiSettings'); setAiSettingsTab('local') }
  const formatBytes = (value) => { const bytes = Number(value || 0); if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`; if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`; return `${(bytes / 1024 ** 3).toFixed(2)} GB` }

  const insertCode = (code) => {
    if (editorRef.current) {
      const selection = editorRef.current.getSelection()
      editorRef.current.executeEdits('hye-ai-insert', [{ range: selection, text: String(code || '') }])
      editorRef.current.focus()
      setActiveOverlay(null)
    }
  }

  const handleEditorMount = editor => {
    editorRef.current = editor
    syncEditorInputMode(showCodingKeyboardRef.current)
    editor.onDidFocusEditorText(handleEditorFocus)
    editor.onDidBlurEditorText(handleEditorBlur)
  }
  const handleEditorUnmount = editor => { if (editorRef.current === editor) editorRef.current = null }
  const handleEditorOpenFile = (file, position = null) => {
    if (!file) return
    setActiveId(file.id)
    setOpenFiles(previous => previous.includes(file.id) ? previous : [...previous, file.id])
    if (position) window.setTimeout(() => {
      const editor = editorRef.current
      const model = editor?.getModel?.()
      if (!editor || !model) return
      const lineNumber = Math.min(Math.max(1, position.lineNumber), model.getLineCount())
      const column = Math.min(Math.max(1, position.column), model.getLineMaxColumn(lineNumber))
      editor.setPosition({ lineNumber, column })
      editor.revealPositionInCenter({ lineNumber, column })
      editor.focus()
    }, 160)
  }

  const saveDirtyFiles = async () => {
    const dirty = filesRef.current.filter(file => file.type === 'file' && file.dirty)
    if (!dirty.length) { setStatus('All files saved'); return }
    const externalDirty = dirty.filter(file => file.externalUri)
    const workspaceDirty = dirty.filter(file => !file.externalUri && !file.temporary)
    const temporaryDirty = dirty.filter(file => file.temporary)
    if (temporaryDirty.length) { setStatus('Use Save As for temporary workspace files so the original project is not changed'); if (!externalDirty.length && !workspaceDirty.length) return }
    if (workspaceDirty.length && !workspacePath) { setStatus('Open a project before saving project files'); if (!externalDirty.length) return }
    try {
      for (const file of externalDirty) {
        await OpenFileBridge.saveFile({ uri: file.externalUri, content: file.content })
      }
      for (const file of workspaceDirty) {
        if (!workspacePath) continue
        await Filesystem.writeFile({ ...workspacePathOptions(file.path), data: file.content, encoding: Encoding.UTF8, recursive: true })
      }
      const savedIds = new Set([...externalDirty.map(file => file.id), ...(workspacePath ? workspaceDirty.map(file => file.id) : [])])
      setFiles(previous => previous.map(file => savedIds.has(file.id) ? { ...file, dirty: false } : file))
      const savedCount = savedIds.size
      setStatus(`Saved ${savedCount} file${savedCount === 1 ? '' : 's'}`)
      if (!filesRef.current.some(file => file.dirty && !savedIds.has(file.id))) { try { await clearWorkspaceRecovery() } catch {} safeStorage.set('hye_recovery', null); recoverySnapshotRef.current = null; setRecoveryAvailable(false) }
    } catch (error) {
      addDebugEntry('error', `Save failed: ${error.message}`)
      setStatus(`Save failed: ${error.message}`)
    }
  }

  const closePermissionNotice = () => {
    safeStorage.set('hye_permission_notice_dismissed', true)
    setShowPermissionNotice(false)
  }

  const recoverWorkspace = async () => {
    let snapshot = recoverySnapshotRef.current
    if (!snapshot) {
      try { snapshot = await readWorkspaceRecovery() } catch {}
      if (!snapshot) snapshot = safeStorage.get('hye_recovery', null)
    }
    if (!snapshot?.files?.length) { setRecoveryAvailable(false); setStatus('No recovery snapshot is available'); return }
    const previousRoot = String(snapshot.workspacePath || '').replace(/\\/g, '/').replace(/\/+$/, '')
    const recoveredRoot = normalizeWorkspacePath(previousRoot)
    const recoveredFiles = snapshot.files.map(file => {
      if (!file.path || file.temporary || file.externalUri || String(file.path).startsWith('temporary://')) return file
      const normalizedFilePath = normalizeWorkspacePath(file.path)
      return normalizedFilePath === file.path ? file : { ...file, path: normalizedFilePath }
    })
    filesRef.current = recoveredFiles
    setFiles(recoveredFiles)
    setWorkspacePath(recoveredRoot)
    setProjectInput(recoveredRoot)
    setOpenFiles(snapshot.openFiles || [])
    setActiveId(snapshot.activeId || snapshot.openFiles?.[0] || null)
    setSelectedFolder(recoveredRoot)
    workspaceScanGenerationRef.current += 1
    workspaceTextLoadPromiseRef.current = null
    workspaceDirectoryIndexPromiseRef.current = null
    scannedWorkspaceDirectoriesRef.current = new Set(['', recoveredRoot])
    loadingWorkspaceDirectoriesRef.current = new Set()
    setExpandedFolders(new Set(['', recoveredRoot]))
    setActiveOverlay(null)
    setRecoveryAvailable(false)
    setStatus('Recovered local editing session. Save to write changes.')
  }

  const buildProblems = () => {
    const problems = []
    const markers = editorRef.current?.getMarkers?.() || []
    markers.forEach((marker, index) => {
      const uri = marker.resource?.path || ''
      const modelKey = decodeURIComponent(uri.split('/').pop() || '')
      const file = files.find(item => item.type === 'file' && (item.id === marker.fileId || String(item.id) === modelKey || item.path === modelKey))
      problems.push({ id: `editor-${index}-${marker.startLineNumber}-${file?.id || modelKey}`, severity: marker.severity === 8 ? 'error' : marker.severity === 4 ? 'warning' : 'info', message: marker.message, fileId: file?.id, fileName: file?.name || modelKey || 'Editor', filePath: file?.path || '', line: marker.startLineNumber || 1, column: marker.startColumn || 1, source: marker.source || 'Hyecode Editor', navigable: Boolean(file) })
    })
    files.filter(file => file.type === 'file').forEach(file => {
      const content = file.content || ''
      const ext = file.name.toLowerCase().split('.').pop()
      if (['html','htm'].includes(ext)) {
        const openTags = (content.match(/<(?!\/|!|\?|area\b|base\b|br\b|col\b|embed\b|hr\b|img\b|input\b|link\b|meta\b|param\b|source\b|track\b|wbr\b)[a-z][^>]*?(?<!\/)>/gi) || []).length
        const closeTags = (content.match(/<\/\s*[a-z][^>]*>/gi) || []).length
        if (openTags > closeTags + 1) problems.push({ id: `html-tags-${file.id}`, severity: 'warning', message: 'Some opening HTML tags may be missing closing tags.', fileId: file.id, fileName: file.name, filePath: file.path, line: 1, column: 1, source: 'HYE HTML check', navigable: true })
      }
      if (['css','scss','sass','less'].includes(ext)) {
        let depth = 0; let line = 1; let firstExtra = 0
        for (const ch of content) { if (ch === '{') depth++; if (ch === '}') { depth--; if (depth < 0 && !firstExtra) firstExtra = line } if (ch === '\n') line++ }
        if (depth !== 0) problems.push({ id: `css-braces-${file.id}`, severity: 'error', message: depth > 0 ? `${depth} opening brace(s) missing closing brace.` : 'Extra closing braces.', fileId: file.id, fileName: file.name, filePath: file.path, line: firstExtra || line, column: 1, source: 'HYE CSS check', navigable: true })
      }
    })
    debugEntries.filter(entry => ['error','exception','resource'].includes(entry.kind)).forEach(entry => {
      const source = String(entry.source || '')
      const normalizedSource = source.replace(/:\d+(?::\d+)?$/, '').replace(/[?#].*$/, '')
      const sourceName = normalizedSource.split(/[\/]/).pop() || ''
      const exactMatches = files.filter(file => file.type === 'file' && (file.path === normalizedSource || normalizedSource === `file:///hyecode/${encodeURIComponent(String(file.id))}`))
      const uniqueNameMatches = sourceName ? files.filter(file => file.type === 'file' && file.name === sourceName) : []
      const activeSourceFile = files.find(file => file.id === activeId && file.type === 'file')
      const sourceFile = exactMatches.length === 1 ? exactMatches[0] : exactMatches.length === 0 && uniqueNameMatches.length === 1 ? uniqueNameMatches[0] : !normalizedSource ? activeSourceFile : null
      problems.push({ id: `runtime-${entry.id}`, severity: entry.kind === 'resource' ? 'warning' : 'error', message: entry.message, fileId: sourceFile?.id, fileName: sourceFile?.name || sourceName || 'Preview / Runtime', filePath: sourceFile?.path || '', line: entry.line || 1, column: entry.column || 1, source: entry.kind === 'resource' ? 'Resource loading' : 'Runtime', navigable: Boolean(sourceFile) })
    })
    const seen = new Set()
    return problems.filter(problem => { const key = `${problem.fileId || problem.filePath || problem.fileName}:${problem.line}:${problem.column}:${problem.message}`; if (seen.has(key)) return false; seen.add(key); return true })
  }

  const allProblems = buildProblems()
  const visibleProblems = allProblems.filter(problem => problemFilter === 'all' || problem.severity === problemFilter)
  const navigateToProblem = problem => {
    const target = files.find(file => file.id === problem.fileId)
    if (!target) { setStatus(`Source file could not be resolved for this problem: ${problem.fileName || problem.source}`); return }
    openTab(target.id)
    setActiveOverlay(null)
    setCodingKeyboardVisible(false)
    window.setTimeout(() => {
      const model = editorRef.current?.getModel()
      const line = Math.max(1, Number(problem.line) || 1)
      const column = Math.max(1, Number(problem.column) || 1)
      if (model && editorRef.current) {
        const safeLine = Math.min(line, model.getLineCount())
        const safeColumn = Math.min(column, model.getLineMaxColumn(safeLine))
        editorRef.current.setPosition({ lineNumber: safeLine, column: safeColumn })
        editorRef.current.revealPositionInCenter({ lineNumber: safeLine, column: safeColumn })
        editorRef.current.focus()
      }
      setStatus(`${target.name} · line ${line}, column ${column}`)
    }, 180)
  }

  const projectSearchResults = (() => {
    const query = globalCaseSensitive ? globalSearch : globalSearch.toLowerCase()
    if (!query) return []
    const results = []
    files.filter(file => file.type === 'file').forEach(file => {
      const content = file.content || ''; const lines = content.split('\n')
      lines.forEach((line, index) => {
        const haystack = globalCaseSensitive ? line : line.toLowerCase()
        let start = 0; let at = haystack.indexOf(query, start)
        while (at !== -1 && results.length < 500) { results.push({ id: `${file.id}-${index}-${at}`, fileId: file.id, fileName: file.name, line: index + 1, column: at + 1, text: line.trim().slice(0, 240) }); start = at + Math.max(query.length, 1); at = haystack.indexOf(query, start) }
      })
    })
    return results
  })()

  const replaceAcrossProject = async () => {
    if (!globalSearch) return
    await ensureWorkspaceTextContentsLoaded()
    const currentFiles = filesRef.current
    let changed = 0
    const updated = currentFiles.map(file => {
      if (file.type !== 'file' || file.binary || file.unreadable) return file
      const source = file.content || ''
      const output = globalCaseSensitive
        ? source.split(globalSearch).join(globalReplace)
        : source.replace(new RegExp(escapeRegExp(globalSearch), 'gi'), () => globalReplace)
      if (output !== source) { changed++; return { ...file, content: output, contentLoaded: true, dirty: true } }
      return file
    })
    filesRef.current = updated
    setFiles(updated)
    setStatus(`Replaced matches in ${changed} file${changed === 1 ? '' : 's'}; save to write changes.`)
  }

  const formatActiveFile = () => {
    if (!activeFile) { setStatus('Open a file before formatting'); return }
    const editor = editorRef.current
    const before = activeFile.content || ''
    if (editor) editor.trigger('hye-format', 'editor.action.formatDocument', null)
    window.setTimeout(() => {
      const current = editor?.getValue?.() ?? before
      if (current === before) {
        const formatted = before.split('\n').map(line => line.replace(/[\t ]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '') + (before.length ? '\n' : '')
        setFiles(previous => previous.map(file => file.id === activeFile.id ? { ...file, content: formatted, dirty: formatted !== file.content || file.dirty } : file))
      }
      setStatus('Formatting applied.')
    }, 120)
  }

  const runAIFix = (mode) => {
    if (!activeFile) { setStatus('Open a file before using AI Fix'); setActiveOverlay(null); return }
    if (mode === 'local' && !localModelLoaded) {
      setBotTab('local'); setAiResult(null); setActiveOverlay('bot')
      setLocalModelNote('Load a compatible local model first, then return to Fixing Tools → AI Fix.')
      setStatus('Load the local model before using AI Fix')
      return
    }
    if (mode === 'cloud' && (!cloudConnected || !cloudKey.trim() || !cloudModel.trim())) {
      setAiSettingsTab('cloud'); setActiveOverlay('aiSettings')
      setStatus('Configure Cloud AI before using AI Fix')
      return
    }
    const language = languageForFile(activeFile.name)
    const fixPrompt = `Inspect and repair syntax errors and clear bugs in the active file ${activeFile.name} (language: ${language}). Preserve the file's intended behavior, existing features, and style. Make the smallest safe changes. Return the ENTIRE corrected file in exactly one fenced code block labelled ${language}. No diff, no partial snippets, no omitted sections, and no explanation inside the code block. Do not claim you executed or tested it.`
    setAskInput(fixPrompt)
    setAiResult(null)
    setPendingFix(null)
    setAiFixMessage('')
    setActiveOverlay('aiFixWorking')
    if (mode === 'local') askLocalModel(fixPrompt, true)
    else searchAI('ask', fixPrompt, true)
  }

  const acceptAIFix = () => {
    if (!pendingFix) return
    const latestFile = filesRef.current.find(file => file.id === pendingFix.fileId)
    if (!latestFile) { setAiFixMessage('The original file is no longer open. Reopen it and run AI Fix again.'); return }
    const corrected = pendingFix.proposed
    setFiles(previous => previous.map(file => file.id === pendingFix.fileId ? { ...file, content: corrected, dirty: true } : file))
    if (activeId === pendingFix.fileId && editorRef.current) editorRef.current.setValue(corrected)
    setStatus(`AI Fix accepted for ${pendingFix.fileName}. Review and save when ready.`)
    setPendingFix(null)
    setActiveOverlay(null)
  }

  const rejectAIFix = () => {
    setPendingFix(null)
    setAiFixMessage('')
    setActiveOverlay(null)
    setStatus('AI Fix rejected; your original file was kept unchanged.')
  }

  const applyOfflineFixes = (mode = 'offline') => {
    if (!activeFile) { setStatus('Open a file before running fixes'); return }
    const editor = editorRef.current
    const original = editor?.getValue?.() ?? activeFile.content ?? ''
    const label = mode === 'local' ? 'Quick Fix' : 'Offline Syntax Fix'

    // Quick Fix is intentionally cosmetic only; syntax repair is a separate tool.
    if (mode === 'local') {
      const cleaned = original.split('\n').map(line => line.replace(/[\t ]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n')
      if (cleaned !== original) {
        setFiles(previous => previous.map(file => file.id === activeFile.id ? { ...file, content: cleaned, dirty: true } : file))
        setStatus('Quick Fix applied: removed trailing spaces and repeated blank lines. Review before saving.')
      } else setStatus('Quick Fix: no extra trailing spaces or repeated blank lines found.')
      return
    }

    const language = languageForFile(activeFile.name)
    const delimiterResult = repairMissingDelimiters(original, language)
    if (!delimiterResult.ok) {
      setStatus(`${label}: ${delimiterResult.reason}`)
      return
    }
    if (delimiterResult.code !== original) {
      setFiles(previous => previous.map(file => file.id === activeFile.id ? { ...file, content: delimiterResult.code, dirty: true } : file))
      setStatus(`${label} added missing closing delimiter${delimiterResult.added.length === 1 ? '' : 's'}: ${delimiterResult.added.split('').join(' ')}. Check the insertion point before saving.`)
    } else {
      setStatus(`${label}: no safe missing closing brackets were found. Mismatched or ambiguous syntax is left unchanged.`)
    }
  }
  const runPaletteCommand = (command) => {
    setActiveOverlay(null)
    if (command.id === 'save') saveDirtyFiles()
    else if (command.id === 'search') { setGlobalSearch(''); setGlobalReplace(''); setActiveOverlay('search') }
    else if (command.id === 'problems') setActiveOverlay('problems')
    else if (command.id === 'console') setActiveOverlay('console')
    else if (command.id === 'explorer') setActiveOverlay('tree')
    else if (command.id === 'preview') runPreview()
    else if (command.id === 'format') formatActiveFile()
    else if (command.id === 'newfile') { setNewItemType('file'); setNewItemName(''); setActiveOverlay('newItem') }
    else if (command.id === 'ai') { setBotTab('home'); setActiveOverlay('bot') }
  }

  const saveSharedSelectionInto = async (folderPath, createProject = false) => {
    const content = pendingSharedTextRef.current
    if (typeof content !== 'string') { setStatus('No shared text is waiting to be saved'); setActiveOverlay(null); return }
    const targetFolder = normalizeWorkspacePath(String(folderPath || '').trim().replace(/\/$/, ''))
    if (!targetFolder) { setStatus('Choose a destination folder'); return }
    const suggestedName = pendingSharedNameRef.current || 'shared-selection.txt'
    const fileName = window.prompt('Name the new file:', suggestedName)?.trim()
    if (!fileName || fileName.includes('/') || fileName.includes('\\')) return
    try {
      if (createProject) await Filesystem.mkdir({ ...workspacePathOptions(targetFolder), recursive: true })
      const destination = `${targetFolder}/${fileName}`
      await Filesystem.writeFile({ ...workspacePathOptions(destination), data: content, encoding: Encoding.UTF8, recursive: true })
      if (!createProject && workspacePath && (targetFolder === workspacePath || targetFolder.startsWith(`${workspacePath.replace(/\/$/, '')}/`))) {
        const item = { id: uid(), name: fileName, path: destination, type: 'file', content, dirty: false, binary: false, unreadable: false, mediaKind: mediaKindForFile(fileName), mimeType: mimeForFile(fileName) }
        const updatedFiles = [...filesRef.current.filter(file => file.path !== destination), item]
        filesRef.current = updatedFiles
        setFiles(updatedFiles)
        setOpenFiles(previous => previous.includes(item.id) ? previous : [...previous, item.id])
        setActiveId(item.id)
        await clearRecoveryIfClean(updatedFiles)
      } else {
        await loadWorkspace(targetFolder)
        window.setTimeout(() => {
          const newFile = filesRef.current.find(file => file.path === destination)
          if (newFile) { setActiveId(newFile.id); setOpenFiles(previous => previous.includes(newFile.id) ? previous : [...previous, newFile.id]) }
        }, 220)
      }
      pendingSharedTextRef.current = ''
      setActiveOverlay(null)
      setStatus(`Shared selection saved to ${destination} · ${content.length.toLocaleString()} characters`)
    } catch (error) { setStatus(`Could not save shared selection: ${error.message || 'write failed'}`) }
  }
  const promptShareDestination = async (createProject = false) => {
    const folder = window.prompt(createProject ? 'Enter the new project folder path:' : 'Enter the destination folder path:', createProject ? '/storage/emulated/0/HyecodeProjects/NewProject' : workspacePath || '/storage/emulated/0/Download')
    if (folder?.trim()) await saveSharedSelectionInto(folder.trim(), createProject)
  }
  const saveSharedSelectionToFile = async (file, mode = 'append') => {
    const content = pendingSharedTextRef.current
    if (!file || file.binary || file.unreadable || typeof content !== 'string') return
    if (mode === 'replace' && !window.confirm(`Replace all contents of ${file.name} with the selected text?`)) return
    const separator = mode === 'append' && file.content && !file.content.endsWith('\n') && !content.startsWith('\n') ? '\n' : ''
    const nextContent = mode === 'replace' ? content : `${file.content || ''}${separator}${content}`
    try {
      await Filesystem.writeFile({ ...workspacePathOptions(file.path), data: nextContent, encoding: Encoding.UTF8, recursive: true })
      const updated = { ...file, content: nextContent, dirty: false }
      const updatedFiles = filesRef.current.map(item => item.id === file.id ? updated : item)
      filesRef.current = updatedFiles
      setFiles(updatedFiles)
      await clearRecoveryIfClean(updatedFiles)
      setOpenFiles(previous => previous.includes(file.id) ? previous : [...previous, file.id])
      setActiveId(file.id)
      pendingSharedTextRef.current = ''
      setActiveOverlay(null)
      setStatus(`Selected text ${mode === 'replace' ? 'replaced' : 'appended'} in ${file.path} · ${content.length.toLocaleString()} characters`)
    } catch (error) { setStatus(`Could not write to ${file.name}: ${error.message || 'write failed'}`) }
  }
  const getParentPath = (path) => path?.replace(/\\/g, '/').replace(/\/$/, '').split('/').slice(0, -1).join('/') || workspacePath
  const createItem = async () => {
    const name = newItemName.trim().replace(/^\/+/, '')
    if (!name || !workspacePath) { setStatus('Open a project and enter a name first'); return }
    const parent = selectedFolder || workspacePath
    const path = `${parent.replace(/\/$/, '')}/${name}`
    if (filesRef.current.some(file => file.path === path)) { setStatus(`${name} already exists in this folder`); return }
    const isFolder = newItemType === 'folder'
    try {
      if (isFolder) await Filesystem.mkdir({ ...workspacePathOptions(path), recursive: true })
      else await Filesystem.writeFile({ ...workspacePathOptions(path), data: '', encoding: Encoding.UTF8, recursive: true })
      const item = { id: isFolder ? `dir-${uid()}` : uid(), name: name.split('/').pop(), path, type: isFolder ? 'directory' : 'file', content: '', dirty: false }
      setFiles(previous => [...previous, item])
      setExpandedFolders(previous => new Set([...previous, parent, path]))
      setSelectedFolder(isFolder ? path : parent)
      if (!isFolder) { setActiveId(item.id); setOpenFiles(previous => previous.includes(item.id) ? previous : [...previous, item.id]) }
      setNewItemName(''); setActiveOverlay('tree'); setStatus(`${isFolder ? 'Created folder' : 'Created file'} ${item.name}`)
    } catch (error) { addDebugEntry('error', `Create failed: ${error.message}`); setStatus(`Create failed: ${error.message}`) }
  }
  const importFiles = async () => {
    if (!workspacePath) { setStatus('Open a project before importing files'); setActiveOverlay('project'); return }
    const input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.accept = '*/*'
    input.onchange = async () => {
      const picked = Array.from(input.files || [])
      if (!picked.length) return
      const target = selectedFolder || workspacePath
      const additions = []
      for (const pickedFile of picked) {
        try {
          const kind = mediaKindForFile(pickedFile.name)
          const path = `${target.replace(/\/$/, '')}/${pickedFile.name}`
          if (['image','audio','video','pdf','archive'].includes(kind)) {
            const bytes = new Uint8Array(await pickedFile.arrayBuffer())
            let binary = ''
            const chunkSize = 0x8000
            for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)))
            const base64 = btoa(binary)
            await Filesystem.writeFile({ ...workspacePathOptions(path), data: base64, recursive: true })
            additions.push({ id: uid(), name: pickedFile.name, path, type: 'file', content: '', dirty: false, binary: true, mediaKind: kind, mimeType: pickedFile.type || mimeForFile(pickedFile.name), mediaDataUrl: `data:${pickedFile.type || mimeForFile(pickedFile.name)};base64,${base64}` })
          } else {
            const content = await pickedFile.text()
            await Filesystem.writeFile({ ...workspacePathOptions(path), data: content, encoding: Encoding.UTF8, recursive: true })
            additions.push({ id: uid(), name: pickedFile.name, path, type: 'file', content, dirty: false, binary: false, mediaKind: kind, mimeType: pickedFile.type || mimeForFile(pickedFile.name) })
          }
        } catch (error) { addDebugEntry('error', `Could not import ${pickedFile.name}: ${error.message}`) }
      }
      if (additions.length) { setFiles(previous => [...previous.filter(f => !additions.some(a => a.path === f.path)), ...additions]); setStatus(`Imported ${additions.length} files`) }
      else setStatus('No files imported')
    }
    input.click()
  }

  const deleteItem = async (item) => {
    if (!item) return
    if (!window.confirm(`Delete ${item.type === 'directory' ? 'folder and contents' : 'file'} “${item.name}”?`)) return
    try {
      if (item.type === 'directory') await Filesystem.rmdir({ ...workspacePathOptions(item.path), recursive: true })
      else await Filesystem.deleteFile(workspacePathOptions(item.path))
      const prefix = `${item.path.replace(/\\/g, '/').replace(/\/$/, '')}/`
      const removed = files.filter(file => file.id === item.id || file.path.startsWith(prefix))
      setFiles(previous => previous.filter(file => !removed.some(r => r.id === file.id)))
      setOpenFiles(previous => previous.filter(id => !removed.some(r => r.id === id)))
      if (removed.some(file => file.id === activeId)) setActiveId(null)
      if (selectedFolder === item.path || selectedFolder.startsWith(prefix)) setSelectedFolder(workspacePath)
      setStatus(`Deleted ${item.name}`)
    } catch (error) { addDebugEntry('error', `Delete failed: ${error.message}`); setStatus(`Delete failed: ${error.message}`) }
  }
  const renameItem = async (item) => {
    if (!item) return
    const nextName = window.prompt(`Rename ${item.name}`, item.name)?.trim()
    if (!nextName || nextName === item.name || nextName.includes('/')) return
    const nextPath = `${item.path.slice(0, item.path.lastIndexOf('/') + 1)}${nextName}`
    if (filesRef.current.some(file => file.id !== item.id && file.path === nextPath)) { setStatus(`${nextName} already exists in this folder`); return }
    try {
      await Filesystem.rename(workspaceRenameOptions(item.path, nextPath))
      const oldPrefix = `${item.path.replace(/\\/g, '/').replace(/\/$/, '')}/`; const nextPrefix = `${nextPath.replace(/\\/g, '/').replace(/\/$/, '')}/`
      setFiles(previous => previous.map(file => file.id === item.id ? { ...file, name: nextName, path: nextPath } : file.path.startsWith(oldPrefix) ? { ...file, path: file.path.replace(item.path, nextPath) } : file))
      if (selectedFolder === item.path || selectedFolder.startsWith(oldPrefix)) setSelectedFolder(selectedFolder.replace(item.path, nextPath))
      setStatus(`Renamed to ${nextName}`)
    } catch (error) { addDebugEntry('error', `Rename failed: ${error.message}`); setStatus(`Rename failed: ${error.message}`) }
  }
  
  // FIXED: renderFileTree uses strict path matching
  const renderFileTree = () => {
    if (!files.length && !workspacePath) return <div style={{ padding: 16, color: '#8b949e', fontSize: 12, lineHeight: 1.6 }}>No files or folders were discovered. Open a project folder to see its contents.</div>
    if (!workspacePath) return <div style={{padding:'6px 0'}}><div className="tree-group-label">TEMPORARY WORKSPACE</div>{files.filter(file => file.temporary).map(file => <div key={file.id} className={`tree-item ${activeId === file.id ? 'active' : ''}`} onClick={() => openWorkspaceFile(file)} style={{display:'flex',alignItems:'center',gap:8,padding:'9px 12px',cursor:'pointer'}}><ExternalLink size={12} color="#79b8ff"/><FileTypeIcon name={file.name} mimeType={file.mimeType}/><span style={{fontSize:12,flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis'}}>{file.name}</span><button type="button" className="tree-more-button" aria-label={`Actions for ${file.name}`} title="File actions" onClick={event => { event.stopPropagation(); setTreeActionItem({ ...file, temporary: true }); setActiveOverlay('treeActions') }}><MoreVertical size={16}/></button><span style={{marginLeft:3,fontSize:9,color:'#8b949e'}}>TEMP</span></div>)}</div>
    
    const normalized = (path) => (path || '').replace(/\\/g, '/').replace(/\/$/, '')
    const root = normalized(workspacePath)
    const query = treeSearch.trim().toLowerCase()
    
    const getParent = (item) => {
      const path = normalized(item.path)
      const index = path.lastIndexOf('/')
      return index < 0 ? '' : path.slice(0, index)
    }

    // Keep matching entries and their parent folders visible during search.
    let items = files
    if (query) {
      const matches = files.filter(item => item.name.toLowerCase().includes(query) || normalized(item.path).toLowerCase().includes(query))
      const visiblePaths = new Set(matches.map(item => normalized(item.path)))
      matches.forEach(item => {
        let parent = getParent(item)
        while (parent && parent !== root && parent.startsWith(`${root}/`)) {
          visiblePaths.add(parent)
          parent = parent.slice(0, parent.lastIndexOf('/'))
        }
      })
      items = files.filter(item => visiblePaths.has(normalized(item.path)))
    }

    // Only render direct children of the workspace root here; descendants are rendered recursively.
    const roots = items.filter(item => getParent(item) === root)
    
    // Sort roots: folders first, then alphabetically
    roots.sort((a,b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1))

    const flatList = []
    
    const appendItem = (item, depth, ancestorLast = []) => {
      flatList.push({ item, depth, ancestorLast })
      if (item.type === 'directory' && (query || expandedFolders.has(normalized(item.path)))) {
        const children = items.filter(child => getParent(child) === normalized(item.path))
        children.sort((a,b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1))
        children.forEach((child, index) => appendItem(child, depth + 1, [...ancestorLast, index === children.length - 1]))
      }
    }
    
    roots.forEach((item, index) => appendItem(item, 0, [index === roots.length - 1]))
    if (!flatList.length && !files.some(file => file.temporary)) return <><div className="workspace-root-row"><FolderOpen size={13}/><span title={root}>{root.split("/").filter(Boolean).pop() || "Internal storage"}</span><small>ROOT</small></div><div style={{ padding: 16, color: '#8b949e', fontSize: 11 }}>{query ? 'No matching files or folders.' : 'This folder is empty.'}</div></>

    return (<>{files.some(file => file.temporary) && <div className="tree-temporary-group"><div className="tree-group-label">TEMPORARY & EXTERNAL FILES</div>{files.filter(file => file.temporary).map(file => <div key={file.id} className={`tree-item ${activeId === file.id ? 'active' : ''}`} onClick={() => openWorkspaceFile(file)} style={{display:'flex',alignItems:'center',gap:8,padding:'7px 12px',cursor:'pointer'}}><ExternalLink size={12} color="#79b8ff"/><FileTypeIcon name={file.name} mimeType={file.mimeType}/><span style={{fontSize:12,overflow:'hidden',textOverflow:'ellipsis',flex:1,minWidth:0}}>{file.name}</span><button type="button" className="tree-more-button" aria-label={`Actions for ${file.name}`} title="File actions" onClick={event => { event.stopPropagation(); setTreeActionItem({ ...file, temporary: true }); setActiveOverlay('treeActions') }}><MoreVertical size={16}/></button></div>)}</div>}<div className="workspace-root-row"><FolderOpen size={13}/><span title={root}>{root.split("/").filter(Boolean).pop() || "Internal storage"}</span><small>ROOT</small></div>{flatList.map(({ item, depth, ancestorLast }) => (
      <div key={item.id} data-tree-item-id={item.id} data-tree-directory={item.type === 'directory' ? 'true' : 'false'} data-tree-path={item.path} draggable={!item.temporary} onDragStart={event => { event.dataTransfer.setData('text/hyecode-file-id', item.id); event.dataTransfer.effectAllowed = 'move' }} onDragOver={event => { if (item.type === 'directory') { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropTargetId(item.id) } }} onDragLeave={() => setDropTargetId(null)} onDrop={event => { event.preventDefault(); event.stopPropagation(); setDropTargetId(null); const sourceId = event.dataTransfer.getData('text/hyecode-file-id'); const source = files.find(file => file.id === sourceId); if (source && item.type === 'directory') moveItem(source, item.path) }} onTouchStart={event => { if (event.target.closest('button') || item.temporary) return; const touch = event.touches[0]; if (!touch) return; touchDragStartRef.current = { x: touch.clientX, y: touch.clientY }; clearTimeout(touchDragTimerRef.current); touchDragTimerRef.current = window.setTimeout(() => { touchDragRef.current = item; setDropTargetId(item.id); setStatus(`Moving ${item.name} · drop it onto a folder`); }, 480) }} onTouchMove={event => { const touch = event.touches[0]; if (!touch) return; if (!touchDragRef.current) { const start = touchDragStartRef.current; if (start && (Math.abs(touch.clientX - start.x) > 12 || Math.abs(touch.clientY - start.y) > 12)) { clearTimeout(touchDragTimerRef.current); touchDragStartRef.current = null } return } event.preventDefault(); const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('[data-tree-directory="true"]'); setDropTargetId(target?.dataset.treeItemId || null) }} onTouchEnd={event => { clearTimeout(touchDragTimerRef.current); touchDragStartRef.current = null; if (!touchDragRef.current) return; const touch = event.changedTouches[0]; const target = touch ? document.elementFromPoint(touch.clientX, touch.clientY)?.closest('[data-tree-directory="true"]') : null; const source = touchDragRef.current; touchDragRef.current = null; setDropTargetId(null); suppressTreeClickRef.current = true; window.setTimeout(() => { suppressTreeClickRef.current = false }, 350); if (target?.dataset.treePath && source.id !== target.dataset.treeItemId) moveItem(source, target.dataset.treePath); else setStatus('Move cancelled · drop onto a destination folder') }} onTouchCancel={() => { clearTimeout(touchDragTimerRef.current); touchDragStartRef.current = null; touchDragRef.current = null; setDropTargetId(null) }} className={`tree-item tree-node ${activeId === item.id ? 'active' : ''} ${dropTargetId === item.id ? 'drop-target' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: 4, paddingLeft: 5, minHeight: 29 }}>
        <span className="tree-guides">{Array.from({length: depth + 1}, (_, index) => <i key={index} className={ancestorLast[index] ? 'guide-last' : ''} />)}</span>
        {item.type === 'directory' ? (
          <button type="button" aria-label={expandedFolders.has(normalized(item.path)) ? `Collapse ${item.name}` : `Expand ${item.name}`} title="Expand/collapse" className="tree-toggle" style={{ padding: 2, border: 0, background: 'transparent', color: '#ccc' }} onClick={() => { setSelectedFolder(item.path); const key = normalized(item.path); const expanding = !expandedFolders.has(key); setExpandedFolders(prev => { const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next; }); if (expanding) void ensureWorkspaceFolderLoaded(item.path) }}>
            {expandedFolders.has(normalized(item.path)) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        ) : <span style={{ width: 17, flexShrink: 0 }} />}
        
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', cursor: 'pointer' }} onClick={() => { 
          if (suppressTreeClickRef.current) return
          if (item.type === 'directory') { 
            setSelectedFolder(item.path); 
            setExpandedFolders(prev => new Set([...prev, normalized(item.path)]));
            void ensureWorkspaceFolderLoaded(item.path); 
          } else { 
            if (item.unreadable) { setStatus(`Cannot read ${item.name}. Check storage permissions.`); return }
            openWorkspaceFile(item); 
          } 
        }}>
          {item.type === 'directory' ? (expandedFolders.has(normalized(item.path)) ? <FolderOpen size={14} color="#d6a64b" /> : <FolderClosed size={14} color="#d6a64b" />) : <FileTypeIcon name={item.name} mimeType={item.mimeType} size={14} />}
          <span style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden', fontSize: 10.5, lineHeight: 1.25 }}>{item.name}{item.dirty ? ' •' : ''}</span>
        </div>
        <div className="tree-actions" style={{ display: 'flex', flexShrink: 0 }}>
          <button type="button" className="tree-more-button" aria-label={`Actions for ${item.name}`} title="File and folder actions" onClick={event => { event.stopPropagation(); setTreeActionItem(item); setActiveOverlay('treeActions') }}><MoreVertical size={16} /></button>
        </div>
      </div>
    ))}</>)
    }

  const selectLocalItem = (type, item) => {
    if (!item) return
    const name = item.name || item.title || 'Local reference'
    const rawCode = item.code || item.snippet || ''
    // Some help topics contain a map of named examples, not one string. Normalize it
    // before rendering so React never receives a plain object as a child.
    const code = typeof rawCode === 'string' ? rawCode : rawCode && typeof rawCode === 'object'
      ? Object.entries(rawCode).map(([topic, snippet]) => `// ${topic}\n${String(snippet ?? '')}`).join('\n\n')
      : String(rawCode ?? '')
    const desc = item.desc || item.description || item.explanation || ''
    setAiResult({ name, code, desc, result: desc, source: 'local', type })
  }
  const localSource = botTab === 'ask' ? terms : botTab === 'help' ? syntaxHelp : botTab === 'templates' ? templates : offlineCatalog
  const localItems = localSource.filter(item => {
    if (botTab === 'catalog' && offlineLanguageFilter !== 'all' && item.language !== offlineLanguageFilter) return false
    const rawCode = item.code || ''
    const searchableCode = typeof rawCode === 'string' ? rawCode : rawCode && typeof rawCode === 'object' ? Object.entries(rawCode).map(([topic, snippet]) => `${topic} ${String(snippet ?? '')}`).join(' ') : String(rawCode ?? '')
    return `${item.name || ''} ${item.desc || ''} ${item.language || ''} ${item.category || ''} ${searchableCode}`.toLowerCase().includes(localSearch.toLowerCase())
  })

  const activeFile = files.find(file => file.id === activeId)
  const treeFiles = files.filter(file => file.type === 'file')

  if (!workspacePath && !files.some(file => file.temporary)) {
    return (
      <div className="app-container">
        <div className="empty-state">
          <h2>Hyecode</h2>
          <p>Local editor ready. Open a project when you're ready.</p>
          <button className="btn-main" onClick={() => setActiveOverlay('project')}>Open Project</button>
          <button className="pill" style={{ marginTop: 10 }} onClick={() => setActiveOverlay('console')}><Terminal size={14} /> Debug Console</button><button className="pill" style={{ marginTop: 10 }} onClick={() => { setGlobalSearch(''); setActiveOverlay('search') }}><FileSearch size={14} /> Search Project</button>
          <div className="history-list">
            <div style={{ padding: '8px 12px', fontSize: 11, color: '#666', borderBottom: '1px solid #222' }}>RECENT HISTORY</div>
            {projectHistory.length ? projectHistory.map((path, index) => <div key={`${path}-${index}`} className="history-item" onClick={() => loadWorkspace(path)}><FolderOpen size={13} style={{ verticalAlign: 'middle', marginRight: 7 }} />{path}</div>) : <div style={{ padding: 12, color: '#666', fontSize: 12 }}>No recent projects</div>}
          </div>
          <div style={{ fontSize: 11, color: '#555', marginTop: 16 }}>{status}</div>
        </div>

      {activeOverlay === 'project' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header"><h3>Open Project</h3><X size={18} onClick={() => setActiveOverlay(null)} /></div><div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}><input value={projectInput} onChange={event => setProjectInput(event.target.value)} placeholder="Project folder path" /><button className="btn-main" onClick={() => loadWorkspace(projectInput)}>Open Path</button><div className="project-open-actions"><button className="pill" onClick={pickProjectFolder}><FolderOpen size={14}/> Open Folder</button><button className="pill" onClick={() => setActiveOverlay('github')}><GitHubMark size={14}/> Git / GitHub</button></div>{projectHistory.map(path => <button className="pill" key={path} onClick={() => { setProjectInput(path); loadWorkspace(path) }}><Clock size={13} /> {path}</button>)}</div></div></div>}
        {activeOverlay === 'console' && <DebugConsolePanel entries={filteredEntries} allEntries={debugEntries} counts={counts} filter={consoleFilter} setFilter={setConsoleFilter} search={consoleSearch} setSearch={setConsoleSearch} input={consoleInput} setInput={setConsoleInput} onSubmit={sendConsoleCommand} onClear={clearConsole} busy={consoleBusy} preserve={preserveConsole} setPreserve={setPreserveConsole} tab={debugTab} setTab={setDebugTab} expanded={expandedEntryIds} setExpanded={setExpandedEntryIds} onClose={() => setActiveOverlay(null)} running={previewRunning} setStatus={setStatus} />}
        {showPermissionNotice && <div className="overlay center-modal" style={{ zIndex: 5000, background: 'rgba(0,0,0,.82)' }}><div className="modal-content" style={{ width: 'min(92vw, 460px)', border: '1px solid #3a3d43' }}><div className="modal-header"><h3>Allow storage access</h3><span style={{ color: '#8b949e', fontSize: 10 }}>FIRST-TIME SETUP</span></div><div style={{ padding: 18, color: '#c4c8ce', fontSize: 12, lineHeight: 1.7 }}><div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14, color: '#8cc8ff' }}><FolderOpen size={34}/></div><p style={{ marginTop: 0 }}>Hyecode needs Android file-management access to open, create, edit, rename and save project files in shared storage.</p><p style={{ color: '#8b949e' }}>On Android 11 and newer, allow <strong>All files access</strong> in the system prompt. If you skipped it, open Settings → Apps → Hyecode → Special app access → All files access and enable it. Android may label storage permissions differently on older versions.</p><p style={{ color: '#e3b341', fontSize: 11 }}>Android controls this permission. Project operations may fail until access is enabled.</p><button className="btn-main" style={{ width: '100%', justifyContent: 'center', marginTop: 8 }} onClick={closePermissionNotice}>Continue</button></div></div></div>}
        {!showPermissionNotice && recoveryAvailable && <div className="overlay center-modal" style={{ zIndex: 4900 }}><div className="modal-content" style={{ width: 'min(92vw, 460px)' }}><div className="modal-header"><h3>Recover unsaved work?</h3><X size={18} onClick={() => { setRecoveryAvailable(false); recoverySnapshotRef.current = null; safeStorage.set('hye_recovery', null); clearWorkspaceRecovery().catch(() => {}) }}/></div><div style={{ padding: 16, color: '#aaa', fontSize: 12, lineHeight: 1.6 }}>A local recovery snapshot with unsaved edits was found on this device. Restore it into the editor, review the files, and save them when ready.</div><div style={{ padding: 16, display: 'flex', gap: 8 }}><button className="btn-main" onClick={recoverWorkspace}>Recover session</button><button className="pill" onClick={() => { setRecoveryAvailable(false); recoverySnapshotRef.current = null; safeStorage.set('hye_recovery', null); clearWorkspaceRecovery().catch(() => {}) }}>Discard snapshot</button></div></div></div>}
        {showBrandSplash && <BrandSplash />}
      </div>
    )
  }

  return (
    <div className="app-container hye-editor-shell" onCopyCapture={handleEditorCopyEvent} onCutCapture={handleEditorCutEvent} onPasteCapture={handleEditorPasteEvent}>
      <style>{`
        .hye-editor-shell{height:100dvh;min-height:0;display:flex;flex-direction:column;position:relative;overflow:hidden;box-sizing:border-box}
        .hye-editor-shell>.header{flex:0 0 auto}
        .hye-editor-shell>.header.hidden{display:none!important}
        .hye-editor-shell>.action-bar{position:relative;top:auto;z-index:20;flex:0 0 auto;display:flex;align-items:center;gap:6px;min-height:42px;overflow-x:auto;overflow-y:hidden;white-space:nowrap;box-sizing:border-box}
        .hye-editor-shell>.recent-bar{flex:0 0 auto;min-height:36px;box-sizing:border-box}
        .hye-editor-shell>.editor-wrapper{flex:1 1 auto;min-height:0;min-width:0;position:relative;overflow:hidden}
        .hye-editor-shell .floating-nav{position:fixed;left:50%;bottom:max(8px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:1000}
        .hye-editor-shell .side-drawer-content{max-height:100dvh;min-height:0}
        .hye-editor-shell .tree-item button{opacity:.9;cursor:pointer;touch-action:manipulation}
        .hye-editor-shell .tree-item button:active{opacity:1}
        .hye-editor-shell .tree-actions{align-items:center;opacity:.92}
        .hye-editor-shell .tree-action{width:30px;height:30px;min-width:30px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid #303640;border-radius:7px;background:#11151b;color:#aab3c0;transition:background .15s,border-color .15s,color .15s;}
        .hye-editor-shell .tree-action-create:hover{background:#14251c;border-color:#286542;color:#7ee787}
        .hye-editor-shell .tree-action-rename:hover{background:#172337;border-color:#315c8b;color:#8cc8ff}
        .hye-editor-shell .tree-action-delete{color:#ff8d86;border-color:#503034;background:#1b1012}
        .hye-editor-shell .tree-action-delete:hover{background:#351619;border-color:#9b3d45;color:#ffb1ab}
        .hye-editor-shell .tree-toggle{width:24px;height:28px;display:inline-flex;align-items:center;justify-content:center;border-radius:5px}
        .hye-editor-shell .tree-toggle:hover{background:#20252d}
        .hye-editor-shell .tree-item.active{background:rgba(56,139,253,.11)}
        @media (hover:none){.hye-editor-shell .tree-actions{opacity:1}.hye-editor-shell .tree-action{width:32px;height:32px;min-width:32px}}
      `}</style>
      
      <div className={`header ${activeFile || isTyping ? 'hidden' : ''}`}>
        <div className="header-left">Hyecode</div>
        <div className="header-center"><button className="active">Editor</button><button onClick={() => setStatus('Hyecode custom editor is active.')}>Custom</button></div>
        <button className="header-right" onClick={() => setActiveOverlay('project')}>Local workspace</button>
      </div>

      <div className="action-bar">
        <div className={`pill ${showMinimap ? 'active' : ''}`} onClick={() => setShowMinimap(!showMinimap)}><Menu size={14} /> Minimap</div>
        <button className={`pill ${showCodingKeyboard ? 'active' : ''}`} onClick={toggleCodingKeyboard} title="Toggle Hyecode coding keyboard"><Keyboard size={14} /> Keyboard</button>
        <button className="pill" onClick={() => { refreshClipboard(); setActiveOverlay('clipboard') }} title="Hyecode Clipboard"><ClipboardList size={14} /> Clipboard</button>
        {activeFile?.temporary && <span className="pill" title={activeFile.origin || 'Temporary file'}><ExternalLink size={13}/> Temporary workspace</span>}
        {activeFile?.temporary && <button className="pill" onClick={() => openTemporaryMove(activeFile)} title="Move or rename this temporary file"><Move size={14} /> Move / Rename</button>}
        {activeFile?.name.toLowerCase().endsWith('.svg') && <button className={`pill ${svgPreview ? 'active' : ''}`} onClick={() => setSvgPreview(value => !value)}><Eye size={14} /> {svgPreview ? 'SVG Source' : 'SVG Preview'}</button>}
        <div className={`pill ${wordWrap ? 'active' : ''}`} role="button" tabIndex={0} aria-pressed={wordWrap} onClick={() => setWordWrap(value => !value)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setWordWrap(value => !value) } }} title="Toggle wrapping of long code lines">Word Wrap: {wordWrap ? 'On' : 'Off'}</div>
        <button className={`pill ${selectionMode ? 'active' : ''}`} onClick={() => setSelectionMode(value => !value)} title="Enable controlled code selection and contextual actions"><span style={{fontWeight:800}}>↖</span> Select</button>
        <div className="pill" onClick={saveDirtyFiles} title="Save files · Ctrl/Cmd+S"><Save size={14} /> Save</div>
        <div className="pill" onClick={() => editorRef.current?.trigger('hye', 'editor.action.marker.next', null)} title="Next problem"><ArrowDown size={14} /></div>
        <div className="pill" onClick={() => editorRef.current?.trigger('hye', 'editor.action.marker.prev', null)} title="Previous problem"><ArrowUp size={14} /></div>
        <div className="pill" onClick={() => { setGlobalSearch(''); setGlobalReplace(''); setActiveOverlay('search') }} title="Search"><FileSearch size={14} /> Search</div>
        <div className="pill" onClick={() => setActiveOverlay('problems')} title="Problems"><ProblemsNavIcon size={14} /> Problems {allProblems.length ? `(${allProblems.length})` : ''}</div>
        {activeFile?.name.toLowerCase().endsWith('.html') && <div className="pill btn" onClick={runPreview}><Play size={14} /> Run</div>}
        <div className="pill" onClick={() => setActiveOverlay('console')} title="Console"><Terminal size={14} /> Console{counts.errors ? ` · ${counts.errors}` : ''}</div>
        <div className="pill" onClick={formatActiveFile} title="Format"><Wand2 size={14} /> Format</div>
        <div className="pill" onClick={() => { setPaletteQuery(''); setActiveOverlay('palette') }} title="Commands"><Command size={14} /> Commands</div>
        <button className="pill ai-action-pill" onClick={() => { setBotTab('local'); setAiResult(null); setActiveOverlay('bot') }} title="Start a local AI chat"><Bot size={14} /> Local AI Chat</button>
        <button className="pill ai-action-pill" onClick={() => { setBotTab('cloud'); setAiResult(null); setActiveOverlay('bot') }} title="Start a cloud AI chat"><Cloud size={14} /> Cloud AI Chat</button>
        <button className="pill" onClick={() => setActiveOverlay('github')} title="Connect GitHub"><GitHubMark size={14} /> GitHub {githubConnected ? `· ${githubUser?.login || 'Connected'}` : 'Connect'}</button>
        {previewErrors.length > 0 && <div className="pill danger" onClick={() => setActiveOverlay('error')}><AlertCircle size={14} /> {previewErrors.length} Errors</div>}
      </div>

      <div className="recent-bar"><div className="recent-scroll">{openFiles.map(id => { const file = files.find(item => item.id === id); if (!file) return null; return <div key={id} className={`recent-pill ${activeId === id ? 'active' : ''}`} onClick={() => openTab(id)} title={file.path || file.name}><FileTypeIcon name={file.name} size={12}/><span className="recent-pill-name">{file.temporary ? '↗ ' : ''}{file.name}{file.dirty ? ' •' : ''}</span><X size={12} onClick={event => closeTab(id, event)} /></div> })}</div><div className="dots-menu" onClick={() => setActiveOverlay('tabs')}><MoreVertical size={16} /></div></div>

      <div className={`editor-wrapper ${showCodingKeyboard ? 'keyboard-open' : ''}`}>
        {activeFile ? (['image','audio','video','pdf','archive'].includes(activeFile.mediaKind || mediaKindForFile(activeFile.name)) ? (
          <div className="media-workspace">
            <div className="media-workspace-head"><span><FileTypeIcon name={activeFile.name} size={16}/> {activeFile.name}</span><small>{activeFile.temporary ? 'TEMPORARY WORKSPACE' : 'PROJECT FILE'} · {activeFile.mimeType || mimeForFile(activeFile.name)}</small></div>
            {activeFile.mediaKind === 'archive' ? <div className="media-unavailable"><p>Supported archives: ZIP, 7Z, RAR, TAR, GZ and TAR.GZ. The original archive will be kept.</p><button className="btn-main" onClick={() => openZipExtraction(activeFile)}><FileArchive size={14}/> Extract archive</button></div> : null}
            {!activeFile.mediaDataUrl && activeFile.mediaKind !== 'archive' && <div className="media-unavailable">Media preview is not loaded. Reopen this file from the explorer to load it.</div>}
            {activeFile.mediaDataUrl && (activeFile.mediaKind === 'image' || mediaKindForFile(activeFile.name) === 'image') && <div className="media-image-stage"><img src={activeFile.mediaDataUrl} alt={activeFile.name}/></div>}
            {activeFile.mediaDataUrl && (activeFile.mediaKind === 'audio' || mediaKindForFile(activeFile.name) === 'audio') && <div className="media-player-card"><Music2 size={42}/><strong>{activeFile.name}</strong><audio controls preload="metadata" src={activeFile.mediaDataUrl}/></div>}
            {activeFile.mediaDataUrl && (activeFile.mediaKind === 'video' || mediaKindForFile(activeFile.name) === 'video') && <div className="media-video-stage"><video controls playsInline src={activeFile.mediaDataUrl}/></div>}
            {activeFile.mediaDataUrl && (activeFile.mediaKind === 'pdf' || mediaKindForFile(activeFile.name) === 'pdf') && <iframe className="media-pdf-stage" title={activeFile.name} src={activeFile.mediaDataUrl}/>}
          </div>
        ) : activeFile.name.toLowerCase().endsWith('.svg') && svgPreview ? (
          <div className="svg-preview-workspace"><div className="media-workspace-head"><span><FileImage size={16}/> {activeFile.name}</span><small>SVG LIVE PREVIEW</small></div><div className="svg-preview-stage"><img alt={activeFile.name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeFile.content || '')}`}/></div></div>
        ) : <HyecodeEditor key={activeFile.id} path={getEditorPath(activeFile, workspacePath)} file={activeFile} files={files} language={languageForFile(activeFile.name)} value={activeFile.content} onChange={handleEditorChange} onMount={handleEditorMount} onUnmount={handleEditorUnmount} onOpenFile={handleEditorOpenFile} showMinimap={showMinimap} wordWrap={wordWrap} customKeyboardEnabled={showCodingKeyboard} selectionMode={selectionMode} onSelectionAction={handleSelectionAction} />
        ) : <div className="empty-state"><p>Select a file to start coding</p><button className="pill" onClick={() => setActiveOverlay('tree')}><FolderTree size={14}/> Open Explorer</button></div>}
      </div>
      {showCodingKeyboard && activeFile && !['image','audio','video','pdf','archive'].includes(activeFile.mediaKind || mediaKindForFile(activeFile.name)) && <div className="coding-keyboard" onPointerDownCapture={event => { if (event.target.closest("button")) event.preventDefault() }} onMouseDown={event => { if (event.target.closest("button")) event.preventDefault() }} onTouchStart={event => { if (event.target.closest("button")) event.preventDefault() }}>
        <div className="coding-keyboard-tools">
          <button title="Undo" onClick={() => editorRef.current?.trigger('keyboard','undo',null)}><Undo2 size={16}/></button><button title="Redo" onClick={() => editorRef.current?.trigger('keyboard','redo',null)}><Redo2 size={16}/></button>
          <button title="Copy selection to Hyecode Clipboard" onClick={() => copyCurrentSelection(false)}><Copy size={16}/></button><button title="Cut selection to Hyecode Clipboard" onClick={() => copyCurrentSelection(true)}><ScissorsFallback/></button><button title="Paste from Hyecode Clipboard" onClick={() => pasteInternalClipboard()}><ClipboardList size={16}/></button>
          <button className={ctrlPaletteOpen ? 'active' : ''} title="Show Ctrl shortcuts" aria-expanded={ctrlPaletteOpen} onClick={() => setCtrlPaletteOpen(value => !value)} style={{fontWeight:900}}>Ctrl</button>
          <button title="Move cursor left" onClick={() => moveKeyboardInputOrEditor(-1)}>←</button><button title="Move cursor up" onClick={() => editorRef.current?.trigger('keyboard','cursorUp',null)}>↑</button><button title="Move cursor down" onClick={() => editorRef.current?.trigger('keyboard','cursorDown',null)}>↓</button><button title="Move cursor right" onClick={() => moveKeyboardInputOrEditor(1)}>→</button><button title="Select all" onClick={() => editorRef.current?.trigger('keyboard','editor.action.selectAll',null)}>All</button><button title="Indent" onClick={() => editorRef.current?.trigger('keyboard','editor.action.indentLines',null)}>Tab</button><button title="Outdent" onClick={() => editorRef.current?.trigger('keyboard','editor.action.outdentLines',null)}>⇤</button>
          <button className="keyboard-collapse-pill" onClick={() => setCodingKeyboardVisible(false)}><ChevronDown size={14}/> Close keyboard</button>
        </div>
        {ctrlPaletteOpen && <div className="coding-ctrl-palette" aria-label="Ctrl shortcuts">
          {[['A','Select all'],['C','Copy'],['V','Paste'],['X','Cut'],['Z','Undo'],['Y','Redo'],['F','Find'],['H','Replace'],['S','Save'],['D','Select next occurrence'],['/','Comment line'],['SPACE','Suggestions'],['G','Go to line'],['P','Commands'],['SHIFT+P','Command palette'],['SHIFT+F','Project search']].map(([key,label]) => <button key={key} title={`Ctrl+${key === 'SPACE' ? 'Space' : key}`} onClick={() => runCtrlShortcut(key)}><strong>{key === 'SPACE' ? '␠' : key === 'SHIFT+P' ? '⇧ P' : key}</strong><small>{label}</small></button>)}
        </div>}
        <div className="coding-suggestions"><span className="suggestion-label">{languageForFile(activeFile.name).toUpperCase()}</span>{getKeyboardSuggestions(activeFile, editorRef.current).map((suggestion, index) => <button key={`${suggestion.label}-${index}`} title={suggestion.detail || suggestion.kind} onClick={() => insertKeyboardSuggestion(suggestion)}>{suggestion.label}</button>)}</div>
        <div className="coding-symbol-strip">{(keyboardMode === 'abc' ? ['{ }','( )','[ ]','< >',';','=','=>','==','&&','||','!','?',' :','"',"'",'_','+','-','*','/','%','//','/* */','@','#','$','\\','|','~'] : keyboardMode === 'numbers' ? ['1','2','3','4','5','6','7','8','9','0','@','#','$','%','&','-','/','(',')',':',';','!','?','"',"'",'\\'] : ['~','`','|','•','√','π','÷','×','¢','£','€','¥','^','°','=','{','}','[',']','\\','<','>']).map((symbol,index) => <button key={`${symbol}-${index}`} onClick={() => insertEditorText(symbol === '{ }' ? '{' : symbol === '( )' ? '(' : symbol === '[ ]' ? '[' : symbol === '< >' ? '<' : symbol === '/* */' ? '/**/' : symbol, ['{ }','( )','[ ]','< >'].includes(symbol))}>{symbol}</button>)}</div>
        {keyboardMode === 'abc' ? <>
          {['QWERTYUIOP','ASDFGHJKL','⇧ZXCVBNM⌫'].map((row,index) => <div className={`coding-key-row row-${index+1}`} key={row}>{Array.from(row).map(char => <button key={char} className={`coding-letter-key ${char === '⇧' || char === '⌫' ? 'special' : ''}`} onClick={() => { if (longPressRef.current === char) { longPressRef.current = null; return } if (char === '⇧') { setKeyboardShift(value => !value); return } if (char === '⌫') { deleteKeyboardInputOrEditor(); return } insertEditorText(keyboardShift ? char : char.toLowerCase()) }} onContextMenu={event => { event.preventDefault(); const numbers = {Q:'1',W:'2',E:'3',R:'4',T:'5',Y:'6',U:'7',I:'8',O:'9',P:'0',A:'@',S:'#',D:'$',F:'%',G:'&',H:'-',J:'+',K:'(',L:')'}; if (numbers[char]) insertEditorText(numbers[char]) }} onPointerDown={event => { if (char.length === 1 && char !== '⇧' && char !== '⌫') { const numbers = {Q:'1',W:'2',E:'3',R:'4',T:'5',Y:'6',U:'7',I:'8',O:'9',P:'0',A:'@',S:'#',D:'$',F:'%',G:'&',H:'-',J:'+',K:'(',L:')'}; longPressRef.current = null; const timer = window.setTimeout(() => { longPressRef.current = char; if (numbers[char]) insertEditorText(numbers[char]); }, 480); event.currentTarget.dataset.longTimer = String(timer) } }} onPointerUp={event => { if (event.currentTarget.dataset.longTimer) { clearTimeout(Number(event.currentTarget.dataset.longTimer)); delete event.currentTarget.dataset.longTimer } }} onPointerLeave={event => { if (event.currentTarget.dataset.longTimer) { clearTimeout(Number(event.currentTarget.dataset.longTimer)); delete event.currentTarget.dataset.longTimer } }}>{char === '⇧' || char === '⌫' ? char : <><small>{({'Q':'1','W':'2','E':'3','R':'4','T':'5','Y':'6','U':'7','I':'8','O':'9','P':'0'})[char] || ''}</small>{keyboardShift ? char : char.toLowerCase()}</>}</button>)}</div>)}
          <div className="coding-key-row coding-bottom-row"><button className="special" onClick={() => setKeyboardMode('numbers')}>?123</button><button className="special" onClick={() => setKeyboardMode('symbols')}>{'=<'}</button><button onClick={() => insertEditorText(',')}>,</button><button className="space-key" onClick={() => insertEditorText(' ')}>English · space</button><button onClick={() => insertEditorText('.')}>.</button><button className="enter-key" onClick={() => insertEditorText('\n')}>↵</button></div>
        </> : <>
          <div className="coding-key-row coding-number-row">{'1234567890'.split('').map(key => <button key={key} onClick={() => insertEditorText(key)}>{key}</button>)}</div>
          <div className="coding-key-row coding-number-row">{(keyboardMode === 'numbers' ? ['@','#','$','%','&','-','+','(',')','/'] : ['~','`','|','•','√','π','÷','×','^','°']).map(key => <button key={key} onClick={() => insertEditorText(key)}>{key}</button>)}</div>
          <div className="coding-key-row coding-bottom-row"><button className="special" onClick={() => setKeyboardMode('abc')}>ABC</button><button onClick={() => setKeyboardMode(keyboardMode === 'numbers' ? 'symbols' : 'numbers')}>{keyboardMode === 'numbers' ? '=<' : '?123'}</button><button onClick={() => insertEditorText(',')}>,</button><button className="space-key" onClick={() => insertEditorText(' ')}>space</button><button onClick={() => insertEditorText('.')}>.</button><button className="enter-key" onClick={() => insertEditorText('\n')}>↵</button></div>
        </>}
      </div>}


      <div className="floating-nav compact-floating-nav" style={{ display: showCodingKeyboard ? 'none' : undefined }}>
        <button onClick={() => setActiveOverlay('tree')} title="Explorer"><FolderTree size={22} /></button>
        <button onClick={() => setActiveOverlay('tools')} title="Tools"><Wand2 size={22} /></button>
        <button onClick={() => setActiveOverlay('file')} title="Files"><File size={22} /></button>
        <button onClick={() => { setBotTab('home'); setActiveOverlay('bot') }} title="AI assistance"><Bot size={22} /></button>
        <button onClick={() => setActiveOverlay('problems')} title="Problems" style={{ color: activeOverlay === 'problems' ? '#ff8178' : undefined, position: 'relative' }}><ProblemsNavIcon size={22} />{allProblems.length > 0 && <span style={{ position: 'absolute', top: 1, right: 0, minWidth: 14, height: 14, borderRadius: 8, fontSize: 9, lineHeight: '14px', background: '#f85149', color: '#fff' }}>{allProblems.length > 99 ? '99+' : allProblems.length}</span>}</button>
        <button onClick={() => setActiveOverlay('console')} title="Console" style={{ color: activeOverlay === 'console' ? '#58a6ff' : undefined }}><Terminal size={22} /></button>
        {githubConnected && <button onClick={() => setActiveOverlay('gitCenter')} title="Git Center" style={{ color: activeOverlay === 'gitCenter' ? '#9dc5ff' : undefined }}><GitBranch size={22}/></button>}
      </div>

      {activeOverlay === 'gitCenter' && <GitCenter workspacePath={workspacePath} githubToken={githubToken} githubUser={githubUser} githubRepos={githubRepos} gitIdentity={gitIdentity} onSaveGitIdentity={persistGitIdentity} onClose={() => setActiveOverlay(null)} onOpenGitHub={() => setActiveOverlay('github')}/>}

      {activeOverlay === 'tree' && <div className="overlay side-drawer" onClick={() => setActiveOverlay(null)}><div className="side-drawer-content" onClick={event => event.stopPropagation()} style={{ display: 'flex', flexDirection: 'column' }}><div style={{ padding: 12, borderBottom: '1px solid #333', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span style={{ fontSize: 12, fontWeight: 'bold' }}>EXPLORER</span><div style={{ display: 'flex', gap: 8 }}><button title="New file" style={iconButtonStyle} onClick={() => { setNewItemType('file'); setNewItemName(''); setActiveOverlay('newItem') }}><Plus size={15} /></button><button title="New folder" style={iconButtonStyle} onClick={() => { setNewItemType('folder'); setNewItemName(''); setActiveOverlay('newItem') }}><FolderPlus size={15} /></button><button title="Import" style={iconButtonStyle} onClick={importFiles}><Upload size={15} /></button><X size={16} onClick={() => setActiveOverlay(null)} /></div></div><div style={{ padding: '8px 10px', borderBottom: '1px solid #222' }}><input value={treeSearch} onChange={event => setTreeSearch(event.target.value)} placeholder="Filter files and folders…" style={{ width: '100%', boxSizing: 'border-box' }} /></div><div style={{ flex: 1, overflowY: 'auto', padding: '5px 0' }} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }} onDrop={event => { event.preventDefault(); const source = files.find(file => file.id === event.dataTransfer.getData('text/hyecode-file-id')); if (source && workspacePath) moveItem(source, workspacePath) }}>{renderFileTree()}</div><div style={{ padding: 10, borderTop: '1px solid #292d33', fontSize: 10, color: '#737984', overflowWrap: 'anywhere' }}>{workspacePath}</div></div></div>}

      {activeOverlay === 'treeActions' && treeActionItem && <div className="overlay center-modal tree-action-overlay" onClick={() => { setActiveOverlay('tree'); setTreeActionItem(null) }}><div className="tree-action-modal" role="dialog" aria-label={`Actions for ${treeActionItem.name}`} onClick={event => event.stopPropagation()}><div className="tree-action-modal-head"><div className="tree-action-modal-file"><span className="tree-action-modal-file-icon">{treeActionItem.type === 'directory' ? <FolderOpen size={17}/> : <FileCode2 size={17}/>}</span><span><strong>{treeActionItem.name}</strong><small>{treeActionItem.type === 'directory' ? 'Folder actions' : treeActionItem.temporary ? 'Temporary file actions' : 'File actions'}</small></span></div><button className="tree-action-modal-close" onClick={() => { setActiveOverlay('tree'); setTreeActionItem(null) }} aria-label="Close actions"><X size={17}/></button></div><div className="tree-action-modal-list">
        {treeActionItem.type === 'directory' && <><button onClick={() => { setSelectedFolder(treeActionItem.path); setNewItemType('file'); setNewItemName(''); setActiveOverlay('newItem'); setTreeActionItem(null) }}><Plus size={17}/><span>New file</span></button><button onClick={() => { setSelectedFolder(treeActionItem.path); setNewItemType('folder'); setNewItemName(''); setActiveOverlay('newItem'); setTreeActionItem(null) }}><FolderPlus size={17}/><span>New folder</span></button></>}
        {treeActionItem.temporary ? <><button onClick={() => { openTemporaryMove(treeActionItem); setActiveOverlay('tree'); setTreeActionItem(null) }}><Move size={17}/><span>Move or save to folder</span></button><button onClick={() => { renameTemporary(treeActionItem); setActiveOverlay('tree'); setTreeActionItem(null) }}><Edit3 size={17}/><span>Rename</span></button></> : <><button onClick={() => { askMoveItem(treeActionItem); setActiveOverlay('tree'); setTreeActionItem(null) }}><Move size={17}/><span>Move to folder</span></button><button onClick={() => { renameItem(treeActionItem); setTreeActionItem(null) }}><Edit3 size={17}/><span>Rename</span></button><button className="danger" onClick={() => { deleteItem(treeActionItem); setTreeActionItem(null) }}><Trash2 size={17}/><span>Delete</span></button></>}
      </div></div></div>}

            {activeOverlay === 'tools' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content fixing-tools-modal" onClick={event => event.stopPropagation()}><div className="modal-header fixing-tools-header"><h3>Fixing Tools</h3><button className="icon-button fixing-tools-close" aria-label="Close fixing tools" onClick={() => setActiveOverlay(null)}><X size={18} /></button></div><div className="fixing-tools-list">
              <button className="fix-tool-option" onClick={() => { applyOfflineFixes('local'); setActiveOverlay(null) }}><span className="fix-tool-icon"><CheckCircle2 size={17} /></span><span className="fix-tool-copy"><strong>Quick Fix</strong><small>Clean trailing spaces and repeated blank lines. Does not change code logic or repair syntax.</small></span><ChevronRight size={16} /></button>
              <button className="fix-tool-option" onClick={() => setActiveOverlay('aiFixChoice')}><span className="fix-tool-icon"><Bot size={17} /></span><span className="fix-tool-copy"><strong>AI Fix</strong><small>Send only the active file to Local AI or Cloud AI and get a complete corrected version back.</small></span><ChevronRight size={16} /></button>
              <button className="fix-tool-option" onClick={() => { applyOfflineFixes('offline'); setActiveOverlay(null) }}><span className="fix-tool-icon"><Wand2 size={17} /></span><span className="fix-tool-copy"><strong>Offline Syntax Fix</strong><small>Try to close clearly unmatched brackets without internet or an API key. Ambiguous code is left untouched.</small></span><ChevronRight size={16} /></button>
              <button className="fix-tool-option" onClick={() => { formatActiveFile(); setActiveOverlay(null) }}><span className="fix-tool-icon"><Wand2 size={17} /></span><span className="fix-tool-copy"><strong>Format Document</strong><small>Reformat the current file using the editor's formatter when available.</small></span><ChevronRight size={16} /></button>
              <button className="fix-tool-option" onClick={() => { setActiveOverlay('problems') }}><span className="fix-tool-icon"><ProblemsNavIcon size={17} /></span><span className="fix-tool-copy"><strong>Inspect Problems</strong><small>Review reported errors and warnings without changing your code.</small></span><ChevronRight size={16} /></button>
            </div></div></div>}

      {/* FIXED: FILE OPS - Added New Project and Close Project */}
      {activeOverlay === 'file' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header"><h3>File Operations</h3><X size={18} onClick={() => setActiveOverlay(null)} /></div><div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="pill" onClick={() => { setActiveOverlay('project') }}><FolderOpen size={14} /> Open / New Project</div>
        <div className="pill" onClick={() => { const temporaryFiles = files.filter(file => file.temporary); setFiles(temporaryFiles); filesRef.current = temporaryFiles; setOpenFiles(temporaryFiles.map(file => file.id)); setActiveId(temporaryFiles[0]?.id || null); setWorkspacePath(''); setSelectedFolder(''); setActiveOverlay(null); setStatus(temporaryFiles.length ? 'Project closed · temporary workspace remains open' : 'Project closed') }}><X size={14} /> Close Project</div>
        <div style={{ height: 1, background: '#333', margin: '4px 0' }} />
        <div className="pill" onClick={() => { setNewItemType('file'); setActiveOverlay('newItem') }}><Plus size={14} /> New File</div>
        <div className="pill" onClick={() => { setNewItemType('folder'); setActiveOverlay('newItem') }}><FolderPlus size={14} /> New Folder</div>
        <div className="pill" onClick={importFiles}><Upload size={14} /> Import Files</div>
        <div className="pill" onClick={() => setActiveOverlay('rename')}><Edit3 size={14} /> Rename Active File</div>
      </div></div></div>}

      {activeOverlay === 'newItem' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header"><h3>New {newItemType === 'file' ? 'File' : 'Folder'}</h3><X size={18} onClick={() => setActiveOverlay(null)} /></div><div style={{ padding: 16 }}><input value={newItemName} onChange={event => setNewItemName(event.target.value)} placeholder={newItemType === 'file' ? 'index.html' : 'components'} /><button className="btn-main" style={{ marginTop: 12 }} onClick={createItem}>Create</button></div></div></div>}

      {activeOverlay === 'temporaryMove' && <div className="overlay center-modal temporary-move-overlay" onClick={() => { setTemporaryOverwrite(false); setActiveOverlay('tree') }}><section className="modal-content temporary-move-modal" onClick={event => event.stopPropagation()}><header className="modal-header"><div><h3>Move or rename file</h3><small>Keep the current editor tab and its latest content</small></div><button className="icon-button" onClick={() => { setTemporaryOverwrite(false); setActiveOverlay('tree') }}><X size={17}/></button></header><div className="temporary-move-body"><label>File name</label><input value={temporaryFileName} onChange={event => { setTemporaryFileName(event.target.value); setTemporaryOverwrite(false) }} placeholder="example.js"/><label>Destination folder</label><div className="temporary-destination-row"><input value={temporaryDestination} onChange={event => { setTemporaryDestination(event.target.value); setTemporaryOverwrite(false) }} placeholder="/storage/emulated/0/Projects/MyApp"/><button type="button" className="pill" onClick={pickTemporaryDestination}><FolderOpen size={14}/> Browse</button></div>{workspacePath && <button type="button" className="temporary-current-workspace" onClick={() => { setTemporaryDestination(workspacePath); setTemporaryOverwrite(false) }}><FolderTree size={14}/> Move into current Workspace</button>}<div className="temporary-new-project"><label>Create a new project folder here</label><div className="temporary-destination-row"><input value={temporaryProjectName} onChange={event => setTemporaryProjectName(event.target.value)} placeholder="MyNewProject"/><button type="button" className="pill" onClick={createTemporaryProject}><Plus size={13}/> Create</button></div></div>{temporaryOverwrite && <div className="temporary-overwrite-warning"><AlertTriangle size={16}/><span>A file with this name already exists at the destination. Replacing it will overwrite that file’s contents{files.some(file => file.id !== temporaryTargetId && file.path === `${temporaryDestination.trim().replace(/\\/g, '/').replace(/\/+$/, '')}/${temporaryFileName.trim()}` && file.dirty) ? ', including unsaved editor changes' : ''}.</span></div>}<div className="temporary-move-actions"><button type="button" className="pill" onClick={() => { setTemporaryOverwrite(false); setActiveOverlay('tree') }}>Cancel</button><button type="button" className="btn-main" onClick={() => saveTemporaryAs(temporaryOverwrite)}>{temporaryOverwrite ? 'Replace and move' : 'Move file'}</button></div></div></section></div>}

      {activeOverlay === 'rename' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header"><h3>Rename Active File</h3><X size={18} onClick={() => setActiveOverlay(null)} /></div><div style={{ padding: 16 }}><input value={newItemName} onChange={event => setNewItemName(event.target.value)} placeholder={activeFile?.name || 'filename.html'} /><button className="btn-main" style={{ marginTop: 12 }} onClick={async () => { if (!activeFile || !newItemName.trim()) return; const nextName = newItemName.trim(); const nextPath = `${activeFile.path.slice(0, activeFile.path.lastIndexOf('/') + 1)}${nextName}`; try { await Filesystem.rename(workspaceRenameOptions(activeFile.path, nextPath)); setFiles(previous => previous.map(file => file.id === activeFile.id ? { ...file, name: nextName, path: nextPath, dirty: false } : file)); setNewItemName(''); setActiveOverlay(null); setStatus(`Renamed to ${nextName}`) } catch (error) { addDebugEntry('error', `Rename failed: ${error.message}`); setStatus(`Rename failed: ${error.message}`) } }}>Rename</button></div></div></div>}

      {activeOverlay === 'aiFixWorking' && <div className="overlay center-modal ai-overlay" onClick={() => { if (!aiBusy) setActiveOverlay(null) }}><div className="modal-content ai-entry-card ai-fix-review-card" onClick={event => event.stopPropagation()}><div className="modal-header"><div><h3>AI FIX</h3><div className="ai-subtitle">{aiBusy ? 'Inspecting the active file…' : 'AI Fix needs attention'}</div></div><button className="icon-button ai-close-button" aria-label="Close AI Fix" onClick={() => { if (!aiBusy) { setActiveOverlay(null); setAiFixMessage('') } }} disabled={aiBusy}><X size={18}/></button></div><div className="ai-fix-working-body">{aiBusy ? <><div className="ai-fix-spinner"/><strong>Working on {activeFile?.name || 'active file'}</strong><p>Your file is being checked. Nothing will be changed until you accept the proposed fix.</p></> : <><strong>Could not finish the fix</strong><p>{aiFixMessage || 'Check your AI configuration and try again.'}</p><div className="ai-fix-review-actions"><button className="pill" onClick={() => { setAiFixMessage(''); setActiveOverlay('aiFixChoice') }}>Try again</button><button className="pill" onClick={() => { setAiFixMessage(''); setActiveOverlay(null) }}>Close</button><button className="pill" onClick={() => { setAiSettingsTab('cloud'); setActiveOverlay('aiSettings') }}>AI Settings</button></div></>}</div></div></div>}

      {activeOverlay === 'aiFixReview' && pendingFix && <div className="overlay center-modal ai-overlay" onClick={event => event.stopPropagation()}><div className="modal-content ai-entry-card ai-fix-review-card"><div className="modal-header"><div><h3>REVIEW FIX</h3><div className="ai-subtitle">{pendingFix.fileName} · {pendingFix.source} · not applied yet</div></div><button className="icon-button ai-close-button" aria-label="Reject and close AI Fix" onClick={rejectAIFix}><X size={18}/></button></div><div className="ai-fix-review-body"><div className="ai-fix-review-notice">Proposed complete-file replacement. Your current file stays unchanged until you tap Accept fix.</div><div className="ai-fix-code-label">PROPOSED FILE · {pendingFix.proposed.split('\n').length} LINES</div><pre className="ai-fix-code-preview">{pendingFix.proposed}</pre></div><div className="ai-fix-review-actions"><button className="pill ai-fix-reject" onClick={rejectAIFix}>Reject</button><button className="btn-main ai-fix-accept" onClick={acceptAIFix}>Accept fix</button></div></div></div>}

      {activeOverlay === 'aiFixChoice' && <div className="overlay center-modal ai-overlay" onClick={() => setActiveOverlay(null)}><div className="modal-content ai-entry-card ai-fix-choice" onClick={event => event.stopPropagation()}><div className="modal-header"><div><h3>AI FIX</h3><div className="ai-subtitle">Choose where to send the active file</div></div><button className="icon-button" aria-label="Close AI Fix" onClick={() => setActiveOverlay(null)}><X size={18}/></button></div><div className="ai-entry-options"><button onClick={() => runAIFix('local')}><Bot size={19}/><span><strong>Local AI</strong><small>{localModelLoaded ? 'Fix privately on this device' : 'Choose local AI; a model must be loaded first'}</small></span><ChevronRight size={16}/></button><button onClick={() => runAIFix('cloud')}><Cloud size={19}/><span><strong>Cloud AI</strong><small>Send the active file to your connected provider</small></span><ChevronRight size={16}/></button></div><div className="ai-fix-privacy-note">Only the active file is included. Review the returned code before inserting or saving it.</div></div></div>}
      {activeOverlay === 'bot' && botTab === 'home' && <div className="overlay center-modal ai-overlay" onClick={() => setActiveOverlay(null)}><div className="modal-content ai-entry-card" onClick={event => event.stopPropagation()}><div className="modal-header"><div><h3>AI ASSISTANCE</h3><div className="ai-subtitle">Choose how you want help</div></div><button className="icon-button" aria-label="Close AI assistance" onClick={() => setActiveOverlay(null)}><X size={18}/></button></div><div className="ai-entry-options"><button onClick={() => { setBotTab('ask'); setAiResult(null); setLocalSearch('') }}><BookOpen size={19}/><span><strong>Offline Help</strong><small>Search thousands of guides, terms, templates and code references without internet</small></span><ChevronRight size={16}/></button><button onClick={() => { setBotTab('cloud'); setAiResult(null) }}><Cloud size={19}/><span><strong>Cloud AI</strong><small>Chat with a connected provider using your own API key</small></span><ChevronRight size={16}/></button><button onClick={() => { setBotTab('local'); setAiResult(null) }}><Bot size={19}/><span><strong>Local AI</strong><small>Chat with a model running on this device</small></span><ChevronRight size={16}/></button></div></div></div>}
      {activeOverlay === 'bot' && ['offline','ask','help','templates','catalog'].includes(botTab) && <div className="overlay center-modal ai-overlay" onClick={() => setActiveOverlay(null)}><div className="modal-content" style={{ height: 'min(86dvh, 850px)', display: 'flex', flexDirection: 'column' }} onClick={event => event.stopPropagation()}><div className="modal-header offline-help-header"><button className="ai-back-button offline-help-back" onClick={() => setBotTab('home')}><ChevronRight size={16} style={{transform:'rotate(180deg)'}}/> AI</button><div className="offline-help-heading"><h3>OFFLINE HELP</h3><div className="ai-subtitle">Offline guides, terms, templates and language references</div></div><button className="icon-button offline-help-close" aria-label="Close offline help" onClick={() => setActiveOverlay(null)}><X size={18}/></button></div><div className="bot-nav"><button className={botTab === 'ask' ? 'active' : ''} onClick={() => { setBotTab('ask'); setAiResult(null); setLocalSearch('') }}>TERMS</button><button className={botTab === 'help' ? 'active' : ''} onClick={() => { setBotTab('help'); setAiResult(null); setLocalSearch('') }}>HELP</button><button className={botTab === 'templates' ? 'active' : ''} onClick={() => { setBotTab('templates'); setAiResult(null); setLocalSearch('') }}>TEMPLATES</button><button className={botTab === 'catalog' ? 'active' : ''} onClick={() => { setBotTab('catalog'); setAiResult(null); setLocalSearch(''); setOfflineLanguageFilter('all') }}>CODE REF</button></div>
      {(botTab === 'ask' || botTab === 'help' || botTab === 'templates' || botTab === 'catalog') && <div style={{padding:'10px 12px',borderBottom:'1px solid #292d33',fontSize:11,color:'#8c96a5'}}>Offline library · {OFFLINE_LIBRARY_TOTAL.toLocaleString()} searchable entries across {OFFLINE_LANGUAGE_COUNT} language categories. No internet required.</div>}{(botTab === 'ask' || botTab === 'help' || botTab === 'templates' || botTab === 'catalog') && <><div style={{ padding: 12, borderBottom: '1px solid #292d33', display: 'flex', gap: 8 }}><Search size={16} style={{ flexShrink: 0, marginTop: 8, color: '#777' }} /><input value={localSearch} onChange={event => setLocalSearch(event.target.value)} placeholder={botTab === 'templates' ? 'Search saved templates…' : botTab === 'help' ? 'Search offline syntax help…' : botTab === 'catalog' ? 'Search offline APIs, keywords and snippets…' : 'Search saved references…'} style={{ flex: 1, minWidth: 0 }} />{botTab === 'catalog' && <select aria-label="Filter code references by language" value={offlineLanguageFilter} onChange={event => setOfflineLanguageFilter(event.target.value)} style={{ maxWidth: 112, minWidth: 92, fontSize: 10, background: '#111418', color: '#ddd', border: '1px solid #303640', borderRadius: 6 }}><option value="all">All languages</option>{offlineCatalogLanguages.map(language => <option key={language} value={language}>{language}</option>)}</select>}</div><div style={{ padding: 12, flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>{aiResult && <div style={{ background: '#111418', border: `1px solid ${aiResult.source === 'ai' ? '#23558c' : '#39332a'}`, padding: 12, borderRadius: 8 }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><strong style={{ fontSize: 12 }}>{aiResult.name}</strong><span style={{ fontSize: 9, color: aiResult.source === 'ai' ? '#79b8ff' : '#d6ad65', flexShrink: 0 }}>{aiResult.source === 'ai' ? 'ONLINE AI' : 'OFFLINE'}</span></div>{(aiResult.result || aiResult.desc) && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit', lineHeight: 1.55, fontSize: 11, color: '#ddd', maxHeight: 220, overflow: 'auto', margin: '8px 0' }}>{aiResult.result || aiResult.desc}</pre>}{aiResult.code && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, color: '#c8e1ff', background: '#080a0d', padding: 10, borderRadius: 6, maxHeight: 260, overflow: 'auto', margin: '8px 0' }}>{aiResult.code}</pre>}{aiResult.desc && aiResult.result && aiResult.desc !== aiResult.result && aiResult.source === 'local' && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit', fontSize: 11, color: '#aaa', margin: '8px 0' }}>{aiResult.desc}</pre>}<div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{(aiResult.code || aiResult.result || aiResult.desc) && <button className="pill" onClick={() => storeInternalClipboard([aiResult.result, aiResult.desc !== aiResult.result ? aiResult.desc : '', aiResult.code].filter(Boolean).join('\n\n'), 'copy')}><Copy size={13} /> Copy response</button>}{aiResult.code && <button className="btn-main" onClick={() => insertCode(aiResult.code)}>Insert code</button>}</div></div>}<div style={{ fontSize: 10, color: '#777', padding: '4px 0' }}>{botTab === 'catalog' ? 'OFFLINE CODE REFERENCE' : 'SAVED OFFLINE LIBRARY'} · {localItems.length} MATCHES</div>{localItems.map((item, index) => <button key={`${item.name}-${index}`} className="tree-item" onClick={() => selectLocalItem(botTab, item)} style={{ textAlign: 'left', border: '1px solid #25282e', borderRadius: 7, padding: 10, display: 'flex', alignItems: 'center', gap: 8, color: '#ddd', background: '#0d0f12' }}>{botTab === 'templates' || botTab === 'catalog' ? <FileCode size={15} /> : botTab === 'help' ? <BookOpen size={15} /> : <HelpCircle size={15} />}<span style={{ flex: 1 }}>{item.name}{botTab === 'catalog' && <small style={{ display: 'block', color: '#7f8b9a', marginTop: 3 }}>{item.language} · {item.kind}</small>}</span><ChevronRight size={14} /></button>)}{localItems.length === 0 && <div style={{ padding: 12, color: '#777', fontSize: 11 }}>No saved items match this search. Try a shorter term or clear the search.</div>}</div></>}</div></div>}

      {activeOverlay === 'bot' && (botTab === 'local' || botTab === 'cloud') && <div style={{position:'fixed', inset:0, zIndex:3000, pointerEvents:'none'}} />}
      {activeOverlay === 'bot' && botTab === 'local' && <div className="overlay ai-overlay ai-chat-screen" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header ai-chat-header"><div className="ai-chat-topline"><button className="ai-back-button" onClick={() => setBotTab('home')}><ChevronRight size={16} style={{transform:'rotate(180deg)'}}/> Back</button><div className="ai-chat-heading"><h3>LOCAL AI</h3><div className="ai-subtitle">On-device · private when the model is loaded</div></div><button className="icon-button ai-close-button" aria-label="Close local AI" onClick={() => setActiveOverlay(null)}><X size={17}/></button></div><div className="ai-chat-actions-row"><button className="pill" onClick={() => { setAskInput(''); setAiResult(null) }}>New Chat</button><button className="pill" onClick={chooseLocalModel}><Settings size={14}/> Settings</button></div></div><div style={{padding:16,display:'grid',gap:12,overflowY:'auto'}}><div style={{border:'1px solid #303640',borderRadius:10,padding:14}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><strong>On-device coding model</strong><span style={{fontSize:10,color:localModelLoaded?'#7ee787':localModelStatus==='installed'?'#79b8ff':'#d5b36a'}}>{localModelLoaded?'READY · OFFLINE':localModelStatus==='installed'?'INSTALLED':'NOT INSTALLED'}</span></div><p style={{fontSize:12,color:'#9aa4b2',lineHeight:1.6}}>After installation, prompts run on this phone without sending code to a cloud provider. Model quality and speed depend on the model and available memory.</p><p style={{fontSize:11,color:'#8c95a3',lineHeight:1.55,overflowWrap:'anywhere'}}>{localModelNote}</p>{localModelStatus==='installed'&&<button className="btn-main" style={{width:'100%',marginBottom:8}} disabled={localModelBusy||localModelLoaded} onClick={loadLocalModel}>{localModelBusy?'Working…':localModelLoaded?'Model loaded':'Load model into memory'}</button>}</div><form onSubmit={event=>{event.preventDefault();askLocalModel()}} style={{display:'grid',gap:8}}><textarea value={askInput} onChange={event=>setAskInput(event.target.value)} rows={4} placeholder="Ask for code, debugging help, or an explanation…" style={{width:'100%',boxSizing:'border-box',resize:'vertical'}}/><button className="btn-main" type="submit" disabled={aiBusy||localModelBusy||!askInput.trim()||!localModelLoaded}>{aiBusy?'Generating on device…':'Ask local model'}</button></form>{aiResult&&<div style={{border:'1px solid #303640',borderRadius:9,padding:12,maxHeight:300,overflowY:'auto'}}><strong style={{fontSize:12}}>{aiResult.name}</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:11,lineHeight:1.6,color:'#cbd3df'}}>{aiResult.result}</pre>{aiResult.code&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:11,color:'#b7dcff'}}>{aiResult.code}</pre>}{aiResult.code&&<button className="pill" onClick={()=>insertCode(aiResult.code)}>Insert code</button>}</div>}<button className="pill" onClick={chooseLocalModel}><Download size={14}/> Manage model download and storage <ChevronRight size={14}/></button></div></div></div>}
      {activeOverlay === 'bot' && botTab === 'cloud' && <div className="overlay ai-overlay ai-chat-screen" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header ai-chat-header"><div className="ai-chat-topline"><button className="ai-back-button" onClick={() => setBotTab('home')}><ChevronRight size={16} style={{transform:'rotate(180deg)'}}/> Back</button><div className="ai-chat-heading"><h3>CLOUD AI</h3><div className="ai-subtitle">{cloudConnected ? `Connected · ${cloudModel || cloudProvider}` : 'Connect a provider to start chatting'}</div></div><button className="icon-button ai-close-button" aria-label="Close cloud AI" onClick={() => setActiveOverlay(null)}><X size={17}/></button></div><div className="ai-chat-actions-row"><button className="pill" onClick={() => { setAskInput(''); setAiResult(null) }}>New Chat</button><button className="pill" onClick={() => { setAiSettingsTab('cloud'); setActiveOverlay('aiSettings') }}><Settings size={14}/> Settings</button></div></div><div style={{padding:16,display:'grid',gap:10}}><div style={{fontSize:12,color:'#aeb7c4',lineHeight:1.6}}>Connect a compatible OpenAI-style API using your own provider key. Use your own provider account and API key. Usage charges, model access and rate limits depend on your provider. If connection fails, check the key, model and network.</div><div className="pill" onClick={() => { setAiSettingsTab('cloud'); setActiveOverlay('aiSettings') }}><Cloud size={15}/> {cloudConnected ? `Configured · ${cloudModel}` : 'Configure provider'} <ChevronRight size={14}/></div><div style={{fontSize:11,color:'#737d8b'}}>Your API key is kept for this session only. Re-enter it after restarting the app.</div><form onSubmit={event=>{event.preventDefault();searchAI('ask')}} style={{display:'grid',gap:8,marginTop:4}}><textarea value={askInput} onChange={event=>setAskInput(event.target.value)} rows={3} placeholder="Ask your connected cloud model about code…" style={{width:'100%',boxSizing:'border-box',resize:'vertical'}}/><button className="btn-main" type="submit" disabled={aiBusy||!askInput.trim()||!cloudConnected}>{aiBusy?'Working…':'Ask connected model'}</button></form>{aiResult && <div style={{border:'1px solid #303640',borderRadius:8,padding:10,maxHeight:250,overflowY:'auto'}}><strong style={{fontSize:12}}>{aiResult.name}</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:11,lineHeight:1.55,color:'#cbd3df'}}>{aiResult.result}</pre>{aiResult.code&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:11,color:'#b7dcff'}}>{aiResult.code}</pre>}{aiResult.code&&<button className="pill" onClick={()=>insertCode(aiResult.code)}>Insert code</button>}</div>}</div></div></div>}
      {activeOverlay === 'aiSettings' && <div className="overlay ai-overlay" onClick={() => setActiveOverlay('bot')} style={{zIndex:3200,alignItems:'stretch',justifyContent:'stretch',padding:0}}><div className="modal-content" onClick={event => event.stopPropagation()} style={{width:'100%',height:'100dvh',maxHeight:'100dvh',borderRadius:0,display:'flex',flexDirection:'column',boxSizing:'border-box'}}><div className="modal-header"><div><h3 style={{margin:0}}>AI PROVIDER HUB</h3><div style={{fontSize:10,color:'#8c98a8',marginTop:4}}>Choose how Hyecode assists you</div></div><button className="ai-back-button" aria-label="Back to AI chat" onClick={() => setActiveOverlay('bot')}><ChevronRight size={16} style={{transform:'rotate(180deg)'}}/> Back</button></div><div className="bot-nav"><button className={aiSettingsTab==='local'?'active':''} onClick={()=>setAiSettingsTab('local')}>LOCAL</button><button className={aiSettingsTab==='cloud'?'active':''} onClick={()=>setAiSettingsTab('cloud')}>CLOUD</button></div><div style={{padding:16,overflowY:'auto',display:'grid',gap:12}}>{aiSettingsTab==='local' ? <><h4 style={{margin:'0 0 4px'}}>On-device model</h4><div style={{fontSize:12,color:'#aeb7c4',lineHeight:1.65}}>Choose a direct HTTPS link to a GGUF model file hosted on Hugging Face or another trusted host. The file is stored outside the APK in Hyecode's app-specific model folder. Android DownloadManager handles long downloads and retries across many network interruptions. A valid GGUF header is checked after download; SHA-256 verification is optional but recommended when you publish a model.</div><label style={{fontSize:11,color:'#9aa4b2'}}>Direct model file URL<input value={localModelUrl} onChange={e=>setLocalModelUrl(e.target.value)} placeholder="https://huggingface.co/owner/repo/resolve/main/model.gguf" inputMode="url" autoCapitalize="none" style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:6}}/></label><label style={{fontSize:11,color:'#9aa4b2'}}>Model filename<input value={localModelFileName} onChange={e=>setLocalModelFileName(e.target.value)} placeholder="hyecode-coder.gguf" autoCapitalize="none" style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:6}}/></label><label style={{fontSize:11,color:'#9aa4b2'}}>Expected SHA-256 (optional)<input value={localModelSha256} onChange={e=>setLocalModelSha256(e.target.value)} placeholder="64 hexadecimal characters" autoCapitalize="none" style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:6}}/></label><div style={{border:'1px solid #303640',borderRadius:9,padding:12}}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}><strong>Model status</strong><span style={{fontSize:10,color:localModelLoaded?'#7ee787':localModelStatus==='installed'?'#79b8ff':localModelStatus==='downloading'?'#e3b341':'#aeb7c4'}}>{localModelLoaded?'LOADED':localModelStatus.toUpperCase()}</span></div>{localModelBusy&&<div style={{height:5,background:'#242830',borderRadius:9,overflow:'hidden',marginTop:10}}><div style={{height:'100%',width:`${localModelProgress}%`,background:'#62b9ff',transition:'width .2s'}}/></div>}<div style={{fontSize:11,color:'#8e98a7',marginTop:8,lineHeight:1.6}}>{localModelBusy&&localModelProgress>0?`${localModelProgress}% downloaded`:localModelNote}</div></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{localModelStatus==='downloading'||localModelDownloadId?<button className="pill" onClick={cancelLocalModelDownload} disabled={!localModelDownloadId}>Cancel download</button>:<button className="btn-main" onClick={startLocalModelDownload} disabled={localModelBusy||localModelLoaded||!localModelUrl.trim()}><Download size={14}/> {localModelStatus==='installed'?'Download again':'Download model'}</button>}{localModelStatus==='installed'&&<button className="pill" onClick={loadLocalModel} disabled={localModelBusy||localModelLoaded}>Load model</button>}{localModelStatus==='installed'&&<button className="pill" onClick={deleteLocalModel} disabled={localModelBusy}>Delete model</button>}{localModelLoaded&&<button className="pill" onClick={async()=>{try{await LocalLlama.unloadModel();setLocalModelLoaded(false);setLocalModelNote('Model unloaded from memory. The downloaded file is kept.')}catch(e){setLocalModelNote(e.message)}}} disabled={localModelBusy}>Unload from memory</button>}</div><div style={{fontSize:11,color:'#d5b36a',lineHeight:1.55}}>For the smoothest experience, choose a small quantized model. Larger models need more free storage and memory and may not load on this phone. Download models only from sources you trust.</div></> : <><h4 style={{margin:'0 0 4px'}}>Your cloud provider</h4><div style={{fontSize:11,color:'#9aa4b2'}}>Choose a provider</div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:8}}>{[{id:'openrouter',name:'OpenRouter',desc:'Many models · compatible API',base:'https://openrouter.ai/api/v1'},{id:'openai',name:'OpenAI API',desc:'OpenAI models',base:'https://api.openai.com/v1'},{id:'gemini',name:'Google Gemini',desc:'Gemini via compatible API',base:'https://generativelanguage.googleapis.com/v1beta/openai'},{id:'groq',name:'Groq',desc:'Fast hosted inference',base:'https://api.groq.com/openai/v1'},{id:'anthropic',name:'Anthropic',desc:'Claude · Messages API',base:'https://api.anthropic.com/v1'},{id:'custom',name:'Custom API',desc:'OpenAI-compatible endpoint',base:''}].map(provider=><button key={provider.id} type="button" onClick={()=>{setCloudProvider(provider.id);setCloudBaseUrl(provider.base)}} style={{textAlign:'left',padding:10,borderRadius:9,border:cloudProvider===provider.id?'1px solid #777':'1px solid #292929',background:cloudProvider===provider.id?'#202020':'#080808',color:'#e6edf3',cursor:'pointer'}}><strong style={{fontSize:12,display:'block'}}>{provider.name}</strong><span style={{fontSize:10,color:'#98a4b4',display:'block',marginTop:4}}>{provider.desc}</span></button>)}<div style={{position:'relative',padding:10,borderRadius:9,border:'1px solid #343943',background:'#0c0d10',opacity:.62}}><strong style={{fontSize:12,display:'block'}}>GitHub Copilot</strong><span style={{position:'absolute',right:6,top:6,fontSize:8,fontWeight:800,color:'#111',background:'#e3b341',padding:'3px 5px',borderRadius:4}}>COMING SOON</span><span style={{fontSize:10,color:'#98a4b4',display:'block',marginTop:4}}>Not connected yet</span></div></div><label style={{fontSize:11,color:'#9aa4b2'}}>API base URL<input value={cloudBaseUrl} onChange={e=>setCloudBaseUrl(e.target.value)} placeholder="https://provider.example/v1" style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:6}}/></label><label style={{fontSize:11,color:'#9aa4b2'}}>Model ID<input value={cloudModel} onChange={e=>setCloudModel(e.target.value)} placeholder="e.g. provider/model-name" style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:6}}/></label><label style={{fontSize:11,color:'#9aa4b2'}}>API key (session only)<input type="password" autoComplete="off" value={cloudKey} onChange={e=>setCloudKey(e.target.value)} placeholder={cloudConnected?'Re-enter key to change connection':'Paste your provider API key'} style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:6}}/></label><div style={{border:'1px solid #303030',background:'#090909',borderRadius:8,padding:10,fontSize:11,color:'#bdbdbd',lineHeight:1.6}}><strong style={{display:'block',marginBottom:4}}>Connection and privacy notes</strong>Your API key is kept in memory for this session and sent directly to the selected provider; Hyecode does not pay for requests. The provider may charge you. Model IDs and access permissions come from your provider account. Gemini and Groq use OpenAI-compatible chat endpoints; Anthropic uses its separate Messages API and may be blocked by browser CORS policy. Custom endpoints must support the OpenAI chat-completions format. Review code for secrets before sending it. GitHub Copilot is only a Coming Soon placeholder.</div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="btn-main" onClick={saveCloudSettings}><CheckCircle2 size={14}/> Save connection</button><button className="pill" onClick={disconnectCloud}><Unplug size={14}/> Disconnect</button></div></>}</div></div></div>}
      {activeOverlay === 'github' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{width:'min(95vw,620px)',maxHeight:'90dvh',display:'flex',flexDirection:'column'}}><div className="modal-header"><h3><GitHubMark size={17} style={{verticalAlign:'middle',marginRight:7}}/>GITHUB</h3><X size={18} onClick={()=>setActiveOverlay(null)}/></div>{!githubConnected ? <div style={{padding:16,display:'grid',gap:12,overflowY:'auto'}}><div style={{display:'flex',gap:7}}><button className="pill" onClick={()=>setGithubAuthMode('device')} style={{flex:1,justifyContent:'center',borderColor:githubAuthMode==='device'?'#3978b8':undefined}}> <GitHubMark size={13}/> GitHub authorization</button><button className="pill" onClick={()=>setGithubAuthMode('pat')} style={{flex:1,justifyContent:'center',borderColor:githubAuthMode==='pat'?'#3978b8':undefined}}> <ShieldCheck size={13}/> Personal token</button></div>{githubAuthMode==='device' ? <div style={{display:'grid',gap:10}}><p style={{fontSize:12,color:'#aeb7c4',lineHeight:1.65,margin:0}}>Authorize Hyecode on GitHub without creating or pasting a PAT. GitHub gives you a one-time code to enter in your browser.</p>{!githubDeviceFlow ? <button className="btn-main" onClick={beginGitHubDeviceFlow} disabled={githubBusy || !Capacitor.isNativePlatform()}>{githubBusy?'Starting…':'Continue with GitHub'}</button> : <><div style={{padding:14,border:'1px solid #30445b',background:'rgba(69,126,183,.09)',borderRadius:12,textAlign:'center'}}><div style={{fontSize:10,color:'#91a8c3',letterSpacing:1}}>YOUR ONE-TIME CODE</div><div style={{fontSize:27,fontWeight:800,letterSpacing:3,margin:'8px 0',color:'#e5efff'}}>{githubDeviceFlow.userCode}</div><button className="pill" onClick={()=>navigator.clipboard?.writeText(githubDeviceFlow.userCode)}>Copy code</button><div style={{fontSize:10,color:'#8b949e',marginTop:9}}>Enter this code in the GitHub page opened by Hyecode.</div></div><button className="btn-main" onClick={completeGitHubDeviceFlow} disabled={githubBusy}>{githubBusy?'Waiting for GitHub authorization…':'I entered the code — check authorization'}</button><button className="pill" onClick={()=>setGithubDeviceFlow(null)}>Cancel</button></>}</div> : <div style={{display:'grid',gap:9}}><p style={{fontSize:12,color:'#aeb7c4',lineHeight:1.65,margin:0}}>Use an existing fine-grained or classic personal access token. On Android, Hyecode validates it natively and can keep it encrypted on this device.</p><input type="password" autoComplete="off" value={githubToken} onChange={e=>setGithubToken(e.target.value)} placeholder="GitHub personal access token"/>{Capacitor.isNativePlatform() && <label style={{display:'flex',gap:8,alignItems:'center',fontSize:11,color:'#aeb7c4'}}><input type="checkbox" checked={githubPersistPat} onChange={e=>setGithubPersistPat(e.target.checked)}/> Keep token encrypted on this device</label>}<button className="btn-main" onClick={connectGitHub} disabled={githubBusy}>{githubBusy?'Connecting…':'Connect with token'}</button></div>}<div style={{fontSize:10,color:'#7f8b99',lineHeight:1.5}}>On Android, saved credentials are encrypted with an Android Keystore-backed key. Session-only PATs are not retained after the app session.</div></div> : <><div style={{padding:12,borderBottom:'1px solid #292d33',display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><div style={{flex:1,minWidth:120,fontSize:12}}><strong>{githubUser?.login}</strong><span style={{color:'#7b8796'}}> · {githubRepos.length} repositories</span></div><button className="pill" onClick={refreshGitHubRepos} disabled={githubBusy}><RefreshCw size={13}/> Refresh</button><button className="pill" onClick={disconnectGitHub}><Unplug size={13}/> Disconnect</button></div><div style={{padding:12,display:'grid',gap:8,borderBottom:'1px solid #292d33'}}><label style={{fontSize:11,color:'#9aa4b2'}}>Import destination parent path<input value={clonePath} onChange={e=>setClonePath(e.target.value)} style={{display:'block',width:'100%',boxSizing:'border-box',marginTop:5}}/></label><input value={githubRepoQuery} onChange={e=>setGithubRepoQuery(e.target.value)} placeholder="Filter repositories…"/></div><div style={{padding:10,overflowY:'auto',minHeight:100,flex:1}}>{githubRepos.filter(repo=>`${repo.full_name} ${repo.description||''}`.toLowerCase().includes(githubRepoQuery.toLowerCase())).map(repo=><div key={repo.id} style={{display:'flex',gap:8,alignItems:'center',padding:'10px 2px',borderBottom:'1px solid #202329'}}><div style={{flex:1,minWidth:0}}><strong style={{fontSize:12,overflowWrap:'anywhere'}}>{repo.full_name}</strong><div style={{fontSize:10,color:'#7e8998',marginTop:4}}>{repo.private?'Private':'Public'} · {repo.default_branch} · {repo.language||'Unknown language'}</div></div><button className="pill" onClick={()=>cloneGitHubRepo(repo)} disabled={githubBusy}><Download size={13}/> {Capacitor.isNativePlatform() ? 'Clone & Open' : 'Import Snapshot'}</button></div>)}{!githubRepos.length&&<div style={{padding:20,color:'#7e8998',fontSize:12}}>No repositories found. Refresh or check token permissions.</div>}</div><div style={{padding:10,borderTop:'1px solid #292d33',fontSize:10,color:'#d7b46a'}}>{Capacitor.isNativePlatform() ? 'Android uses a real Git clone with commit history and an origin remote. Git Center can stage, commit, fetch, pull and push changes.' : 'Browser import is a file snapshot only. It has no .git history and cannot push changes. Use the installed Android app to clone a real repository.'}</div></>}</div></div>}

      {activeOverlay === 'shareDestination' && <div className="overlay center-modal" style={{ zIndex: 2900 }} onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{ width: 'min(94vw,520px)', maxHeight: '84dvh', overflow: 'auto' }}><div className="modal-header"><div><h3>Send to Hyecode</h3><small style={{color:'#8b949e'}}>Complete selection · {pendingSharedTextRef.current.length.toLocaleString()} characters</small></div><button style={iconButtonStyle} onClick={() => setActiveOverlay(null)}><X size={17}/></button></div><div style={{padding:14,display:'flex',flexDirection:'column',gap:9}}><p style={{fontSize:11,color:'#aab3c0',lineHeight:1.5}}>Choose an existing project folder, create a new file in another directory, or start a new project. The received text remains available in this temporary workspace until you save it.</p>{workspacePath && <><strong style={{fontSize:10,color:'#79b8ff'}}>CURRENT PROJECT</strong><button className="pill" onClick={() => saveSharedSelectionInto(workspacePath)}><FolderOpen size={14}/> {workspacePath}</button>{files.filter(file => file.type === 'directory').map(folder => <button key={folder.id} className="pill" onClick={() => saveSharedSelectionInto(folder.path)}><FolderClosed size={14}/> {folder.path}</button>)}</>}{projectHistory.filter(path => path !== workspacePath).map(path => <button key={path} className="pill" onClick={() => saveSharedSelectionInto(path)}><FolderOpen size={14}/> Existing project · {path}</button>)}{workspacePath && files.some(file => file.type === 'file' && !file.binary && !file.unreadable && !file.temporary) && <><strong style={{fontSize:10,color:'#79b8ff',marginTop:6}}>EXISTING FILES · APPEND OR REPLACE</strong><div style={{display:'flex',flexDirection:'column',gap:7,maxHeight:220,overflowY:'auto'}}>{files.filter(file => file.type === 'file' && !file.binary && !file.unreadable && !file.temporary).map(file => <div key={file.id} style={{border:'1px solid #2c333d',borderRadius:9,padding:9,display:'flex',flexDirection:'column',gap:6}}><span style={{fontSize:11,overflowWrap:'anywhere'}}><FileTypeIcon name={file.name}/> {file.path}</span><div style={{display:'flex',gap:6}}><button className="pill" style={{flex:1,justifyContent:'center'}} onClick={() => saveSharedSelectionToFile(file,'append')}><Plus size={12}/> Append</button><button className="pill" style={{flex:1,justifyContent:'center'}} onClick={() => saveSharedSelectionToFile(file,'replace')}><Replace size={12}/> Replace</button></div></div>)}</div></> }<button className="pill" onClick={() => promptShareDestination(false)}><FilePlusFallback/> Create file in a directory…</button><button className="pill" onClick={() => promptShareDestination(true)}><FolderPlus size={14}/> Create new project…</button><button className="pill" style={{justifyContent:'center'}} onClick={() => setActiveOverlay(null)}>Keep editing in temporary workspace</button></div></div></div>}

      {activeOverlay === 'clipboard' && <div className="overlay" style={{ zIndex: 2750, alignItems: 'flex-end', justifyContent: 'center' }} onClick={() => setActiveOverlay(null)}><section onClick={event => event.stopPropagation()} style={{ width: '100%', maxHeight: '82dvh', minHeight: 260, display: 'flex', flexDirection: 'column', background: '#090a0c', color: '#d4d4d4', border: '1px solid #292d33', borderRadius: '16px 16px 0 0', overflow: 'hidden' }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 13, borderBottom: '1px solid #25282e' }}><strong><ClipboardList size={16} style={{ verticalAlign: 'middle', marginRight: 8 }}/>HYECode CLIPBOARD</strong><button style={iconButtonStyle} onClick={() => setActiveOverlay(null)}><X size={16}/></button></div><div style={{ padding: '8px 13px', color: '#8b949e', fontSize: 10 }}>Stored independently in IndexedDB. Entries are not limited to Gboard's clipboard length.</div>{clipboardError && <div style={{ padding: 10, color: '#e3b341', fontSize: 10 }}>{clipboardError}</div>}<div style={{ flex: 1, overflowY: 'auto' }}>{clipboardItems.map(entry => <div key={entry.id} style={{ padding: 12, borderTop: '1px solid #202329' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: '#8b949e', fontSize: 10 }}><span>{entry.action.toUpperCase()} · {new Date(entry.createdAt).toLocaleString()}</span><span>{entry.characters.toLocaleString()} characters</span></div><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 110, overflow: 'auto', fontSize: 11, color: '#d6deeb', margin: '8px 0' }}>{entry.text}</pre><div style={{ display: 'flex', gap: 7 }}><button className="pill" onClick={() => pasteInternalClipboard(entry)}><ClipboardList size={13}/> Paste</button><button className="pill" onClick={() => storeInternalClipboard(entry.text, 'copy')}><Copy size={13}/> Copy again</button><button className="pill" onClick={async () => { await deleteClipboardEntry(entry.id); refreshClipboard() }}><Trash2 size={13}/> Delete</button></div></div>)}{!clipboardItems.length && <div style={{ padding: 28, textAlign: 'center', color: '#858d98', fontSize: 12 }}>Your Hyecode clipboard is empty.</div>}</div></section></div>}

      {activeOverlay === 'problems' && <div className="overlay" style={{ zIndex: 2700, alignItems: 'flex-end', justifyContent: 'center' }} onClick={() => setActiveOverlay(null)}><section onClick={event => event.stopPropagation()} style={{ width: '100%', maxHeight: '82dvh', minHeight: 300, display: 'flex', flexDirection: 'column', background: '#090a0c', color: '#d4d4d4', border: '1px solid #292d33', borderRadius: '16px 16px 0 0', overflow: 'hidden', boxShadow: '0 -18px 60px rgba(0,0,0,.55)' }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 15px', borderBottom: '1px solid #25282e' }}><div style={{ display: 'flex', alignItems: 'center', gap: 9 }}><ProblemsNavIcon size={20}/><div><strong style={{ fontSize: 13 }}>PROBLEMS</strong></div></div><button style={iconButtonStyle} onClick={() => setActiveOverlay(null)}><X size={16}/></button></div><div style={{ flex: 1, overflowY: 'auto' }}>{visibleProblems.map(problem => <button key={problem.id} disabled={!problem.fileId} onClick={() => navigateToProblem(problem)} style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 10, alignItems: 'flex-start', padding: '11px 14px', border: 0, borderBottom: '1px solid #1a1d22', background: 'transparent', color: '#d5d9df', cursor: problem.fileId ? 'pointer' : 'default', opacity: problem.fileId ? 1 : .72 }}><span style={{ color: problem.severity === 'error' ? '#ff6b6b' : '#e3b341', fontSize: 10, fontWeight: 700, width: 47, flexShrink: 0 }}>{problem.severity.toUpperCase()}</span><span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 12, overflowWrap: 'anywhere' }}>{problem.message}</span><span style={{ display: 'block', fontSize: 10, color: '#aab7c8', marginTop: 5, overflowWrap: 'anywhere' }}><FileTypeIcon name={problem.fileName} size={11}/> {problem.filePath || problem.fileName} · line {problem.line}, column {problem.column}</span><span style={{ display: 'block', fontSize: 9, color: problem.fileId ? '#58a6ff' : '#777', marginTop: 4 }}>{problem.fileId ? 'Tap to open at this position' : `${problem.source} · source location unavailable`}</span></span><ChevronRight size={14} style={{ marginTop: 5, color: problem.fileId ? '#58a6ff' : '#555' }}/></button>)}{!visibleProblems.length && <div style={{ padding: 30, textAlign: 'center', color: '#7ee787', fontSize: 12 }}><CheckCircle2 size={22} style={{ display: 'block', margin: '0 auto 10px' }}/>No problems detected.</div>}</div></section></div>}

      {activeOverlay === 'zipExtract' && <div className="overlay center-modal" style={{zIndex:3100}} onClick={() => !zipExtractBusy && setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{width:'min(94vw,460px)',padding:16}}><div className="modal-header"><div><h3>Extract archive</h3><small style={{color:'#8b949e'}}>{zipTarget?.name || 'Archive'}</small></div><button className="icon-button" onClick={() => !zipExtractBusy && setActiveOverlay(null)} disabled={zipExtractBusy}><X size={17}/></button></div><p style={{fontSize:11,color:'#aab3c0',lineHeight:1.55}}>Choose where to extract the files. The original archive stays untouched. Existing files will never be silently overwritten.</p>{zipExtractBusy ? <div style={{padding:'12px 0'}}><strong style={{fontSize:12}}>Extracting…</strong><div style={{fontSize:10,color:'#9aa4b2',marginTop:6}}>{zipExtractProgress.filesExtracted || 0} files · {zipExtractProgress.currentEntry || 'Preparing archive'}</div><div style={{height:5,background:'#282e36',borderRadius:9,marginTop:10,overflow:'hidden'}}><div style={{height:'100%',width:'100%',background:'#58a6ff',animation:'hyeZipProgress 1.2s ease-in-out infinite alternate'}}/></div></div> : <div style={{display:'grid',gap:8}}><button className="pill" onClick={() => extractZipArchive('here')}><FolderOpen size={15}/> Extract here</button><button className="pill" onClick={() => extractZipArchive('new-folder')}><FolderPlus size={15}/> Extract into a new folder</button><button className="pill" onClick={() => extractZipArchive('choose')}><FolderTree size={15}/> Choose destination…</button></div>}{zipExtractError && <p style={{color:'#ff8178',fontSize:11,whiteSpace:'pre-wrap'}}>{zipExtractError}</p>}</div></div>}
      {activeOverlay === 'zipExtracted' && <div className="overlay center-modal" style={{zIndex:3100}} onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{width:'min(94vw,460px)',padding:16}}><div className="modal-header"><h3>Extraction complete</h3><button className="icon-button" onClick={() => setActiveOverlay(null)}><X size={17}/></button></div><p style={{fontSize:12,color:'#c5ceda'}}>Your files were extracted successfully. Would you like to open this folder as a Hyecode project?</p><div style={{fontSize:10,color:'#8b949e',overflowWrap:'anywhere',padding:'8px 0'}}>{zipExtractedPath}</div><div style={{display:'flex',gap:8}}><button className="btn-main" style={{flex:1}} onClick={openExtractedProject}><FolderOpen size={14}/> Open in Hyecode</button><button className="pill" onClick={() => setActiveOverlay(null)}>Later</button></div></div></div>}
      {activeOverlay === 'search' && <div className="overlay center-modal" style={{ zIndex: 2800 }} onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{ width: 'min(94vw, 720px)', maxHeight: '88dvh', display: 'flex', flexDirection: 'column' }}><div className="modal-header"><h3>Search & Replace</h3><X size={18} onClick={() => setActiveOverlay(null)}/></div><div style={{ padding: 12, display: 'grid', gap: 8, borderBottom: '1px solid #292d33' }}><input value={globalSearch} onChange={event => setGlobalSearch(event.target.value)} placeholder="Find..." autoFocus/><input value={globalReplace} onChange={event => setGlobalReplace(event.target.value)} placeholder="Replace with..."/><div style={{ display: 'flex', gap: 8 }}><button className="btn-main" onClick={replaceAcrossProject} disabled={!globalSearch}>Replace all</button></div></div><div style={{ overflowY: 'auto', minHeight: 100, flex: 1 }}>{projectSearchResults.map(result => <button key={result.id} onClick={() => { openTab(result.fileId); setActiveOverlay(null); window.setTimeout(() => { editorRef.current?.setPosition({ lineNumber: result.line, column: result.column }); editorRef.current?.revealPositionInCenter({ lineNumber: result.line, column: result.column }); }, 100) }} style={{ width: '100%', textAlign: 'left', border: 0, borderBottom: '1px solid #222', background: 'transparent', color: '#ddd', padding: '9px 12px', cursor: 'pointer' }}><div style={{ fontSize: 10, color: '#aaa', marginBottom: 4 }}>{result.fileName}:{result.line}</div><div style={{ fontSize: 11, whiteSpace: 'pre-wrap' }}>{result.text}</div></button>)}</div></div></div>}

      {activeOverlay === 'palette' && <div className="overlay center-modal" style={{ zIndex: 2900 }} onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{ width: 'min(92vw, 560px)', maxHeight: '75dvh', display: 'flex', flexDirection: 'column' }}><div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: 12, borderBottom: '1px solid #292d33' }}><Command size={17}/><input autoFocus value={paletteQuery} onChange={event => setPaletteQuery(event.target.value)} placeholder="Type a command…" style={{ flex: 1 }}/><X size={16} onClick={() => setActiveOverlay(null)} style={{ cursor: 'pointer' }}/></div><div style={{ overflowY: 'auto' }}>{[{id:'save',label:'Save files'},{id:'search',label:'Search in project'},{id:'problems',label:'Open Problems panel'},{id:'console',label:'Open Console'},{id:'explorer',label:'Open Explorer'},{id:'preview',label:'Run HTML preview'},{id:'format',label:'Format active file'},{id:'newfile',label:'Create new file'},{id:'ai',label:'Open HYE Workspace'}].filter(command => command.label.toLowerCase().includes(paletteQuery.toLowerCase())).map(command => <button key={command.id} onClick={() => runPaletteCommand(command)} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px', border: 0, borderBottom: '1px solid #202329', background: 'transparent', color: '#ddd', cursor: 'pointer' }}><span style={{ fontSize: 12 }}>{command.label}</span></button>)}</div></div></div>}

      {showPermissionNotice && <div className="overlay center-modal" style={{ zIndex: 5000, background: 'rgba(0,0,0,.82)' }}><div className="modal-content" style={{ width: 'min(92vw, 460px)', border: '1px solid #3a3d43' }}><div className="modal-header"><h3>Allow storage access</h3></div><div style={{ padding: 18, color: '#c4c8ce', fontSize: 12, lineHeight: 1.7 }}><p>Hyecode needs Android file-management access to open, create, edit, rename and save project files in shared storage.</p><p style={{ color: '#8b949e' }}>On Android 11 and newer, allow <strong>All files access</strong> in the system prompt. If you skipped it, open Settings → Apps → Hyecode → Special app access → All files access and enable it. Android may label storage permissions differently on older versions.</p><button className="btn-main" style={{ width: '100%', marginTop: 8 }} onClick={closePermissionNotice}>Continue</button></div></div></div>}

      {!showPermissionNotice && recoveryAvailable && !workspacePath && <div className="overlay center-modal" style={{ zIndex: 4900 }}><div className="modal-content" style={{ width: 'min(92vw, 460px)' }}><div className="modal-header"><h3>Recover unsaved work?</h3><X size={18} onClick={() => { setRecoveryAvailable(false); recoverySnapshotRef.current = null; safeStorage.set('hye_recovery', null); clearWorkspaceRecovery().catch(() => {}) }}/></div><div style={{ padding: 16, color: '#aaa', fontSize: 12 }}>A recovery snapshot was found on this device.</div><div style={{ padding: 16, display: 'flex', gap: 8 }}><button className="btn-main" onClick={recoverWorkspace}>Recover session</button><button className="pill" onClick={() => { setRecoveryAvailable(false); recoverySnapshotRef.current = null; safeStorage.set('hye_recovery', null); clearWorkspaceRecovery().catch(() => {}) }}>Discard</button></div></div></div>}

      {activeOverlay === 'error' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()}><div className="modal-header"><h3 style={{ color: '#f85149' }}>{previewErrors.length} Errors</h3><X size={18} onClick={() => setActiveOverlay(null)} /></div><div style={{ padding: 16, overflowY: 'auto' }}>{previewErrors.map((error, index) => <div key={`${error}-${index}`} style={{ marginBottom: 12, padding: 12, background: 'rgba(248,81,73,.1)', borderLeft: '3px solid #f85149', fontSize: 12, color: '#ffa198' }}>{error}</div>)}</div></div></div>}

         {activeOverlay === 'tabs' && <div className="overlay center-modal" onClick={() => setActiveOverlay(null)}><div className="modal-content" onClick={event => event.stopPropagation()} style={{ maxWidth: 300 }}><div className="modal-header"><h3>Tab Options</h3><X size={18} onClick={() => setActiveOverlay(null)} /></div><div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}><div className="pill" onClick={closeAllSaved}>Close All Saved</div><div className="pill danger" onClick={closeAll}>Close All</div></div></div></div>}

      {activeOverlay === 'console' && <DebugConsolePanel entries={filteredEntries} allEntries={debugEntries} counts={counts} filter={consoleFilter} setFilter={setConsoleFilter} search={consoleSearch} setSearch={setConsoleSearch} input={consoleInput} setInput={setConsoleInput} onSubmit={sendConsoleCommand} onClear={clearConsole} busy={consoleBusy} preserve={preserveConsole} setPreserve={setPreserveConsole} tab={debugTab} setTab={setDebugTab} expanded={expandedEntryIds} setExpanded={setExpandedEntryIds} onClose={() => setActiveOverlay(null)} running={previewRunning} setStatus={setStatus} />}

      <div className="overlay" style={{ display: activeOverlay === 'preview' ? 'flex' : 'none', flexDirection: 'column', position: 'fixed', inset: 0, zIndex: 2000, background: '#000' }}><div style={{ padding: 12, background: '#111', borderBottom: '1px solid #333', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><PlayCircle size={16} /> Preview</span><X size={20} onClick={() => { setActiveOverlay(null); setStatus('Preview closed') }} style={{ cursor: 'pointer' }} /></div><div style={{ flex: 1, overflow: 'auto', display: 'flex', justifyContent: 'center', background: '#17191d' }}><iframe ref={iframeRef} title="Preview" srcDoc={previewHtml} style={{ flex: 1, width: '100%', minHeight: '100%', border: 'none', background: '#fff' }} sandbox="allow-scripts" /></div></div>

      <div style={{ position: 'fixed', left: 8, bottom: 4, zIndex: 5, fontSize: 10, color: '#555', pointerEvents: 'none' }}>{status}</div>

      {showBrandSplash && <BrandSplash />}

    </div>
  )
}

const DebugConsolePanel = ({ entries, allEntries, counts, filter, setFilter, search, setSearch, input, setInput, onSubmit, onClear, busy, preserve, setPreserve, tab, setTab, expanded, setExpanded, onClose, running, setStatus }) => {
  const endRef = useRef(null)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [entries.length])
  const toggleExpanded = (id) => setExpanded(previous => { const next = new Set(previous); next.has(id) ? next.delete(id) : next.add(id); return next })
  const exportSession = (format) => {
    const records = Array.isArray(allEntries) ? allEntries : []
    const exportedAt = new Date()
    const stamp = exportedAt.toISOString().replace(/[:.]/g, '-').replace(/Z$/, '')
    const fileName = `hyecode-debug-session-${stamp}.${format}`
    const lines = format === 'md'
      ? [
          '# Hyecode Debug Session',
          '',
          `- Exported: ${exportedAt.toLocaleString()}`,
          `- Entries: ${records.length}`,
          `- Errors: ${counts.errors}`,
          `- Warnings: ${counts.warnings}`,
          `- Logs: ${counts.logs}`,
          '',
          '---',
          '',
          ...records.flatMap((entry, index) => {
            const message = String(entry.message ?? '(empty message)')
            const detail = entry.stack ? `\n\n**Stack / details**\n\n\`\`\`text\n${String(entry.stack).replace(/\`\`\`/g, '\`\`\u200b\`')}\n\`\`\`` : ''
            return [`## ${index + 1}. ${String(entry.kind || 'log').toUpperCase()} · ${entry.time || new Date(entry.timestamp || 0).toLocaleTimeString()}`, '', message.split('\n').map(line => `> ${line}`).join('\n'), detail, '']
          })
        ]
      : [
          'HYECODE DEBUG SESSION',
          `Exported: ${exportedAt.toLocaleString()}`,
          `Entries: ${records.length} | Errors: ${counts.errors} | Warnings: ${counts.warnings} | Logs: ${counts.logs}`,
          '='.repeat(72),
          '',
          ...records.flatMap((entry, index) => [
            `[${index + 1}] ${String(entry.kind || 'log').toUpperCase()} | ${entry.time || new Date(entry.timestamp || 0).toLocaleTimeString()}`,
            String(entry.message ?? '(empty message)'),
            ...(entry.stack ? ['', 'STACK / DETAILS:', String(entry.stack)] : []),
            '-'.repeat(72),
            ''
          ])
        ]
    const content = lines.join('\n')
    const mimeType = format === 'md' ? 'text/markdown' : 'text/plain'
    if (Capacitor.isNativePlatform()) {
      OpenFileBridge.saveDownload({ fileName, content, mimeType }).then(() => setStatus(`Debug session saved to Downloads as ${fileName}`)).catch(error => setStatus(`Could not save debug session: ${error?.message || 'Unknown error'}`))
      setExportMenuOpen(false)
      return
    }
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    setExportMenuOpen(false)
  }
  const typeColor = (kind) => ({ error: '#ff6b6b', exception: '#ff6b6b', warn: '#e3b341', info: '#79c0ff', debug: '#a5a5a5', command: '#d2a8ff', result: '#7ee787', system: '#58a6ff' }[kind] || '#c9d1d9')
  return (
    <div className="overlay" style={{ zIndex: 2600, alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <section onClick={event => event.stopPropagation()} style={{ width: '100%', height: 'min(78dvh, 720px)', minHeight: 300, display: 'flex', flexDirection: 'column', background: '#08090b', color: '#d4d4d4', border: '1px solid #292d33', borderBottom: 0, borderRadius: '16px 16px 0 0', boxShadow: '0 -18px 60px rgba(0,0,0,.55)', fontFamily: 'JetBrains Mono, ui-monospace, monospace', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '12px 14px', borderBottom: '1px solid #25282e', background: '#0d0f12' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}><Terminal size={18} color="#58a6ff" /><div><div style={{ fontSize: 13, fontWeight: 700 }}>DEBUG CONSOLE</div></div></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <button title="Download this session" aria-label="Download this session" aria-expanded={exportMenuOpen} onClick={() => setExportMenuOpen(value => !value)} style={iconButtonStyle}><Download size={15} /></button>
            {exportMenuOpen && <div role="menu" style={{ position: 'absolute', right: 0, top: 'calc(100% + 7px)', zIndex: 20, minWidth: 158, padding: 5, border: '1px solid #303640', borderRadius: 9, background: '#11151b', boxShadow: '0 10px 28px rgba(0,0,0,.45)' }}>
              <button role="menuitem" onClick={() => exportSession('md')} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 10px', border: 0, borderRadius: 6, background: 'transparent', color: '#dce5ef', textAlign: 'left', fontSize: 11 }}><FileText size={14} /> Download Markdown (.md)</button>
              <button role="menuitem" onClick={() => exportSession('txt')} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 10px', border: 0, borderRadius: 6, background: 'transparent', color: '#dce5ef', textAlign: 'left', fontSize: 11 }}><FileText size={14} /> Download text (.txt)</button>
            </div>}
          </div>
          <button title="Clear" onClick={onClear} style={iconButtonStyle}><Trash2 size={15} /></button>
          <button title="Close" onClick={onClose} style={iconButtonStyle}><X size={17} /></button>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', borderBottom: '1px solid #202329', overflowX: 'auto' }}>
        {[['console', 'Console'], ['errors', `Errors ${counts.errors}`], ['warn', `Warnings ${counts.warnings}`], ['log', `Logs ${counts.logs}`]].map(([value, label]) => <button key={value} onClick={() => setFilter(value)} style={{ ...smallTabStyle, color: filter === value ? '#58a6ff' : '#858b95', borderColor: filter === value ? '#23558c' : 'transparent', background: filter === value ? '#101d2b' : 'transparent' }}>{label}</button>)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid #202329' }}><Search size={14} color="#737984" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Filter console messages…" style={consoleInputStyle} /></div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
        {entries.length === 0 ? <div style={{ padding: '30px 18px', color: '#656b75', fontSize: 12, textAlign: 'center' }}>No messages yet.</div> : entries.map(entry => <div key={entry.id} style={{ borderBottom: '1px solid #171a1f', background: ['error', 'exception'].includes(entry.kind) ? 'rgba(248,81,73,.055)' : entry.kind === 'warn' ? 'rgba(227,179,65,.035)' : 'transparent' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 12px', fontSize: 11, lineHeight: 1.5 }}>
            <span style={{ color: '#606773', flexShrink: 0, fontSize: 10, paddingTop: 1 }}>{entry.time}</span>
            <span style={{ color: typeColor(entry.kind), fontWeight: 700, minWidth: 50, flexShrink: 0 }}>{entry.kind.toUpperCase()}</span>
            <div style={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: typeColor(entry.kind) }}>{entry.message || '(empty message)'}</div>
            {(entry.stack || String(entry.message || '').length > 100) && <button onClick={() => toggleExpanded(entry.id)} style={{ ...iconButtonStyle, padding: 3 }}>{expanded.has(entry.id) ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</button>}
          </div>
          {expanded.has(entry.id) && <pre style={{ margin: '0 12px 10px 90px', padding: 10, background: '#050607', color: '#9da7b3', fontSize: 10, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', borderRadius: 5 }}>{entry.stack || entry.message}</pre>}
        </div>)}
        <div ref={endRef} />
      </div>
      <form onSubmit={onSubmit} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, borderTop: '1px solid #292d33', background: '#0d0f12' }}>
        <span style={{ color: '#7ee787', fontSize: 16 }}>›</span><input value={input} onChange={event => setInput(event.target.value)} placeholder="Evaluate..." style={{ ...consoleInputStyle, flex: '1 1 0%', width: 0, minWidth: 0, fontSize: 12 }} /><button type="submit" disabled={busy} className="btn-main" style={{ flex: '0 0 auto', width: 'auto', padding: '8px 12px', minWidth: 65 }}>{busy ? 'Running…' : 'Run'}</button>
      </form>
      </section>
    </div>
  )
}

const iconButtonStyle = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #292d33', background: '#111418', color: '#9da5b1', borderRadius: 6, padding: 6, cursor: 'pointer' }
const smallTabStyle = { border: '1px solid transparent', borderRadius: 6, padding: '6px 9px', fontSize: 10, whiteSpace: 'nowrap', cursor: 'pointer' }
const consoleInputStyle = { flex: '1 1 0%', width: 0, minWidth: 0, outline: 'none', border: '1px solid #292d33', borderRadius: 6, padding: '9px 10px', background: '#070809', color: '#e6edf3', fontFamily: 'inherit', fontSize: 11, boxSizing: 'border-box' }

const HyeEditor = () => <ErrorBoundary><HyeEditorCore /></ErrorBoundary>

export default HyeEditor
