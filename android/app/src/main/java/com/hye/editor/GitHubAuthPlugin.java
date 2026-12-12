package com.hye.editor;

import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "GitHubAuth")
public class GitHubAuthPlugin extends Plugin {
    // Register a GitHub App, enable Device Flow, then replace this value with its client ID.
    private static final String CLIENT_ID = "Iv23IikeB2yDEyfhWBUW";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private GitHubCredentialStore store;

    @Override public void load() { store = new GitHubCredentialStore(getContext()); }

    private void work(PluginCall call, Task task) {
        worker.execute(() -> {
            try { JSObject result = task.run(); getActivity().runOnUiThread(() -> call.resolve(result)); }
            catch (Exception error) { String message = error.getMessage() == null ? "GitHub authentication failed." : error.getMessage(); getActivity().runOnUiThread(() -> call.reject(message)); }
        });
    }
    private interface Task { JSObject run() throws Exception; }

    private JSONObject request(String endpoint, String method, String body, String bearer) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(endpoint).openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(15000); connection.setReadTimeout(20000);
        connection.setRequestProperty("Accept", endpoint.contains("/login/") ? "application/json" : "application/vnd.github+json");
        connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
        connection.setRequestProperty("User-Agent", "Hyecode-Android");
        if (bearer != null) connection.setRequestProperty("Authorization", "Bearer " + bearer);
        if (body != null) {
            connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            try (OutputStream out = connection.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
        }
        int status = connection.getResponseCode();
        InputStream stream = status >= 200 && status < 400 ? connection.getInputStream() : connection.getErrorStream();
        StringBuilder text = new StringBuilder();
        if (stream != null) try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) { String line; while ((line = reader.readLine()) != null) text.append(line); }
        connection.disconnect();
        JSONObject json;
        try { json = text.length() == 0 ? new JSONObject() : new JSONObject(text.toString()); }
        catch (org.json.JSONException notObject) { json = new JSONObject(); json.put("_raw_body", text.toString()); }
        json.put("_http_status", status);
        return json;
    }
    private String form(String... pairs) throws Exception {
        StringBuilder value = new StringBuilder();
        for (int i = 0; i < pairs.length; i += 2) { if (value.length() > 0) value.append('&'); value.append(URLEncoder.encode(pairs[i], "UTF-8")).append('=').append(URLEncoder.encode(pairs[i+1], "UTF-8")); }
        return value.toString();
    }
    private void requireClientId() {
        if (CLIENT_ID.startsWith("REPLACE_")) throw new IllegalStateException("GitHub Device Flow is not configured yet. Add the Client ID from your registered GitHub App in GitHubAuthPlugin.java.");
    }

    @PluginMethod public void startDeviceFlow(PluginCall call) {
        work(call, () -> {
            requireClientId();
            // offline_access opts this GitHub App into refresh tokens, allowing the
            // encrypted Android credential to survive the short-lived access token.
            JSONObject data = request("https://github.com/login/device/code", "POST", form("client_id", CLIENT_ID, "scope", "offline_access read:user user:email"), null);
            String deviceCode = data.optString("device_code", "");
            String oauthError = data.optString("error", "");
            int httpStatus = data.optInt("_http_status", 0);
            if (httpStatus < 200 || httpStatus >= 300 || deviceCode.isEmpty() || !oauthError.isEmpty()) {
                String description = data.optString("error_description", "");
                StringBuilder message = new StringBuilder("GitHub Device Flow request failed");
                if (httpStatus > 0) message.append(" (HTTP ").append(httpStatus).append(")");
                if (!oauthError.isEmpty()) message.append(" · ").append(oauthError);
                if (!description.isEmpty()) message.append(": ").append(description);
                if ("device_flow_disabled".equals(oauthError)) message.append(" Enable Device Flow in this GitHub App's settings.");
                if ("incorrect_client_credentials".equals(oauthError)) message.append(" Check that this is the GitHub App Client ID, not the App ID or client secret.");
                if (description.isEmpty() && oauthError.isEmpty()) message.append(". Check the network connection and GitHub App Client ID.");
                throw new IllegalStateException(message.toString());
            }
            JSObject result = new JSObject();
            result.put("deviceCode", deviceCode); result.put("userCode", data.getString("user_code"));
            result.put("verificationUri", data.optString("verification_uri", "https://github.com/login/device"));
            result.put("expiresIn", data.optInt("expires_in", 900)); result.put("interval", data.optInt("interval", 5));
            return result;
        });
    }

    @PluginMethod public void pollDeviceFlow(PluginCall call) {
        work(call, () -> {
            requireClientId();
            String deviceCode = call.getString("deviceCode");
            if (deviceCode == null || deviceCode.trim().isEmpty()) throw new IllegalArgumentException("Device authorization code is missing.");
            JSONObject data = request("https://github.com/login/oauth/access_token", "POST", form("client_id", CLIENT_ID, "device_code", deviceCode, "grant_type", "urn:ietf:params:oauth:grant-type:device_code"), null);
            JSObject result = new JSObject();
            String error = data.optString("error", "");
            if (!error.isEmpty()) { result.put("status", error); result.put("message", data.optString("error_description", error)); return result; }
            String token = data.optString("access_token", "");
            if (token.isEmpty()) throw new IllegalStateException("GitHub returned no access token.");
            long now = System.currentTimeMillis() / 1000L;
            String refreshToken = data.optString("refresh_token", "");
            long accessLifetime = data.optLong("expires_in", 0);
            long refreshLifetime = data.optLong("refresh_token_expires_in", 0);
            store.saveOAuth(token, refreshToken,
                accessLifetime > 0 ? now + accessLifetime : 0,
                refreshLifetime > 0 ? now + refreshLifetime : 0);
            result.put("status", "authorized"); result.put("tokenType", data.optString("token_type", "bearer"));
            return result;
        });
    }

    @PluginMethod public void savePat(PluginCall call) {
        work(call, () -> {
            String token = call.getString("token");
            if (token == null || token.trim().isEmpty()) throw new IllegalArgumentException("Enter a GitHub personal access token.");
            JSONObject user = request("https://api.github.com/user", "GET", null, token.trim());
            if (user.optInt("_http_status") != 200) throw new IllegalArgumentException(user.optInt("_http_status") == 401 ? "GitHub rejected this token." : "GitHub token validation failed.");
            boolean persist = call.getBoolean("persist", false);
            if (persist) store.save(token.trim()); else store.clear();
            JSObject result = new JSObject(); result.put("login", user.optString("login")); result.put("id", user.optLong("id")); result.put("persisted", persist); result.put("token", persist ? "" : token.trim());
            return result;
        });
    }

    @PluginMethod public void getCredential(PluginCall call) {
        work(call, () -> { JSObject result = new JSObject(); String token = store.read(); result.put("hasCredential", token != null); result.put("token", token == null ? "" : token); return result; });
    }
    @PluginMethod public void clearCredential(PluginCall call) { work(call, () -> { store.clear(); JSObject result = new JSObject(); result.put("cleared", true); return result; }); }
    @PluginMethod public void getUser(PluginCall call) {
        work(call, () -> {
            String token = getUsableToken(getContext());
            if (token == null) token = call.getString("token");
            if (token == null || token.trim().isEmpty()) throw new IllegalStateException("Connect GitHub first.");

            JSONObject user = request("https://api.github.com/user", "GET", null, token.trim());
            if (user.optInt("_http_status") != 200) throw new IllegalStateException("GitHub authentication expired or was revoked.");

            String login = user.optString("login", "").trim();
            String displayName = user.optString("name", "").trim();
            if (displayName.isEmpty()) displayName = login;

            String email = "";
            String emailSource = "missing";
            boolean emailVerified = false;
            boolean emailPermission = false;
            JSONObject emailResponse = request("https://api.github.com/user/emails", "GET", null, token.trim());
            int emailStatus = emailResponse.optInt("_http_status");
            if (emailStatus == 200) {
                emailPermission = true;
                JSONArray addresses = emailResponse.optJSONArray("emails");
                // The endpoint normally returns an array directly, not an object.
                if (addresses == null) {
                    try {
                        JSONArray direct = new JSONArray(emailResponse.optString("_raw_body", "[]"));
                        addresses = direct;
                    } catch (Exception ignored) { }
                }
                if (addresses != null) {
                    JSONObject primaryVerified = null;
                    JSONObject anyVerified = null;
                    for (int i = 0; i < addresses.length(); i++) {
                        JSONObject candidate = addresses.optJSONObject(i);
                        if (candidate == null || !candidate.optBoolean("verified", false)) continue;
                        if (anyVerified == null) anyVerified = candidate;
                        if (candidate.optBoolean("primary", false)) { primaryVerified = candidate; break; }
                    }
                    JSONObject selected = primaryVerified != null ? primaryVerified : anyVerified;
                    if (selected != null) {
                        email = selected.optString("email", "").trim();
                        emailVerified = !email.isEmpty();
                        emailSource = primaryVerified != null ? "verified-primary" : "verified";
                    }
                }
            }
            if (email.isEmpty()) {
                String publicEmail = user.optString("email", "").trim();
                if (!publicEmail.equals("null")) email = publicEmail;
                if (!email.isEmpty()) emailSource = "public-profile";
            }

            JSObject result = new JSObject();
            result.put("login", login);
            result.put("id", user.optLong("id"));
            result.put("name", displayName);
            result.put("email", email);
            result.put("emailVerified", emailVerified);
            result.put("emailSource", emailSource);
            result.put("emailPermission", emailPermission);
            return result;
        });
    }
    @PluginMethod public void listRepos(PluginCall call) {
        work(call, () -> { String token = getUsableToken(getContext()); if (token == null) token = call.getString("token"); if (token == null) throw new IllegalStateException("Connect GitHub first."); JSONObject unused = new JSONObject(); HttpURLConnection c = (HttpURLConnection)new URL("https://api.github.com/user/repos?sort=updated&per_page=100&visibility=all").openConnection(); c.setRequestProperty("Authorization", "Bearer " + token); c.setRequestProperty("Accept", "application/vnd.github+json"); c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28"); c.setRequestProperty("User-Agent", "Hyecode-Android"); int status = c.getResponseCode(); InputStream s = status >= 200 && status < 300 ? c.getInputStream() : c.getErrorStream(); StringBuilder b = new StringBuilder(); if (s != null) try (BufferedReader r = new BufferedReader(new InputStreamReader(s, StandardCharsets.UTF_8))) { String line; while ((line = r.readLine()) != null) b.append(line); } c.disconnect(); if (status != 200) throw new IllegalStateException("Could not load GitHub repositories (HTTP " + status + ")."); JSONArray repos = new JSONArray(b.toString()); JSObject result = new JSObject(); result.put("repositories", repos); return result; });
    }
    static String getUsableToken(android.content.Context context) throws Exception {
        GitHubCredentialStore store = new GitHubCredentialStore(context);
        JSONObject bundle = store.readBundle();
        if (bundle == null) return null;
        String access = bundle.optString("access_token", "");
        long expiresAt = bundle.optLong("expires_at", 0);
        if (access.isEmpty()) return null;
        if (expiresAt == 0 || expiresAt > (System.currentTimeMillis() / 1000L) + 60) return access;
        String refresh = bundle.optString("refresh_token", "");
        if (refresh.isEmpty() || bundle.optLong("refresh_expires_at", 0) <= System.currentTimeMillis() / 1000L) throw new IllegalStateException("GitHub authorization expired. Reconnect your account.");
        if (CLIENT_ID.startsWith("REPLACE_")) throw new IllegalStateException("GitHub App Client ID is not configured.");
        HttpURLConnection connection = (HttpURLConnection) new URL("https://github.com/login/oauth/access_token").openConnection();
        connection.setRequestMethod("POST"); connection.setConnectTimeout(15000); connection.setReadTimeout(20000); connection.setDoOutput(true);
        connection.setRequestProperty("Accept", "application/json"); connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        String body = "client_id=" + URLEncoder.encode(CLIENT_ID, "UTF-8") + "&grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8");
        try (OutputStream out = connection.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
        int status = connection.getResponseCode(); InputStream stream = status >= 200 && status < 400 ? connection.getInputStream() : connection.getErrorStream();
        StringBuilder text = new StringBuilder(); if (stream != null) try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) { String line; while ((line = reader.readLine()) != null) text.append(line); }
        connection.disconnect(); JSONObject data = text.length() == 0 ? new JSONObject() : new JSONObject(text.toString());
        String nextAccess = data.optString("access_token", "");
        if (status < 200 || status >= 300 || nextAccess.isEmpty()) throw new IllegalStateException("Could not refresh GitHub authorization. Reconnect your account.");
        long now = System.currentTimeMillis() / 1000L;
        String nextRefresh = data.optString("refresh_token", refresh);
        long nextAccessLifetime = data.optLong("expires_in", 0);
        long nextRefreshLifetime = data.optLong("refresh_token_expires_in", bundle.optLong("refresh_expires_at", 0) - now);
        store.saveOAuth(nextAccess, nextRefresh,
            nextAccessLifetime > 0 ? now + nextAccessLifetime : 0,
            nextRefreshLifetime > 0 ? now + nextRefreshLifetime : bundle.optLong("refresh_expires_at", 0));
        return nextAccess;
    }

    @PluginMethod public void openVerificationPage(PluginCall call) {
        String uri = call.getString("url", "https://github.com/login/device");
        try { Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri)); intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(intent); call.resolve(); }
        catch (Exception e) { call.reject("Could not open the browser."); }
    }
}
