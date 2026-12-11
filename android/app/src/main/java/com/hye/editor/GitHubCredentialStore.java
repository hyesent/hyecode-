package com.hye.editor;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Encrypted-at-rest storage for GitHub credentials. The AES key is non-exportable in Android Keystore. */
final class GitHubCredentialStore {
    private static final String PREFS = "hyecode_github_secure";
    private static final String TOKEN = "credential_v1";
    private static final String KEY_ALIAS = "hyecode_github_credential_key";
    private final Context context;

    GitHubCredentialStore(Context context) { this.context = context.getApplicationContext(); }

    synchronized void save(String token) throws Exception {
        JSONObject bundle = new JSONObject(); bundle.put("access_token", token); bundle.put("refresh_token", ""); bundle.put("expires_at", 0L); bundle.put("refresh_expires_at", 0L);
        saveBundle(bundle.toString());
    }

    synchronized void saveOAuth(String accessToken, String refreshToken, long expiresAt, long refreshExpiresAt) throws Exception {
        JSONObject bundle = new JSONObject(); bundle.put("access_token", accessToken); bundle.put("refresh_token", refreshToken == null ? "" : refreshToken); bundle.put("expires_at", expiresAt); bundle.put("refresh_expires_at", refreshExpiresAt);
        saveBundle(bundle.toString());
    }

    private void saveBundle(String value) throws Exception {
        byte[] iv;
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getKey());
        iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        byte[] combined = new byte[iv.length + encrypted.length];
        System.arraycopy(iv, 0, combined, 0, iv.length);
        System.arraycopy(encrypted, 0, combined, iv.length, encrypted.length);
        prefs().edit().putString(TOKEN, Base64.encodeToString(combined, Base64.NO_WRAP)).apply();
    }

    synchronized String read() throws Exception {
        String encoded = prefs().getString(TOKEN, null);
        if (encoded == null) return null;
        byte[] combined = Base64.decode(encoded, Base64.NO_WRAP);
        if (combined.length < 29) throw new IllegalStateException("Saved GitHub credential is invalid.");
        byte[] iv = new byte[12];
        byte[] encrypted = new byte[combined.length - iv.length];
        System.arraycopy(combined, 0, iv, 0, iv.length);
        System.arraycopy(combined, iv.length, encrypted, 0, encrypted.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getKey(), new GCMParameterSpec(128, iv));
        String value = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        try { return new JSONObject(value).optString("access_token", ""); }
        catch (Exception legacy) { return value; }
    }

    synchronized JSONObject readBundle() throws Exception {
        String token = read();
        if (token == null) return null;
        String encoded = prefs().getString(TOKEN, null);
        byte[] combined = Base64.decode(encoded, Base64.NO_WRAP);
        byte[] iv = new byte[12]; byte[] encrypted = new byte[combined.length - 12];
        System.arraycopy(combined, 0, iv, 0, 12); System.arraycopy(combined, 12, encrypted, 0, encrypted.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.DECRYPT_MODE, getKey(), new GCMParameterSpec(128, iv));
        String value = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        try { return new JSONObject(value); } catch (Exception ignored) { JSONObject legacy = new JSONObject(); legacy.put("access_token", value); return legacy; }
    }

    synchronized void clear() {
        prefs().edit().remove(TOKEN).apply();
    }

    synchronized boolean hasCredential() { return prefs().contains(TOKEN); }

    private SharedPreferences prefs() { return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private SecretKey getKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .build());
        return generator.generateKey();
    }
}
