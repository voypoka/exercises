package com.voypoka.musclemap;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.provider.Settings;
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
    private android.widget.FrameLayout frame;
    private Boolean darkTheme;
    private ValueCallback<Uri[]> chooser;
    private String pendingExport;
    private static final int POST = 12;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        RestAlarm.createChannel(this);
        web = new WebView(this);
        frame = new android.widget.FrameLayout(this);
        frame.addView(web);
        frame.setBackgroundColor(Color.rgb(14,19,22));
        web.setBackgroundColor(Color.rgb(14,19,22));
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });

        }
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // Reuse a previously viewed guide when the gym has no connection.
        // Local app files are always served by shouldInterceptRequest.
        settings.setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String path = url.substring(ORIGIN.length());
                    String type = null;
                    if (path.equals("index.html")) type = "text/html";
                    else if (path.equals("workout.css")) type = "text/css";
                    else if (path.equals("icon.png")) type = "image/png";
                    else if (path.matches("media/[0-9]{4}\\.mp4")) type = "video/mp4";
                    else if (path.matches("media/[0-9]{4}\\.jpg")) type = "image/jpeg";
                    else if (path.equals("guides.js") || path.equals("storage.js") || path.equals("workout.js") || path.equals("data/body.js")
                            || path.equals("data/exercises.js")) type = "application/javascript";
                    else if (path.matches("fonts/[A-Za-z0-9-]+\\.ttf")) type = "font/ttf";
                    if (type != null) {
                        try {
                            return new WebResourceResponse(type, "UTF-8", getAssets().open(path));
                        } catch (IOException ignored) {}
                    }
                }
                if (!request.isForMainFrame() && url.endsWith(".jpg") &&
                        (url.startsWith("https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/images/") ||
                         url.startsWith("https://raw.githubusercontent.com/yuhonas/free-exercise-db/1970b4a8326c2e2f65d289aca7f9b7420fddf48e/exercises/"))) return null;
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
                        .setType(java.util.Arrays.stream(params.getAcceptTypes()).anyMatch(type -> type.equals("video/mp4") || type.equals(".mp4"))
                            ? "video/mp4" : "*/*");
                if ("*/*".equals(intent.getType())) intent.putExtra(Intent.EXTRA_MIME_TYPES,
                    new String[]{"application/json", "text/plain", "application/octet-stream"});
                startActivityForResult(intent, IMPORT);
                return true;
            }
        });
        web.addJavascriptInterface(new AppBridge(), "MuscleMap");
        web.loadUrl(ORIGIN + "index.html");
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (RestAlarm.OPEN.equals(intent.getAction()))
            web.evaluateJavascript("window.resumeWorkout?.()", null);
    }

    @Override protected void onResume() {
        super.onResume();
        RestAlarm.restore(this);
        web.evaluateJavascript("window.updateRestStatus?.()", null);
    }

    private void openSettings(Intent intent) {
        try {
            startActivity(intent);
        } catch (android.content.ActivityNotFoundException e) {
            message("Открой настройки приложения в Android");
        }
    }

    private void configureRest(boolean automatic) {
        String status = RestAlarm.status(this);
        if ("blocked".equals(status) && Build.VERSION.SDK_INT >= 33
                && !RestAlarm.prefs(this).getBoolean("askedPost", false)) {
            RestAlarm.prefs(this).edit().putBoolean("askedPost", true).apply();
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, POST);
        } else if ("inexact".equals(status)) {
            if (automatic && RestAlarm.prefs(this).getBoolean("askedExact", false)) return;
            RestAlarm.prefs(this).edit().putBoolean("askedExact", true).apply();
            new android.app.AlertDialog.Builder(this)
                    .setTitle("Точный таймер отдыха")
                    .setMessage("Чтобы сигнал приходил вовремя при заблокированном экране, разреши приложению задавать будильники и напоминания. Без разрешения Android может задержать уведомление.")
                    .setPositiveButton("Открыть настройки", (d, w) -> openSettings(
                            new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                                    Uri.parse("package:" + getPackageName()))))
                    .setNegativeButton("Позже", null).show();
        } else if (!automatic) {
            Intent settings = new Intent("blocked".equals(status)
                    ? Settings.ACTION_APP_NOTIFICATION_SETTINGS : Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
            settings.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            settings.putExtra(Settings.EXTRA_CHANNEL_ID, RestAlarm.CHANNEL);
            openSettings(settings);
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != POST) return;
        web.evaluateJavascript("window.updateRestStatus?.()", null);
        if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED)
            configureRest(true);
    }

    public final class AppBridge {
        @JavascriptInterface public void theme(boolean dark) {
            runOnUiThread(() -> {
                if (darkTheme != null && darkTheme == dark) return;
                darkTheme = dark;
                int color = dark ? Color.rgb(14,19,22) : Color.rgb(241,245,244);
                frame.setBackgroundColor(color);
                web.setBackgroundColor(color);
                getWindow().setStatusBarColor(color);
                getWindow().setNavigationBarColor(color);
                getWindow().getDecorView().setSystemUiVisibility(dark ? 0 :
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            });
        }
        @JavascriptInterface public String restStatus() {
            return RestAlarm.status(MainActivity.this);
        }
        @JavascriptInterface public void configureAlerts(boolean automatic) {
            runOnUiThread(() -> configureRest(automatic));
        }
        @JavascriptInterface public void setRest(long until) {
            runOnUiThread(() -> RestAlarm.schedule(MainActivity.this, until));
        }
        @JavascriptInterface public void restElapsed(long until) {
            runOnUiThread(() -> RestAlarm.finish(MainActivity.this, until));
        }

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
                    runOnUiThread(() -> {
                        message("Файл сохранён");
                        if (!isDestroyed()) web.evaluateJavascript("markExport()", null);
                    });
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
