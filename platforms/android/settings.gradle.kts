// Lablo on Android (RELAY step 100c): the shell around the shared web app. docs/PLAN-3.md §3.
//
// Google's copy of Maven Central comes before Maven Central itself (RELAY step 101k): CI's
// runners got Maven Central's "429 Too Many Requests" for the plugins' dependencies three times
// on 2026-12-19, each a whole re-run. Gradle asks each repository in order, so a module the copy
// lacks yet (it trails Central a little) still comes from mavenCentral(). The settings script
// must open with pluginManagement, so the address is written twice.
pluginManagement {
    repositories {
        google()
        maven {
            name = "GoogleCopyOfMavenCentral"
            url = uri("https://maven-central.storage-download.googleapis.com/maven2/")
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven {
            name = "GoogleCopyOfMavenCentral"
            url = uri("https://maven-central.storage-download.googleapis.com/maven2/")
        }
        mavenCentral()
    }
}

rootProject.name = "lablo-android"
include(":app")
// AC3, E-AC3 and MP2 sound: Media3's FFmpeg renderer with our build of FFmpeg (RELAY step 101g).
include(":ffmpeg")
