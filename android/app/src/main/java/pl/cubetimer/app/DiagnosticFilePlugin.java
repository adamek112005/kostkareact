package pl.cubetimer.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.annotation.RequiresApi;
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
    private static final String TAG = "CubertFileExport";

    @PluginMethod
    public void save(PluginCall call) {
        String contents = call.getString("contents");
        if (contents == null) {
            call.reject("File contents are missing.");
            return;
        }
        String mimeType = call.getString("mimeType", "application/json");
        String fileName = call.getString("fileName", "cube-diagnostics.json");
        if (!(mimeType.equals("application/json") || mimeType.equals("text/csv")) || !fileName.matches("[A-Za-z0-9._-]{1,120}")) {
            call.reject("Invalid file name or type.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && Boolean.TRUE.equals(call.getBoolean("saveToDownloads"))) {
            try {
                writeToDownloads(fileName, mimeType, contents);
                JSObject response = new JSObject();
                response.put("cancelled", false);
                response.put("location", "downloads");
                call.resolve(response);
                return;
            } catch (IOException | RuntimeException e) {
                Log.w(TAG, "Downloads write failed. Opening the document picker.", e);
            }
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        try {
            startActivityForResult(call, intent, "documentChosen");
        } catch (ActivityNotFoundException | SecurityException e) {
            call.reject("Could not open the system file picker.", e);
        }
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private void writeToDownloads(String fileName, String mimeType, String contents) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri downloads = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri uri = resolver.insert(downloads, values);
        if (uri == null) throw new IOException("Could not create the file in Downloads.");

        try {
            writeFile(resolver, uri, contents);
            ContentValues published = new ContentValues();
            published.put(MediaStore.Downloads.IS_PENDING, 0);
            if (resolver.update(uri, published, null, null) != 1) {
                throw new IOException("Could not make the saved file visible in Downloads.");
            }
        } catch (IOException | RuntimeException e) {
            try {
                resolver.delete(uri, null, null);
            } catch (RuntimeException cleanupError) {
                e.addSuppressed(cleanupError);
            }
            throw e;
        }
    }

    private static void writeFile(ContentResolver resolver, Uri uri, String contents) throws IOException {
        try (OutputStream output = resolver.openOutputStream(uri)) {
            if (output == null) throw new IOException("Could not open the selected file.");
            output.write(contents.getBytes(StandardCharsets.UTF_8));
        }
    }

    @ActivityCallback
    private void documentChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK) {
            JSObject response = new JSObject();
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }
        if (uri == null) {
            call.reject("The system file picker did not return a file.");
            return;
        }
        String contents = call.getString("contents");
        if (contents == null) {
            call.reject("File contents are missing.");
            return;
        }
        try {
            writeFile(getContext().getContentResolver(), uri, contents);
            JSObject response = new JSObject();
            response.put("cancelled", false);
            call.resolve(response);
        } catch (IOException | RuntimeException e) {
            call.reject("Could not save the selected file.", e);
        }
    }
}
