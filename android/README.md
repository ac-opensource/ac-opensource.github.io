# Andrew in Orbit

A native Android portfolio for Android 8.0 and later with OpenGL ES 3.0. One `GLSurfaceView` carries the flight from launch into each section. Android Views provide navigation, text, search, accessibility actions and galleries. The app runs offline.

## Explore

- Home opens on an interactive orbital map and the web homepage’s greeting, role and introduction. Scroll through the summary to read about Andrew, browse skills, or open a featured project or dated article directly.
- Search matches words in any order across projects and articles, including screenshot descriptions. Try `playback itvx` to open the project or the related article. Back restores the results. Work and Logs each have their own filters. Clear a search in Saved to see the rest of your saved articles.
- Tap Saturn for Work, Mars for Logs, Earth for About, the Moon for Résumé or the Sun for Contact. Their names work too. The camera flies from the selected object into the section. The map uses illustrative sizes and distances so that all five destinations fit on screen.
- Start a sideways drag on a planet and trace an arc around the Sun to turn the map. Release to let it coast. A vertical swipe scrolls the summary, including when you start on a planet.
- The text bar offers Home, Work, Logs, About, Résumé and Contact. You can change course mid-flight. Swipe sideways across open sky between the planets or at the top of a section to switch tabs. A second tap on the active word scrolls to the top.
- Each section keeps its own position and filters. Pull down from the horizon or use Android Back to return to Home. Back from an article, photograph, role brief or project preserves the place you were reading. Android’s predictive Back gesture previews the departure on supported devices.
- Hold a planet to hide the controls, then drag to look around. Pinch to move closer and release to drift back. Try flying from the Moon to Earth or passing the edge of the eclipse.
- Scroll through a section to move the camera. Travel follows distance through the page, including in long articles. Hold the scenery above a heading or in a gap between passages and drag to look around. Release to pick up at the same line. A long press on prose still selects text.
- Open a project and scroll slowly through its screenshots. Tap any visible screenshot or use Open gallery for the one in front. In About, vertical scrolling advances the photographs until you take control with a sideways swipe. Field notes also open embedded images and diagrams.
- In the viewer, swipe to change images, pinch or double-tap to zoom, and drag to pan. Rotating the screen keeps the selected image, zoom and focal point. Double-tap again to fit the image before swiping. Back returns to the original page position.
- In Work, swipe between Role briefs. Each keeps its own reading position. In Career path, tap a company to expand the role.
- Open Contact and drag across the waveform to tune the score and shift the eclipse. The meter reads the app's own stereo mix. No microphone is used.
- Pause freezes the scene and removes animated transitions. Android's reduced-motion setting takes priority. Motion and sound have separate controls. Mute and Unmute work in each section. A sound control is also available in details and the gallery.

## Build

Run from this directory in the portfolio checkout with JDK 17, Android SDK 36 and Python 3.9+ available. Set `ANDROID_HOME` to the SDK or set `sdk.dir` in `local.properties`. Use the checked-in Gradle wrapper.

```sh
python3 -B tools/test_catalog.py -v
python3 -B tools/test_measure_startup.py -v
./gradlew build :app:assembleDebugAndroidTest --max-workers=2
adb devices -l
```

Use a visible, GPU-accelerated emulator. Set the exact serial from the device list in place of the example. `preview` and `release` use the same R8 optimization rules. The profileable `preview` build is debug-signed for local installation. All variants have the same app ID.

```sh
export ANDROID_SERIAL=emulator-5554
adb -s "$ANDROID_SERIAL" emu avd name
adb -s "$ANDROID_SERIAL" install -r app/build/outputs/apk/preview/app-preview.apk
adb -s "$ANDROID_SERIAL" shell am start -W -n io.github.acopensource.orbit/.MainActivity
```

## Check motion and startup

