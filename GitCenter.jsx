import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { GitBranch, GitCommit, GitPullRequest, RefreshCw, X, ArrowUpRight, ArrowDown, ArrowUp, AlertTriangle, CheckCircle2, CircleDot, ShieldCheck, ChevronRight, ChevronDown, History, GitFork, Link2, Loader2, Copy, ExternalLink, Download, FileText, Plus } from 'lucide-react'
import { getGitGuidance, parseGitCommand, gitErrorKind } from './gitIntelligence.js'

const GitBridge = registerPlugin('GitBridge')
const OpenFileBridge = registerPlugin('OpenFileBridge')
const keyFor = path => `hyecode_git_history:${String(path || 'workspace')}`
const safeReadHistory = path => { try { const value = JSON.parse(localStorage.getItem(keyFor(path)) || '[]'); return Array.isArray(value) ? value.slice(-40) : [] } catch { return [] } }
const safeWriteHistory = (path, value) => { try { localStorage.setItem(keyFor(path), JSON.stringify(value.slice(-40))) } catch {} }
const shortPath = value => String(value || '').replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/')
const pathList = values => (values || []).length ? values.join(', ') : 'none'
const redactSensitive = value => String(value || '')
  .replace(/(https?:\/\/)[^/@\s:]+:[^/@\s]+@/gi, '$1[credentials]@')
  .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[github-token]')
  .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[github-token]')

function statusResponse(snapshot) {
  if (!snapshot?.repoExists) return snapshot?.message || 'This folder is not a Git repository.'
  const staged = [...(snapshot.staged || [])]
  const modified = [...(snapshot.modified || [])]
  const untracked = [...(snapshot.untracked || [])]
  const deleted = [...(snapshot.deleted || [])]
  const conflicts = [...(snapshot.conflicting || [])]
  const lines = [
    `On branch ${snapshot.branch || '(unknown)'}`,
    snapshot.hasUpstream ? `Tracking ${snapshot.upstream || 'remote branch'}${snapshot.ahead || snapshot.behind ? ` · ahead ${snapshot.ahead || 0}, behind ${snapshot.behind || 0}` : ' · up to date'}` : (snapshot.remoteUrl ? 'No upstream branch is configured.' : 'No remote is configured.'),
    '',
    `Staged (${staged.length}): ${pathList(staged)}`,
    `Modified (${modified.length}): ${pathList(modified)}`,
    `Untracked (${untracked.length}): ${pathList(untracked)}`,
    `Deleted (${deleted.length}): ${pathList(deleted)}`,
    `Conflicts (${conflicts.length}): ${pathList(conflicts)}`,
    `Repository state: ${snapshot.repositoryState || 'SAFE'}`,
  ]
  if (snapshot.lastCommit) lines.push('', `Last commit: ${snapshot.lastCommit.shortId} · ${snapshot.lastCommit.message}`)
  return lines.join('\n')
}

function operationResponse(action, result) {
  if (action === 'inspect') {
    if (result.remotes?.length) return `${statusResponse(result)}\n\nRemotes:\n${result.remotes.map(item => `  ${item.name}  ${item.url}`).join('\n')}`
    return statusResponse(result)
  }
  if (action === 'diff') return result.diff ? `${result.files} file(s) changed\n\n${result.diff}` : 'No diff. The selected working-tree or staged changes are empty.'
  if (action === 'log') return (result.commits || []).map((commit, index) => `${commit.shortId}  ${commit.message}\n    ${commit.author} · ${new Date(Number(commit.timestamp || 0) * 1000).toLocaleString()}`).join('\n\n') || 'No commits yet.'
  if (action === 'reflog') return (result.reflog || []).map((entry, index) => `${entry.selector || `HEAD@{${index}}`}  ${entry.shortId}  ${entry.comment}\n    ${entry.author || 'Unknown author'} · ${new Date(Number(entry.timestamp || 0) * 1000).toLocaleString()}`).join('\n\n') || 'No local reflog entries are available.'
  if (action === 'branches') return (result.branches || []).map(branch => `${branch.current ? '* ' : '  '}${branch.name}`).join('\n') || 'No local branches found.'
  if (action === 'stash' && result.stashes) return result.stashes.map((stash, index) => `${index}: ${stash.message} · ${stash.id.slice(0, 8)}`).join('\n') || 'No stashes are stored.'
  if (action === 'push' && result.updates?.length) return `${result.message}\n${result.updates.join('\n')}`
  if (action === 'advanced') {
    if (result.cleanedPaths) return `${result.message}\n${result.cleanedPaths.map(path => `  ${path}`).join('\n') || '(no matching untracked paths)'}\n\n${statusResponse(result)}`
    if (result.tags) return result.tags.map(tag => `${tag.name}  ${String(tag.id || '').slice(0, 8)}`).join('\n') || 'No tags found.'
    if (result.configEntries) return result.configEntries.join('\n') || 'No repository configuration entries found.'
    if (result.configKey !== undefined) return `${result.configKey} = ${result.configValue || '(not set)'}`
    if (result.remoteUrlResult !== undefined) return result.remoteUrlResult || 'No URL is configured for that remote.'
    if (result.operationStatus) return `${result.message || result.operationStatus} · ${result.operationStatus}\n\n${statusResponse(result)}`
  }
  const extras = [result.mergeStatus, result.rebaseStatus].filter(Boolean).join(' · ')
  return `${result.message || 'Git operation completed.'}${extras ? `\n${extras}` : ''}\n\n${statusResponse(result)}`
}

