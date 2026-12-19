// AC3, E-AC3 and MP2 sound (RELAY step 101g, docs/PLAN-3.md §2 "Sound"): Media3's FFmpeg audio
// renderer. Google publishes no build of it, so this module holds Media3 1.11.1's Java classes,
// unchanged (Apache 2.0, src/main/java), and the native libraries built in Docker by
// native/Dockerfile (`pnpm android:ffmpeg`): FFmpeg 7.1.6's three audio decoders as shared libraries
// (LGPL 2.1) and Media3's JNI wrapper, for the four ABIs, committed with their hashes (libs.sha256).
// No NDK is needed to build the app. docs/runbooks/android-build.md, "Sound: FFmpeg".
plugins {
    id("com.android.library")
}

android {
    namespace = "net.lablo.player.ffmpeg"
    compileSdk = 36

    defaultConfig {
        minSdk = 28
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // The versions the app uses (app/build.gradle.kts); Media3's own module depends on these two.
    api("androidx.media3:media3-decoder:1.11.1")
    implementation("androidx.media3:media3-exoplayer:1.11.1")
    implementation("androidx.annotation:annotation:1.9.1")
    // Annotations the classes carry, at compile time only, as Media3's own build has them (its 3.13.0).
    compileOnly("org.checkerframework:checker-qual:3.13.0")
}
