const unique = values => [...new Set((values || []).filter(Boolean))]
const list = value => Array.isArray(value) ? value : []
const quote = value => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export const gitErrorKind = message => {
  const value = String(message || '').toLowerCase()
  if (/authentication failed|not authorized|auth fail|invalid username|bad credentials|http 401|http 403|permission to .* denied|invalid credentials|could not read username|authentication is required/.test(value)) return 'auth'
  if (/non-fast-forward|nonfastforward|rejected_remote_changed|fetch first|rejected.*(non-fast-forward|fetch first|nonfastforward)|failed to push some refs/.test(value)) return 'non-fast-forward'
  if (/no upstream|no tracking information|set the remote as upstream/.test(value)) return 'upstream'
  if (/remote .* not found|does not appear to be a git repository|repository not found|no such remote/.test(value)) return 'remote-not-found'
  if (/no remote|unknown host|not a valid remote/.test(value)) return 'remote'
  if (/conflict|could not apply|unmerged|needs merge|both modified|both added|both deleted/.test(value)) return 'conflict'
  if (/diverg|cannot fast-forward|not possible to fast-forward/.test(value)) return 'diverged'
  if (/identity unknown|please tell me who you are|user\.name|user\.email|author identity|author identity is incomplete|commit.*(name|email).*missing/.test(value)) return 'identity'
  if (/nothing to commit|no changes added to commit|nothing added to commit/.test(value)) return 'nothing-to-commit'
  if (/detached head|not currently on a branch/.test(value)) return 'detached'
  if (/cannot lock ref|unable to create .*\.lock|index\.lock|another git process|lock failure|could not lock/.test(value)) return 'lock'
  if (/permission denied|access denied|read-only file system|operation not permitted|could not create leading directories/.test(value)) return 'permission'
  if (/protected branch|pre-receive hook declined|repository rule violations|branch protection|push declined due to repository rule/.test(value)) return 'protected-branch'
  if (/push rejected|rejected .*remote|remote rejected|remote end hung up|failed to push|update rejected|hook declined/.test(value)) return 'push-rejected'
  if (/no space left|disk full|not enough space/.test(value)) return 'storage'
  if (/corrupt|bad object|invalid object|object .* is corrupted|index file smaller than expected/.test(value)) return 'corrupt-repository'
  if (/dns|unknownhost|timeout|timed out|connection reset|network is unreachable|could not resolve host/.test(value)) return 'network'
  if (/pathspec .* did not match|did not match any file/.test(value)) return 'pathspec'
  if (/unrelated histories/.test(value)) return 'unrelated-histories'
  if (/not a git repository|no \.git/.test(value)) return 'not-repository'
  if (/branch .* already exists|a branch named .* already exists|refusing to create branch .* already exists/.test(value)) return 'branch-exists'
  if (/invalid branch name|not a valid branch name|invalid ref name|not a valid ref name|is not a valid branch|branch name.*(invalid|not allowed)|invalid.*branch/.test(value)) return 'invalid-branch-name'
  if (/local changes .* would be overwritten by (checkout|merge)|would be overwritten by (checkout|merge)|please commit your changes or stash them before you switch branches/.test(value)) return 'checkout-overwrite'
  if (/not something we can merge|not a valid object name|branch .* not found|ref .* not found|couldn't find remote ref|cannot resolve .* as a ref/.test(value)) return 'branch-missing'
  if (/bad revision|unknown revision|ambiguous argument .* unknown revision|could not parse object/.test(value)) return 'lost-reference'
  return 'unknown'
}

const command = (label, value, reason, tone = 'normal') => ({ label, command: value, reason, tone })

export function getGitGuidance(snapshot, context = {}) {
  const error = context.error ? gitErrorKind(context.error) : null
  const s = snapshot || {}
  const staged = unique([...list(s.staged), ...list(s.stagedAdded), ...list(s.stagedChanged), ...list(s.stagedRemoved)])
  const untracked = list(s.untracked)
  const modified = list(s.modified)
  const deleted = list(s.deleted)
  const conflicts = list(s.conflicting)
  const hasLocalChanges = staged.length + untracked.length + modified.length + deleted.length > 0
  const state = String(s.repositoryState || 'SAFE').toUpperCase()
  const repo = Boolean(s.repoExists)
  const hasRemote = Boolean(s.remoteUrl || list(s.remotes).length)
  const defaultIdentity = context.gitIdentity || {}
  const effectiveAuthorName = String(s.userName || defaultIdentity.name || '').trim()
  const effectiveAuthorEmail = String(s.userEmail || defaultIdentity.email || '').trim()
  const identityIncomplete = repo && (!effectiveAuthorName || !effectiveAuthorEmail)
  const hasUpstream = Boolean(s.hasUpstream)
  const hasCommits = s.hasCommits === undefined ? Boolean(s.head) : Boolean(s.hasCommits)
  const hasFetchedUpstream = s.hasFetchedUpstream === undefined ? hasUpstream : Boolean(s.hasFetchedUpstream)
  const isDiverged = Number(s.ahead || 0) > 0 && Number(s.behind || 0) > 0
  const suggestions = []
  let question = null
  let title = 'Repository is ready'
  let description = 'Your working tree is clean. I will keep recommendations tied to the actual repository state.'
  let health = 'ready'

  if (!repo) {
    title = 'This workspace is not under Git yet'
    description = 'Initialize version control here first. This creates local history metadata; it does not upload your files.'
    health = 'setup'
    suggestions.push(command('Initialize repository', 'git init', 'Create the local .git directory without changing project files.', 'primary'))
    if (context.error) question = { title: 'Git could not inspect this folder', body: 'The folder has no Git metadata. Initialize it here, or close Git Center and open the correct project folder.', options: [{ label: 'Initialize this folder', value: 'git init' }, { label: 'Check status again', value: 'git status' }] }
    return { title, description, health, suggestions, question, counts: { staged: 0, untracked: 0, modified: 0, deleted: 0, conflicts: 0, ahead: 0, behind: 0 } }
  }

  if (error === 'auth') {
    title = 'The remote rejected authentication'
    description = 'Your local repository is still intact. Reconnect GitHub with a token that can access this repository, then retry the remote action.'
    health = 'attention'
    suggestions.push(command('Inspect remote', 'git remote -v', 'Confirm which URL and host this repository is using.', 'primary'))
    question = { title: 'Is this the correct GitHub account and repository?', body: 'A token can be valid but lack access to a private repository or the required contents permissions.', options: [{ label: 'Inspect remote URL', value: 'git remote -v' }, { label: 'Retry fetch', value: 'git fetch origin' }] }
  } else if (error === 'unrelated-histories' || s.historiesUnrelated) {
    title = 'The local and remote repositories have unrelated histories'
    description = 'These branches do not share a common ancestor. This can happen when Git was initialized locally while GitHub already contained a README, license, or earlier commits. Do not force-push or auto-merge; preserve both histories and inspect them first.'
    health = 'attention'
    question = { title: 'Which history should be preserved and combined?', body: 'The local and remote commits form separate roots. Review both sides and create a backup before deciding whether to merge unrelated histories. Git Center will not perform that special merge automatically.', options: [{ label: 'Inspect local history', value: 'git log' }, { label: 'Inspect remote history', value: `git log ${s.remoteName || 'origin'}/${s.remoteBranch || 'main'}` }, { label: 'Inspect branches', value: 'git branch -a' }] }
    suggestions.push(command('Inspect local and remote branches', 'git branch -a', 'Compare the available histories before combining them.', 'primary'))
  } else if (error === 'checkout-overwrite') {
    title = 'Switching would overwrite local edits'
    description = 'Git stopped because the target branch would replace files that contain uncommitted work. Your edits are still present. Commit them or stash them before switching; do not discard them just to continue.'
    health = 'attention'
    question = { title: 'How should the current edits be protected?', body: 'A stash temporarily shelves tracked and untracked changes only when explicitly requested. A commit records them in the current branch. Git Center will not discard the edits automatically.', options: [{ label: 'Stash current work', value: 'git stash push -m "Before switching branches"' }, { label: 'Review pending edits', value: 'git status' }, { label: 'Review recent commits', value: 'git log' }] }
    suggestions.push(command('Protect current edits with a stash', 'git stash push -m "Before switching branches"', 'Shelves the current working changes so the branch switch can be retried.', 'primary'))
  } else if (error === 'non-fast-forward' || error === 'diverged' || isDiverged) {
    title = 'Local and remote history need reconciliation'
    description = `Your branch is ${Number(s.ahead || 0)} commit(s) ahead and ${Number(s.behind || 0)} behind. A normal push would be rejected. Do not overwrite the remote history to bypass this.`
    health = 'attention'
    question = { title: 'How should these histories be combined?', body: 'Rebase replays your local commits on top of the updated remote branch for a linear history. Merge creates a merge commit and preserves the existing branch topology. Neither option deletes your local commits.', options: [{ label: 'Rebase local commits', value: 'git pull --rebase' }, { label: 'Merge remote history', value: 'git pull' }, { label: 'Inspect commits first', value: 'git log' }] }
    suggestions.push(command('Fetch latest remote state', 'git fetch origin', 'Refresh remote tracking refs before choosing how to integrate.', 'primary'))
  } else if (error === 'conflict' || conflicts.length || ['MERGING', 'REBASING', 'REBASING_INTERACTIVE', 'CHERRY_PICKING', 'REVERTING'].includes(state)) {
    title = `${state === 'SAFE' ? 'Conflicts need attention' : `Git operation: ${state.toLowerCase().replaceAll('_', ' ')}`}`
    const rebasing = state.includes('REBASE')
    const merging = state === 'MERGING'
    const paths = unique(conflicts)
    description = conflicts.length
      ? `${conflicts.length} file(s) are conflicted. Resolve the conflict markers in those files and save them. Git will not choose either side for you.`
      : merging
        ? 'All merge conflicts appear resolved in the index. Review the staged merge result, then create the merge commit to finish.'
        : 'Git has an operation in progress. Inspect its state before starting another operation.'
    health = 'attention'
    if (rebasing) {
      question = { title: conflicts.length ? 'Resolve the listed files, then continue the rebase' : 'Continue the rebase or cancel it?', body: 'Resolve and save every conflicted file, stage those exact paths, then continue. Skipping drops the current patch; aborting returns to the pre-rebase branch state.', options: conflicts.length && paths.length <= 8 ? [{ label: 'Stage resolved conflict files', value: `git add ${paths.map(quote).join(' ')}` }, { label: 'Inspect rebase state', value: 'git status' }, { label: 'Abort rebase', value: 'git rebase --abort', tone: 'danger' }] : [{ label: 'Continue rebase', value: 'git rebase --continue' }, { label: 'Skip this patch', value: 'git rebase --skip' }, { label: 'Abort rebase', value: 'git rebase --abort', tone: 'danger' }] }
      suggestions.push(command('Inspect rebase state', 'git status', 'Check the current patch and paths that still need attention.', 'primary'))
      if (!conflicts.length) suggestions.push(command('Continue rebase', 'git rebase --continue', 'Use only after resolving and staging every conflict.'))
    } else if (merging) {
      question = conflicts.length
        ? { title: 'Resolve merge conflicts before completing this merge', body: 'Open each conflicted file, decide how the two versions should be combined, save it, and stage the resolved file. No side is selected automatically.', options: paths.length && paths.length <= 8 ? [{ label: 'Stage resolved files', value: `git add ${paths.map(quote).join(' ')}` }, { label: 'Inspect merge state', value: 'git status' }] : [{ label: 'Inspect merge state', value: 'git status' }] }
        : { title: 'The merge is ready to be completed', body: 'Review the staged merge diff. Creating this commit records the merge; it does not push anything to GitHub.', options: [{ label: 'Review merge changes', value: 'git diff --cached' }, { label: 'Complete merge commit', value: 'git commit -m "Merge remote changes"' }] }
      suggestions.push(command('Inspect merge state', 'git status', 'Show resolved and unresolved paths.', 'primary'))
      if (!conflicts.length && staged.length) suggestions.push(command('Review merge diff', 'git diff --cached', 'Inspect exactly what the merge commit will contain.'))
    } else if (state === 'CHERRY_PICKING' || state === 'REVERTING') {
      const opName = state === 'CHERRY_PICKING' ? 'cherry-pick' : 'revert'
      question = { title: `${opName === 'cherry-pick' ? 'Cherry-pick' : 'Revert'} needs manual attention`, body: 'This operation is in progress. Resolve any conflicted files and inspect the index. The current Git Center build does not expose a safe continue/abort action for this operation, so it will not pretend that a status check completes it.', options: [{ label: 'Inspect operation state', value: 'git status' }, { label: 'Review staged diff', value: 'git diff --cached' }] }
      suggestions.push(command('Inspect operation state', 'git status', 'Read-only inspection; this does not continue or abort the operation.', 'primary'))
    } else {
      question = { title: 'Resolve conflicts before continuing', body: 'Open the listed files, combine the intended changes, save them, then stage those specific paths. Do not choose a side blindly.', options: paths.length && paths.length <= 8 ? [{ label: 'Stage resolved files', value: `git add ${paths.map(quote).join(' ')}` }, { label: 'Inspect conflict state', value: 'git status' }] : [{ label: 'Inspect conflict state', value: 'git status' }] }
      suggestions.push(command('Inspect conflict state', 'git status', 'Show every conflicted, staged, and unstaged path.', 'primary'))
    }
  } else if (!hasCommits) {
    title = 'Git is initialized, but this repository has no commits yet'
    description = hasLocalChanges ? 'Git metadata exists, but HEAD has not been created. Stage the intended project files, review the index, then create the first commit. A remote can be connected and fetched before publishing.' : 'The repository metadata is present, but no initial commit exists. Add project files or inspect the workspace before creating the first commit.'
    health = 'setup'
    if (staged.length) {
      suggestions.push(command('Create the first commit', 'git commit -m "Initial commit"', 'The index already contains staged content; this creates the repository’s first commit.', 'primary'))
      suggestions.push(command('Review staged content', 'git diff --cached', 'Check exactly what will enter the initial commit.'))
    } else if (untracked.length || modified.length || deleted.length) {
      suggestions.push(command('Stage project files', 'git add -A', 'Stage the current project changes for the initial commit.', 'primary'))
      suggestions.push(command('Inspect workspace changes', 'git status', 'Review tracked, untracked and deleted paths.'))
    } else {
      suggestions.push(command('Inspect repository metadata', 'git status', 'Confirm the initialized branch and empty index.', 'primary'))
    }
  } else if (s.detachedHead || error === 'detached') {
    title = 'HEAD is detached from a branch'
    description = 'You are viewing a commit directly. Your changes can still be committed, but a new branch is the safest way to preserve work before switching elsewhere.'
    health = 'attention'
    question = { title: 'Keep this work on a named branch?', body: 'Creating a branch here preserves the current commit as its starting point. It does not discard your edits.', options: [{ label: 'Create a recovery branch', value: 'git switch -c recovery-work' }, { label: 'Inspect current commit', value: 'git log' }] }
    suggestions.push(command('Inspect repository state', 'git status', 'Confirm the checked-out commit and any local changes.', 'primary'))
  } else if (error === 'permission') {
    title = 'Android storage permissions blocked Git'
    description = 'The repository is not changed by this diagnosis. Check Hyecode’s shared-storage permission and whether the workspace is writable; do not delete lock files without confirming no Git operation is active.'
    health = 'attention'
    suggestions.push(command('Inspect repository state', 'git status', 'Check whether the last operation left an in-progress state.', 'primary'))
  } else if (error === 'branch-exists') {
    title = 'That branch name already exists'
    description = 'Do not create a duplicate. Inspect local and remote branch names, then switch to the intended branch or choose a distinct new name.'
    health = 'attention'
    suggestions.push(command('List local and remote branches', 'git branch -a', 'Find the exact existing branch name.', 'primary'))
  } else if (error === 'invalid-branch-name') {
    title = 'Git rejected that branch name'
    description = 'The name contains a character or pattern Git does not allow. Use a descriptive name such as feature/login-screen; avoid spaces, control characters, consecutive dots, trailing slashes, and the sequences @\u007b or \\.'
    health = 'attention'
    suggestions.push(command('List existing branches', 'git branch -a', 'Check the project naming style before choosing another name.', 'primary'))
  } else if (error === 'push-rejected') {
    title = 'The remote rejected this push'
    description = 'The server refused the update for a reason other than a recognized non-fast-forward, authentication, or protected-branch error. Read the complete rejection message and inspect the remote before retrying. Do not force-push as a first response.'
    health = 'attention'
    suggestions.push(command('Inspect repository and tracking state', 'git status', 'Confirm the current branch, upstream, and ahead/behind counts.', 'primary'))
    suggestions.push(command('Inspect remote configuration', 'git remote -v', 'Verify the destination repository without changing it.'))
  } else if (error === 'remote-not-found') {
    title = 'The configured remote could not be found'
    description = 'The remote name or destination may be incorrect, or the repository may have moved. Verify the remote URL and access before attempting another push.'
    health = 'attention'
    suggestions.push(command('Inspect configured remotes', 'git remote -v', 'Read the configured remote names and URLs.', 'primary'))
  } else if (error === 'branch-missing' || error === 'lost-reference') {
    title = error === 'lost-reference' ? 'Git cannot resolve that commit or reference' : 'Git cannot find that branch or reference'
    description = error === 'lost-reference' ? 'The commit may still be reachable through the local reflog even if its branch was deleted or its reference moved. Inspect recovery entries before changing history.' : 'The name may be mistyped, not fetched yet, or deleted locally. Refresh remote refs and inspect the local reflog before assuming its commits are gone.'
    health = 'attention'
    suggestions.push(command('Inspect recent HEAD movements', 'git reflog', 'Read the local reference movement log; this does not change commits or files.', 'primary'))
    suggestions.push(command('Fetch remote branches', 'git fetch origin', 'Update remote-tracking references before trying again.'))
    suggestions.push(command('List all branches', 'git branch -a', 'Inspect local and remote names.'))
  } else if (error === 'pathspec') {
    title = 'Git could not find the selected path'
    description = 'Check the path spelling and capitalization against the workspace tree. The command was not redirected to another file.'
    health = 'attention'
    suggestions.push(command('Inspect changed paths', 'git status', 'Get the exact paths Git currently recognizes.', 'primary'))
  } else if (error === 'unrelated-histories') {
    title = 'The two repositories have unrelated root histories'
    description = 'This often happens when a local repository was initialized separately from an existing GitHub repository. Do not force-push. Review both histories and make a backup before choosing a merge strategy.'
    health = 'attention'
    question = { title: 'Which history should be preserved?', body: 'Both histories can contain valuable commits. Git Center will not combine unrelated roots automatically; first inspect the local log and remote configuration, then decide whether a reviewed merge is appropriate.', options: [{ label: 'Inspect local commits', value: 'git log' }, { label: 'Inspect remote URL', value: 'git remote -v' }, { label: 'Check repository state', value: 'git status' }] }
  } else if (error === 'identity' || (identityIncomplete && String(context.lastCommand || '').toLowerCase().startsWith('git commit'))) {
    const missingName = !effectiveAuthorName
    const missingEmail = !effectiveAuthorEmail
    title = 'Git needs a complete author identity'
    description = 'Every commit needs both a name and an email. Hyecode can prefill these from the connected GitHub account, while retaining any repository-specific value already configured.'
    health = 'setup'
    const identityOptions = []
    if (missingName) identityOptions.push({ label: 'Set author name', value: 'git config user.name "Your Name"' })
    if (missingEmail) identityOptions.push({ label: 'Set author email', value: 'git config user.email "you@example.com"' })
    question = { title: 'Complete the missing Git author details', body: 'Confirm both fields in the Git Identity panel. The email may appear in public commit history; a verified GitHub address or noreply address is an option.', options: identityOptions.length ? identityOptions : [{ label: 'Inspect repository configuration', value: 'git status' }] }
    if (missingName) suggestions.push(command('Set local Git name', 'git config user.name "Your Name"', 'Replace the example value before running.', 'primary'))
    if (missingEmail) suggestions.push(command('Set local Git email', 'git config user.email "you@example.com"', 'Replace the example value with the email you want recorded.', missingName ? 'normal' : 'primary'))
  } else if (error === 'upstream') {
    title = 'This branch has no upstream branch'
    description = 'The local branch exists, but Git does not know which remote branch should receive or supply its changes.'
    health = 'setup'
    suggestions.push(command('Publish and set upstream', `git push -u origin ${s.branch || 'main'}`, 'Publishes the current branch to origin and links it for future push/pull operations.', 'primary'))
    suggestions.push(command('Inspect configured remotes', 'git remote -v', 'Check that origin points to the expected repository.'))
  } else if (error === 'remote') {
    title = 'This repository has no remote configured'
    description = 'Local commits stay on this device until a remote is linked. Choose the intended GitHub repository before adding origin.'
    health = 'setup'
    suggestions.push(command('Inspect local repository', 'git status', 'Check the branch and current work before connecting a remote.', 'primary'))
    question = { title: 'Which remote repository should this workspace use?', body: 'Paste the HTTPS clone URL from the correct GitHub repository. Adding a remote does not upload your files.', options: [{ label: 'Add origin (edit URL)', value: 'git remote add origin https://github.com/OWNER/REPOSITORY.git' }, { label: 'View current remotes', value: 'git remote -v' }] }
  } else if (error === 'nothing-to-commit') {
    title = 'There are no staged changes to commit'
    description = untracked.length || modified.length || deleted.length ? 'Files have changed, but the index is empty. Stage the intended files before creating a commit.' : 'The working tree is clean. There is nothing new to save in Git history.'
    health = 'ready'
    if (untracked.length || modified.length || deleted.length) suggestions.push(command('Stage the pending changes', 'git add -A', 'Stages new, modified and deleted files. Review the set before committing.', 'primary'))
    else suggestions.push(command('Inspect recent history', 'git log', 'Review the commits already recorded.'))
  } else if (error === 'lock') {
    title = 'Git appears to be locked by another operation'
    description = 'Do not delete index.lock blindly. First make sure no Git action is still running, then inspect repository status.'
    health = 'attention'
    suggestions.push(command('Check repository status', 'git status', 'Verify whether the previous operation completed.', 'primary'))
  } else if (error === 'protected-branch') {
    title = 'GitHub protected this branch'
    description = 'The remote rejected the update under its branch protection rules. Local commits remain intact; review required checks, pull-request policy, and repository permissions.'
    health = 'attention'
    question = { title: 'How should this change reach the protected branch?', body: 'Do not force-push around branch protection. Push a separate branch and open a pull request, or ask a repository administrator to review the rule.', options: [{ label: 'Publish a new branch', value: 'git switch -c hyecode/update-branch' }, { label: 'Inspect current branch', value: 'git status' }] }
    suggestions.push(command('Inspect branch and upstream', 'git status', 'Confirm where the local commits currently live.', 'primary'))
  } else if (error === 'storage') {
    title = 'Device storage is full'
    description = 'Do not retry write operations until space is available. Existing local files and commits should remain untouched.'
    health = 'attention'
    suggestions.push(command('Inspect repository state', 'git status', 'Check whether the interrupted operation changed the index or working tree.', 'primary'))
  } else if (error === 'corrupt-repository') {
    title = 'Git metadata may be damaged'
    description = 'Do not run reset, clean, or delete .git. Preserve this folder, make a separate backup, and inspect the repository before attempting recovery.'
    health = 'attention'
    suggestions.push(command('Inspect repository status', 'git status', 'Read-only diagnosis first. Do not overwrite the repository metadata.', 'primary'))
    suggestions.push(command('Review commit history', 'git log', 'Check whether commit objects are still readable.'))
  } else if (error === 'network') {
    title = 'The remote could not be reached'
    description = 'Your local files and commits remain available. Check connectivity and the remote URL before retrying.'
    health = 'attention'
    suggestions.push(command('Inspect remote URL', 'git remote -v', 'Check the configured remote without changing it.', 'primary'))
    suggestions.push(command('Retry fetch', 'git fetch origin', 'Retry only after network access is restored.'))
  } else if (error) {
    title = 'The last Git command needs diagnosis'
    description = 'I could not safely map this error to a known recovery path. I will not guess a corrective command.'
    health = 'attention'
    suggestions.push(command('Inspect repository status', 'git status', 'Collect authoritative repository state first.', 'primary'))
    suggestions.push(command('Inspect remote configuration', 'git remote -v', 'Check remote configuration without changing it.'))
  } else if (state !== 'SAFE') {
    title = `Git operation in progress: ${state.toLowerCase().replaceAll('_', ' ')}`
    description = 'Finish or abort the in-progress operation before starting another one.'
    health = 'attention'
    suggestions.push(command('Inspect current operation', 'git status', 'Check conflicts and the operation state.', 'primary'))
    if (state.includes('REBASE')) suggestions.push(command('Continue rebase', 'git rebase --continue', 'Use after all conflicts are resolved and saved.'))
  } else if (conflicts.length) {
    title = 'Conflicts need resolution'
    description = `${conflicts.length} conflicted file(s) are waiting for manual resolution.`
    health = 'attention'
    suggestions.push(command('Inspect conflict state', 'git status', 'Review the affected files.', 'primary'))
  } else if (staged.length) {
    title = `${staged.length} staged change(s) are ready`
    description = 'The index contains changes. Review the staged diff, then create a descriptive commit.'
    health = 'work'
    suggestions.push(command('Review staged diff', 'git diff --cached', 'Inspect exactly what the next commit will contain.', 'primary'))
    suggestions.push(command('Create a commit', 'git commit -m "Describe your changes"', 'Edit the message before running; commits should explain intent.'))
    if (untracked.length || modified.length || deleted.length) suggestions.push(command('Stage all remaining changes', 'git add -A', 'Include the remaining modified, deleted and untracked paths.'))
  } else if (untracked.length || modified.length || deleted.length) {
    title = `${untracked.length + modified.length + deleted.length} unstaged change(s) detected`
    description = 'Git has noticed changes in this workspace. Stage only what belongs in the next commit; ignored files remain excluded.'
    health = 'work'
    const paths = unique([...modified, ...deleted, ...untracked])
    if (paths.length && paths.length <= 5) suggestions.push(command('Stage changed files', `git add ${paths.map(v => /\s/.test(v) ? quote(v) : v).join(' ')}`, `Stage these ${paths.length} detected path(s) without staging unrelated files.`, 'primary'))
    else suggestions.push(command('Stage all changes', 'git add -A', 'Stage all tracked modifications, deletions and untracked files.', 'primary'))
    suggestions.push(command('Review unstaged diff', 'git diff', 'Inspect the changes before staging.'))
    if (untracked.length) suggestions.push(command('Stage new files only', `git add ${untracked.slice(0, 6).map(v => /\s/.test(v) ? quote(v) : v).join(' ')}`, 'Keep the staging set focused on newly created files.'))
  } else if (!hasRemote) {
    title = 'Local changes are safe, but no remote is linked'
    description = 'Finish staging and committing local work first. When you are ready to connect GitHub, choose the intended repository and link it as origin; nothing is uploaded merely by adding a remote.'
    health = staged.length || untracked.length || modified.length || deleted.length ? 'work' : 'setup'
    question = { title: 'Which GitHub repository should receive this project?', body: 'Choose the correct repository before publishing. Linking origin only records its URL; a later push is the separate upload step.', options: [{ label: 'Review local history', value: 'git log' }, { label: 'Inspect repository state', value: 'git status' }] }
    suggestions.push(command('Review local repository', 'git status', 'Check local changes before connecting a remote.', 'primary'))
  } else if (hasUpstream && !hasFetchedUpstream) {
    title = 'The upstream branch has not been fetched yet'
    description = 'This branch is configured to track a remote branch, but no current tracking reference is available to compare. Fetch first; no local files or commits are changed by fetch.'
    health = 'setup'
    suggestions.push(command('Fetch tracked remote', 'git fetch origin', 'Populate remote-tracking information before deciding whether to pull or push.', 'primary'))
    suggestions.push(command('Inspect repository status', 'git status', 'Confirm the current branch and tracking information.'))
  } else if (Number(s.behind || 0) > 0) {
    title = 'Remote branch has new commits'
    description = `The remote is ${s.behind} commit(s) ahead. Fetch has already updated the tracking reference; integrate those commits before pushing.`
    health = 'attention'
    question = { title: 'Bring remote commits into this branch', body: 'Rebase creates a linear history; merge preserves a merge point. Both keep your existing local commits.', options: [{ label: 'Pull with rebase', value: 'git pull --rebase' }, { label: 'Pull with merge', value: 'git pull' }, { label: 'Inspect commits', value: 'git log' }] }
    suggestions.push(command('Pull with rebase', 'git pull --rebase', 'Recommended for a clean linear history when local commits have not been shared.', 'primary'))
  } else if (Number(s.ahead || 0) > 0) {
    title = `${s.ahead} local commit(s) are ready to publish`
    description = 'Your local commits are ahead of the tracked remote branch. Push will publish them without rewriting remote history.'
    health = 'work'
    suggestions.push(command('Push local commits', 'git push', 'Publish the commits on the current branch.', 'primary'))
    suggestions.push(command('Review recent commits', 'git log', 'Check which commits are queued for publishing.'))
  } else if (!hasUpstream && hasRemote && list(s.remoteBranches).length) {
    const remoteName = s.remoteName || 'origin'
    const currentBranch = s.branch || 'main'
    const matchingRemote = list(s.remoteBranches).find(name => name === `${remoteName}/${currentBranch}`)
    const firstRemoteBranch = list(s.remoteBranches).find(name => name.startsWith(`${remoteName}/`)) || list(s.remoteBranches)[0]
    if (matchingRemote) {
      title = `Remote branch ${matchingRemote} already exists`
      description = 'Do not push blindly over an existing branch. Attach the local branch to its matching remote ref first; Git Center will then compare the histories and show whether they are aligned, ahead, behind, or diverged.'
      health = 'setup'
      question = { title: 'Connect the local branch to its existing remote branch?', body: 'Setting upstream only records the tracking relationship. It does not upload, download, merge, or rewrite any commits.', options: [{ label: `Track ${matchingRemote}`, value: `git branch --set-upstream-to=${matchingRemote}` }, { label: 'Inspect local history', value: 'git log' }, { label: 'List remote branches', value: 'git branch -a' }] }
      suggestions.push(command('Set branch upstream', `git branch --set-upstream-to=${matchingRemote}`, 'Connects tracking metadata only; no files or commits are changed.', 'primary'))
    } else {
      title = `Remote repository already contains ${list(s.remoteBranches).length} branch(es)`
      description = `The current local branch “${currentBranch}” does not have a matching remote branch. The remote has ${firstRemoteBranch}. Review both histories before deciding whether to integrate that branch or publish a new one.`
      health = 'attention'
      question = { title: 'How should this local history relate to the existing remote?', body: 'A new push could create a separate branch, while rebasing or merging onto the remote branch combines histories. Inspect first—especially when the project was initialized locally and GitHub already had a README or license.', options: [{ label: `Inspect ${firstRemoteBranch}`, value: `git log ${firstRemoteBranch}` }, { label: `Merge ${firstRemoteBranch}`, value: `git merge ${firstRemoteBranch}` }, { label: `Rebase onto ${firstRemoteBranch}`, value: `git rebase ${firstRemoteBranch}` }, { label: 'List branches', value: 'git branch -a' }] }
      suggestions.push(command('Inspect remote history', `git log ${firstRemoteBranch}`, 'Read the remote commit history before choosing how to combine it.', 'primary'))
      suggestions.push(command('List local and remote branches', 'git branch -a', 'Compare the branch names available on each side.'))
    }
  } else if (!s.hasUpstream && hasRemote) {
    title = 'Publish this branch to its remote'
    description = `The repository has a remote, but no remote branch is currently tracking “${s.branch || 'current'}”. The first push will publish the current branch and set its upstream.`
    health = 'setup'
    suggestions.push(command('Publish branch and set upstream', `git push -u origin ${s.branch || 'main'}`, 'Creates the remote branch and configures future tracking.', 'primary'))
    suggestions.push(command('Check remote configuration', 'git remote -v', 'Verify the destination before publishing.'))
  } else {
    title = 'Everything is synchronized'
    description = `Working tree clean · ${s.branch || 'current branch'} is up to date${hasRemote ? ' with its remote' : ''}. No action is needed.`
    health = 'ready'
    suggestions.push(command('Check status', 'git status', 'Confirm the current branch and working tree.', 'primary'))
    suggestions.push(command('View recent history', 'git log', 'Review the latest commits.'))
    suggestions.push(command('Review remote configuration', 'git remote -v', 'Check the repository connection.'))
  }

  // Context-specific follow-ups after completed operations. Prefer the next workflow action over repeating diagnostics.
  if (!error && context.lastCommand) {
    const last = String(context.lastCommand).toLowerCase()
    if (last.startsWith('git init') && repo) suggestions.unshift(command('Stage project files', 'git add -A', 'Start tracking the intended project files.', 'primary'))
    if (last.startsWith('git add') && staged.length) suggestions.unshift(command('Review and commit staged work', 'git commit -m "Describe your changes"', 'The previous staging command succeeded; a commit is now the natural next step.', 'primary'))
    if (last.startsWith('git commit') && Number(s.ahead || 0) > 0) suggestions.unshift(command('Publish your new commit', 'git push', 'The commit exists locally and is not yet on the remote.', 'primary'))
    if (last.startsWith('git remote add') || last.startsWith('git remote set-url')) suggestions.unshift(command('Fetch remote branches', `git fetch ${s.remoteName || 'origin'}`, 'The remote is configured; fetch its refs so local and remote histories can be compared.', 'primary'))
    if (last.startsWith('git fetch')) {
      if (Number(s.behind || 0) > 0 && Number(s.ahead || 0) > 0) suggestions.unshift(command('Reconcile divergent histories', 'git pull --rebase', 'Both local and remote have unique commits; integrate before publishing.', 'primary'))
      else if (Number(s.behind || 0) > 0) suggestions.unshift(command('Integrate remote commits', 'git pull', 'The fetched upstream contains commits missing locally.', 'primary'))
      else if (Number(s.ahead || 0) > 0) suggestions.unshift(command('Publish local commits', 'git push', 'The local branch is ahead of its fetched upstream.', 'primary'))
      else if (!hasUpstream && list(s.remoteBranches).length) suggestions.unshift(command('Inspect available remote branches', 'git branch -a', 'Remote refs are available; choose the intended upstream branch.', 'primary'))
    }
    if ((last.startsWith('git merge') || last.startsWith('git rebase')) && !conflicts.length && Number(s.ahead || 0) > 0) suggestions.unshift(command('Publish integrated history', 'git push', 'Integration completed and local history is ahead of its upstream.', 'primary'))
    if (last.startsWith('git push') && !hasLocalChanges && Number(s.ahead || 0) === 0) suggestions.unshift(command('View published commits', 'git log -n 10', 'Publishing is complete; inspect the recent history instead of repeating diagnostics.', 'primary'))
  }

  // A question-led next step is always available for meaningful repository states.
  // These options are derived from the inspected index/refs, not generic status/log loops.
  if (!question && repo) {
    if (conflicts.length) {
      question = { title: 'What do you want to do with the conflicts?', body: `${conflicts.length} path(s) need a human decision. Open each file, resolve the markers, save it, then stage the resolved paths.`, options: [{ label: 'Show conflict state', value: 'git status' }, { label: 'Review merge changes', value: 'git diff' }, ...(state.includes('REBASE') ? [{ label: 'Continue rebase after staging', value: 'git rebase --continue' }, { label: 'Abort rebase', value: 'git rebase --abort', tone: 'danger' }] : [])] }
    } else if (staged.length) {
      question = { title: 'What would you like to do with the staged changes?', body: `${staged.length} path(s) are already in the index. You can inspect the exact snapshot, commit it, or stage remaining work.`, options: [{ label: 'Review staged diff', value: 'git diff --cached' }, { label: 'Create commit', value: 'git commit -m "Describe your changes"' }, ...(untracked.length + modified.length + deleted.length ? [{ label: 'Stage all remaining changes', value: 'git add -A' }] : [])] }
    } else if (untracked.length || modified.length || deleted.length) {
      question = { title: 'How do you want to prepare these changes?', body: `Detected ${untracked.length} untracked, ${modified.length} modified and ${deleted.length} deleted path(s). Choose whether to review first or stage the intended files.`, options: [{ label: 'Review unstaged diff', value: 'git diff' }, { label: 'Stage all changes', value: 'git add -A' }, { label: 'Inspect exact file list', value: 'git status --short' }] }
    } else if (hasRemote && !hasUpstream) {
      question = { title: 'Which remote branch should this branch track?', body: 'The repository has a remote but this local branch has no upstream. Fetch first if remote refs are not available, then attach the intended branch or publish a new one.', options: [...(list(s.remoteBranches).length ? [{ label: 'List available branches', value: 'git branch -a' }] : [{ label: 'Fetch origin', value: `git fetch ${s.remoteName || 'origin'}` }]), { label: 'Publish current branch', value: `git push -u ${s.remoteName || 'origin'} ${s.branch || 'main'}` }] }
    } else if (Number(s.ahead || 0) > 0) {
      question = { title: 'Your local branch has unpublished commits', body: `${s.ahead} commit(s) are ahead of the tracked remote. Review them or publish them now.`, options: [{ label: 'Push commits', value: 'git push' }, { label: 'Review commits', value: 'git log -n 15' }, { label: 'Review outgoing changes', value: 'git diff' }] }
    } else if (Number(s.behind || 0) > 0) {
      question = { title: 'The remote has commits you do not have yet', body: `${s.behind} remote commit(s) are waiting to be integrated. Choose merge or rebase based on your team's history policy.`, options: [{ label: 'Pull with merge', value: 'git pull' }, { label: 'Pull with rebase', value: 'git pull --rebase' }, { label: 'Inspect remote commits', value: `git log ${s.upstream || `${s.remoteName || 'origin'}/${s.upstreamBranch || s.branch || 'main'}`}` }] }
    } else if (!hasLocalChanges && hasCommits) {
      question = { title: 'What would you like to work on next?', body: 'The working tree is clean. You can inspect history, refresh remote refs, or create a separate branch before starting new work.', options: [{ label: 'Create feature branch', value: 'git switch -c feature/new-work' }, { label: 'Fetch remote updates', value: `git fetch ${s.remoteName || 'origin'}` }, { label: 'Review recent history', value: 'git log -n 15' }] }
    }
  }

  return {
    title, description, health, question,
    suggestions: unique(suggestions.map(item => item.command)).map(value => suggestions.find(item => item.command === value)).slice(0, 4),
    counts: { staged: staged.length, untracked: untracked.length, modified: modified.length, deleted: deleted.length, conflicts: conflicts.length, ahead: Number(s.ahead || 0), behind: Number(s.behind || 0) },
  }
}

const stripOuterQuotes = value => {
  const v = String(value || '').trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1).replace(/\\([\\"'])/g, '$1')
  return v
}
const splitArgs = input => {
  const args = []
  const re = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s]+)/g
  let m
  while ((m = re.exec(input))) args.push(stripOuterQuotes(m[1] ?? m[2] ?? m[3]))
  return args
}

export function parseGitCommand(input) {
  const raw = String(input || '').trim()
  if (!raw) return { ok: false, reason: 'Enter a Git command or select a recommendation.' }
  if (!/^git\s+/i.test(raw) && !/^git$/i.test(raw)) return { ok: false, reason: 'Commands must start with “git”. Shell commands and arbitrary terminal input are not executed here.' }
  const args = splitArgs(raw.replace(/^git\s*/i, ''))
  const [verb, ...rest] = args
  const lower = (rest[0] || '').toLowerCase()
  const result = (action, payload = {}, options = {}) => ({ ok: true, action, payload, original: raw, ...options })

  if (verb === 'init' && !rest.length) return result('init')
  if (verb === 'status' && rest.every(v => ['-sb', '--short', '--branch', '--porcelain', '--porcelain=v1', '--porcelain=v2', '--ignored'].includes(v))) return result('inspect')
  if (verb === 'add') {
    if (!rest.length) return { ok: false, reason: 'Specify files to stage, for example: git add -A or git add src/App.jsx.' }
    const updateOnly = rest.includes('-u') || rest.includes('--update')
    const all = rest.includes('-A') || rest.includes('--all')
    const unsupported = rest.find(v => v.startsWith('-') && !['-A', '--all', '-u', '--update'].includes(v))
    if (unsupported) return { ok: false, reason: `git add option ${unsupported} is not supported by this native staging interface. Interactive patch staging requires a patch editor.` }
    const paths = rest.filter(v => !['-A', '--all', '-u', '--update'].includes(v) && v !== '.')
    return result('stage', { files: paths, updateOnly, all })
  }
  if (verb === 'commit') {
    const amend = rest.includes('--amend')
    const noEdit = rest.includes('--no-edit')
    const messageIndex = rest.indexOf('-m')
    const message = messageIndex >= 0 ? rest[messageIndex + 1] : ''
    const allowed = ['--amend', '--no-edit', '-m']
    if (rest.some(v => v.startsWith('-') && !allowed.includes(v))) return { ok: false, reason: 'Supported commit syntax: git commit -m "message", git commit --amend -m "message", or git commit --amend --no-edit.' }
    if (messageIndex >= 0 && !message) return { ok: false, reason: 'Provide a non-empty commit message after -m.' }
    if (!amend && (!message || rest.length !== 2)) return { ok: false, reason: 'Use git commit -m "Describe the change".' }
    if (amend && !message && !noEdit) return { ok: false, reason: 'Use --amend -m "new message" or --amend --no-edit.' }
    return result('commit', { message, amend, noEdit }, { requiresConfirmation: amend, confirmationTitle: 'Amend the previous commit?', confirmationBody: 'Amending replaces the previous commit ID. If that commit has already been pushed or shared, this rewrites shared history and may require a carefully coordinated force push.' })
  }
  if (verb === 'fetch') {
    const positional = rest.filter(v => !v.startsWith('-'))
    const unsupported = rest.find(v => v.startsWith('-') && v !== '--prune')
    if (unsupported || positional.length > 1) return { ok: false, reason: 'Supported fetch syntax: git fetch [--prune] [REMOTE]. Multi-remote --all fetch is not yet implemented.' }
    return result('fetch', { remote: positional[0] || 'origin', prune: true })
  }
  if (verb === 'pull') {
    const positional = rest.filter(v => !v.startsWith('-'))
    const allowedFlags = ['--rebase', '--no-rebase', '--ff-only', '--no-commit', '--no-edit']
    const unsupported = rest.find(v => v.startsWith('-') && !allowedFlags.includes(v))
    if (unsupported || positional.length > 2 || (rest.includes('--rebase') && rest.includes('--no-rebase'))) return { ok: false, reason: 'Supported pull syntax: git pull [--rebase|--no-rebase|--ff-only] [REMOTE [BRANCH]].' }
    const strategy = rest.includes('--rebase') ? 'rebase' : 'merge'
    return result('pull', { strategy, remote: positional[0] || '', branch: positional[1] || '', ffOnly: rest.includes('--ff-only'), noCommit: rest.includes('--no-commit') }, { requiresConfirmation: true, confirmationTitle: `Integrate remote changes using ${strategy}?`, confirmationBody: 'This updates files and repository history in the current workspace. Local work is preserved when Git can integrate cleanly, but conflicts may require manual resolution. Review or stash important unsaved work first.' })
  }
  if (verb === 'push') {
    const allowedFlags = ['--force', '-f', '-u', '--set-upstream', '--delete', '-d']
    const unsupported = rest.find(value => value.startsWith('-') && !allowedFlags.includes(value))
    if (unsupported) return { ok: false, reason: unsupported === '--force-with-lease' ? 'Force-with-lease is not implemented by the current JGit transport. It is not substituted with an ordinary force push.' : `The push option ${unsupported} is not supported by this native engine. No command was run.` }
    const force = rest.includes('--force') || rest.includes('-f')
    const setUpstream = rest.includes('-u') || rest.includes('--set-upstream')
    const deleting = rest.includes('--delete') || rest.includes('-d')
    const words = rest.filter(v => !allowedFlags.includes(v))
    if (words.length > 2) return { ok: false, reason: 'Use git push [REMOTE [REFSPEC]].' }
    const remote = words[0] || ''
    const second = words[1] || ''
    const refspec = deleting ? `:refs/heads/${second}` : (second.includes(':') ? second : '')
    const branch = !deleting && second && !second.includes(':') ? second : ''
    if (deleting && (!second || words.length !== 2)) return { ok: false, reason: 'Use git push --delete REMOTE BRANCH.' }
    return result('push', { remote, branch, refspec, force, deleting }, { requiresConfirmation: force || deleting, confirmationTitle: deleting ? 'Delete remote branch?' : 'Force push can replace remote branch history', confirmationBody: deleting ? 'This deletes the selected branch from the remote repository. It does not delete the local branch.' : 'A force push can replace remote branch history. Verify the destination and remote commits before proceeding.', setUpstream })
  }
  if (verb === 'remote') {
    if (!rest.length || rest[0] === '-v' || rest[0] === '--verbose') return result('inspect')
    if ((rest[0] === 'add' || rest[0] === 'set-url') && rest.length === 3) {
      if (/^https?:\/\/[^/]*@/i.test(rest[2])) return { ok: false, reason: 'Do not place credentials in remote URLs. Use the secure GitHub connection.' }
      return result('remoteAdd', { name: rest[1], url: rest[2] })
    }
    if (rest[0] === 'remove' || rest[0] === 'rm') return rest.length === 2 ? result('advanced', { operation: 'remote-remove', name: rest[1] }, { requiresConfirmation: true, confirmationTitle: `Remove remote ${rest[1]}?`, confirmationBody: 'This removes only the local remote configuration. It does not delete the repository on the server.' }) : { ok: false, reason: 'Use git remote remove REMOTE.' }
    if (rest[0] === 'rename') return rest.length === 3 ? result('advanced', { operation: 'remote-rename', oldName: rest[1], newName: rest[2] }) : { ok: false, reason: 'Use git remote rename OLD_NAME NEW_NAME.' }
    if (rest[0] === 'get-url') return rest.length >= 2 ? result('advanced', { operation: 'remote-get-url', name: rest[1], push: rest.includes('--push') }) : { ok: false, reason: 'Use git remote get-url REMOTE.' }
    return { ok: false, reason: 'Remote commands: -v, add, set-url, remove, rename and get-url.' }
  }
  if (verb === 'branch') {
    if (!rest.length || rest.every(v => ['-a', '-r', '--all', '--remotes'].includes(v))) return result('branches', { all: rest.includes('-a') || rest.includes('--all'), remoteOnly: rest.includes('-r') || rest.includes('--remotes') })
    if (rest[0] === '-m' || rest[0] === '--move') {
      const names = rest.slice(1)
      if (names.length < 1 || names.length > 2) return { ok: false, reason: 'Use git branch -m NEW_NAME or git branch -m OLD_NAME NEW_NAME.' }
      return result('advanced', { operation: 'branch-rename', oldName: names.length === 2 ? names[0] : '', newName: names[names.length - 1] }, { requiresConfirmation: true, confirmationTitle: 'Rename branch?', confirmationBody: 'This changes the local branch reference and its branch configuration. It does not rename or delete the remote branch.' })
    }
    if (rest[0] === '-c' || rest[0] === '--copy') {
      const names = rest.slice(1)
      if (names.length !== 2) return { ok: false, reason: 'Use git branch -c OLD_NAME NEW_NAME.' }
      return result('advanced', { operation: 'branch-copy', oldName: names[0], newName: names[1] }, { requiresConfirmation: false, confirmationTitle: 'Replace copied branch if it exists?', confirmationBody: 'The force-copy form may replace an existing local branch reference.' })
    }
    const upstreamArg = rest.find(value => value.startsWith('--set-upstream-to=') || value.startsWith('-u='))
    if (upstreamArg || rest[0] === '--set-upstream-to' || rest[0] === '-u') {
      const target = upstreamArg ? upstreamArg.split('=').slice(1).join('=') : rest[1] || ''
      const match = target.match(/^([^/]+)\/(.+)$/)
      if (!match) return { ok: false, reason: 'Use git branch --set-upstream-to=origin/BRANCH after fetching the remote.' }
      return result('branch', { action: 'set-upstream', remote: match[1], upstreamBranch: match[2] })
    }
    if (rest[0] === '-d' || rest[0] === '-D') {
      if (!rest[1] || rest.length !== 2) return { ok: false, reason: 'Specify exactly one branch to delete.' }
      const force = rest[0] === '-D'
      return result('branch', { action: 'delete', name: rest[1], force }, { requiresConfirmation: true, confirmationTitle: force ? 'Force-delete this branch?' : 'Delete this local branch?', confirmationBody: force ? 'The -D option deletes even an unmerged branch. Its commits may become harder to recover.' : 'The branch must be merged. The remote branch is not deleted.' })
    }
    if (rest.length === 1 && !rest[0].startsWith('-')) return result('branch', { action: 'create', name: rest[0] })
    if (rest.length === 2 && !rest[0].startsWith('-') && !rest[1].startsWith('-')) return result('branch', { action: 'create', name: rest[0], startPoint: rest[1] })
    return { ok: false, reason: 'Branch syntax: list (-a/-r), create NAME [START], rename -m [OLD] NEW, copy -c OLD NEW, delete -d/-D NAME, or --set-upstream-to=REMOTE/BRANCH.' }
  }
  if (verb === 'switch' || verb === 'checkout') {
    if (verb === 'checkout' && rest.length === 2 && rest[1] === '--') return result('branch', { action: 'switch', name: rest[0] })
    if (verb === 'checkout' && ['--ours', '--theirs'].includes(rest[0]) && rest[1] === '--' && rest.length > 2) return result('restore', { files: rest.slice(2), stage: rest[0] === '--ours' ? 'OURS' : 'THEIRS' }, { requiresConfirmation: true, confirmationTitle: `Choose ${rest[0] === '--ours' ? 'our' : 'their'} version for conflicted paths?`, confirmationBody: 'This resolves each selected conflict path by selecting one side. Review the resulting file before staging and completing the merge/rebase.' })
    if (verb === 'checkout' && rest.length > 2 && rest[1] === '--') return result('restore', { files: rest.slice(2), source: rest[0] }, { requiresConfirmation: true, confirmationTitle: `Restore selected paths from ${rest[0]}?`, confirmationBody: 'This replaces the selected working files with the versions from the named branch or commit. Review local edits before proceeding.' })
    if (verb === 'checkout' && rest[0] === '--' && rest.length > 1) return result('restore', { files: rest.slice(1) }, { requiresConfirmation: true, confirmationTitle: 'Discard working-tree changes in selected paths?', confirmationBody: 'git checkout -- PATH replaces each working copy with its index version. Unstaged edits in those paths will be lost.' })
    if (!rest.length) return { ok: false, reason: 'Specify a branch name. Use git switch BRANCH or git switch -c NEW_BRANCH.' }
    if (rest[0] === '-c' || (verb === 'checkout' && rest[0] === '-b')) return (rest.length === 2 || rest.length === 3) && rest[1] ? result('branch', { action: 'create', name: rest[1], ...(rest[2] ? { startPoint: rest[2] } : {}), switchAfterCreate: true }) : { ok: false, reason: 'Use git switch -c NEW_BRANCH [START_POINT].' }
    if (rest.length !== 1 || rest[0].startsWith('-')) return { ok: false, reason: 'Only one branch name is supported for a switch. Other checkout flags are not ignored.' }
    return result('branch', { action: 'switch', name: rest[0] })
  }
  if (verb === 'merge') {
    if (rest.includes('--allow-unrelated-histories')) return { ok: false, reason: 'This Android Git engine (JGit 5.13) does not implement Git’s --allow-unrelated-histories merge option. No merge was attempted and no files were changed. Clone the existing remote first or use a supported Git client to deliberately combine the two root histories after backing up both sides.' }
    return rest.length === 1 && rest[0] && !rest[0].startsWith('-') ? result('merge', { branch: rest[0] }, { requiresConfirmation: true, confirmationTitle: `Merge ${rest[0]} into the current branch?`, confirmationBody: 'This may create a merge commit or stop with conflicts. Review the working tree and make sure important local edits are saved before proceeding.' }) : { ok: false, reason: 'Specify exactly one branch to merge. Git Center does not silently ignore merge options.' }
  }
  if (verb === 'rebase') {
    if (lower === '--continue' || lower === '--abort' || lower === '--skip') return rest.length === 1 ? result('rebase', { action: lower.slice(2) }) : { ok: false, reason: 'Use the rebase action flag by itself.' }
    return rest.length === 1 && rest[0] ? result('rebase', { action: 'start', upstream: rest[0] }, { requiresConfirmation: true, confirmationTitle: `Rebase current commits onto ${rest[0]}?`, confirmationBody: 'Rebase rewrites the IDs of local commits being replayed. Do not rebase commits that other people already depend on. A backup branch is a sensible precaution.' }) : { ok: false, reason: 'Specify an upstream branch, or use --continue, --skip, or --abort.' }
  }
  if (verb === 'stash') {
    if (!rest.length) return result('stash', { action: 'push', message: 'Hyecode safety stash' })
    if (lower === 'push') {
      if (rest.length === 1) return result('stash', { action: 'push', message: 'Hyecode safety stash' })
      if (rest.length === 3 && rest[1] === '-m' && rest[2]) return result('stash', { action: 'push', message: rest[2] })
      return { ok: false, reason: 'Use git stash push or git stash push -m "message". Other stash push options are not ignored.' }
    }
    if (lower === 'pop' && rest.length === 1) return result('stash', { action: 'pop' }, { requiresConfirmation: true, confirmationTitle: 'Apply and remove the latest stash?', confirmationBody: 'The stash contents will be reapplied to the working tree and the stash entry removed only after a successful apply. Conflicts may still occur.' })
    if (lower === 'apply' && rest.length === 1) return result('stash', { action: 'apply' })
    if (lower === 'list' && rest.length === 1) return result('stash', { action: 'list' })
    return { ok: false, reason: 'Supported stash commands: git stash, git stash push -m "message", git stash apply, git stash pop, and git stash list. Extra arguments are not ignored.' }
  }
  if (verb === 'diff') {
    const allowed = ['--cached', '--staged']
    const unsupported = rest.find(value => value.startsWith('-') && !allowed.includes(value))
    if (unsupported) return { ok: false, reason: `git diff option ${unsupported} is not implemented in this native viewer.` }
    return result('diff', { staged: rest.includes('--cached') || rest.includes('--staged'), summary: false, check: false })
  }
  if (verb === 'log') {
    const limitIndex = rest.findIndex(v => v === '-n' || v === '--max-count')
    const limit = limitIndex >= 0 ? Number(rest[limitIndex + 1]) : 30
    const revision = rest.find(v => !v.startsWith('-') && !(limitIndex >= 0 && rest.indexOf(v) === limitIndex + 1)) || ''
    const allowed = ['--oneline']
    if (rest.some(v => v.startsWith('-') && !allowed.includes(v) && v !== '-n' && v !== '--max-count' && !(limitIndex >= 0 && rest.indexOf(v) === limitIndex + 1))) return { ok: false, reason: 'This log option is not available in the native history viewer. Try git log, git log --oneline, or git log -n 20.' }
    if (!Number.isFinite(limit) || limit < 1 || limit > 100) return { ok: false, reason: 'Choose a log limit between 1 and 100.' }
    return result('log', { revision, limit })
  }
  if (verb === 'tag') {
    if (!rest.length || rest[0] === '-l' || rest[0] === '--list') return result('advanced', { operation: 'tag-list' })
    if (rest[0] === '-d' || rest[0] === '--delete') return rest.length === 2 ? result('advanced', { operation: 'tag-delete', name: rest[1] }, { requiresConfirmation: true, confirmationTitle: `Delete tag ${rest[1]}?`, confirmationBody: 'This removes the local tag reference. It does not delete a tag already published to a remote.' }) : { ok: false, reason: 'Use git tag -d TAG_NAME.' }
    if (rest[0] === '-a' && rest.length >= 4 && rest[2] === '-m') return result('advanced', { operation: 'tag-create', name: rest[1], message: rest.slice(3).join(' '), annotated: true })
    if (rest.length === 1 && !rest[0].startsWith('-')) return result('advanced', { operation: 'tag-create', name: rest[0], annotated: false })
    return { ok: false, reason: 'Tag syntax: git tag, git tag NAME, git tag -a NAME -m "message", or git tag -d NAME.' }
  }
  if (verb === 'reflog') {
    let limit = 25
    if (rest.length) {
      if (rest.length !== 2 || !['-n', '--max-count'].includes(rest[0]) || !/^\d+$/.test(rest[1]) || Number(rest[1]) < 1 || Number(rest[1]) > 50) return { ok: false, reason: 'Use git reflog or git reflog -n 25 (a limit from 1 to 50). Reflog output is read-only.' }
      limit = Number(rest[1])
    }
    return result('reflog', { limit })
  }
  if (verb === 'config') {
    if (rest.length === 1 && rest[0] === '--list') return result('advanced', { operation: 'config-list' })
    if (rest.length === 2 && rest[0] === '--get') return result('advanced', { operation: 'config-get', key: rest[1] })
    if (rest.length >= 2) {
      const key = rest[0]
      if (!['user.name', 'user.email'].includes(key)) return { ok: false, reason: 'Git Center currently writes repository author identity through this command. Other .git/config values can be inspected with git config --list or git config --get KEY.' }
      return result('config', { [key === 'user.name' ? 'name' : 'email']: rest.slice(1).join(' ') })
    }
  }
  if (verb === 'restore') {
    const staged = rest[0] === '--staged'
    const path = rest[staged ? 1 : 0]
    if (!path || rest.length !== (staged ? 2 : 1)) return { ok: false, reason: 'Specify exactly one file path. Directory-wide restore is not available in this safe command interface.' }
    return result(staged ? 'unstage' : 'restore', { files: path === '.' ? [] : [path] }, { requiresConfirmation: !staged, confirmationTitle: 'Discard unstaged edits in this path?', confirmationBody: `Restoring ${path} replaces its working copy with the staged version. Any unstaged edits in this path will be lost.` })
  }
  if (verb === 'reset') {
    const separator = rest.indexOf('--')
    if (separator >= 0 || (!rest.some(v => ['--soft', '--mixed', '--hard'].includes(v)) && rest.length > 1)) {
      const paths = separator >= 0 ? rest.slice(separator + 1) : rest.filter(v => v !== 'HEAD')
      if (!paths.length) return { ok: false, reason: 'Specify paths after --, for example git reset HEAD -- src/App.jsx.' }
      return result('unstage', { files: paths })
    }
    const mode = rest.find(v => ['--soft', '--mixed', '--hard'].includes(v)) || '--mixed'
    const ref = rest.find(v => !v.startsWith('-')) || 'HEAD'
    return result('advanced', { operation: 'reset', mode: mode.slice(2), ref }, { requiresConfirmation: mode === '--hard' || ref !== 'HEAD', confirmationTitle: `Run git reset ${mode} ${ref}?`, confirmationBody: mode === '--hard' ? 'This moves HEAD and resets the index and working files. Uncommitted tracked changes can be permanently lost. Back up important work first.' : 'This moves the current branch reference. Review the target commit before proceeding.' })
  }
  if (verb === 'clean') {
    const shortFlags = rest.filter(v => /^-[a-zA-Z]+$/.test(v)).join('').slice(1).split('')
    const dryRun = rest.includes('--dry-run') || shortFlags.includes('n')
    const force = rest.includes('--force') || shortFlags.includes('f')
    const directories = rest.includes('--directories') || shortFlags.includes('d')
    if (rest.includes('-X') || shortFlags.includes('X')) return { ok: false, reason: 'The -X ignored-only cleanup mode is not available in this engine. Use -n to preview or -x to include ignored files too.' }
    const ignored = rest.includes('-x') || shortFlags.includes('x')
    if (!dryRun && !force) return { ok: false, reason: 'Git clean requires -n preview or -f confirmation. Start with git clean -nd to inspect untracked files.' }
    return result('advanced', { operation: 'clean', dryRun, directories, ignored }, { requiresConfirmation: !dryRun, confirmationTitle: 'Delete untracked files?', confirmationBody: 'git clean permanently removes untracked files (and optionally directories/ignored files). Review the dry-run output first; committed and tracked files are not its target.' })
  }
  if (verb === 'rm') {
    const cached = rest.includes('--cached')
    const paths = rest.filter(v => !v.startsWith('-'))
    if (!paths.length) return { ok: false, reason: 'Specify one or more tracked paths: git rm PATH.' }
    return result('advanced', { operation: 'rm', files: paths, cached }, { requiresConfirmation: !cached, confirmationTitle: 'Remove tracked files?', confirmationBody: cached ? 'This removes files from Git tracking but keeps the working copies.' : 'This stages file deletion and removes the working copies from disk.' })
  }
  if (verb === 'cherry-pick' || verb === 'revert') {
    const revision = rest.find(v => !v.startsWith('-'))
    if (!revision) return { ok: false, reason: `Specify a commit: git ${verb} COMMIT, or use --continue/--abort for an in-progress operation.` }
    return result('advanced', { operation: verb, revision }, { requiresConfirmation: true, confirmationTitle: `${verb === 'cherry-pick' ? 'Apply' : 'Revert'} commit ${revision}?`, confirmationBody: verb === 'cherry-pick' ? 'This applies the selected commit to the current branch and may create conflicts.' : 'This creates a new commit that reverses the selected commit; it does not erase published history.' })
  }
  return { ok: false, reason: `The command “git ${verb || ''}” is not implemented in Git Center. Nothing was executed. Supported commands are shown by the smart suggestions.` }
}
