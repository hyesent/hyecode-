package com.hye.editor;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import android.net.Uri;
import android.os.Environment;
import android.os.Build;
import android.provider.DocumentsContract;

import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.PullResult;
import org.eclipse.jgit.api.PushCommand;
import org.eclipse.jgit.transport.PushResult;
import org.eclipse.jgit.api.Status;
import org.eclipse.jgit.api.errors.GitAPIException;
import org.eclipse.jgit.dircache.DirCache;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.PersonIdent;
import org.eclipse.jgit.lib.ReflogEntry;
import org.eclipse.jgit.lib.ReflogReader;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.eclipse.jgit.transport.RefSpec;
import org.eclipse.jgit.transport.RemoteConfig;
import org.eclipse.jgit.transport.URIish;
import org.eclipse.jgit.transport.UsernamePasswordCredentialsProvider;
import org.eclipse.jgit.diff.DiffEntry;
import org.eclipse.jgit.diff.DiffFormatter;
import org.eclipse.jgit.diff.RawTextComparator;
import org.eclipse.jgit.storage.file.FileRepositoryBuilder;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "GitBridge")
public class GitBridgePlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private interface GitTask { JSObject run() throws Exception; }

    private void execute(PluginCall call, GitTask task) {
        worker.execute(() -> {
            try {
                JSObject result = task.run();
                getActivity().runOnUiThread(() -> call.resolve(result));
            } catch (Throwable error) {
                String message = error.getMessage();
                if (message == null || message.trim().isEmpty()) message = error.getClass().getSimpleName();
                final String safeMessage = message;
                final Exception cause = error instanceof Exception ? (Exception) error : new Exception(error);
                getActivity().runOnUiThread(() -> call.reject(safeMessage, cause));
            }
        });
    }

    private File directory(PluginCall call) throws Exception {
        String raw = call.getString("path");
        if (raw == null || raw.trim().isEmpty()) throw new IllegalArgumentException("A workspace path is required.");
        String path = raw.trim();
        List<File> candidates = new ArrayList<>();
        File storageRoot = Environment.getExternalStorageDirectory();

        // Accept a persisted Android Storage Access Framework tree URI as well as
        // the ordinary filesystem path used by the editor and JGit.
        if (path.equals("/")) {
            candidates.add(storageRoot);
        } else if (path.startsWith("/") && !path.startsWith(storageRoot.getAbsolutePath())
                && !path.startsWith("/sdcard/")
                && !path.startsWith("/data/") && !path.startsWith("/system/")
                && !path.startsWith("/vendor/") && !path.startsWith("/product/")
                && !path.startsWith("/apex/") && !path.startsWith("/proc/")
                && !path.startsWith("/dev/") && !path.startsWith("/mnt/")) {
            // Older Hyecode builds could persist `/ProjectName` from the Open Path
            // field. That is a shared-storage-relative path, not a directory at `/`.
            candidates.add(new File(storageRoot, path.replaceFirst("^/+", "")));
        }
        if (path.startsWith("content://")) {
            try {
                Uri uri = Uri.parse(path);
                String documentId = DocumentsContract.getTreeDocumentId(uri);
                if (documentId.startsWith("primary:")) {
                    String relative = documentId.substring("primary:".length()).replaceFirst("^/+", "");
                    candidates.add(relative.isEmpty() ? storageRoot : new File(storageRoot, relative));
                }
            } catch (Exception ignored) { }
        }
        if (path.startsWith("primary:")) {
            candidates.add(new File(storageRoot, path.substring("primary:".length()).replaceFirst("^/+", "")));
        }
        candidates.add(new File(path));
        if (path.startsWith("/sdcard/")) candidates.add(new File(storageRoot, path.substring("/sdcard/".length())));
        if (path.startsWith("/storage/emulated/0/")) candidates.add(new File(storageRoot, path.substring("/storage/emulated/0/".length())));
        if (!new File(path).isAbsolute() && !path.startsWith("content://")) candidates.add(new File(storageRoot, path));

        boolean allFilesAccessRequired = false;
        for (File candidate : candidates) {
            try {
                File folder = candidate.getCanonicalFile();
                String storagePath = storageRoot.getCanonicalPath();
                String resolvedPath = folder.getCanonicalPath();
                boolean inSharedStorage = resolvedPath.equals(storagePath) || resolvedPath.startsWith(storagePath + File.separator);
                if (inSharedStorage && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
                    allFilesAccessRequired = true;
                    continue;
                }
                if (folder.exists() && folder.isDirectory() && folder.canRead() && folder.canWrite()) return folder;
            } catch (Exception ignored) { }
        }
        if (allFilesAccessRequired) throw new IllegalStateException("Android file-management access is required for Git operations in shared folders. Enable Allow access to manage all files for Hyecode in Android Settings, then reopen Git Center.");
        File attempted = candidates.isEmpty() ? new File(path) : candidates.get(0);
        throw new IllegalArgumentException("Hyecode received the folder selection but Android could not resolve it to a readable directory (" + attempted.getAbsolutePath() + "). Reopen the folder using Open Folder and grant read/write access to that location.");
    }

    private Git openGit(PluginCall call) throws Exception {
        File folder = directory(call);
        FileRepositoryBuilder builder = new FileRepositoryBuilder().findGitDir(folder);
        if (builder.getGitDir() == null) throw new IllegalStateException("This folder is not a Git repository. Run git init first, or clone a repository into it.");
        return new Git(builder.build());
    }

    private CredentialsProvider credentials(PluginCall call) throws Exception {
        String token = call.getString("token");
        // Native operations prefer the Android Keystore-backed credential. The optional
        // call argument remains for temporary browser/legacy sessions only.
        if (token == null || token.trim().isEmpty()) {
            token = GitHubAuthPlugin.getUsableToken(getContext());
        }
        if (token == null || token.trim().isEmpty()) return null;
        return new UsernamePasswordCredentialsProvider("x-access-token", token.trim());
    }

    private JSArray strings(Collection<String> values) {
        JSArray array = new JSArray();
        if (values != null) for (String value : values) array.put(value);
        return array;
    }

    private JSObject baseResult(File folder) {
        JSObject result = new JSObject();
        result.put("path", folder.getAbsolutePath());
        return result;
    }

    @PluginMethod
    public void init(PluginCall call) {
        execute(call, () -> {
            File folder = directory(call);
            try (Git git = Git.init().setDirectory(folder).call()) {
                git.getRepository().getConfig().save();
            }
            JSObject result = baseResult(folder);
            result.put("initialized", true);
            result.put("message", "Initialized an empty Git repository.");
            return result;
        });
    }

    @PluginMethod
    public void clone(PluginCall call) {
        execute(call, () -> {
            String uri = call.getString("url");
            if (uri == null || !uri.startsWith("https://")) throw new IllegalArgumentException("Use an HTTPS repository URL. SSH key authentication is not configured in this app.");
            File folder = directoryForClone(call);
            if (folder.exists() && folder.list() != null && folder.list().length > 0) throw new IllegalStateException("The clone destination is not empty. Choose an empty folder to protect existing files.");
            File parent = folder.getParentFile();
            if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IllegalStateException("Could not create the clone destination parent folder.");
            org.eclipse.jgit.api.CloneCommand command = Git.cloneRepository().setURI(uri).setDirectory(folder).setCloneAllBranches(true);
            CredentialsProvider cp = credentials(call);
            if (cp != null) command.setCredentialsProvider(cp);
            try (Git ignored = command.call()) { }
            JSObject result = baseResult(folder);
            result.put("cloned", true);
            result.put("message", "Repository cloned with its Git history.");
            return result;
        });
    }

    private File directoryForClone(PluginCall call) throws Exception {
        String path = call.getString("path");
        if (path == null || path.trim().isEmpty()) throw new IllegalArgumentException("A clone destination path is required.");
        path = path.trim().replace('\\', '/');
        File storageRoot = Environment.getExternalStorageDirectory();
        File destination;
        if (path.startsWith("primary:")) {
            destination = new File(storageRoot, path.substring("primary:".length()).replaceFirst("^/+", ""));
        } else if (path.equals("/sdcard") || path.startsWith("/sdcard/")) {
            destination = path.equals("/sdcard") ? storageRoot : new File(storageRoot, path.substring("/sdcard/".length()));
        } else if (!path.startsWith("/")) {
            // Relative clone destinations are shared-storage-relative too.
            destination = new File(storageRoot, path);
        } else if (path.startsWith("/") && !path.startsWith(storageRoot.getAbsolutePath())
                && !path.startsWith("/storage/") && !path.startsWith("/data/")
                && !path.startsWith("/system/") && !path.startsWith("/vendor/")
                && !path.startsWith("/product/") && !path.startsWith("/apex/")
                && !path.startsWith("/mnt/") && !path.startsWith("/proc/")
                && !path.startsWith("/dev/")) {
            // Treat legacy values such as /Projects/NewApp as shared-storage paths.
            destination = new File(storageRoot, path.replaceFirst("^/+", ""));
        } else {
            destination = new File(path);
        }
        File canonical = destination.getCanonicalFile();
        String root = storageRoot.getCanonicalPath();
        String resolved = canonical.getCanonicalPath();
        boolean inSharedStorage = resolved.equals(root) || resolved.startsWith(root + File.separator);
        if (inSharedStorage && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
            throw new IllegalStateException("Android file-management access is required to clone into shared storage. Enable Allow access to manage all files for Hyecode.");
        }
        return canonical;
    }

    @PluginMethod
    public void inspect(PluginCall call) {
        execute(call, () -> inspectFolder(directory(call)));
    }

    private JSObject inspectFolder(File folder) throws Exception {
        JSObject result = baseResult(folder);
        FileRepositoryBuilder builder = new FileRepositoryBuilder().findGitDir(folder);
        if (builder.getGitDir() == null) {
            result.put("repoExists", false);
            result.put("isClean", false);
            result.put("message", "No .git repository exists in this workspace.");
            result.put("untracked", new JSArray());
            result.put("modified", new JSArray());
            result.put("staged", new JSArray());
            result.put("deleted", new JSArray());
            result.put("conflicting", new JSArray());
            return result;
        }
        try (Git git = new Git(builder.build())) {
            Repository repo = git.getRepository();
            Status status = git.status().call();
            String branch = repo.getBranch();
            String fullBranch = repo.getFullBranch();
            List<RemoteConfig> remoteConfigs = RemoteConfig.getAllRemoteConfigs(repo.getConfig());
            JSArray remotes = new JSArray();
            String firstRemoteUrl = "";
            for (RemoteConfig remoteConfig : remoteConfigs) {
                String remoteUrlValue = remoteConfig.getURIs().isEmpty() ? "" : remoteConfig.getURIs().get(0).toString();
                if (firstRemoteUrl.isEmpty()) firstRemoteUrl = remoteUrlValue;
                JSObject remoteItem = new JSObject();
                remoteItem.put("name", remoteConfig.getName());
                remoteItem.put("url", remoteUrlValue);
                JSArray fetchUrls = new JSArray();
                for (URIish fetchUri : remoteConfig.getURIs()) fetchUrls.put(fetchUri.toString());
                JSArray pushUrls = new JSArray();
                for (URIish pushUri : remoteConfig.getPushURIs()) pushUrls.put(pushUri.toString());
                remoteItem.put("fetchUrls", fetchUrls);
                remoteItem.put("pushUrls", pushUrls);
                remotes.put(remoteItem);
            }
            String remoteUrl = repo.getConfig().getString("remote", "origin", "url");
            if (remoteUrl == null) remoteUrl = firstRemoteUrl;
            String remoteName = repo.getConfig().getString("branch", branch, "remote");
            String mergeRef = repo.getConfig().getString("branch", branch, "merge");
            String upstream = null;
            if (remoteName != null && mergeRef != null) {
                String shortBranch = mergeRef.startsWith(Constants.R_HEADS) ? mergeRef.substring(Constants.R_HEADS.length()) : mergeRef;
                upstream = "refs/remotes/" + remoteName + "/" + shortBranch;
            }
            int ahead = 0, behind = 0;
            ObjectId head = repo.resolve(Constants.HEAD);
            ObjectId remoteHead = upstream == null ? null : repo.resolve(upstream);
            boolean configuredUpstream = remoteName != null && mergeRef != null;
            boolean historiesUnrelated = false;
            if (head != null && remoteHead != null) {
                try { for (RevCommit ignored : git.log().addRange(remoteHead, head).call()) ahead++; } catch (Exception ignored) { }
                try { for (RevCommit ignored : git.log().addRange(head, remoteHead).call()) behind++; } catch (Exception ignored) { }
                try {
                    Set<String> localHistory = new HashSet<>();
                    try (RevWalk localWalk = new RevWalk(repo)) {
                        localWalk.markStart(localWalk.parseCommit(head));
                        for (RevCommit commit : localWalk) localHistory.add(commit.getName());
                    }
                    boolean commonCommit = false;
                    try (RevWalk remoteWalk = new RevWalk(repo)) {
                        remoteWalk.markStart(remoteWalk.parseCommit(remoteHead));
                        for (RevCommit commit : remoteWalk) {
                            if (localHistory.contains(commit.getName())) { commonCommit = true; break; }
                        }
                    }
                    historiesUnrelated = !commonCommit;
                } catch (Exception ignored) { }
            }
            result.put("repoExists", true);
            result.put("hasCommits", head != null);
            result.put("gitDir", repo.getDirectory().getAbsolutePath());
            result.put("workTree", repo.getWorkTree() == null ? "" : repo.getWorkTree().getAbsolutePath());
            result.put("bare", repo.isBare());
            result.put("branch", branch);
            result.put("detachedHead", fullBranch != null && !fullBranch.startsWith(Constants.R_HEADS));
            result.put("head", head == null ? "" : head.name());
            result.put("remoteUrl", remoteUrl == null ? "" : remoteUrl);
            result.put("remoteName", remoteName == null ? "" : remoteName);
            result.put("upstream", upstream == null ? "" : upstream);
            result.put("hasUpstream", configuredUpstream);
            result.put("hasFetchedUpstream", remoteHead != null);
            result.put("upstreamBranch", mergeRef == null ? "" : (mergeRef.startsWith(Constants.R_HEADS) ? mergeRef.substring(Constants.R_HEADS.length()) : mergeRef));
            result.put("branchRemote", remoteName == null ? "" : remoteName);
            result.put("remoteCount", remoteConfigs.size());
            result.put("defaultBranch", repo.getConfig().getString("init", null, "defaultBranch") == null ? "" : repo.getConfig().getString("init", null, "defaultBranch"));
            result.put("objectFormat", repo.getConfig().getString("extensions", null, "objectFormat") == null ? "sha1" : repo.getConfig().getString("extensions", null, "objectFormat"));
            result.put("shallow", new File(repo.getDirectory(), "shallow").exists());
            result.put("historiesUnrelated", historiesUnrelated);
            result.put("remotes", remotes);
            result.put("ahead", ahead);
            result.put("behind", behind);
            result.put("isClean", status.isClean());
            result.put("repositoryState", repo.getRepositoryState().name());
            result.put("untracked", strings(status.getUntracked()));
            result.put("untrackedFolders", strings(status.getUntrackedFolders()));
            result.put("modified", strings(status.getModified()));
            result.put("stagedAdded", strings(status.getAdded()));
            result.put("stagedChanged", strings(status.getChanged()));
            result.put("stagedRemoved", strings(status.getRemoved()));
            result.put("deleted", strings(status.getMissing()));
            result.put("conflicting", strings(status.getConflicting()));
            result.put("ignored", strings(status.getIgnoredNotInIndex()));
            JSArray remoteBranches = new JSArray();
            for (Ref remoteRef : git.branchList().setListMode(org.eclipse.jgit.api.ListBranchCommand.ListMode.REMOTE).call()) {
                remoteBranches.put(Repository.shortenRefName(remoteRef.getName()));
            }
            result.put("remoteBranches", remoteBranches);
            JSArray staged = new JSArray();
            for (String value : status.getAdded()) staged.put(value);
            for (String value : status.getChanged()) if (!status.getAdded().contains(value)) staged.put(value);
            for (String value : status.getRemoved()) if (!status.getAdded().contains(value) && !status.getChanged().contains(value)) staged.put(value);
            result.put("staged", staged);
            try {
                Iterable<RevCommit> commits = git.log().setMaxCount(1).call();
                for (RevCommit commit : commits) {
                    JSObject last = new JSObject();
                    last.put("id", commit.getName());
                    last.put("shortId", commit.abbreviate(8).name());
                    last.put("message", commit.getShortMessage());
                    last.put("author", commit.getAuthorIdent() == null ? "" : commit.getAuthorIdent().getName());
                    last.put("timestamp", commit.getCommitTime());
                    result.put("lastCommit", last);
                    break;
                }
            } catch (Exception ignored) { }
            result.put("userName", repo.getConfig().getString("user", null, "name") == null ? "" : repo.getConfig().getString("user", null, "name"));
            result.put("userEmail", repo.getConfig().getString("user", null, "email") == null ? "" : repo.getConfig().getString("user", null, "email"));
            return result;
        }
    }

    @PluginMethod
    public void stage(PluginCall call) {
        execute(call, () -> {
            try (Git git = openGit(call)) {
                JSArray files = call.getArray("files");
                boolean updateOnly = call.getBoolean("updateOnly", false);
                if (files == null || files.length() == 0) {
                    if (!updateOnly) git.add().addFilepattern(".").call();
                    git.add().setUpdate(true).addFilepattern(".").call();
                } else for (int i = 0; i < files.length(); i++) {
                    String path = files.getString(i);
                    if (path != null && !path.trim().isEmpty()) {
                        File target = new File(git.getRepository().getWorkTree(), path);
                        if (!updateOnly && target.exists()) git.add().addFilepattern(path).call();
                        git.add().setUpdate(true).addFilepattern(path).call();
                    }
                }
            }
            JSObject result = inspectFolder(directory(call));
            result.put("message", "Selected changes staged.");
            return result;
        });
    }

    @PluginMethod
    public void commit(PluginCall call) {
        execute(call, () -> {
            try (Git git = openGit(call)) {
                String message = call.getString("message");
                boolean amend = call.getBoolean("amend", false);
                Repository repo = git.getRepository();
                if ((message == null || message.trim().isEmpty()) && amend && call.getBoolean("noEdit", false)) {
                    ObjectId head = repo.resolve(Constants.HEAD);
                    if (head == null) throw new IllegalStateException("There is no previous commit to amend.");
                    try (RevWalk walk = new RevWalk(repo)) { message = walk.parseCommit(head).getFullMessage(); }
                }
                if (message == null || message.trim().isEmpty()) throw new IllegalArgumentException("A commit message is required.");
                String name = repo.getConfig().getString("user", null, "name");
                String email = repo.getConfig().getString("user", null, "email");
                boolean saveIdentity = false;

                // Preserve any repository-specific identity. The app-level identity is
                // only a fallback for fields that are genuinely missing in this repo.
                if (name == null || name.trim().isEmpty()) {
                    String preferredName = call.getString("name");
                    if (preferredName != null && !preferredName.trim().isEmpty()) {
                        name = preferredName.trim();
                        repo.getConfig().setString("user", null, "name", name);
                        saveIdentity = true;
                    }
                } else {
                    name = name.trim();
                }
                if (email == null || email.trim().isEmpty()) {
                    String preferredEmail = call.getString("email");
                    if (preferredEmail != null && !preferredEmail.trim().isEmpty()) {
                        email = preferredEmail.trim();
                        repo.getConfig().setString("user", null, "email", email);
                        saveIdentity = true;
                    }
                } else {
                    email = email.trim();
                }
                if (name == null || name.trim().isEmpty() || email == null || email.trim().isEmpty()) {
                    throw new IllegalStateException("Git author identity is incomplete. Set both a Git author name and email in Hyecode Git Identity before committing.");
                }
                if (!android.util.Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
                    throw new IllegalStateException("The configured Git author email is not a valid email address. Correct it in Git Identity before committing.");
                }
                if (saveIdentity) repo.getConfig().save();
                Status status = git.status().call();
                if (!amend && status.getAdded().isEmpty() && status.getChanged().isEmpty() && status.getRemoved().isEmpty()) throw new IllegalStateException("There is nothing staged to commit. Stage changes first.");
                git.commit().setAmend(amend).setMessage(message.trim()).setAuthor(new PersonIdent(name, email)).setCommitter(new PersonIdent(name, email)).call();
            }
            JSObject result = inspectFolder(directory(call));
            result.put("message", "Commit created successfully.");
            return result;
        });
    }

    @PluginMethod
    public void addRemote(PluginCall call) {
        execute(call, () -> {
            String name = call.getString("name", "origin");
            String url = call.getString("url");
            if (url == null || url.trim().isEmpty()) throw new IllegalArgumentException("A remote URL is required.");
            String cleanUrl = url.trim();
            if (cleanUrl.matches("(?i)^https?://[^/]*@.*")) throw new IllegalArgumentException("Do not store credentials in .git/config. Use a credential-free HTTPS URL; GitHub authentication is supplied securely for each remote operation.");
            URIish remoteUri = new URIish(cleanUrl);
            try (Git git = openGit(call)) {
                if (git.getRepository().getConfig().getString("remote", name, "url") != null) {
                    git.getRepository().getConfig().setString("remote", name, "url", cleanUrl);
                    git.getRepository().getConfig().save();
                } else git.remoteAdd().setName(name).setUri(remoteUri).call();
            }
            JSObject result = inspectFolder(directory(call));
            result.put("message", "Remote " + name + " configured.");
            return result;
        });
    }

    @PluginMethod
    public void config(PluginCall call) {
        execute(call, () -> {
            try (Git git = openGit(call)) {
                Repository repo = git.getRepository();
                String name = call.getString("name");
                String email = call.getString("email");
                if (name != null) {
                    if (name.trim().isEmpty()) throw new IllegalArgumentException("Git author name cannot be blank.");
                    repo.getConfig().setString("user", null, "name", name.trim());
                }
                if (email != null) {
                    if (email.trim().isEmpty() || !android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()) throw new IllegalArgumentException("Enter a valid Git author email address.");
                    repo.getConfig().setString("user", null, "email", email.trim());
                }
                repo.getConfig().save();
            }
            JSObject result = inspectFolder(directory(call));
            result.put("message", "Repository identity updated.");
            return result;
        });
    }

    @PluginMethod
    public void fetch(PluginCall call) {
        execute(call, () -> {
            try (Git git = openGit(call)) {
                String remote = call.getString("remote", "origin");
                org.eclipse.jgit.api.FetchCommand command = git.fetch().setRemote(remote).setRemoveDeletedRefs(true);
                CredentialsProvider cp = credentials(call); if (cp != null) command.setCredentialsProvider(cp);
                command.call();
            }
            JSObject result = inspectFolder(directory(call));
            result.put("message", "Fetched remote refs and refreshed tracking information.");
            return result;
        });
    }

    @PluginMethod
    public void pull(PluginCall call) {
        execute(call, () -> {
            PullResult pull;
            try (Git git = openGit(call)) {
                String strategy = call.getString("strategy", "merge");
                org.eclipse.jgit.api.PullCommand command = git.pull().setRebase("rebase".equalsIgnoreCase(strategy));
                String requestedRemote = call.getString("remote");
                String requestedBranch = call.getString("branch");
                if (requestedRemote != null && !requestedRemote.trim().isEmpty()) command.setRemote(requestedRemote.trim());
                if (requestedBranch != null && !requestedBranch.trim().isEmpty()) command.setRemoteBranchName(requestedBranch.trim());
                if (call.getBoolean("ffOnly", false)) command.setFastForward(org.eclipse.jgit.api.MergeCommand.FastForwardMode.FF_ONLY);
                CredentialsProvider cp = credentials(call); if (cp != null) command.setCredentialsProvider(cp);
                pull = command.call();
            }
            JSObject result = inspectFolder(directory(call));
            boolean successful = pull.isSuccessful();
            result.put("successful", successful);
            result.put("message", successful ? "Remote changes integrated." : "Pull did not complete cleanly. Inspect the repository state and resolve the reported conflicts.");
            result.put("mergeStatus", pull.getMergeResult() == null ? "" : pull.getMergeResult().getMergeStatus().name());
            result.put("rebaseStatus", pull.getRebaseResult() == null ? "" : pull.getRebaseResult().getStatus().name());
            return result;
        });
    }

    @PluginMethod
    public void push(PluginCall call) {
        execute(call, () -> {
            try (Git git = openGit(call)) {
                Repository repository = git.getRepository();
                String branch = repository.getBranch();
                String configuredRemote = repository.getConfig().getString("branch", branch, "remote");
                String configuredMerge = repository.getConfig().getString("branch", branch, "merge");
                String remote = call.getString("remote");
                if (remote == null || remote.trim().isEmpty()) remote = configuredRemote == null || configuredRemote.trim().isEmpty() ? "origin" : configuredRemote.trim();
                boolean force = call.getBoolean("force", false);
                String requestedBranch = call.getString("branch");
                String requestedRefspec = call.getString("refspec");
                String targetBranch = requestedBranch != null && !requestedBranch.trim().isEmpty() ? requestedBranch.trim() : branch;
                if ((requestedRefspec == null || requestedRefspec.trim().isEmpty()) && (requestedBranch == null || requestedBranch.trim().isEmpty()) && remote.equals(configuredRemote) && configuredMerge != null && configuredMerge.startsWith(Constants.R_HEADS)) targetBranch = configuredMerge.substring(Constants.R_HEADS.length());
                String refspecValue = requestedRefspec != null && !requestedRefspec.trim().isEmpty() ? requestedRefspec.trim() : (requestedBranch != null && !requestedBranch.trim().isEmpty() ? "refs/heads/" + targetBranch + ":refs/heads/" + targetBranch : "HEAD:refs/heads/" + targetBranch);
                PushCommand command = git.push().setRemote(remote).setRefSpecs(new RefSpec(refspecValue)).setForce(force);
                CredentialsProvider cp = credentials(call); if (cp != null) command.setCredentialsProvider(cp);
                Iterable<PushResult> results = command.call();
                List<String> updates = new ArrayList<>();
                boolean successful = true;
                for (PushResult pushResult : results) {
                    for (org.eclipse.jgit.transport.RemoteRefUpdate update : pushResult.getRemoteUpdates()) {
                        updates.add(update.getRemoteName() + " · " + update.getStatus().name() + (update.getMessage() == null ? "" : " · " + update.getMessage()));
                        if (update.getStatus() != org.eclipse.jgit.transport.RemoteRefUpdate.Status.OK && update.getStatus() != org.eclipse.jgit.transport.RemoteRefUpdate.Status.UP_TO_DATE) {
                            successful = false;
                            throw new IllegalStateException("Push rejected: " + update.getStatus().name() + (update.getMessage() == null ? "" : " — " + update.getMessage()));
                        }
                    }
                }
                if (successful && call.getBoolean("setUpstream", false) && targetBranch.equals(branch)) {
                    git.getRepository().getConfig().setString("branch", branch, "remote", remote);
                    git.getRepository().getConfig().setString("branch", branch, "merge", "refs/heads/" + targetBranch);
                    git.getRepository().getConfig().save();
                }
                JSObject result = inspectFolder(directory(call));
                result.put("updates", strings(updates));
                result.put("message", "Push completed.");
                return result;
            }
        });
    }

    @PluginMethod
    public void branch(PluginCall call) {
        execute(call, () -> {
            String action = call.getString("action", "list");
            try (Git git = openGit(call)) {
                if ("create".equals(action)) {
                    String name = call.getString("name");
                    if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("Enter a branch name.");
                    String startPoint = call.getString("startPoint");
                    String trackRemote = call.getString("trackRemote");
                    if (call.getBoolean("switchAfterCreate", false)) {
                        org.eclipse.jgit.api.CreateBranchCommand create = git.branchCreate().setName(name.trim());
                        if (startPoint != null && !startPoint.trim().isEmpty()) create.setStartPoint(startPoint.trim());
                        if (trackRemote != null && !trackRemote.trim().isEmpty()) create.setUpstreamMode(org.eclipse.jgit.api.CreateBranchCommand.SetupUpstreamMode.TRACK);
                        create.call();
                        git.checkout().setName(name.trim()).call();
                    } else {
                        org.eclipse.jgit.api.CreateBranchCommand create = git.branchCreate().setName(name.trim());
                        if (startPoint != null && !startPoint.trim().isEmpty()) create.setStartPoint(startPoint.trim());
                        if (trackRemote != null && !trackRemote.trim().isEmpty()) create.setUpstreamMode(org.eclipse.jgit.api.CreateBranchCommand.SetupUpstreamMode.TRACK);
                        create.call();
                    }
                } else if ("switch".equals(action)) {
                    String name = call.getString("name");
                    if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("Choose a branch to switch to.");
                    git.checkout().setName(name.trim()).call();
                } else if ("set-upstream".equals(action)) {
                    String remote = call.getString("remote", "origin");
                    String upstreamBranch = call.getString("upstreamBranch");
                    if (upstreamBranch == null || upstreamBranch.trim().isEmpty()) throw new IllegalArgumentException("Choose a remote tracking branch.");
                    String remoteRef = "refs/remotes/" + remote + "/" + upstreamBranch.trim();
                    if (git.getRepository().resolve(remoteRef) == null) throw new IllegalStateException("Remote tracking branch not found: " + remoteRef + ". Fetch the remote first.");
                    String localBranch = call.getString("localBranch");
                    if (localBranch == null || localBranch.trim().isEmpty()) localBranch = git.getRepository().getBranch();
                    if (git.getRepository().findRef(Constants.R_HEADS + localBranch.trim()) == null) {
                        throw new IllegalStateException("Local branch not found: " + localBranch.trim());
                    }
                    git.getRepository().getConfig().setString("branch", localBranch.trim(), "remote", remote);
                    git.getRepository().getConfig().setString("branch", localBranch.trim(), "merge", "refs/heads/" + upstreamBranch.trim());
                    git.getRepository().getConfig().save();
                } else if ("delete".equals(action)) {
                    String name = call.getString("name");
                    if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("Choose a branch to delete.");
                    boolean force = call.getBoolean("force", false);
                    if (name.equals(git.getRepository().getBranch())) throw new IllegalStateException("Switch away from the current branch before deleting it.");
                    git.branchDelete().setBranchNames(name.trim()).setForce(force).call();
                } else if ("rename".equals(action)) {
                    String oldName = call.getString("oldName");
                    String newName = call.getString("newName");
                    if (newName == null || newName.trim().isEmpty()) throw new IllegalArgumentException("A new branch name is required.");
                    if (oldName == null || oldName.trim().isEmpty()) oldName = git.getRepository().getBranch();
                    git.branchRename().setOldName(oldName.trim()).setNewName(newName.trim()).call();
                } else if ("copy".equals(action)) {
                    String oldName = call.getString("oldName");
                    String newName = call.getString("newName");
                    if (oldName == null || newName == null || oldName.trim().isEmpty() || newName.trim().isEmpty()) throw new IllegalArgumentException("Both old and new branch names are required.");
                    Ref source = git.getRepository().findRef(Constants.R_HEADS + oldName.trim());
                    if (source == null) throw new IllegalStateException("Source branch not found: " + oldName);
                    git.branchCreate().setName(newName.trim()).setStartPoint(source.getObjectId().name()).call();
                }
                JSArray branches = new JSArray();
                org.eclipse.jgit.api.ListBranchCommand listCommand = git.branchList();
                if (call.getBoolean("remoteOnly", false)) listCommand.setListMode(org.eclipse.jgit.api.ListBranchCommand.ListMode.REMOTE);
                else if (call.getBoolean("all", false)) listCommand.setListMode(org.eclipse.jgit.api.ListBranchCommand.ListMode.ALL);
                for (Ref ref : listCommand.call()) {
                    String fullRefName = ref.getName();
                    boolean remoteBranch = fullRefName.startsWith(Constants.R_REMOTES);
                    String shortName = Repository.shortenRefName(fullRefName);
                    JSObject item = new JSObject();
                    item.put("name", shortName);
                    item.put("fullRef", fullRefName);
                    item.put("remote", remoteBranch);
                    if (remoteBranch) {
                        String remotePath = fullRefName.substring(Constants.R_REMOTES.length());
                        int separator = remotePath.indexOf('/');
                        if (separator > 0 && separator < remotePath.length() - 1) {
                            item.put("remoteName", remotePath.substring(0, separator));
                            item.put("remoteBranch", remotePath.substring(separator + 1));
                        }
                    }
                    item.put("id", ref.getObjectId() == null ? "" : ref.getObjectId().name());
                    item.put("current", !remoteBranch && shortName.equals(git.getRepository().getBranch()));
                    branches.put(item);
                }
                JSObject result = inspectFolder(directory(call)); result.put("branches", branches); result.put("message", "Branch operation completed."); return result;
            }
        });
    }

    @PluginMethod
    public void merge(PluginCall call) {
        execute(call, () -> {
            String branch = call.getString("branch");
            if (branch == null || branch.trim().isEmpty()) throw new IllegalArgumentException("Choose the branch to merge.");
            try (Git git = openGit(call)) {
                Ref ref = git.getRepository().findRef(branch.trim());
                if (ref == null) throw new IllegalStateException("Branch not found: " + branch);
                org.eclipse.jgit.api.MergeResult merge = git.merge().include(ref).call();
                JSObject result = inspectFolder(directory(call));
                result.put("mergeStatus", merge.getMergeStatus().name());
                result.put("successful", merge.getMergeStatus().isSuccessful());
                result.put("message", merge.getMergeStatus().isSuccessful() ? "Merge completed." : "Merge needs attention. Resolve conflicts before continuing.");
                return result;
            }
        });
    }

    @PluginMethod
    public void rebase(PluginCall call) {
        execute(call, () -> {
            String action = call.getString("action", "start");
            try (Git git = openGit(call)) {
                org.eclipse.jgit.api.RebaseCommand command = git.rebase();
                org.eclipse.jgit.api.RebaseResult result;
                if ("abort".equals(action)) result = command.setOperation(org.eclipse.jgit.api.RebaseCommand.Operation.ABORT).call();
                else if ("continue".equals(action)) result = command.setOperation(org.eclipse.jgit.api.RebaseCommand.Operation.CONTINUE).call();
                else if ("skip".equals(action)) result = command.setOperation(org.eclipse.jgit.api.RebaseCommand.Operation.SKIP).call();
                else {
                    String upstream = call.getString("upstream");
                    if (upstream == null || upstream.trim().isEmpty()) throw new IllegalArgumentException("Choose the upstream branch for this rebase.");
                    result = command.setUpstream(upstream.trim()).call();
                }
                JSObject state = inspectFolder(directory(call));
                state.put("rebaseStatus", result.getStatus().name());
                state.put("successful", result.getStatus().isSuccessful());
                state.put("message", "Rebase state: " + result.getStatus().name());
                return state;
            }
        });
    }

    @PluginMethod
    public void stash(PluginCall call) {
        execute(call, () -> {
            String action = call.getString("action", "push");
            try (Git git = openGit(call)) {
                if ("pop".equals(action)) {
                    git.stashApply().setStashRef("stash@{0}").call();
                    git.stashDrop().setStashRef(0).call();
                } else if ("apply".equals(action)) git.stashApply().setStashRef("stash@{0}").call();
                else if ("list".equals(action)) {
                    JSArray stashes = new JSArray();
                    for (RevCommit commit : git.stashList().call()) { JSObject item = new JSObject(); item.put("id", commit.getName()); item.put("message", commit.getShortMessage()); stashes.put(item); }
                    JSObject result = inspectFolder(directory(call)); result.put("stashes", stashes); return result;
                } else {
                    org.eclipse.jgit.api.StashCreateCommand command = git.stashCreate();
                    String message = call.getString("message"); if (message != null) command.setWorkingDirectoryMessage(message);
                    RevCommit created = command.call();
                    if (created == null) throw new IllegalStateException("There are no local changes to stash.");
                }
            }
            JSObject result = inspectFolder(directory(call)); result.put("message", "Stash operation completed."); return result;
        });
    }

    @PluginMethod
    public void unstage(PluginCall call) {
        execute(call, () -> {
            try (Git git = openGit(call)) {
                JSArray files = call.getArray("files");
                if (files == null || files.length() == 0) git.reset().setMode(org.eclipse.jgit.api.ResetCommand.ResetType.MIXED).setRef(Constants.HEAD).call();
                else for (int i = 0; i < files.length(); i++) {
                    String path = files.getString(i);
                    if (path != null && !path.trim().isEmpty()) git.reset().addPath(path).call();
                }
            }
            JSObject result = inspectFolder(directory(call)); result.put("message", "Selected paths were removed from the index. Working files were not deleted."); return result;
        });
    }

    @PluginMethod
    public void restore(PluginCall call) {
        execute(call, () -> {
            JSArray files = call.getArray("files");
            if (files == null || files.length() == 0) throw new IllegalArgumentException("At least one explicit file path is required for restore.");
            try (Git git = openGit(call)) {
                String stage = call.getString("stage");
                for (int i = 0; i < files.length(); i++) {
                    String path = files.getString(i);
                    if (path != null && !path.trim().isEmpty()) {
                        org.eclipse.jgit.api.CheckoutCommand checkout = git.checkout().addPath(path);
                        String source = call.getString("source");
                        if (source != null && !source.trim().isEmpty() && stage == null) checkout.setStartPoint(source.trim());
                        if ("OURS".equals(stage)) checkout.setStage(org.eclipse.jgit.api.CheckoutCommand.Stage.OURS);
                        else if ("THEIRS".equals(stage)) checkout.setStage(org.eclipse.jgit.api.CheckoutCommand.Stage.THEIRS);
                        checkout.call();
                    }
                }
            }
            JSObject result = inspectFolder(directory(call)); result.put("message", "Restored selected working files from the index."); return result;
        });
    }

    @PluginMethod
    public void diff(PluginCall call) {
        execute(call, () -> {
            boolean staged = call.getBoolean("staged", false);
            try (Git git = openGit(call); ByteArrayOutputStream output = new ByteArrayOutputStream(); DiffFormatter formatter = new DiffFormatter(output)) {
                formatter.setRepository(git.getRepository()); formatter.setDiffComparator(RawTextComparator.DEFAULT); formatter.setDetectRenames(true);
                List<DiffEntry> entries = git.diff().setCached(staged).call();
                formatter.format(entries); formatter.flush();
                JSObject result = baseResult(directory(call)); result.put("diff", output.toString(StandardCharsets.UTF_8.name())); result.put("files", entries.size()); return result;
            }
        });
    }

    @PluginMethod
    public void log(PluginCall call) {
        execute(call, () -> {
            int limit = call.getInt("limit", 30);
            try (Git git = openGit(call)) {
                JSArray commits = new JSArray();
                String revision = call.getString("revision");
                ObjectId start = revision == null || revision.trim().isEmpty() ? git.getRepository().resolve(Constants.HEAD) : git.getRepository().resolve(revision.trim());
                if (start == null) {
                    if (revision != null && !revision.trim().isEmpty()) throw new IllegalStateException("Git reference not found: " + revision.trim());
                    JSObject empty = baseResult(directory(call)); empty.put("commits", commits); return empty;
                }
                for (RevCommit commit : git.log().add(start).setMaxCount(Math.max(1, Math.min(100, limit))).call()) {
                    JSObject item = new JSObject(); item.put("id", commit.getName()); item.put("shortId", commit.abbreviate(8).name()); item.put("message", commit.getShortMessage()); item.put("author", commit.getAuthorIdent() == null ? "" : commit.getAuthorIdent().getName()); item.put("email", commit.getAuthorIdent() == null ? "" : commit.getAuthorIdent().getEmailAddress()); item.put("timestamp", commit.getCommitTime()); commits.put(item);
                }
                JSObject result = baseResult(directory(call)); result.put("commits", commits); return result;
            }
        });
    }


    @PluginMethod
    public void reflog(PluginCall call) {
        execute(call, () -> {
            int limit = Math.max(1, Math.min(50, call.getInt("limit", 25)));
            try (Git git = openGit(call)) {
                JSArray entries = new JSArray();
                ReflogReader reader = git.getRepository().getReflogReader(Constants.HEAD);
                if (reader != null) {
                    List<ReflogEntry> history = reader.getReverseEntries(limit);
                    for (int i = 0; i < history.size(); i++) {
                        ReflogEntry entry = history.get(i);
                        JSObject item = new JSObject();
                        ObjectId newId = entry.getNewId();
                        item.put("id", newId == null ? "" : newId.name());
                        item.put("shortId", newId == null ? "" : newId.abbreviate(8).name());
                        item.put("oldId", entry.getOldId() == null ? "" : entry.getOldId().name());
                        item.put("selector", "HEAD@{" + i + "}");
                        item.put("comment", entry.getComment() == null ? "(no action description)" : entry.getComment());
                        PersonIdent who = entry.getWho();
                        item.put("author", who == null ? "" : who.getName());
                        item.put("timestamp", who == null ? 0 : who.getWhen().getTime() / 1000L);
                        entries.put(item);
                    }
                }
                JSObject result = baseResult(directory(call));
                result.put("reflog", entries);
                result.put("message", entries.length() == 0 ? "No local reflog entries are available." : "Read recent local HEAD movements. No references or files were changed.");
                return result;
            }
        });
    }


    @PluginMethod
    public void advanced(PluginCall call) {
        execute(call, () -> {
            String operation = call.getString("operation", "");
            try (Git git = openGit(call)) {
                Repository repo = git.getRepository();
                if ("branch-rename".equals(operation)) {
                    String oldName = call.getString("oldName");
                    String newName = call.getString("newName");
                    if (oldName == null || oldName.trim().isEmpty()) oldName = repo.getBranch();
                    if (newName == null || newName.trim().isEmpty()) throw new IllegalArgumentException("A new branch name is required.");
                    git.branchRename().setOldName(oldName.trim()).setNewName(newName.trim()).call();
                } else if ("branch-copy".equals(operation)) {
                    String oldName = call.getString("oldName"), newName = call.getString("newName");
                    Ref source = repo.findRef(Constants.R_HEADS + oldName);
                    if (source == null) throw new IllegalStateException("Source branch not found: " + oldName);
                    git.branchCreate().setName(newName).setStartPoint(source.getObjectId().name()).call();
                } else if ("remote-remove".equals(operation)) {
                    String name = call.getString("name");
                    if (name == null || repo.getConfig().getString("remote", name, "url") == null) throw new IllegalArgumentException("Remote not found: " + name);
                    repo.getConfig().unsetSection("remote", name);
                    for (String branchName : repo.getConfig().getSubsections("branch")) {
                        if (name.equals(repo.getConfig().getString("branch", branchName, "remote"))) {
                            repo.getConfig().unset("branch", branchName, "remote");
                            repo.getConfig().unset("branch", branchName, "merge");
                        }
                    }
                    repo.getConfig().save();
                } else if ("remote-rename".equals(operation)) {
                    String oldName = call.getString("oldName"), newName = call.getString("newName");
                    if (oldName == null || newName == null || oldName.trim().isEmpty() || newName.trim().isEmpty()) throw new IllegalArgumentException("Both remote names are required.");
                    RemoteConfig oldRemote = new RemoteConfig(repo.getConfig(), oldName.trim());
                    if (oldRemote.getURIs().isEmpty()) throw new IllegalArgumentException("Remote not found: " + oldName);
                    if (repo.getConfig().getString("remote", newName.trim(), "url") != null) throw new IllegalStateException("Remote already exists: " + newName);
                    repo.getConfig().setStringList("remote", newName.trim(), "url", oldRemote.getURIs().stream().map(URIish::toString).collect(java.util.stream.Collectors.toList()));
                    if (!oldRemote.getPushURIs().isEmpty()) repo.getConfig().setStringList("remote", newName.trim(), "pushurl", oldRemote.getPushURIs().stream().map(URIish::toString).collect(java.util.stream.Collectors.toList()));
                    repo.getConfig().setStringList("remote", newName.trim(), "fetch", oldRemote.getFetchRefSpecs().stream().map(RefSpec::toString).collect(java.util.stream.Collectors.toList()));
                    if (!oldRemote.getPushRefSpecs().isEmpty()) repo.getConfig().setStringList("remote", newName.trim(), "push", oldRemote.getPushRefSpecs().stream().map(RefSpec::toString).collect(java.util.stream.Collectors.toList()));
                    repo.getConfig().unsetSection("remote", oldName.trim());
                    for (String branchName : repo.getConfig().getSubsections("branch")) if (oldName.trim().equals(repo.getConfig().getString("branch", branchName, "remote"))) repo.getConfig().setString("branch", branchName, "remote", newName.trim());
                    repo.getConfig().save();
                } else if ("remote-get-url".equals(operation)) {
                    String remote = call.getString("name", "origin");
                    String key = call.getBoolean("push", false) ? "pushurl" : "url";
                    String value = repo.getConfig().getString("remote", remote, key);
                    JSObject result = inspectFolder(directory(call)); result.put("remoteUrlResult", value == null ? "" : value); return result;
                } else if ("reset".equals(operation)) {
                    String mode = call.getString("mode", "mixed").toUpperCase();
                    org.eclipse.jgit.api.ResetCommand.ResetType type = org.eclipse.jgit.api.ResetCommand.ResetType.valueOf(mode);
                    git.reset().setMode(type).setRef(call.getString("ref", Constants.HEAD)).call();
                } else if ("clean".equals(operation)) {
                    boolean dryRun = call.getBoolean("dryRun", false);
                    org.eclipse.jgit.api.CleanCommand clean = git.clean().setCleanDirectories(call.getBoolean("directories", false)).setDryRun(dryRun).setForce(!dryRun);
                    if (call.getBoolean("ignored", false)) clean.setIgnore(false);
                    Set<String> removed = clean.call();
                    JSObject result = inspectFolder(directory(call)); result.put("cleanedPaths", strings(removed)); result.put("dryRun", dryRun); result.put("message", dryRun ? "Clean preview generated; no files were deleted." : "Untracked paths cleaned."); return result;
                } else if ("rm".equals(operation)) {
                    JSArray files = call.getArray("files");
                    if (files == null || files.length() == 0) throw new IllegalArgumentException("Specify at least one path.");
                    org.eclipse.jgit.api.RmCommand rm = git.rm().setCached(call.getBoolean("cached", false));
                    for (int i = 0; i < files.length(); i++) { String path = files.getString(i); if (path != null && !path.trim().isEmpty()) rm.addFilepattern(path); }
                    rm.call();
                } else if ("cherry-pick".equals(operation)) {
                    String revision = call.getString("revision");
                    ObjectId target = revision == null ? null : repo.resolve(revision);
                    if (target == null) throw new IllegalArgumentException("Commit or reference not found: " + revision);
                    org.eclipse.jgit.api.CherryPickResult result = git.cherryPick().include(target).call();
                    JSObject state = inspectFolder(directory(call)); state.put("operationStatus", result.getStatus().name()); state.put("successful", result.getStatus() == org.eclipse.jgit.api.CherryPickResult.CherryPickStatus.OK); return state;
                } else if ("revert".equals(operation)) {
                    String revision = call.getString("revision");
                    ObjectId target = revision == null ? null : repo.resolve(revision);
                    if (target == null) throw new IllegalArgumentException("Commit or reference not found: " + revision);
                    org.eclipse.jgit.api.RevertCommand result = git.revert().include(target);
                    RevCommit reverted = result.call();
                    JSObject state = inspectFolder(directory(call)); state.put("revertedCommit", reverted == null ? "" : reverted.getName()); return state;
                } else if ("config-get".equals(operation)) {
                    String key = call.getString("key", "");
                    String[] parts = key.split("\\.", 3);
                    String value = "";
                    if (parts.length == 2) value = repo.getConfig().getString(parts[0], null, parts[1]);
                    else if (parts.length == 3) value = repo.getConfig().getString(parts[0], parts[1], parts[2]);
                    JSObject state = inspectFolder(directory(call)); state.put("configKey", key); state.put("configValue", value == null ? "" : value); return state;
                } else if ("config-list".equals(operation)) {
                    List<String> values = new ArrayList<>();
                    for (String section : repo.getConfig().getSections()) {
                        for (String subsection : repo.getConfig().getSubsections(section)) {
                            for (String key : repo.getConfig().getNames(section, subsection)) {
                                String value = repo.getConfig().getString(section, subsection, key);
                                if ("url".equals(key) || "pushurl".equals(key)) value = value == null ? "" : value.replaceAll("(?i)(https?://)[^/@\\s:]+:[^/@\\s]+@", "$1[credentials]@");
                                values.add(section + "." + subsection + "." + key + "=" + (value == null ? "" : value));
                            }
                        }
                        for (String key : repo.getConfig().getNames(section)) values.add(section + "." + key + "=" + repo.getConfig().getString(section, null, key));
                    }
                    JSObject state = inspectFolder(directory(call)); state.put("configEntries", strings(values)); return state;
                } else if ("tag-list".equals(operation)) {
                    JSArray tags = new JSArray();
                    for (Ref ref : git.tagList().call()) { JSObject item = new JSObject(); item.put("name", Repository.shortenRefName(ref.getName())); item.put("id", ref.getObjectId() == null ? "" : ref.getObjectId().name()); tags.put(item); }
                    JSObject state = inspectFolder(directory(call)); state.put("tags", tags); return state;
                } else if ("tag-create".equals(operation)) {
                    String name = call.getString("name");
                    if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("A tag name is required.");
                    org.eclipse.jgit.api.TagCommand tag = git.tag().setName(name.trim()).setAnnotated(call.getBoolean("annotated", false));
                    String message = call.getString("message"); if (message != null && !message.trim().isEmpty()) tag.setMessage(message.trim());
                    tag.call();
                } else if ("tag-delete".equals(operation)) {
                    String name = call.getString("name");
                    if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("A tag name is required.");
                    git.tagDelete().setTags(name.trim()).call();
                } else {
                    throw new IllegalArgumentException("Git operation is not implemented by the Android engine: " + operation);
                }
            }
            JSObject result = inspectFolder(directory(call)); result.put("message", "Git operation completed: " + operation); return result;
        });
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdownNow();
        super.handleOnDestroy();
    }
}
