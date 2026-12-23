# Ditty

Run `.venv\Scripts\python backend\app.py` from the repository root and visit http://127.0.0.1:5192/. Rebuild with `npm --prefix frontend run build` after editing the UI.

## First install on Windows

```powershell
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r backend\requirements.txt
New-Item -Force -ItemType Directory backend\models
$base = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main"
curl.exe -fsSL "$base/onnx/model_quantized.onnx" -o backend/models/model_quantized.onnx
curl.exe -fsSL "$base/voices/af_heart.bin" -o backend/models/af_heart.bin
curl.exe -fsSL https://huggingface.co/hexgrad/Kokoro-82M/resolve/main/config.json -o backend/models/config.json
$bank = "https://raw.githubusercontent.com/mrbumpy409/GeneralUser-GS/684543d5e5efaef08d02be50dcda8d552478fa60"
curl.exe -fsSL "$bank/GeneralUser-GS.sf2" -o backend/models/GeneralUser-GS.sf2
curl.exe -fsSL "$bank/documentation/LICENSE.txt" -o backend/models/LICENSE.txt
curl.exe -fsSL https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/gutenberg.zip -o .venv/gutenberg.zip
.venv\Scripts\python backend/train_pauses.py .venv/gutenberg.zip
npm --prefix frontend ci
npm --prefix frontend run build
.venv\Scripts\python -m unittest discover -s backend
```

The local Python service replaces the old Node speech demo. Kokoro supplies the voice and phoneme timing. WORLD stretches vowels and sets pitch from the score. The arrangements use TinySoundFont with S. Christian Collins' [GeneralUser GS](https://github.com/mrbumpy409/GeneralUser-GS) instrument bank. Preview plays the melody and band without vocals. Words follow the generated note schedule. A local logistic regression model trained on five works from the NLTK Gutenberg collection estimates likely pauses. The phrase planner combines these estimates with punctuation, clause boundaries and the available melody. Punctuation never forces a repeat. Sung clips use consecutive phrases and adjust the tempo and arrangement to fit the text in roughly 10–20 seconds. The ten arrangements accept English lyrics.

The editor shows a syllable limit that varies by tune. Lyrics must also fit within 180 characters. Singing uses the tune's scored tempo. For a short clip, the pause model helps choose an opening lyric phrase to repeat over intact measures, aiming for 17–20 seconds with room for a clean cadence.

## iPhone first

Build the first native shell with [Capacitor](https://capacitorjs.com/docs/ios) and reuse the editor. Use the system photo picker and app-private file storage for photos, GIFs, video and draft settings. The current browser prototype stores the selected media locally in IndexedDB. It shows the cut in playback and keeps the original file intact.

The browser prototype can create a downloadable video containing the song, lyric animation, selected background and watermark. Recording runs in real time. Keep the page open while it is being made. The format depends on browser recording support. The iPhone app and its video saving and sharing still need device validation.

For a phone-only build, move the singing pipeline behind a native interface. Bundle the supported voice and instrument assets, run inference and audio synthesis on the phone, and return the same audio and word timing data to the editor. Validate render time, memory use, supported formats and airplane-mode playback on the iPhone before expanding to Android. Keep account creation out of the app.

Windows can remain the development environment for the shared UI. Use a macOS builder for the signed iOS build. Once the GitHub branch is authorized for publication, connect it to the existing Apple Developer setup, register Ditty's bundle ID, create its App Store Connect record and deliver the signed build to internal testers through [TestFlight](https://developer.apple.com/documentation/xcode/distributing-your-xcode-cloud-builds-through-testflight). Confirm the Apple team and build service before configuring this project. Add the Android target after the iPhone playback and storage paths are proven.

Imported GIFs use the same picker as photos. For online discovery, a separate search tab could use GIPHY with an app API key and provider attribution. GIPHY requires direct client requests and disallows storing copies of its media, so confirm export and offline-use rights before offering those assets as editable clip backgrounds. A library licensed for downloads and video reuse can support the local-only workflow.
