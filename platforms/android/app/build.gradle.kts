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

    // Android lint in CI (job `android`, RELAY step 101b): every warning fails the build. Off: the
    // checks that compare with what was published since (a newer library, plugin or API level),
    // which would fail a commit that changed nothing; a pinned version and the target (Play's rule,
    // PLAN-3 §2) move on purpose, in their own step. The baseline holds what later steps fix: the
    // icon and the TV banner (101i), Back (101c), a renderer crash (101h); each step deletes its
    // entries, and nothing new goes in.
    lint {
        abortOnError = true
        warningsAsErrors = true
        checkReleaseBuilds = true
        baseline = file("lint-baseline.xml")
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
    // The network route (RELAY step 101d, ADR-020 decision 3). 5.4.0, the last to compile against
    // android-36: 5.5's Android library asks for compileSdk 37, a move of its own (as targetSdk is).
    implementation("com.squareup.okhttp3:okhttp:5.4.0")
    // The player (RELAY step 101e, ADR-020 decision 1): Media3's ExoPlayer into the SurfaceView under the
    // page, HLS too, its streams through OkHttp (a client of its own: `CallTracker.playerClient`).
    implementation("androidx.media3:media3-exoplayer:1.11.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.11.1")
    implementation("androidx.media3:media3-datasource-okhttp:1.11.1")
    // AC3, E-AC3 and MP2 sound where the device has no decoder (RELAY step 101g): Media3's FFmpeg
    // renderer with our build of FFmpeg's audio decoders (../ffmpeg).
    implementation(project(":ffmpeg"))
    testImplementation("junit:junit:4.13.2")
}
