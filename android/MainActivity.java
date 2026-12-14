package com.voypoka.musclemap;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final String GIF_ROOT = "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/videos/";
    private static final int EXPORT = 10, IMPORT = 11;
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private String pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
        frame.addView(web);
        frame.setBackgroundColor(Color.rgb(246,244,239));
        web.setBackgroundColor(Color.rgb(246,244,239));
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String path = url.substring(ORIGIN.length());
                    String type = null;
                    if (path.equals("index.html")) type = "text/html";
                    else if (path.equals("workout.css")) type = "text/css";
                    else if (path.equals("workout.js") || path.equals("data/body.js")
                            || path.equals("data/exercises.js")) type = "application/javascript";
                    else if (path.matches("fonts/[A-Za-z0-9-]+\\.ttf")) type = "font/ttf";
                    if (type != null) {
                        try {
                            return new WebResourceResponse(type, "UTF-8", getAssets().open(path));
                        } catch (IOException ignored) {}
                    }
                }
                if (!request.isForMainFrame() && url.startsWith(GIF_ROOT) && url.endsWith(".gif")) return null;
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request.hasGesture() && request.isForMainFrame() &&
                        "https".equals(request.getUrl().getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); }
                    catch (android.content.ActivityNotFoundException e) { message("Браузер не найден"); }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsConfirm(WebView view, String url, String text, JsResult result) {
                new android.app.AlertDialog.Builder(MainActivity.this)
                    .setMessage(text)
                    .setPositiveButton("Да", (dialog, which) -> result.confirm())
                    .setNegativeButton("Нет", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .show();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,
                            new String[]{"application/json", "text/plain", "application/octet-stream"});
                startActivityForResult(intent, IMPORT);
                return true;
            }
        });
        web.addJavascriptInterface(new ExportBridge(), "MuscleMap");
        web.loadUrl(ORIGIN + "index.html");
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    public final class ExportBridge {
        @JavascriptInterface public void exportJson(String json) {
            runOnUiThread(() -> {
                if (pendingExport != null) return;
                pendingExport = json;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, "muscle-map-" + LocalDate.now() + ".json");
                startActivityForResult(intent, EXPORT);
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == IMPORT && chooser != null) {
            chooser.onReceiveValue(uri == null ? null : new Uri[]{uri});
            chooser = null;
        } else if (request == EXPORT) {
            String json = pendingExport;
            pendingExport = null;
            if (uri == null || json == null) return;
            final Uri dest = uri;
            new Thread(() -> {
                try {
                    try (OutputStream out = getContentResolver().openOutputStream(dest, "wt")) {
                        if (out == null) throw new IOException();
                        out.write(json.getBytes(StandardCharsets.UTF_8));
                    }
                    runOnUiThread(() -> message("Файл сохранён"));
                } catch (IOException | RuntimeException e) {
                    runOnUiThread(() -> message("Не удалось сохранить файл"));
                }
            }).start();
        }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.onAndroidBack && window.onAndroidBack()", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        if (chooser != null) chooser.onReceiveValue(null);
        web.destroy();
        super.onDestroy();
    }
}
