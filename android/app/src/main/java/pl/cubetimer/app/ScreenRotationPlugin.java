package pl.cubetimer.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Handler;
import android.os.Looper;
import android.view.OrientationEventListener;
import android.view.Surface;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ScreenRotation")
public class ScreenRotationPlugin extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private OrientationEventListener sensor;
    private boolean watching, resumed, declined, naturalLandscape;
    private int visibleOrientation;
    private int candidate = -1, pending, sequence;
    private final Runnable ask = () -> {
        pending = ++sequence;
        publish();
    };

    @Override public void load() {
        visibleOrientation = getContext().getResources().getConfiguration().orientation;
        int rotation = getActivity().getWindowManager().getDefaultDisplay().getRotation();
        naturalLandscape = landscape() ^ (rotation == Surface.ROTATION_90 || rotation == Surface.ROTATION_270);
        sensor = new OrientationEventListener(getContext()) {
            @Override public void onOrientationChanged(int degrees) {
                if (!watching || !resumed) return;
                int next = RotationTarget.fromAngle(degrees, naturalLandscape);
                if (next == -1) { clear(); return; }
                if ((next != 0) == landscape()) {
                    declined = false;
                    clear();
                } else if (!declined && candidate != next) {
                    clear();
                    candidate = next;
                    handler.postDelayed(ask, 750);
                }
            }
        };
    }

    private boolean landscape() {
        return getActivity().getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
    }

    private void publish() {
        JSObject data = new JSObject();
        data.put("id", pending);
        data.put("landscape", candidate != 0);
        notifyListeners("request", data);
    }

    private void clear() {
        if (candidate == -1) return;
        handler.removeCallbacks(ask);
        candidate = -1;
        if (pending != 0) {
            pending = 0;
            publish();
        }
    }

    private void syncSensor() {
        if (watching && resumed && sensor.canDetectOrientation()) sensor.enable();
        else { sensor.disable(); clear(); }
    }

    @PluginMethod public void watch(PluginCall call) {
        handler.post(() -> {
            watching = call.getBoolean("enabled", false);
            syncSensor();
            call.resolve();
        });
    }

    @PluginMethod public void respond(PluginCall call) {
        handler.post(() -> {
            if (pending != 0 && pending == call.getInt("id", 0)) {
                int target = candidate;
                declined = true; // Re-arm when the device matches the visible screen again.
                clear();
                if (call.getBoolean("accept", false)) {
                    getActivity().setRequestedOrientation(target == 0 ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                        : target == 270 ? ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                        : ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE);
                }
            }
            call.resolve();
        });
    }

    @Override protected void handleOnConfigurationChanged(Configuration config) {
        if (config.orientation != visibleOrientation) {
            visibleOrientation = config.orientation;
            declined = false;
            clear();
        }
    }

    @Override protected void handleOnResume() { resumed = true; syncSensor(); }
    @Override protected void handleOnPause() { resumed = false; syncSensor(); }
    @Override protected void handleOnDestroy() { resumed = false; syncSensor(); }
}
