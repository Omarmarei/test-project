plugins {
    id("com.android.application")
}

// `pnpm build:android` passes the app's version (apps/tv/package.json) and Play's versionCode from
// it (tools/build/src/android-package.ts); a Gradle run by hand gets these.
val labloVersion = (findProperty("labloVersion") as String?) ?: "0.0.1"
val labloVersionCode = (findProperty("labloVersionCode") as String?)?.toInt() ?: 1

// The release key (RELAY step 101a): only on the owner's PC. The keystore's path and its passwords
// come from the environment, never from a file in a repository, and never in CI (the build refuses).
val releaseKeystore: String? = System.getenv("LABLO_ANDROID_KEYSTORE")?.takeIf { it.isNotEmpty() }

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
        versionCode = labloVersionCode
        versionName = labloVersion
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = file(releaseKeystore)
                storePassword = System.getenv("LABLO_ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("LABLO_ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("LABLO_ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            // A debug install never replaces a store install.
            applicationIdSuffix = ".dev"
        }
        release {
            // Unsigned without the owner's key: the build is proved, nothing installs it.
            if (releaseKeystore != null) signingConfig = signingConfigs.getByName("release")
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
