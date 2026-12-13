package com.hye.editor;

import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.GZIPInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.archivers.sevenz.SevenZFile;
import org.apache.commons.compress.archivers.sevenz.SevenZArchiveEntry;
import org.apache.commons.compress.compressors.gzip.GzipCompressorInputStream;
import com.github.junrar.Archive;
import com.github.junrar.rarfile.FileHeader;

@CapacitorPlugin(name = "ZipExtraction")
public class ZipExtractionPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "Hyecode-ZIP-Extractor");
        thread.setDaemon(true);
        return thread;
    });
    private static final int MAX_ENTRIES = 20000;
    private static final long MAX_TOTAL_BYTES = 1024L * 1024L * 1024L;
    private static final long MAX_ENTRY_BYTES = 256L * 1024L * 1024L;

    @PluginMethod
    public void extractZip(PluginCall call) {
        final String archivePath = call.getString("archivePath", "");
        final String archiveUri = call.getString("archiveUri", "");
        final String destinationPath = call.getString("destinationPath", "");
        final boolean mustBeNew = call.getBoolean("mustBeNew", false);
        if ((archivePath.trim().isEmpty() && archiveUri.trim().isEmpty()) || destinationPath.trim().isEmpty()) {
            call.reject("The ZIP archive and extraction destination are required.");
            return;
        }
        executor.execute(() -> extract(call, archivePath, archiveUri, destinationPath, mustBeNew));
    }


    @PluginMethod
    public void extractArchive(PluginCall call) {
        final String archivePath = call.getString("archivePath", "");
        final String archiveUri = call.getString("archiveUri", "");
        final String destinationPath = call.getString("destinationPath", "");
        final String archiveName = call.getString("archiveName", "");
        final boolean mustBeNew = call.getBoolean("mustBeNew", false);
        if ((archivePath.trim().isEmpty() && archiveUri.trim().isEmpty()) || destinationPath.trim().isEmpty()) {
            call.reject("The archive and extraction destination are required.");
            return;
        }
        executor.execute(() -> extractAny(call, archivePath, archiveUri, archiveName, destinationPath, mustBeNew));
    }

    private void extractAny(PluginCall call, String archivePath, String archiveUri, String archiveName, String destinationPath, boolean mustBeNew) {
        File root = null;
        File staged = null;
        final List<File> createdFiles = new ArrayList<>();
        final List<File> createdDirectories = new ArrayList<>();
        try {
            String name = archiveName == null || archiveName.isEmpty()
                ? (!archivePath.isEmpty() ? new File(archivePath).getName() : "archive")
                : archiveName;
            String lower = name.toLowerCase(java.util.Locale.ROOT);
            String format = lower.endsWith(".tar.gz") || lower.endsWith(".tgz") ? "targz"
                : lower.endsWith(".7z") ? "7z"
                : lower.endsWith(".rar") ? "rar"
                : lower.endsWith(".tar") ? "tar"
                : lower.endsWith(".gz") ? "gz"
                : lower.endsWith(".zip") ? "zip" : "";
            if (format.isEmpty()) throw new IllegalStateException("Unsupported archive format. Supported formats: ZIP, 7Z, RAR, TAR, GZ and TAR.GZ.");

            File archiveFile;
            if (!archiveUri.trim().isEmpty()) {
                staged = File.createTempFile("hyecode-archive-", ".bin", getContext().getCacheDir());
                try (InputStream input = getContext().getContentResolver().openInputStream(Uri.parse(archiveUri));
                     FileOutputStream output = new FileOutputStream(staged)) {
                    if (input == null) throw new IllegalStateException("Android could not read the selected archive.");
                    byte[] buffer = new byte[32768]; int read; long copied = 0;
                    while ((read = input.read(buffer)) != -1) {
                        copied += read;
                        if (copied > MAX_TOTAL_BYTES) throw new IllegalStateException("The compressed archive exceeds the 1 GB input safety limit.");
                        output.write(buffer, 0, read);
                    }
                }
                archiveFile = staged;
            } else {
                archiveFile = new File(archivePath).getCanonicalFile();
                if (!archiveFile.isFile() || !archiveFile.canRead()) throw new IllegalStateException("The archive could not be read.");
            }

            root = new File(destinationPath).getCanonicalFile();
            if (mustBeNew && root.exists()) throw new IllegalStateException("The destination folder already exists. Choose another name; nothing was extracted.");
            if (!root.exists()) { if (!root.mkdirs()) throw new IllegalStateException("Could not create the extraction folder."); createdDirectories.add(root); }
            if (!root.isDirectory() || !root.canWrite()) throw new IllegalStateException("The extraction destination is not a writable folder.");

            ExtractStats stats = new ExtractStats();
            switch (format) {
                case "zip":
                    try (InputStream in = new FileInputStream(archiveFile); ZipInputStream zip = new ZipInputStream(new BufferedInputStream(in))) {
                        ZipEntry entry;
                        while ((entry = zip.getNextEntry()) != null) {
                            writeEntry(root, entry.getName(), entry.isDirectory(), zip, stats, createdFiles, createdDirectories);
                            zip.closeEntry();
                        }
                    }
                    break;
                case "tar":
                    try (TarArchiveInputStream tar = new TarArchiveInputStream(new BufferedInputStream(new FileInputStream(archiveFile)))) {
                        TarArchiveEntry entry;
                        while ((entry = tar.getNextTarEntry()) != null) {
                            if (entry.isSymbolicLink() || entry.isLink()) throw new IllegalStateException("This archive contains a symbolic or hard link. It was rejected for safety.");
                            writeEntry(root, entry.getName(), entry.isDirectory(), tar, stats, createdFiles, createdDirectories);
                        }
                    }
                    break;
                case "targz":
                    try (InputStream file = new FileInputStream(archiveFile);
                         GzipCompressorInputStream gzip = new GzipCompressorInputStream(new BufferedInputStream(file));
                         TarArchiveInputStream tar = new TarArchiveInputStream(gzip)) {
                        TarArchiveEntry entry;
                        while ((entry = tar.getNextTarEntry()) != null) {
                            if (entry.isSymbolicLink() || entry.isLink()) throw new IllegalStateException("This archive contains a symbolic or hard link. It was rejected for safety.");
                            writeEntry(root, entry.getName(), entry.isDirectory(), tar, stats, createdFiles, createdDirectories);
                        }
                    }
                    break;
                case "gz":
                    String outputName = name.substring(0, name.length() - 3);
                    if (outputName.isEmpty()) outputName = "decompressed";
                    try (InputStream gzip = new GzipCompressorInputStream(new BufferedInputStream(new FileInputStream(archiveFile)))) {
                        writeEntry(root, outputName, false, gzip, stats, createdFiles, createdDirectories);
                    }
                    break;
                case "7z":
                    try (SevenZFile seven = new SevenZFile(archiveFile)) {
                        SevenZArchiveEntry entry;
                        while ((entry = seven.getNextEntry()) != null) {
                            if (entry.isAntiItem()) throw new IllegalStateException("The 7z archive contains an unsupported anti-item entry.");
                            if (entry.getName() == null) continue;
                            InputStream entryStream = new SevenZEntryInputStream(seven, entry.getSize());
                            writeEntry(root, entry.getName(), entry.isDirectory(), entryStream, stats, createdFiles, createdDirectories);
                        }
                    }
                    break;
                case "rar":
                    try (Archive rar = new Archive(archiveFile)) {
                        if (rar.isEncrypted()) throw new IllegalStateException("This RAR archive is encrypted. Password-protected RAR extraction is not enabled yet.");
                        List<FileHeader> headers = rar.getFileHeaders();
                        for (FileHeader header : headers) {
                            String entryName = header.getFileName();
                            if (header.isDirectory()) {
                                writeEntry(root, entryName, true, new ByteArrayInputStream(new byte[0]), stats, createdFiles, createdDirectories);
                            } else {
                                BoundedByteArrayOutputStream bytes = new BoundedByteArrayOutputStream((int) MAX_ENTRY_BYTES);
                                rar.extractFile(header, bytes);
                                writeEntry(root, entryName, false, new ByteArrayInputStream(bytes.toByteArray()), stats, createdFiles, createdDirectories);
                            }
                        }
                    }
                    break;
            }
            if (stats.entries == 0) throw new IllegalStateException("The selected file is not a valid or non-empty archive.");
            JSObject result = new JSObject();
            result.put("success", true); result.put("destinationPath", root.getAbsolutePath());
            result.put("entriesProcessed", stats.entries); result.put("filesExtracted", stats.files); result.put("bytesExtracted", stats.bytes);
            call.resolve(result);
        } catch (Exception error) {
            for (int i = createdFiles.size() - 1; i >= 0; i--) try { createdFiles.get(i).delete(); } catch (Exception ignored) {}
            for (int i = createdDirectories.size() - 1; i >= 0; i--) try { createdDirectories.get(i).delete(); } catch (Exception ignored) {}
            call.reject(error.getMessage() == null ? "Archive extraction failed." : error.getMessage(), error);
        } finally {
            if (staged != null) try { staged.delete(); } catch (Exception ignored) {}
        }
    }

    private static final class ExtractStats { int entries = 0; int files = 0; long bytes = 0; }
    private static final class BoundedByteArrayOutputStream extends java.io.ByteArrayOutputStream {
        private final int maximum;
        BoundedByteArrayOutputStream(int maximum) { this.maximum = maximum; }
        @Override public synchronized void write(int value) {
            if (count >= maximum) throw new IllegalStateException("A RAR entry exceeds the 256 MB safety limit.");
            super.write(value);
        }
        @Override public synchronized void write(byte[] bytes, int offset, int length) {
            if ((long) count + length > maximum) throw new IllegalStateException("A RAR entry exceeds the 256 MB safety limit.");
            super.write(bytes, offset, length);
        }
    }
    private static final class SevenZEntryInputStream extends InputStream {
        private final SevenZFile archive; private long remaining;
        SevenZEntryInputStream(SevenZFile archive, long size) { this.archive = archive; this.remaining = size; }
        @Override public int read() throws java.io.IOException { byte[] b = new byte[1]; int n = read(b, 0, 1); return n < 0 ? -1 : b[0] & 0xff; }
        @Override public int read(byte[] b, int off, int len) throws java.io.IOException {
            if (remaining <= 0) return -1;
            int n = archive.read(b, off, (int)Math.min(len, remaining));
            if (n > 0) remaining -= n;
            return n;
        }
    }

    private void writeEntry(File root, String rawName, boolean directory, InputStream input, ExtractStats stats,
                            List<File> createdFiles, List<File> createdDirectories) throws Exception {
        stats.entries++;
        if (stats.entries > MAX_ENTRIES) throw new IllegalStateException("This archive contains too many entries (limit: 20,000).");
        String raw = rawName == null ? "" : rawName.replace('\\', '/');
        if (raw.isEmpty() || raw.startsWith("/") || raw.matches("^[A-Za-z]:.*") || raw.indexOf('\0') >= 0)
            throw new IllegalStateException("The archive contains an unsafe file path.");
        for (String segment : raw.split("/")) if ("..".equals(segment))
            throw new IllegalStateException("The archive contains a path-traversal entry and was rejected.");
        String normalized = raw.replaceAll("/+$", "");
        if (normalized.isEmpty()) return;
        File target = new File(root, normalized).getCanonicalFile();
        String prefix = root.getPath() + File.separator;
        if (!target.getPath().startsWith(prefix)) throw new IllegalStateException("The archive contains a path outside the selected destination.");
        if (directory || raw.endsWith("/")) {
            if (target.exists() && !target.isDirectory()) throw new IllegalStateException("A file already exists at " + normalized + ". Nothing was overwritten.");
            if (!target.exists()) ensureDirectories(target, root, createdDirectories);
        } else {
            File parent = target.getParentFile(); if (parent != null) ensureDirectories(parent, root, createdDirectories);
            if (target.exists()) throw new IllegalStateException("A file named " + normalized + " already exists. Nothing was overwritten.");
            long entryBytes = 0; byte[] buffer = new byte[32768];
            try (FileOutputStream output = new FileOutputStream(target, false)) {
                createdFiles.add(target); int read;
                while ((read = input.read(buffer)) != -1) {
                    entryBytes += read; stats.bytes += read;
                    if (entryBytes > MAX_ENTRY_BYTES) throw new IllegalStateException("An archive entry exceeds the 256 MB safety limit.");
                    if (stats.bytes > MAX_TOTAL_BYTES) throw new IllegalStateException("The extracted data exceeds the 1 GB safety limit.");
                    output.write(buffer, 0, read);
                }
            }
            stats.files++;
        }
        JSObject progress = new JSObject(); progress.put("entriesProcessed", stats.entries); progress.put("filesExtracted", stats.files);
        progress.put("bytesExtracted", stats.bytes); progress.put("currentEntry", normalized); notifyListeners("extractProgress", progress);
    }

    private void extract(PluginCall call, String archivePath, String archiveUri, String destinationPath, boolean mustBeNew) {
        File root = null;
        final List<File> createdFiles = new ArrayList<>();
        final List<File> createdDirectories = new ArrayList<>();
        try {
            root = new File(destinationPath).getCanonicalFile();
            if (mustBeNew && root.exists()) throw new IllegalStateException("The destination folder already exists. Choose another name; nothing was extracted.");
            if (!root.exists()) {
                if (!root.mkdirs()) throw new IllegalStateException("Could not create the extraction folder.");
                createdDirectories.add(root);
            }
            if (!root.isDirectory() || !root.canWrite()) throw new IllegalStateException("The extraction destination is not a writable folder.");

            InputStream source;
            if (!archiveUri.trim().isEmpty()) {
                source = getContext().getContentResolver().openInputStream(Uri.parse(archiveUri));
                if (source == null) throw new IllegalStateException("Android could not read the selected ZIP archive.");
            } else {
                File archive = new File(archivePath).getCanonicalFile();
                if (!archive.isFile() || !archive.canRead()) throw new IllegalStateException("The ZIP archive could not be read.");
                source = new FileInputStream(archive);
            }

            Set<String> seen = new HashSet<>();
            int entryCount = 0;
            int fileCount = 0;
            long totalBytes = 0;
            try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(source))) {
                ZipEntry entry;
                byte[] buffer = new byte[32768];
                while ((entry = zip.getNextEntry()) != null) {
                    entryCount++;
                    if (entryCount > MAX_ENTRIES) throw new IllegalStateException("This archive contains too many entries (limit: 20,000).");
                    String raw = entry.getName() == null ? "" : entry.getName().replace('\\', '/');
                    if (raw.isEmpty() || raw.startsWith("/") || raw.matches("^[A-Za-z]:.*") || raw.indexOf('\0') >= 0) {
                        throw new IllegalStateException("The archive contains an unsafe file path.");
                    }
                    String[] segments = raw.split("/");
                    for (String segment : segments) {
                        if ("..".equals(segment)) throw new IllegalStateException("The archive contains a path-traversal entry and was rejected.");
                    }
                    String normalized = raw.replaceAll("/+$", "");
                    if (normalized.isEmpty() || !seen.add(normalized)) throw new IllegalStateException("The archive contains duplicate or invalid paths.");

                    File target = new File(root, normalized).getCanonicalFile();
                    String rootPrefix = root.getPath() + File.separator;
                    if (!target.getPath().equals(root.getPath()) && !target.getPath().startsWith(rootPrefix)) {
                        throw new IllegalStateException("The archive contains a path outside the selected destination.");
                    }

                    if (entry.isDirectory() || raw.endsWith("/")) {
                        if (target.exists() && !target.isDirectory()) throw new IllegalStateException("A file already exists at " + normalized + ". Nothing was overwritten.");
                        if (!target.exists()) ensureDirectories(target, root, createdDirectories);
                    } else {
                        File parent = target.getParentFile();
                        if (parent != null) ensureDirectories(parent, root, createdDirectories);
                        if (target.exists()) throw new IllegalStateException("A file named " + normalized + " already exists. Nothing was overwritten.");
                        long entryBytes = 0;
                        try (FileOutputStream output = new FileOutputStream(target, false)) {
                            createdFiles.add(target);
                            int read;
                            while ((read = zip.read(buffer)) != -1) {
                                entryBytes += read;
                                totalBytes += read;
                                if (entryBytes > MAX_ENTRY_BYTES) throw new IllegalStateException("An archive entry exceeds the 256 MB safety limit.");
                                if (totalBytes > MAX_TOTAL_BYTES) throw new IllegalStateException("The extracted data exceeds the 1 GB safety limit.");
                                output.write(buffer, 0, read);
                            }
                            output.flush();
                        }
                        fileCount++;
                    }
                    zip.closeEntry();
                    JSObject progress = new JSObject();
                    progress.put("entriesProcessed", entryCount);
                    progress.put("filesExtracted", fileCount);
                    progress.put("bytesExtracted", totalBytes);
                    progress.put("currentEntry", normalized);
                    notifyListeners("extractProgress", progress);
                }
            }
            if (entryCount == 0) throw new IllegalStateException("The selected file is not a valid ZIP archive or it is empty.");
            JSObject result = new JSObject();
            result.put("success", true);
            result.put("destinationPath", root.getAbsolutePath());
            result.put("entriesProcessed", entryCount);
            result.put("filesExtracted", fileCount);
            result.put("bytesExtracted", totalBytes);
            call.resolve(result);
        } catch (Exception error) {
            for (int i = createdFiles.size() - 1; i >= 0; i--) {
                try { createdFiles.get(i).delete(); } catch (Exception ignored) { }
            }
            for (int i = createdDirectories.size() - 1; i >= 0; i--) {
                try { createdDirectories.get(i).delete(); } catch (Exception ignored) { }
            }
            call.reject(error.getMessage() == null ? "ZIP extraction failed." : error.getMessage(), error);
        }
    }
    private void ensureDirectories(File directory, File root, List<File> createdDirectories) throws Exception {
        List<File> missing = new ArrayList<>();
        File current = directory;
        while (current != null && !current.exists() && (current.equals(root) || current.getPath().startsWith(root.getPath() + File.separator))) {
            missing.add(current);
            current = current.getParentFile();
        }
        for (int i = missing.size() - 1; i >= 0; i--) {
            File next = missing.get(i);
            if (!next.mkdir() && !next.isDirectory()) throw new IllegalStateException("Could not create folder " + next.getName() + ".");
            createdDirectories.add(next);
        }
    }

}
