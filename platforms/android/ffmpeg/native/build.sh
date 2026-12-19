#!/bin/sh
# FFmpeg's AC3, E-AC3 and MPEG audio decoders, and Media3's JNI wrapper, for the four Android ABIs
# (RELAY step 101g, docs/PLAN-3.md). Runs inside this folder's Dockerfile only, never on the host:
# `pnpm android:ffmpeg` builds it and writes the libraries to ../src/main/jniLibs.
#
# - Audio only: every component off, then the three decoders on. "mp3" is FFmpeg's MPEG audio
#   decoder for layers 1, 2 and 3; Media3 asks for it by that name for MP2 (FfmpegLibrary.getCodecName).
# - Shared libraries (LGPL 2.1, no --enable-gpl, no nonfree): libavutil, libswresample and libavcodec
#   load beside libffmpegJNI.so and can be swapped for a build of the same version.
# - 16 KB pages: every library is linked with a 16 KB maximum page size (Android 15+ devices with
#   16 KB pages, and Play's rule for 64-bit libraries).
set -eu

NDK=/opt/ndk
TC="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"
# The app's minSdk (platforms/android/app/build.gradle.kts).
API=28
SRC=/src/ffmpeg
OUT=/out
JOBS="$(nproc)"

common="--target-os=android --enable-cross-compile --enable-shared --disable-static --enable-pic
  --disable-autodetect --disable-everything --disable-programs --disable-doc --disable-debug
  --disable-avdevice --disable-avformat --disable-swscale --disable-postproc --disable-avfilter
  --disable-network --disable-symver --enable-swresample
  --enable-decoder=ac3 --enable-decoder=eac3 --enable-decoder=mp3
  --nm=$TC/llvm-nm --ar=$TC/llvm-ar --ranlib=$TC/llvm-ranlib --strip=$TC/llvm-strip"

# build <abi> <clang target prefix> <configure options...>
build() {
  abi="$1"
  target="$2"
  shift 2
  dir="/build/$abi"
  mkdir -p "$dir" "$OUT/$abi"
  cd "$dir"
  # shellcheck disable=SC2086
  "$SRC/configure" --prefix="$dir/install" \
    --cc="$TC/$target$API-clang" --cross-prefix="$TC/$target$API-" \
    $common "$@" > configure.log 2>&1 || { tail -40 configure.log; exit 1; }
  make -j"$JOBS" > make.log 2>&1 || { tail -60 make.log; exit 1; }
  make install-libs install-headers > install.log 2>&1
  for lib in avutil swresample avcodec; do
    cp "$dir/install/lib/lib$lib.so" "$OUT/$abi/"
  done
  # Media3's wrapper (ffmpeg_jni.cc, unchanged from Media3 1.11.1), as its CMakeLists.txt builds it:
  # C++11, hidden symbols, the C++ library linked in, -Bsymbolic on arm64.
  extra=""
  if [ "$abi" = "arm64-v8a" ]; then extra="-Wl,-Bsymbolic"; fi
  # shellcheck disable=SC2086
  "$TC/$target$API-clang++" -std=c++11 -O2 -fPIC -shared -fvisibility=hidden -fvisibility-inlines-hidden \
    -I"$dir/install/include" /src/ffmpeg_jni.cc -o "$OUT/$abi/libffmpegJNI.so" \
    -L"$dir/install/lib" -lswresample -lavcodec -lavutil -llog -static-libstdc++ \
    -Wl,-soname,libffmpegJNI.so -Wl,--as-needed -Wl,--no-undefined -Wl,-z,max-page-size=16384 -Wl,--build-id=sha1 $extra
  "$TC/llvm-strip" --strip-unneeded "$OUT/$abi"/*.so
}

page="-Wl,-z,max-page-size=16384"
build armeabi-v7a armv7a-linux-androideabi --arch=arm --cpu=armv7-a \
  --extra-cflags="-march=armv7-a -mfloat-abi=softfp" --extra-ldflags="-Wl,--fix-cortex-a8 $page"
build arm64-v8a aarch64-linux-android --arch=aarch64 --cpu=armv8-a --extra-ldflags="$page"
build x86 i686-linux-android --arch=x86 --cpu=i686 --disable-asm --extra-ldflags="$page"
build x86_64 x86_64-linux-android --arch=x86_64 --cpu=x86-64 --disable-asm --extra-ldflags="$page"

cd "$OUT"
find . -name '*.so' | LC_ALL=C sort | sed 's|^\./||' | xargs sha256sum > libs.sha256
cat libs.sha256