export default function GitCenter({ workspacePath, githubToken, githubUser, githubRepos = [], gitIdentity = {}, onSaveGitIdentity, onClose, onOpenGitHub }) {
  const [snapshot, setSnapshot] = useState(null)
  const [busy, setBusy] = useState(false)
  const [command, setCommand] = useState('')
  const [history, setHistory] = useState(() => safeReadHistory(workspacePath))
  const [lastError, setLastError] = useState('')
  const [lastCommand, setLastCommand] = useState('')
  const [pendingConfirmation, setPendingConfirmation] = useState(null)
  const [selectedRepo, setSelectedRepo] = useState('')
  const [message, setMessage] = useState('')
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [branchMenuOpen, setBranchMenuOpen] = useState(false)
  const [branchItems, setBranchItems] = useState([])
  const [branchName, setBranchName] = useState('')
  const [creatingBranch, setCreatingBranch] = useState(false)
  const [branchBusy, setBranchBusy] = useState(false)
  const [scrollAtBottom, setScrollAtBottom] = useState(false)
  const [identityName, setIdentityName] = useState(() => String(gitIdentity?.name || githubUser?.name || githubUser?.login || ''))
  const [identityEmail, setIdentityEmail] = useState(() => String(gitIdentity?.email || githubUser?.email || ''))
  const [identityExpanded, setIdentityExpanded] = useState(() => !gitIdentity?.name || !gitIdentity?.email)
  const inputRef = useRef(null)
  const endRef = useRef(null)
  const mainRef = useRef(null)
  const nativeAvailable = Capacitor.isNativePlatform()
  const guidance = useMemo(() => getGitGuidance(snapshot, { error: lastError, lastCommand, gitIdentity }), [snapshot, lastError, lastCommand, gitIdentity])

  useEffect(() => {
    const stored = safeReadHistory(workspacePath)
    setHistory(stored)
    const previous = [...stored].reverse().find(item => item.kind === 'command')
    setLastCommand(previous?.command || '')
    setLastError([...stored].reverse().find(item => item.error)?.response || '')
  }, [workspacePath])

  useEffect(() => { safeWriteHistory(workspacePath, history) }, [workspacePath, history])
  useEffect(() => {
    setIdentityName(String(gitIdentity?.name || githubUser?.name || githubUser?.login || ''))
    setIdentityEmail(String(gitIdentity?.email || githubUser?.email || ''))
    if (!gitIdentity?.name || !gitIdentity?.email) setIdentityExpanded(true)
  }, [gitIdentity?.name, gitIdentity?.email, githubUser?.name, githubUser?.email, githubUser?.login])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [history.length, busy])

  const appendEntry = (cmd, response, ok = true, extra = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const safeCommand = redactSensitive(cmd)
    const safeResponse = redactSensitive(response)
    setHistory(previous => [...previous, { id, kind: 'command', command: safeCommand, response: safeResponse, ok, error: !ok, createdAt: Date.now(), ...extra }].slice(-40))
    setLastCommand(safeCommand)
    setLastError(ok ? '' : safeResponse)
  }

  const exportGitSession = (format) => {
    const records = Array.isArray(history) ? history : []
    const exportedAt = new Date()
    const stamp = exportedAt.toISOString().replace(/[:.]/g, '-').replace(/Z$/, '')
    const projectName = String(workspacePath || 'workspace').replace(/\\/g, '/').split('/').filter(Boolean).pop() || 'workspace'
    const safeProjectName = projectName.replace(/[^a-z0-9._-]+/gi, '-').slice(0, 48) || 'workspace'
    const fileName = `hyecode-git-session-${safeProjectName}-${stamp}.${format}`
    const lines = format === 'md'
      ? [
          '# Hyecode Git Center Session',
          '',
          `- Workspace: ${safeProjectName}`,
          `- Exported: ${exportedAt.toLocaleString()}`,
          `- Operations: ${records.length}`,
          `- Successful: ${records.filter(item => item.ok).length}`,
          `- Failed: ${records.filter(item => !item.ok).length}`,
          '',
          '---',
          '',
          ...records.flatMap((item, index) => {
            const date = new Date(Number(item.createdAt || 0))
            const commandText = redactSensitive(item.command || '(operation)')
            const responseText = redactSensitive(item.response || '(no response)')
            const reflog = item.reflogEntries?.length ? `\n\n**Reflog details**\n\n${item.reflogEntries.map(entry => `- ${entry.shortId || entry.id}: ${redactSensitive(entry.comment || '')} · ${entry.author || 'Unknown author'}`).join('\n')}` : ''
            return [`## ${index + 1}. ${item.ok ? 'SUCCESS' : 'FAILED'} · ${Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Unknown time'}`, '', '**Command / operation**', '', '```bash', commandText.replace(/```/g, '`\u200b``'), '```', '', '**Response**', '', '```text', responseText.replace(/```/g, '`\u200b``'), '```', reflog, '', '---', '']
          })
        ]
      : [
          'HYECODE GIT CENTER SESSION',
          `Workspace: ${safeProjectName}`,
          `Exported: ${exportedAt.toLocaleString()}`,
          `Operations: ${records.length} | Successful: ${records.filter(item => item.ok).length} | Failed: ${records.filter(item => !item.ok).length}`,
          '='.repeat(72),
          '',
          ...records.flatMap((item, index) => [
            `[${index + 1}] ${item.ok ? 'SUCCESS' : 'FAILED'} | ${new Date(Number(item.createdAt || 0)).toLocaleString()}`,
            `COMMAND / OPERATION: ${redactSensitive(item.command || '(operation)')}`,
            '',
            'RESPONSE:',
            redactSensitive(item.response || '(no response)'),
            ...(item.reflogEntries?.length ? ['', 'REFLOG DETAILS:', ...item.reflogEntries.map(entry => `${entry.shortId || entry.id}: ${redactSensitive(entry.comment || '')} · ${entry.author || 'Unknown author'}`)] : []),
            '-'.repeat(72),
            ''
          ])
        ]
    const content = lines.join('\n')
    const mimeType = format === 'md' ? 'text/markdown' : 'text/plain'
    if (nativeAvailable) {
      OpenFileBridge.saveDownload({ fileName, content, mimeType }).then(() => setMessage(`Saved ${fileName} to Downloads.`)).catch(error => setMessage(error?.message || 'Could not save the Git session.'))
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

  const saveIdentity = () => {
    const name = identityName.trim()
    const email = identityEmail.trim()
    if (!name) { setMessage('Enter the name you want recorded as the Git author.'); setIdentityExpanded(true); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setMessage('Enter a valid commit email. A verified GitHub address or GitHub noreply address is suitable.'); setIdentityExpanded(true); return }
    onSaveGitIdentity?.({ name, email })
    setIdentityName(name)
    setIdentityEmail(email)
    setIdentityExpanded(false)
    setMessage('Default Git identity saved. Existing repository-specific identities will be preserved.')
  }

  const inspect = async () => {
    if (!nativeAvailable) throw new Error('The local Git engine runs in the Android app. Open this workspace in the installed Hyecode app to operate on its real .git repository.')
    if (!workspacePath) throw new Error('Open a project workspace before using Git Center.')
    const result = await GitBridge.inspect({ path: workspacePath })
    setSnapshot(result)
    return result
  }

  useEffect(() => {
    let active = true
    const firstInspect = async () => {
      if (!workspacePath || !nativeAvailable) return
      setBusy(true)
      try {
        const result = await GitBridge.inspect({ path: workspacePath })
        if (active) setSnapshot(result)
      } catch (error) {
        if (active) setMessage(error?.message || 'Git status could not be read.')
      } finally { if (active) setBusy(false) }
    }
    firstInspect()
    return () => { active = false }
  }, [workspacePath, nativeAvailable])

  const refreshStatus = async () => {
    setBusy(true); setMessage('')
    try { const result = await inspect(); setMessage(result.repoExists ? 'Repository state refreshed.' : 'No Git repository is initialized in this workspace.') }
    catch (error) { setMessage(error?.message || 'Git status could not be read.') }
    finally { setBusy(false) }
  }

  const runParsed = async parsed => {
    const args = { path: workspacePath, token: githubToken, ...(parsed.payload || {}) }
    if (parsed.action === 'commit') {
      if (gitIdentity?.name) args.name = gitIdentity.name
      if (gitIdentity?.email) args.email = gitIdentity.email
    }
    switch (parsed.action) {
      case 'init': return GitBridge.init(args)
      case 'inspect': return GitBridge.inspect(args)
      case 'stage': return GitBridge.stage({ ...args, updateOnly: parsed.payload?.updateOnly || false })
      case 'unstage': return GitBridge.unstage(args)
      case 'restore': return GitBridge.restore(args)
      case 'commit': return GitBridge.commit(args)
      case 'fetch': return GitBridge.fetch(args)
      case 'pull': return GitBridge.pull(args)
      case 'push': return GitBridge.push({ ...args, setUpstream: parsed.setUpstream || parsed.payload?.setUpstream })
      case 'remoteAdd': return GitBridge.addRemote(args)
      case 'config': return GitBridge.config(args)
      case 'branch': return GitBridge.branch(args)
      case 'branches': return GitBridge.branch({ ...args, action: 'list' })
      case 'merge': return GitBridge.merge(args)
      case 'rebase': return GitBridge.rebase(args)
      case 'stash': return GitBridge.stash(args)
      case 'diff': return GitBridge.diff(args)
      case 'log': return GitBridge.log(args)
      case 'reflog': return GitBridge.reflog(args)
      case 'advanced': return GitBridge.advanced(args)
      default: throw new Error('This Git operation has no native implementation. Nothing was executed.')
    }
  }

  const execute = async (raw, confirmed = false, suppliedParsed = null) => {
    const parsed = suppliedParsed || parseGitCommand(raw)
    if (!parsed.ok) {
      appendEntry(raw, parsed.reason, false, { category: 'input' })
      setMessage('Command was not executed.')
      return
    }
    if (parsed.action === 'commit' && snapshot?.repoExists) {
      const effectiveName = snapshot.userName || gitIdentity?.name
      const effectiveEmail = snapshot.userEmail || gitIdentity?.email
      if (!effectiveName || !effectiveEmail) {
        setIdentityExpanded(true)
        setMessage('Git needs both an author name and email. Complete Git Identity below; your current project identity will not be overwritten.')
        appendEntry(raw, 'Commit was not attempted because the author identity is incomplete.', false, { errorKind: 'identity' })
        return
      }
    }
    if (parsed.requiresConfirmation && !confirmed) {
      setPendingConfirmation(parsed)
      return
    }
    setPendingConfirmation(null)
    setBusy(true); setMessage('')
    try {
      if (!nativeAvailable) throw new Error('Real local Git operations require the Android Git engine. This browser session cannot read or modify the device repository.')
      if (!workspacePath) throw new Error('Open a project workspace first.')
      const result = await runParsed(parsed)
      if (parsed.action === 'diff' || parsed.action === 'log' || parsed.action === 'branches' || (parsed.action === 'stash' && result.stashes)) {
        try { const fresh = await GitBridge.inspect({ path: workspacePath }); setSnapshot(fresh) } catch {}
      } else if (result && typeof result.repoExists === 'boolean') setSnapshot(result)
      else await inspect()
      const response = operationResponse(parsed.action, result)
      appendEntry(raw, response, result.successful !== false, parsed.action === 'reflog' ? { reflogEntries: (result.reflog || []).filter(entry => entry.id && !/^0+$/.test(entry.id)).map(entry => ({ ...entry, comment: redactSensitive(entry.comment) })) } : {})
      setCommand('')
      setMessage(result.successful === false ? 'The operation did not finish cleanly. Review the state above.' : 'Command completed.')
    } catch (error) {
      const errorText = error?.message || 'Unknown Git error'
      const kind = gitErrorKind(errorText)
      appendEntry(raw, errorText, false, { errorKind: kind })
      setMessage('Git reported a problem. Recommendations have been recalculated from the repository state and error.')
      if (kind === 'non-fast-forward' || kind === 'diverged') {
        // A rejected push is not enough information to compare histories; fetch first.
        try { await GitBridge.fetch({ path: workspacePath, remote: 'origin', token: githubToken }) } catch {}
      }
      try { const fresh = await GitBridge.inspect({ path: workspacePath }); setSnapshot(fresh) } catch {}
    } finally { setBusy(false) }
  }

  const submit = () => { const raw = command.trim(); if (raw && !busy) execute(raw) }
  const fillCommand = value => { setCommand(value); setPendingConfirmation(null); requestAnimationFrame(() => inputRef.current?.focus()) }

  const linkRepository = async () => {
    const repo = githubRepos.find(item => String(item.id) === String(selectedRepo))
    if (!repo?.clone_url) return
    setBusy(true)
    try {
      await GitBridge.addRemote({ path: workspacePath, name: 'origin', url: repo.clone_url })
      // Fetch before generating recommendations. This reveals whether GitHub already
      // has commits/branches, avoiding a misleading first-push suggestion.
      try {
        const fetched = await GitBridge.fetch({ path: workspacePath, remote: 'origin', token: githubToken })
        setSnapshot(fetched)
        appendEntry(`git remote add origin ${repo.clone_url}`, `Linked ${repo.full_name} and fetched its remote refs. No files were uploaded.

${statusResponse(fetched)}`, true)
        setMessage('Remote linked and fetched. Recommendations now include the remote branch state.')
      } catch (fetchError) {
        const refreshed = await GitBridge.inspect({ path: workspacePath }).catch(() => null)
        if (refreshed) setSnapshot(refreshed)
        appendEntry(`git remote add origin ${repo.clone_url}`, `Remote linked, but its first fetch failed: ${fetchError?.message || 'Unknown fetch error'}. No files were uploaded.`, false)
        setMessage('The remote is linked, but fetch failed. Resolve the connection issue before publishing.')
      }
    } catch (error) { appendEntry('Link GitHub repository', error?.message || 'Remote could not be added.', false) }
    finally { setBusy(false) }
  }

  const loadBranches = async () => {
    if (!nativeAvailable || !workspacePath) return
    setBranchBusy(true)
    try {
      if (snapshot?.remoteUrl) {
        try {
          const fetched = await GitBridge.fetch({ path: workspacePath, remote: 'origin', token: githubToken })
          setSnapshot(fetched)
        } catch (fetchError) {
          setMessage(`Showing cached branches because the remote could not be refreshed: ${fetchError?.message || 'Fetch failed.'}`)
        }
      }
      const result = await GitBridge.branch({ path: workspacePath, action: 'list', all: true })
      setBranchItems((result.branches || []).filter(item => !item.name.endsWith('/HEAD')))
      setBranchMenuOpen(true)
    } catch (error) { setMessage(error?.message || 'Branches could not be loaded.') }
    finally { setBranchBusy(false) }
  }

  const switchBranch = async branch => {
    if (!branch || branch.current || branchBusy || busy) return
    setBranchBusy(true)
    try {
      const isRemote = Boolean(branch.remote)
      let result
      if (isRemote) {
        const remoteName = branch.remoteName || branch.name.split('/')[0]
        const localName = branch.remoteBranch || branch.name.slice(remoteName.length + 1)
        const alreadyLocal = branchItems.some(item => !item.remote && item.name === localName)
        if (alreadyLocal) {
          result = await GitBridge.branch({ path: workspacePath, action: 'switch', name: localName })
          result = await GitBridge.branch({ path: workspacePath, action: 'set-upstream', remote: remoteName, upstreamBranch: localName, localBranch: localName })
        } else {
          result = await GitBridge.branch({ path: workspacePath, action: 'create', name: localName, startPoint: branch.name, switchAfterCreate: true, trackRemote: remoteName })
        }
      } else {
        result = await GitBridge.branch({ path: workspacePath, action: 'switch', name: branch.name })
      }
      setSnapshot(result)
      setBranchItems((result.branches || []).filter(item => !item.name.endsWith('/HEAD')))
      setBranchMenuOpen(false)
      setMessage(`Switched to ${result.branch || branch.name}.`)
      appendEntry('Switch branch', `Now on ${result.branch || branch.name}.\n\n${statusResponse(result)}`, true)
    } catch (error) {
      const fresh = await GitBridge.inspect({ path: workspacePath }).catch(() => null)
      if (fresh) setSnapshot(fresh)
      setMessage(error?.message || 'Could not switch branches. Your current work has not been intentionally discarded.')
    } finally { setBranchBusy(false) }
  }

  const createBranch = async () => {
    const name = branchName.trim()
    if (!name || branchBusy || busy) return
    setBranchBusy(true)
    try {
      const result = await GitBridge.branch({ path: workspacePath, action: 'create', name, startPoint: snapshot?.branch || 'HEAD', switchAfterCreate: true })
      setSnapshot(result)
      setBranchItems((result.branches || []).filter(item => !item.name.endsWith('/HEAD')))
      setCreatingBranch(false)
      setBranchMenuOpen(false)
      setBranchName('')
      setMessage(`Created and switched to ${result.branch || name}.`)
      appendEntry('Create branch', `Created and switched to ${result.branch || name}.\n\n${statusResponse(result)}`, true)
    } catch (error) { setMessage(error?.message || 'Branch could not be created.') }
    finally { setBranchBusy(false) }
  }

  const handleMainScroll = event => {
    const el = event.currentTarget
    setScrollAtBottom(el.scrollTop + el.clientHeight >= el.scrollHeight - 32)
  }
  const jumpMain = () => {
    const el = mainRef.current
    if (!el) return
    el.scrollTo({ top: scrollAtBottom ? 0 : el.scrollHeight, behavior: 'smooth' })
  }

  const openGitHub = () => onOpenGitHub?.()
  const count = guidance.counts || { staged: 0, modified: 0, untracked: 0, deleted: 0, conflicts: 0, ahead: 0, behind: 0 }
  const connectedLabel = githubUser?.login ? `GitHub · ${githubUser.login}` : 'GitHub connected'

  return (
    <div className="git-center-overlay" role="dialog" aria-modal="true" aria-label="Git Center">
      <div className="git-center-shell">
        <header className="git-center-header">
          <div className="git-center-brand-mark"><GitBranch size={18}/></div>
          <div className="git-center-heading"><strong>Git Center</strong><small>{connectedLabel}</small></div>
          <div className="git-center-header-actions">
            <button type="button" onClick={refreshStatus} disabled={busy} title="Refresh local repository state"><RefreshCw size={15}/></button>
            <button type="button" onClick={onClose} title="Close Git Center"><X size={17}/></button>
          </div>
        </header>

        <div className="git-center-workspace-line">
          <div className="git-center-workspace-copy"><span>WORKSPACE</span><strong title={workspacePath}>{shortPath(workspacePath) || 'No workspace opened'}</strong></div>
          {snapshot?.repoExists && <button type="button" className="git-center-branch git-center-branch-trigger" onClick={branchMenuOpen ? () => setBranchMenuOpen(false) : loadBranches} disabled={branchBusy || busy} aria-expanded={branchMenuOpen}><GitBranch size={13}/>{snapshot.branch || 'detached'}<ChevronDown size={12}/></button>}
          {!snapshot?.repoExists && <div className="git-center-state-chip"><CircleDot size={12}/> {nativeAvailable ? 'Not initialized' : 'Android only'}</div>}
        </div>
        {branchMenuOpen && <div className="git-center-branch-menu">
          <div className="git-center-branch-menu-heading"><strong>Branches</strong><button type="button" onClick={loadBranches} disabled={branchBusy}><RefreshCw size={12}/></button></div>
          <div className="git-center-branch-list">{branchItems.map(item => <button type="button" key={`${item.remote ? 'remote' : 'local'}:${item.name}`} className={`${item.current ? 'current' : ''}${item.remote ? ' remote' : ''}`} onClick={() => switchBranch(item)} disabled={branchBusy || item.current}><GitBranch size={13}/><span>{item.name}</span>{item.remote && <small>Remote</small>}{item.current && <CheckCircle2 size={13}/>}</button>)}</div>
          {creatingBranch ? <div className="git-center-create-branch"><input value={branchName} onChange={event => setBranchName(event.target.value)} placeholder="New branch name" autoFocus onKeyDown={event => { if (event.key === 'Enter') createBranch() }}/><button type="button" onClick={createBranch} disabled={!branchName.trim() || branchBusy}>Create</button></div> : <button type="button" className="git-center-new-branch" onClick={() => setCreatingBranch(true)}><Plus size={13}/> Create new branch</button>}
        </div>}

        {!nativeAvailable && <div className="git-center-glass git-center-notice"><AlertTriangle size={17}/><div><strong>Local Git needs the Android app</strong><p>This browser view cannot access the device’s local .git directory. The command interface is available in the installed Android build.</p></div></div>}
        {!workspacePath && <div className="git-center-glass git-center-notice"><AlertTriangle size={17}/><div><strong>No project is open</strong><p>Open a project folder first. Git operates on that exact workspace and does not scan or change unrelated folders.</p></div></div>}

        {snapshot?.repoExists && <div className="git-center-status-strip" aria-label="Repository status">
          <span><b>{count.staged}</b> staged</span><span><b>{count.modified}</b> modified</span><span><b>{count.untracked}</b> untracked</span>
          {count.deleted > 0 && <span><b>{count.deleted}</b> deleted</span>}
          {count.conflicts > 0 && <span className="is-danger"><b>{count.conflicts}</b> conflicts</span>}
          {(count.ahead > 0 || count.behind > 0) && <span><b>↑{count.ahead} ↓{count.behind}</b></span>}
        </div>}

        <main ref={mainRef} onScroll={handleMainScroll} className="git-center-main">
          <section className="git-center-glass" style={{ padding: 13, display: 'grid', gap: 9 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 12 }}>Git author identity</strong>
                <p style={{ margin: '4px 0 0', color: '#8f9baa', fontSize: 10, lineHeight: 1.45 }}>
                  {gitIdentity?.name && gitIdentity?.email
                    ? `Default: ${gitIdentity.name} · ${gitIdentity.email}`
                    : 'Set this once. Git will use it only when a repository has no local author value.'}
                </p>
              </div>
              <button type="button" className="git-center-identity-toggle" style={{ flex: '0 0 auto', padding: '7px 9px', color: '#d9e8fa', background: 'rgba(93,134,183,.12)', border: '1px solid rgba(135,175,222,.2)', borderRadius: 20, fontSize: 9 }} onClick={() => setIdentityExpanded(value => !value)}>{identityExpanded ? 'Close' : 'Edit'}</button>
            </div>
            {identityExpanded && <div style={{ display: 'grid', gap: 8 }}>
              <label style={{ display: 'grid', gap: 4, color: '#9ba8b8', fontSize: 10 }}>Author name
                <input value={identityName} onChange={event => setIdentityName(event.target.value)} placeholder={githubUser?.name || githubUser?.login || 'Your name'} autoComplete="name" />
              </label>
              <label style={{ display: 'grid', gap: 4, color: '#9ba8b8', fontSize: 10 }}>Author email
                <input type="email" value={identityEmail} onChange={event => setIdentityEmail(event.target.value)} placeholder="name@example.com" autoComplete="email" />
              </label>
              {githubUser?.emailSource === 'verified-primary' && <small style={{ color: '#72c99b', fontSize: 10 }}>Imported from your verified primary GitHub email.</small>}
              {githubUser?.emailPermission === false && <small style={{ color: '#d8b66e', fontSize: 10 }}>GitHub did not provide email access. Grant Email addresses: Read to the token/app, or enter a commit email manually.</small>}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="primary" onClick={saveIdentity}>Save default identity</button>
                <small style={{ color: '#778391', fontSize: 9 }}>Commit emails can appear in public history.</small>
              </div>
            </div>}
          </section>
          {guidance.question && <section className={`git-center-glass git-center-question ${guidance.health === 'attention' ? 'attention' : ''}`}>
            <div className="git-center-question-icon"><AlertTriangle size={17}/></div>
            <div className="git-center-question-copy"><strong>{guidance.question.title}</strong><p>{guidance.question.body}</p>
              <div className="git-center-answer-pills">{guidance.question.options?.map(option => <button key={option.label} className={option.tone === 'danger' ? 'danger' : ''} type="button" onClick={() => fillCommand(option.value)}>{option.label}</button>)}</div>
              {gitErrorKind(lastError) === 'auth' && <button type="button" className="git-center-reconnect" onClick={openGitHub}><ExternalLink size={13}/> Reconnect GitHub</button>}
              {!snapshot?.remoteUrl && snapshot?.repoExists && githubRepos.length > 0 && <div className="git-center-link-repo"><select value={selectedRepo} onChange={event => setSelectedRepo(event.target.value)} aria-label="GitHub repository"><option value="">Choose a connected GitHub repository…</option>{githubRepos.map(repo => <option key={repo.id} value={String(repo.id)}>{repo.full_name}{repo.private ? ' · private' : ''}</option>)}</select><button type="button" onClick={linkRepository} disabled={!selectedRepo || busy}><Link2 size={13}/> Link</button></div>}
            </div>
          </section>}

          {snapshot?.repoExists && !snapshot.remoteUrl && githubRepos.length > 0 && !guidance.question && <section className="git-center-glass git-center-link-strip"><div><strong>Connect this local repository</strong><small>Choose which GitHub repository should be its origin. This does not upload files.</small></div><select value={selectedRepo} onChange={event => setSelectedRepo(event.target.value)}><option value="">Choose repository…</option>{githubRepos.map(repo => <option key={repo.id} value={String(repo.id)}>{repo.full_name}</option>)}</select><button type="button" onClick={linkRepository} disabled={!selectedRepo || busy}>Link</button></section>}

          <section className="git-center-guidance">
            <div className="git-center-guidance-heading"><span>{guidance.health === 'attention' ? 'NEEDS ATTENTION' : guidance.health === 'setup' ? 'NEXT SETUP STEP' : guidance.health === 'work' ? 'NEXT STEP' : 'SMART SUGGESTIONS'}</span><small>{busy ? 'Updating…' : snapshot?.repoExists ? 'Based on this repository' : 'Based on this folder'}</small></div>
            <strong>{guidance.title}</strong>
            <p>{guidance.description}</p>
          </section>

          <section className="git-center-compose">
            <div className="git-center-smart-pills" aria-label="Suggested Git commands">
              {guidance.suggestions.map((suggestion, index) => <button key={`${suggestion.command}-${index}`} className={`${suggestion.tone === 'primary' ? 'primary' : ''}`} type="button" onClick={() => fillCommand(suggestion.command)} title={suggestion.reason} disabled={busy}><span>{suggestion.label}</span><ArrowUpRight size={12}/></button>)}
            </div>
            <div className="git-center-command-bar">
              <span className="git-center-prompt">$</span>
              <input ref={inputRef} value={command} onChange={event => setCommand(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); submit() } }} placeholder="Enter a Git command…" autoComplete="off" autoCapitalize="off" spellCheck="false" disabled={busy || !workspacePath || !nativeAvailable}/>
              <button type="button" onClick={submit} disabled={busy || !command.trim() || !workspacePath || !nativeAvailable}>{busy ? <Loader2 size={15} className="git-center-spin"/> : <>Run <ArrowUpRight size={14}/></>}</button>
            </div>
            <div className="git-center-compose-hint">Suggestions fill this field. Review or edit the command, then press Run.</div>
          </section>

          <section className="git-center-chat" aria-live="polite">
            <div className="git-center-chat-toolbar">
              <div><strong>GIT ACTIVITY</strong><small>{history.length} retained operation{history.length === 1 ? '' : 's'}</small></div>
              <div className="git-center-export-wrap">
                <button type="button" className="git-center-export-button" title="Download Git session" aria-label="Download Git session" aria-expanded={exportMenuOpen} disabled={history.length === 0} onClick={() => setExportMenuOpen(value => !value)}><Download size={15}/></button>
                {exportMenuOpen && <div className="git-center-export-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => exportGitSession('md')}><FileText size={14}/> Download Markdown (.md)</button>
                  <button type="button" role="menuitem" onClick={() => exportGitSession('txt')}><FileText size={14}/> Download text (.txt)</button>
                </div>}
              </div>
            </div>
            {history.length === 0 ? <div className="git-center-empty"><GitCommit size={22}/><strong>Your Git activity will appear here</strong><p>Commands and their actual responses are recorded here. Nothing runs when you tap a suggestion.</p></div> : history.map(item => <article key={item.id} className={`git-center-entry ${item.ok ? '' : 'failed'}`}>
              <div className="git-center-entry-label"><span className="git-center-dot"/>{item.kind === 'command' ? 'COMMAND' : 'GIT CENTER'}<time>{new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>
              <div className="git-center-code-pill">{item.command}</div>
              <div className="git-center-response">{item.response}</div>
              {item.reflogEntries?.length > 0 && <div className="git-center-reflog-list">{item.reflogEntries.map((entry, index) => <div className="git-center-reflog-row" key={`${entry.id}-${index}`}><div><code>{entry.shortId}</code><span>{entry.comment || 'Reference movement'}</span><small>{entry.author || 'Unknown author'}</small></div><button type="button" onClick={() => fillCommand(`git branch recovery/${entry.shortId} ${entry.id}`)}>Prepare recovery branch</button></div>)}</div>}
            </article>)}
            <div ref={endRef}/>
          </section>
        </main>

        <button type="button" className="git-center-scroll-fab" onClick={jumpMain} aria-label={scrollAtBottom ? 'Scroll to top' : 'Scroll to bottom'} title={scrollAtBottom ? 'Scroll to top' : 'Scroll to bottom'}>{scrollAtBottom ? <ArrowUp size={17}/> : <ArrowDown size={17}/>}</button>

        {pendingConfirmation && <div className="git-center-confirm-backdrop">
          <section className="git-center-glass git-center-confirm" role="alertdialog" aria-modal="true">
            <AlertTriangle size={22}/><strong>{pendingConfirmation.confirmationTitle}</strong><p>{pendingConfirmation.confirmationBody}</p>
            <code>{pendingConfirmation.original}</code>
            <div><button type="button" onClick={() => setPendingConfirmation(null)}>Cancel</button><button type="button" className="danger" disabled={busy} onClick={() => execute(pendingConfirmation.original, true, pendingConfirmation)}>Confirm and run</button></div>
          </section>
        </div>}

        <footer className="git-center-footer">
          <span className={snapshot?.isClean ? 'clean' : snapshot?.repoExists ? 'changes' : ''}>{snapshot?.repoExists ? snapshot.isClean ? <><CheckCircle2 size={12}/> Working tree clean</> : <><CircleDot size={12}/> Local changes detected</> : <><CircleDot size={12}/> {nativeAvailable ? 'Local repository not initialized' : 'Android app required'}</>}</span>
          <span>{message || (busy ? 'Running a repository operation…' : 'Local Git · connected remote authentication')}</span>
        </footer>
      </div>
    </div>
  )
}
