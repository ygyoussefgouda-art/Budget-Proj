package com.budgetme.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.IOException;

/**
 * 6.2.0: makes the "can't reach the server" page (mobile/www) work. Capacitor serves only that page's HTML from the APK;
 * its style and script were asked from the network, so offline it was bare and "Try again" did nothing. This serves those
 * two from the APK as well, and /retry on the page's own address goes back to the live site.
 */
public class ShellClient extends BridgeWebViewClient {
    private final Bridge bridge;

    public ShellClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    private boolean isOwnPage(Uri url) {
        return bridge.getServerUrl() != null && bridge.getHost().equalsIgnoreCase(url.getHost());
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String type = "/fallback.css".equals(url.getPath()) ? "text/css" : "/fallback.js".equals(url.getPath()) ? "text/javascript" : null;
        if (type != null && isOwnPage(url)) {
            try {
                return new WebResourceResponse(type, "utf-8", bridge.getContext().getAssets().open("public" + url.getPath()));
            } catch (IOException e) {
                return null;
            }
        }
        return super.shouldInterceptRequest(view, request);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        if (isOwnPage(request.getUrl()) && "/retry".equals(request.getUrl().getPath())) {
            view.loadUrl(bridge.getAppUrl());
            return true;
        }
        return super.shouldOverrideUrlLoading(view, request);
    }
}
