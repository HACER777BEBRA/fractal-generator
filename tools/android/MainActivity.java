package io.github.fractalgenerator;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

// Показывает страницу, которая лежит внутри приложения. Разрешения на интернет нет: ничего не может уйти наружу.
public class MainActivity extends Activity {
  private static final int FILE = 1, MICROPHONE = 2;
  // «Назад» сначала закрывает открытое на странице и только потом приложение
  private static final String BACK = "(() => { const b = document.body, info = document.querySelector('#panel.on');"
    + " if (b.matches('.menu, .clean') || document.querySelector('.sheet:not([hidden])')) { b.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true })); return true; }"
    + " if (info) { document.getElementById('b-info').click(); return true; } return false; })()";

  private WebView web;
  private ValueCallback<Uri[]> chosen;
  private PermissionRequest asked;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) { // рисовать и под вырезом камеры; кнопки страница отодвинет сама
      WindowManager.LayoutParams p = getWindow().getAttributes();
      p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      getWindow().setAttributes(p);
    }
    web = new WebView(this);
    web.setBackgroundColor(Color.BLACK);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true); // избранное и настройки
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100);
    s.setUserAgentString(s.getUserAgentString() + " FractalApp");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        recreate(); // тяжёлой сцене не хватило памяти: начинаем заново, а не падаем
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage m) { // сюда ошибка приходит с полным текстом, странице он не виден
        if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) web.evaluateJavascript("if (window.REPORT && document.body.classList.contains('starting')) REPORT.show('Не удалось запустить', "
          + JSONObject.quote(m.message() + "\n" + m.sourceId() + ":" + m.lineNumber()) + ")", null);
        return false;
      }
      @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (chosen != null) chosen.onReceiveValue(null);
        chosen = callback;
        Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
          .putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "audio/*", "video/*" });
        try { startActivityForResult(pick, FILE); } catch (ActivityNotFoundException e) { chosen = null; return false; }
        return true;
      }
      @Override public void onPermissionRequest(PermissionRequest request) {
        for (String what : request.getResources()) if (what.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
          if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { allow(request); return; }
          asked = request;
          requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MICROPHONE);
          return;
        }
        request.deny();
      }
    });
    setContentView(web);
    web.loadUrl("file:///android_asset/index.html");
  }

  private static void allow(PermissionRequest request) { request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE }); }

  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    if (code != MICROPHONE || asked == null) return;
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) allow(asked); else asked.deny();
    asked = null;
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    if (code != FILE || chosen == null) return;
    chosen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
    chosen = null;
  }

  @Override public void onWindowFocusChanged(boolean focused) { // системные полосы возвращаются после диалогов, прячем снова
    super.onWindowFocusChanged(focused);
    if (focused) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
      | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }

  @Override public void onBackPressed() {
    web.evaluateJavascript(BACK, new ValueCallback<String>() {
      @Override public void onReceiveValue(String closed) { if (!"true".equals(closed)) finish(); }
    });
  }

  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
