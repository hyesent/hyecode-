package com.hye.editor;

import android.content.Context;
import android.view.View;
import android.view.inputmethod.InputMethodManager;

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
                InputMethodManager manager = (InputMethodManager) getActivity().getSystemService(Context.INPUT_METHOD_SERVICE);
                if (manager != null) {
                    // Zero flags are the cross-version default. HIDE_NOT_ALWAYS has no
                    // effect on newer Android releases, so do not use that deprecated flag.
                    if (show) {
                        manager.showSoftInput(target, 0);
                    } else {
                        View decor = getActivity().getWindow().getDecorView();
                        android.os.IBinder token = target.getWindowToken();
                        if (token == null) token = decor.getWindowToken();
                        if (token != null) manager.hideSoftInputFromWindow(token, 0);
                    }
                }
                JSObject result = new JSObject();
                result.put("visible", show);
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
