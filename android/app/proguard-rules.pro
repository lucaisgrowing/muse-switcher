# Keep kotlinx.serialization serializers & @JavascriptInterface bridges
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class org.museswitcher.android.data.**$$serializer { *; }
-keepclassmembers class org.museswitcher.android.data.** {
    *** Companion;
}
-keepclasseswithmembers class org.museswitcher.android.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}

-keepclassmembers class org.museswitcher.android.webview.MuseJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
