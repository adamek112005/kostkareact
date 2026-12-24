package pl.cubetimer.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeUtilities")
public class NativeUtilitiesPlugin extends Plugin {
    private boolean keepScreenOn = false;

    @PluginMethod
    public void readText(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData clip = clipboard == null ? null : clipboard.getPrimaryClip();
                CharSequence text = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).getText();
                if (text == null) { call.reject("No text available."); return; }
                JSObject result = new JSObject();
                result.put("text", text.toString());
                call.resolve(result);
            } catch (RuntimeException e) { call.reject("Could not paste text.", e); }
        });
    }

    @PluginMethod
    public void copyText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("Text is missing.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null) { call.reject("Clipboard is unavailable."); return; }
            try {
                clipboard.setPrimaryClip(ClipData.newPlainText("Cubert moves", text));
                call.resolve();
            } catch (RuntimeException e) { call.reject("Could not copy text.", e); }
        });
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) { call.reject("Wake lock state is missing."); return; }
        getActivity().runOnUiThread(() -> {
            keepScreenOn = enabled;
            applyScreenFlag(enabled);
            call.resolve();
        });
    }

    private void applyScreenFlag(boolean enabled) {
        if (enabled) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override protected void handleOnPause() { applyScreenFlag(false); }
    @Override protected void handleOnResume() { applyScreenFlag(keepScreenOn); }
    @Override protected void handleOnDestroy() { keepScreenOn = false; applyScreenFlag(false); }
}
