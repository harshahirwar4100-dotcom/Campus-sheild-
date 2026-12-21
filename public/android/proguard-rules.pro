# ProGuard / R8 rules for SmartAttend Student APK
# Preserve Capacitor bridge annotations & JavaScript interface methods

-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
    @com.getcapacitor.PluginMethod <methods>;
}

# Preserve WebView geolocation & permission callbacks
-keepclassmembers class * extends android.webkit.WebChromeClient {
    public *;
}

# Prevent stripping Firebase / Auth reflection models if using native plugin
-keepattributes Signature, *Annotation*, EnclosingMethod
