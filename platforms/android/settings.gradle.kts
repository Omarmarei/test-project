// Lablo on Android (RELAY step 100c): the shell around the shared web app. docs/PLAN-3.md §3.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "lablo-android"
include(":app")
// AC3, E-AC3 and MP2 sound: Media3's FFmpeg renderer with our build of FFmpeg (RELAY step 101g).
include(":ffmpeg")
