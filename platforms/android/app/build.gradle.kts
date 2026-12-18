plugins {
    id("com.android.application")
}

android {
    namespace = "net.lablo.player"
    compileSdk = 36

    defaultConfig {
        // Fixed at the first Play upload (owner, 2026-12-16).
        applicationId = "net.lablo.player"
        // Android 9: WebView 66 is the oldest engine (PLAN-3 §2).
        minSdk = 28
        // Play: phones must target 36, TVs 34 or more; one bundle targets 36 (PLAN-3 §2).
        targetSdk = 36
        versionCode = 1
        versionName = "0.0.1"
    }

    buildTypes {
        debug {
            // A debug install never replaces a store install.
            applicationIdSuffix = ".dev"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}
