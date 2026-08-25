# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Capacitor core + Bridge
-keep public class com.getcapacitor.** { *; }
-keep public class com.getcapacitor.plugin.** { *; }

# Capacitor plugins used by this app
-keep public class com.capacitorjs.plugins.** { *; }
-keep public class io.capawesome.** { *; }
-keep public class io.capgo.** { *; }

# Preserve line numbers for debugging crashlytics/stack traces
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}
