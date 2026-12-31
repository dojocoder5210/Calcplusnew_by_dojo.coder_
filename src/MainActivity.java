package com.dojo.calc;

import android.app.Activity;
import android.content.res.Configuration;
import android.view.WindowInsetsController;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.view.HapticFeedbackConstants;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.IOException;
import java.util.concurrent.atomic.AtomicLong;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PAGE = "https://" + HOST + "/index.html";
    private volatile WebView web;
    private boolean rendererRetried;
    private FrameLayout root;
    private volatile String draft;

    // Снимок нужен синхронно в onSaveInstanceState; не ждём ответа WebView.
    public final class Draft {
        @JavascriptInterface public String load() { return draft; }
        @JavascriptInterface public void update(String json) {
            if (json != null && json.length() <= 16384) draft = json;
        }
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("draft", draft);
    }

    // WebView может сообщать язык браузера вместо предпочтительного языка Android.
    public final class Language {
        @JavascriptInterface public String systemLanguage() {
            return getResources().getConfiguration().getLocales().get(0).toLanguageTag();
        }
        @JavascriptInterface public String getMode() {
            return getPreferences(MODE_PRIVATE).getString("language", "system");
        }
        @JavascriptInterface public void setMode(String code) {
            if (code != null && code.matches("system|[a-z]{2,3}")) {
                getPreferences(MODE_PRIVATE).edit().putString("language", code).apply();
            }
        }
    }
    private final Language language = new Language();

    // При сбое WebView словарь страницы недоступен. Берём текст из ресурсов Android.
    private String recoveryMessage() {
        String mode = language.getMode();
        Configuration config = new Configuration(getResources().getConfiguration());
        config.setLocale(java.util.Locale.forLanguageTag(
            "system".equals(mode) ? language.systemLanguage() : mode));
        int id = getResources().getIdentifier("recovery_failed", "string", getPackageName());
        return createConfigurationContext(config).getString(id);
    }

    // Только настройки темы для локальной страницы Calc+.
    public final class Theme {
        @JavascriptInterface public String getMode() {
            return getPreferences(MODE_PRIVATE).getString("theme", "dark");
        }
        @JavascriptInterface public boolean isDark() {
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        }
        @JavascriptInterface public void setMode(String mode) {
            if (!"light".equals(mode) && !"dark".equals(mode) && !"system".equals(mode)) return;
            getPreferences(MODE_PRIVATE).edit().putString("theme", mode).apply();
        }

        // JS уже изменил палитру. Согласуем системные панели с ближайшим
        // кадром WebView, не применяя устаревшие ответы при быстрых нажатиях.
        private final AtomicLong revision = new AtomicLong();
        @JavascriptInterface public void paletteReady(boolean light) {
            WebView target = web;
            if (target == null) return;
            long id = revision.incrementAndGet();
            target.post(() -> {
                if (target != web || id != revision.get()) return;
                target.postVisualStateCallback(id, new WebView.VisualStateCallback() {
                    @Override public void onComplete(long requestId) {
                        if (target == web && requestId == revision.get() && !isDestroyed()) {
                            applyTheme(light);
                        }
                    }
                });
            });
        }
    }
    private final Theme theme = new Theme();

    public final class Haptics {
        @JavascriptInterface public boolean enabled() {
            return getPreferences(MODE_PRIVATE).getBoolean("haptic", true);
        }
        @JavascriptInterface public void setEnabled(boolean enabled) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("haptic", enabled).apply();
        }
        @JavascriptInterface public void tick() {
            WebView target = web;
            if (target == null) return;
            target.post(() -> {
                if (target != web) return;
                if (enabled() && web.hasWindowFocus() && PAGE.equals(web.getUrl())) {
                    web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                }
            });
        }
    }

    // Страхуем незавершённую запись WebView до следующего старта.
    public final class PendingHistory {
        @JavascriptInterface public String loadPrecision() {
            return getPreferences(MODE_PRIVATE).getString("pendingPrecision", null);
        }
        @JavascriptInterface public void stagePrecision(String value) {
            if (value == null || value.isEmpty() || value.matches("[0-9]|10")) {
                getPreferences(MODE_PRIVATE).edit().putString("pendingPrecision", value).apply();
            }
        }
        @JavascriptInterface public String load() {
            return getPreferences(MODE_PRIVATE).getString("pendingHistory", null);
        }
        @JavascriptInterface public void stage(String json) {
            getPreferences(MODE_PRIVATE).edit().putString("pendingHistory", json).apply();
        }
    }

    // Перехватываем системный Back только поверх рабочего экрана.
    private final OnBackInvokedCallback back = () -> {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('calc-back'))", null);
    };
    private boolean backRegistered;
    public final class Navigation {
        @JavascriptInterface public void overlay(boolean visible) {
            WebView target = web;
            if (target == null) return;
            target.post(() -> {
                if (target != web) return;
                if (isDestroyed() || !PAGE.equals(web.getUrl()) || visible == backRegistered) return;
                if (visible) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                        OnBackInvokedDispatcher.PRIORITY_DEFAULT, back);
                else getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(back);
                backRegistered = visible;
            });
        }
    }

    private void applyTheme(boolean light) {
        // На Android 14 системные панели ещё не прозрачны по умолчанию.
        if (android.os.Build.VERSION.SDK_INT == 34) {
            getWindow().setStatusBarColor(light ? Color.WHITE : Color.BLACK);
            getWindow().setNavigationBarColor(light ? Color.WHITE : Color.BLACK);
        }
        root.setBackgroundColor(light ? Color.WHITE : Color.rgb(24,25,29));
        if (web != null) web.setBackgroundColor(light ? Color.rgb(229,231,235) : Color.rgb(15,16,18));
        getWindow().setNavigationBarContrastEnforced(!light);
        int bars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                 | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        getWindow().getInsetsController().setSystemBarsAppearance(light ? bars : 0, bars);
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('calc-system-theme'))", null);
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null) draft = saved.getString("draft");
        getWindow().setDecorFitsSystemWindows(false);
        root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        openCalculator();
    }

    private void openCalculator() {
        web = new WebView(this);
        web.addJavascriptInterface(new Draft(), "CalcDraft");
        web.addJavascriptInterface(language, "CalcLanguage");
        web.addJavascriptInterface(theme, "CalcTheme");
        web.addJavascriptInterface(new Haptics(), "CalcHaptics");
        web.addJavascriptInterface(new PendingHistory(), "CalcPendingHistory");
        web.addJavascriptInterface(new Navigation(), "CalcNavigation");
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Android запрещает повторно использовать WebView после гибели его процесса.
                // Создаём новый только один раз, иначе при сбое движка получим цикл.
                if (view != web) return true;
                releaseCalculator();
                if (isFinishing() || isDestroyed()) return true;
                if (rendererRetried) {
                    android.widget.Toast.makeText(MainActivity.this,
                        recoveryMessage(), android.widget.Toast.LENGTH_LONG).show();
                    finish();
                } else {
                    rendererRetried = true;
                    root.post(() -> {
                        if (!isFinishing() && !isDestroyed() && web == null) openCalculator();
                    });
                }
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getAuthority()) ||
                    path == null || !path.startsWith("/") || path.contains("..")) return null;
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                        MimeTypeMap.getFileExtensionFromUrl(uri.toString()));
                if (path.endsWith(".js")) mime = "application/javascript";
                if (path.endsWith(".woff2")) mime = "font/woff2";
                if (path.endsWith(".woff")) mime = "font/woff";
                if (path.endsWith(".ttf")) mime = "font/ttf";
                if (mime == null) mime = "application/octet-stream";
                try {
                    return new WebResourceResponse(mime, mime.startsWith("text/") || path.endsWith(".js") ?
                        "UTF-8" : null, getAssets().open(path.substring(1)));
                } catch (IOException missing) {
                    return null;
                }
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        // До первого кадра страницы используем сохранённую тему.
        String mode = theme.getMode();
        applyTheme("light".equals(mode) || ("system".equals(mode) && !theme.isDark()));
        web.loadUrl(PAGE);
    }
    private void releaseCalculator() {
        if (backRegistered) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(back);
            backRegistered = false;
        }
        WebView old = web;
        web = null;
        if (old != null) {
            root.removeView(old);
            old.destroy();
        }
    }

    @Override protected void onDestroy() {
        releaseCalculator();
        super.onDestroy();
    }
}
