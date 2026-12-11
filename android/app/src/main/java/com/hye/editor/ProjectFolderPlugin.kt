package com.hye.editor

import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.os.Environment
import java.io.File
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "ProjectFolder")
class ProjectFolderPlugin : Plugin() {
    @PluginMethod
    fun pickFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "folderPicked")
    }

    @com.getcapacitor.annotation.ActivityCallback
    private fun folderPicked(call: PluginCall, result: androidx.activity.result.ActivityResult) {
        if (result.resultCode != android.app.Activity.RESULT_OK) {
            call.reject("Folder selection cancelled")
            return
        }
        val uri: Uri = result.data?.data ?: run {
            call.reject("No folder was selected")
            return
        }
        try {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        } catch (_: SecurityException) { }

        // Resolve Android's primary shared-storage tree to a canonical filesystem path
        // used by the editor's file:// operations and the native JGit bridge.
        val documentId = try { DocumentsContract.getTreeDocumentId(uri) } catch (_: Exception) { "" }
        if (documentId.startsWith("primary:")) {
            val relative = documentId.removePrefix("primary:").trim('/')
            val storageRoot = Environment.getExternalStorageDirectory()
            val folder = if (relative.isBlank()) storageRoot else File(storageRoot, relative)
            val canonical = try { folder.canonicalFile } catch (_: Exception) { folder.absoluteFile }
            val displayName = canonical.name.ifBlank { "Internal storage" }
            if (!canonical.exists() || !canonical.isDirectory || !canonical.canRead() || !canonical.canWrite()) {
                call.reject("Android selected $displayName (${canonical.absolutePath}), but the folder is not readable and writable by Hyecode. Enable ‘Allow access to manage all files’ and choose the folder again.")
                return
            }
            call.resolve(JSObject().put("path", canonical.absolutePath).put("name", displayName).put("uri", uri.toString()))
        } else {
            call.reject("This storage provider does not expose a normal filesystem path that JGit can safely operate on. Choose a folder under Internal storage.")
        }
    }
}
