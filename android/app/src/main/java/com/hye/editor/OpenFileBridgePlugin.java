package com.hye.editor;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.provider.MediaStore;
import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import java.io.File;
import java.io.FileOutputStream;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

@CapacitorPlugin(name = "OpenFileBridge")
public class OpenFileBridgePlugin extends Plugin {

    /**
     * Receives Android ACTION_VIEW / ACTION_EDIT files, ACTION_SEND shared content,
     * and ACTION_PROCESS_TEXT selections. Hyecode does not impose a character-count
     * cap on selected/shared text. The Android intent itself may still be subject to
     * the operating system's Binder transaction-size constraints.
     */
    @PluginMethod
    public void consumePendingFile(PluginCall call) {
        Intent intent = getActivity().getIntent();
        if (intent == null || !isOpenAction(intent.getAction())) {
            resolveUnavailable(call);
            return;
        }

        final String action = intent.getAction();
        try {
            if (Intent.ACTION_PROCESS_TEXT.equals(action)) {
                CharSequence selected = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
                if (selected != null) {
                    JSObject result = new JSObject();
                    result.put("available", true);
                    result.put("kind", "text");
                    result.put("name", "shared-selection.txt");
                    result.put("content", selected.toString());
                    result.put("mimeType", "text/plain");
                    result.put("uri", "");
                    clearConsumedIntent();
                    call.resolve(result);
                    return;
                }
            }

            if (Intent.ACTION_SEND.equals(action)) {
                CharSequence sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (sharedText != null) {
                    JSObject result = new JSObject();
                    result.put("available", true);
                    result.put("kind", "text");
                    result.put("name", "shared-content.txt");
                    result.put("content", sharedText.toString());
                    result.put("mimeType", "text/plain");
                    result.put("uri", "");
                    clearConsumedIntent();
                    call.resolve(result);
                    return;
                }
            }

            Uri uri = intent.getData();
            if (uri == null && Intent.ACTION_SEND.equals(action)) {
                Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (stream instanceof Uri) uri = (Uri) stream;
            }
            if (uri == null) {
                resolveUnavailable(call);
                return;
            }

            try {
                getContext().getContentResolver().takePersistableUriPermission(
                    uri, intent.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                );
            } catch (Exception ignored) {
                // Many providers grant temporary, not persistable, URI permissions.
            }

            String name = displayName(uri);
            String mimeType = getContext().getContentResolver().getType(uri);
            if (mimeType == null || mimeType.trim().isEmpty()) mimeType = mimeFromName(name);

            String lowerName = name.toLowerCase(Locale.ROOT);
            String lowerMime = mimeType.toLowerCase(Locale.ROOT);
            if (lowerName.endsWith(".zip") || lowerMime.contains("zip")) {
                JSObject archive = new JSObject();
                archive.put("available", true);
                archive.put("kind", "file");
                archive.put("name", name);
                archive.put("uri", uri.toString());
                archive.put("mimeType", mimeType);
                // Keep the content URI so ZipExtraction can stream the archive directly;
                // do not read an entire archive into a Base64 string in the WebView.
                clearConsumedIntent();
                call.resolve(archive);
                return;
            }

            byte[] bytes;
            try (InputStream input = getContext().getContentResolver().openInputStream(uri);
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                if (input == null) throw new IllegalStateException("Android could not open this file.");
                byte[] buffer = new byte[32 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                bytes = output.toByteArray();
            }

            JSObject result = new JSObject();
            result.put("available", true);
            result.put("name", name);
            result.put("uri", uri.toString());
            result.put("mimeType", mimeType);

            if (isTextFile(name, mimeType, bytes)) {
                String content = new String(bytes, StandardCharsets.UTF_8);
                result.put("kind", "file");
                result.put("content", content);
            } else {
                result.put("kind", "file");
                result.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            }

            clearConsumedIntent();
            call.resolve(result);
        } catch (Exception error) {
            clearConsumedIntent();
            call.reject(error.getMessage() == null ? "Could not open this file or shared content in Hyecode." : error.getMessage(), error);
        }
    }

    @PluginMethod
    public void saveDownload(PluginCall call) {
        String fileName = call.getString("fileName");
        String content = call.getString("content");
        String mimeType = call.getString("mimeType", "text/plain");
        if (fileName == null || fileName.trim().isEmpty() || content == null) {
            call.reject("A file name and file contents are required.");
            return;
        }
        try {
            Uri savedUri;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("Android could not create the download file.");
                try (OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
                    if (output == null) throw new IllegalStateException("Android could not write the download file.");
                    output.write(content.getBytes(StandardCharsets.UTF_8));
                    output.flush();
                }
                ContentValues ready = new ContentValues();
                ready.put(MediaStore.Downloads.IS_PENDING, 0);
                getContext().getContentResolver().update(uri, ready, null, null);
                savedUri = uri;
            } else {
                File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!downloads.exists() && !downloads.mkdirs()) throw new IllegalStateException("Could not create the Downloads folder.");
                File outputFile = new File(downloads, fileName);
                try (FileOutputStream output = new FileOutputStream(outputFile)) {
                    output.write(content.getBytes(StandardCharsets.UTF_8));
                    output.flush();
                }
                savedUri = Uri.fromFile(outputFile);
            }
            JSObject result = new JSObject();
            result.put("saved", true);
            result.put("uri", savedUri.toString());
            result.put("fileName", fileName);
            result.put("location", "Downloads");
            call.resolve(result);
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Could not save the download." : error.getMessage(), error);
        }
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawUri = call.getString("uri");
        String content = call.getString("content");
        if (rawUri == null || content == null) {
            call.reject("A file URI and file contents are required.");
            return;
        }
        try {
            Uri uri = Uri.parse(rawUri);
            try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (output == null) throw new IllegalStateException("Android could not write to this file location.");
                output.write(content.getBytes(StandardCharsets.UTF_8));
                output.flush();
            }
            JSObject result = new JSObject();
            result.put("saved", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Could not save this file. Reopen it from the file manager and try again." : error.getMessage(), error);
        }
    }

    private boolean isOpenAction(String action) {
        return Intent.ACTION_VIEW.equals(action)
            || Intent.ACTION_EDIT.equals(action)
            || Intent.ACTION_SEND.equals(action)
            || Intent.ACTION_PROCESS_TEXT.equals(action);
    }

    private void resolveUnavailable(PluginCall call) {
        JSObject empty = new JSObject();
        empty.put("available", false);
        call.resolve(empty);
    }

    private void clearConsumedIntent() {
        getActivity().setIntent(new Intent(getActivity(), MainActivity.class));
    }

    private boolean isTextFile(String name, String mimeType, byte[] bytes) {
        String mime = mimeType == null ? "" : mimeType.toLowerCase(Locale.ROOT);
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (mime.startsWith("text/") || mime.contains("json") || mime.contains("xml") || mime.contains("javascript")) return true;
        String[] textExtensions = {".txt", ".md", ".mdx", ".html", ".htm", ".css", ".scss", ".js", ".jsx", ".mjs", ".ts", ".tsx", ".json", ".jsonc", ".xml", ".svg", ".yaml", ".yml", ".toml", ".ini", ".py", ".java", ".kt", ".kts", ".c", ".h", ".cpp", ".hpp", ".cs", ".go", ".rs", ".php", ".rb", ".swift", ".dart", ".sql", ".sh", ".bash", ".gradle", ".env", ".gitignore", ".dockerfile", ".log"};
        for (String extension : textExtensions) if (lower.endsWith(extension)) return true;
        for (byte value : bytes) if (value == 0) return false;
        return "application/octet-stream".equals(mime) && bytes.length < 2 * 1024 * 1024;
    }

    private String mimeFromName(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".pdf")) return "application/pdf";
        return "application/octet-stream";
    }

    private String displayName(Uri uri) {
        String name = null;
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) name = cursor.getString(index);
            }
        } catch (Exception ignored) { }
        if (name == null || name.trim().isEmpty()) name = uri.getLastPathSegment();
        return name == null || name.trim().isEmpty() ? "opened-file.txt" : name;
    }
}