Enable motion in the app and system settings. Run the device tests with the debug APK and its matching test APK. The tests verify the web introduction, navigation by planet, moving label and all six text destinations, rotation and cancellation, filter restoration, tab reselection and direct links from the summary. They also check that a vertical gesture starting on the Sun scrolls the page and Back restores its position. They dispatch two-pointer touch events, read the actual surface using PixelCopy, check gallery zoom and photo returns, cancel and finish a predictive Back gesture with live search results, and intercept taps on article links with a local test context. Reader tests drag and restore an article, follow a cross-section link from a role brief, open the foreground screenshot and release or interrupt a look between passages. The audio test checks for fresh stereo samples in Contact after rapid unmute and activity recreation. It needs the app's speaker enabled, an audible media stream, normal ringer mode, no other music and Do Not Disturb off.

```sh
adb -s "$ANDROID_SERIAL" install -r app/build/outputs/apk/debug/app-debug.apk
adb -s "$ANDROID_SERIAL" install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -s "$ANDROID_SERIAL" shell am instrument -w -r io.github.acopensource.orbit.test/androidx.test.runner.AndroidJUnitRunner
```

Check that each test finishes with `INSTRUMENTATION_STATUS_CODE: 0`. The runner can report overall success even when a motion or audio precondition skipped a test. On a test emulator, if the original animator scale was unset, restore normal speed before removing any temporary scale override. Confirm that the pause control appears after a cold launch.

Wait for instrumentation to finish before measuring. The timing tool stops the app process before each launch and writes raw snapshots plus `summary.json` into a new directory. It works with either debug or preview. Keep device resolution, refresh rate, motion settings and host load comparable between runs.

```sh
python3 -B tools/measure_startup.py --serial "$ANDROID_SERIAL" \
  --output "$(mktemp -d)/startup" --trials 5 --seconds 2.7
```

Android's initial display time includes the app window. The 3D surface may arrive later. Check SurfaceFlinger presentation intervals, the first 250 ms, snapshot overlap and timing warnings separately. The tool pairs [SurfaceFlinger’s presentation and frame-ready times](https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/services/surfaceflinger/FrameTracker.cpp#170) for the same frames. The `frame_ready` fields count valid adjacent pairs and any missing measurements separately. `long_presents_within_ready_budget` counts intervals that exceeded 1.5 display periods even though the ready interval met that threshold. Neither series establishes how many GPU buffers were dropped. Open sections target 30 fps at rest on a 60 Hz display. Home retains the continuous animation clock. Travel, panning, tuning and scrolling wake the full animation clock. The UI draws separately from the 3D surface. Measure SurfaceFlinger and Android frame statistics separately during active drags.

The scene adapts its internal rendering resolution to sustained late frames and returns to full detail after recovery. The final output, typography and Android image views keep their normal resolution. Pause stops camera travel and restores full detail.

## Content and assets

`:app:catalog` reads the site's `index.html`, work page, blog index and posts, project and photo assets, About snapshot and Android résumé. Rebuild after changing the site. Articles include selectable text, inline links, code, photos and diagrams with their original descriptions. The original articles, inline sources, hosted résumé PDF, external projects, contact form and email composer use Android intents. The app never sends a message automatically. Bookmarks and preferences stay on-device.

`:art:bakeFigures` uses [JSVG](https://github.com/weisJ/jsvg) on the build machine to render the site's inline diagrams. The catalog step adapts font declarations, wraps long annotations and leaves room for data labels on the charts. The Android package includes the rendered figures and 1,600-pixel photographs for offline zoom.

`:art:bakeScene` prepares geometry, surface maps, elevation data and miniatures on the build machine. The APK stores the binary packs and audio uncompressed so they can be memory-mapped. The shaders light and animate the worlds at runtime. See [texture and elevation credits](art/src/main/maps/ATTRIBUTION.md) or Home → Search → Credits.

The original score and flight sounds were generated with OpenAI Sound, edited into three stereo PCM assets and mixed live at 24 kHz. The mix changes with altitude, destination and scrolling speed and direction. New flybys use the track’s [playback timestamps](https://developer.android.com/reference/android/media/AudioTrack#getTimestamp(android.media.AudioTimestamp)) to compensate for buffered sound when available. Playback respects audio focus, silent mode, Do Not Disturb and existing music playback. The app stops playback in the background. The [Space Grotesk](app/src/main/assets/OFL-Space-Grotesk.txt) and [Manrope](app/src/main/assets/OFL-Manrope.txt) licenses accompany the font assets.
