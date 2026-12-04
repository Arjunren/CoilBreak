package com.coilbreak.game;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.net.Inet4Address;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private WebView web;
    private volatile int generation;
    private final Lan lan = new Lan(this::networkEvent);

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON, WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        immersive();
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0)
            WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(16, 23, 34));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return true; }
        });
        web.addJavascriptInterface(new Bridge(), "CoilNative");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @SuppressWarnings("deprecation")
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) immersive();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (web != null) web.evaluateJavascript("window.coilBack && window.coilBack()", null);
    }

    @Override protected void onStop() {
        super.onStop();
        generation++;
        lan.close();
        if (web != null) web.evaluateJavascript("window.coilBackground && window.coilBackground()", null);
    }

    @Override protected void onDestroy() {
        lan.close();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    private void networkEvent(String event, String id, String data) {
        int token = generation;
        if ("host".equals(event)) data = wifiAddress(data);
        String call = "window.coilNetwork && window.coilNetwork("
            + JSONObject.quote(event) + "," + JSONObject.quote(id) + "," + JSONObject.quote(data) + ")";
        runOnUiThread(() -> {
            if (web != null && token == generation) web.evaluateJavascript(call, null);
        });
    }

    private String wifiAddress(String fallback) {
        ConnectivityManager network = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (network == null) return fallback;
        for (Network candidate : network.getAllNetworks()) {
            NetworkCapabilities capabilities = network.getNetworkCapabilities(candidate);
            if (capabilities == null || !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
            LinkProperties links = network.getLinkProperties(candidate);
            if (links == null) continue;
            for (LinkAddress address : links.getLinkAddresses()) {
                if (address.getAddress() instanceof Inet4Address) return address.getAddress().getHostAddress();
            }
        }
        return fallback;
    }

    private final class Bridge {
        @JavascriptInterface public void host() { close(); lan.host(); }
        @JavascriptInterface public void discover() { close(); lan.discover(); }
        @JavascriptInterface public void join(String address) { close(); lan.join(address); }
        @JavascriptInterface public void close() { lan.close(); generation++; }
        @JavascriptInterface public void send(String id, String json) { lan.send(id, json); }
        @JavascriptInterface public void disconnect(String id) { lan.disconnect(id); }

        @SuppressWarnings("deprecation")
        @JavascriptInterface public void rumble(int ms) {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            int duration = Math.max(1, Math.min(ms, 150));
            if (Build.VERSION.SDK_INT >= 26)
                v.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(duration);
        }
    }
}
