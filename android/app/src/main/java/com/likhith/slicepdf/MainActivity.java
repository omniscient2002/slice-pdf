package com.likhith.slicepdf;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleShareIntent(intent);
    }

    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        String type = intent.getType();

        Uri uri = null;
        if (Intent.ACTION_SEND.equals(action) && "application/pdf".equals(type)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            } else {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            }
        } else if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        }

        if (uri == null) return;
        try {
            String name = getDisplayName(uri);
            File cacheFile = new File(getCacheDir(), "shared_" + System.currentTimeMillis() + "_" + name);
            copyUriToFile(uri, cacheFile);
            if (bridge != null) {
                String detail = "{ path: '" + jsEscape(cacheFile.getName()) + "', name: '" + jsEscape(name) + "' }";
                bridge.eval("window.dispatchEvent(new CustomEvent('android-share-pdf', { detail: " + detail + " }))", null);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private String jsEscape(String s) {
        return s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r");
    }

    private String getDisplayName(Uri uri) {
        String result = "shared.pdf";
        if (uri.getScheme().equals("content")) {
            try (android.database.Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) result = cursor.getString(idx);
                }
            }
        } else {
            result = new File(uri.getPath()).getName();
        }
        return result;
    }

    private void copyUriToFile(Uri uri, File dest) throws Exception {
        InputStream in = null;
        try {
            if ("file".equals(uri.getScheme())) {
                in = new java.io.FileInputStream(new File(uri.getPath()));
            } else {
                in = getContentResolver().openInputStream(uri);
            }
            if (in == null) throw new IllegalArgumentException("Cannot open input stream");
            try (OutputStream out = new FileOutputStream(dest)) {
                byte[] buf = new byte[8192];
                int len;
                while ((len = in.read(buf)) > 0) {
                    out.write(buf, 0, len);
                }
            }
        } finally {
            if (in != null) {
                try { in.close(); } catch (Exception ignored) {}
            }
        }
    }
}
