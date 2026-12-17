package pl.cubetimer.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "DiagnosticFile")
public class DiagnosticFilePlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        if (call.getString("contents") == null) {
            call.reject("Diagnostic data is missing.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        String mimeType = call.getString("mimeType", "application/json");
        String fileName = call.getString("fileName", "cube-diagnostics.json");
        if (!(mimeType.equals("application/json") || mimeType.equals("text/csv")) || !fileName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("Invalid file name or type.");
            return;
        }
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "documentChosen");
    }

    @ActivityCallback
    private void documentChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject response = new JSObject();
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }
        String contents = call.getString("contents");
        if (contents == null) {
            call.reject("Diagnostic data is missing.");
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
            if (output == null) throw new IOException("Could not open the selected file.");
            output.write(contents.getBytes(StandardCharsets.UTF_8));
            JSObject response = new JSObject();
            response.put("cancelled", false);
            call.resolve(response);
        } catch (IOException | SecurityException e) {
            call.reject("Could not save the diagnostic file.", e);
        }
    }
}
