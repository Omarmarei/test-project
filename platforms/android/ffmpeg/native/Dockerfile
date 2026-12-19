# syntax=docker/dockerfile:1
# FFmpeg's audio decoders for the Android app (RELAY step 101g). `pnpm android:ffmpeg` runs
# `docker build --output` on this folder and writes the libraries to ../src/main/jniLibs, which are
# committed with their hashes (../libs.sha256). Every input is pinned: the image by digest, the NDK and
# FFmpeg by SHA-256 (FFmpeg's tarball checked against its release key, FCF986EA15E6E293A5644F10B4322F04D67658D8,
# when the hash was pinned), Media3's wrapper by its copy in this folder. docs/runbooks/android-build.md.
FROM debian:trixie-slim@sha256:353279db7fe205451ab3aaf24621c31ce51c344b72fc8a1e9e8003dc03833747 AS build

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip xz-utils make gcc libc6-dev \
 && rm -rf /var/lib/apt/lists/*

# NDK r30 (2026-09-08): Google's published SHA-1, and the SHA-256 of the file that matched it.
ARG NDK_VERSION=r30
ARG NDK_SHA1=5107f898313790e449e87eee2183d9a20602dee9
ARG NDK_SHA256=753611f410d002cfcd3f3dc2ef49aad532089d3180b436c060a90bf0fcb64df2
RUN curl -fsSL -o /tmp/ndk.zip "https://dl.google.com/android/repository/android-ndk-${NDK_VERSION}-linux.zip" \
 && echo "${NDK_SHA1}  /tmp/ndk.zip" | sha1sum -c - \
 && echo "${NDK_SHA256}  /tmp/ndk.zip" | sha256sum -c - \
 && unzip -q /tmp/ndk.zip -d /opt \
 && mv "/opt/android-ndk-${NDK_VERSION}" /opt/ndk \
 && rm /tmp/ndk.zip

# FFmpeg 7.1.6 "Péter" (2026-12-01): the maintained 7.1 line, the nearest to the 6.0 Media3 names.
ARG FFMPEG_VERSION=7.1.6
ARG FFMPEG_SHA256=d1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f
RUN curl -fsSL -o /tmp/ffmpeg.tar.xz "https://ffmpeg.org/releases/ffmpeg-${FFMPEG_VERSION}.tar.xz" \
 && echo "${FFMPEG_SHA256}  /tmp/ffmpeg.tar.xz" | sha256sum -c - \
 && mkdir -p /src/ffmpeg \
 && tar -xJf /tmp/ffmpeg.tar.xz -C /src/ffmpeg --strip-components=1 \
 && rm /tmp/ffmpeg.tar.xz

COPY build.sh ffmpeg_jni.cc /src/
RUN sh /src/build.sh

FROM scratch
COPY --from=build /out/ /
