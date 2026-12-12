package com.hye.editor;

import android.content.Context;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.os.Build;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "KeyboardBridge")
public class KeyboardBridgePlugin extends Plugin {
    private void updateKeyboard(PluginCall call, boolean show) {
        getActivity().runOnUiThread(() -> {
            try {
                View target = getActivity().getCurrentFocus();
                if (target == null) target = getActivity().getWindow().getDecorView();
                Window window = getActivity().getWindow();
                InputMethodManager manager = (InputMethodManager) getActivity().getSystemService(Context.INPUT_METHOD_SERVICE);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowInsetsController controller = window.getInsetsController();
                    if (controller != null) {
                        if (show) controller.show(WindowInsets.Type.ime());
                        else controller.hide(WindowInsets.Type.ime());
                    }
                }

                if (manager != null && target != null) {
                    if (show) {
                        manager.showSoftInput(target, InputMethodManager.SHOW_IMPLICIT);
                    } else {
                        android.os.IBinder token = target.getWindowToken();
                        if (token == null) token = window.getDecorView().getWindowToken();
                        if (token != null) manager.hideSoftInputFromWindow(token, 0);
                    }
                }

                JSObject result = new JSObject();
                result.put("requestedVisible", show);
                // On Android 11+ expose the current inset snapshot separately from
                // the requested action. IME visibility transitions are asynchronous.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    android.view.WindowInsets insets = window.getDecorView().getRootWindowInsets();
                    if (insets != null) result.put("currentlyVisible", insets.isVisible(WindowInsets.Type.ime()));
                }
                call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "Android keyboard state could not be changed." : error.getMessage());
            }
        });
    }

    @PluginMethod
    public void hide(PluginCall call) { updateKeyboard(call, false); }

    @PluginMethod
    public void show(PluginCall call) { updateKeyboard(call, true); }
}
