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

## Standalone iPhone app

The iOS editor loads the installed scores and voice assets, pronounces and places words on the melody, runs Kokoro locally, and calls native WORLD and TinySoundFont for the pitched voice and backing. **Make video** produces a temporary MP4 with Save to Photos, Share video, and Discard. The iPhone route has no server address, network API, saved draft, or video library. The browser editor still uses its local development server.

Build the web bundle with `npm --prefix frontend run build`, then run `.venv\Scripts\python backend\prepare_phone_audio.py` from the Windows repo root. On macOS use the equivalent Python environment. The preparation tool uses the existing assets in `backend/models` and writes `frontend/dist/offline-audio`. Run `npx cap copy ios` from `frontend` to bundle those resources. On macOS, use `npx cap sync ios` to update Swift packages before opening the Xcode project. Xcode reports missing audio resources before compiling the app.

The desktop test suite compares music notes, timing and accompaniment events across the ten tunes. The Windows end-to-end check uses the packaged ONNX voice and the same WORLD and TinySoundFont code that iOS links. It renders arbitrary typed lyrics while rejecting network requests. Run it with `node backend/smoke_phone_audio.mjs <python> <WORLD DLL> <sampler DLL> frontend/dist/offline-audio`. See the READMEs under `frontend/ios/NativeAudio` and `NativeBacking` for compiling the libraries. Windows verification does not exercise the Swift bridge or WebKit video recorder on an iPhone.

The device acceptance check is to create and save a new video to Photos with the PC off and no backend available. Check render time, memory use, Photos access, previews, and video export on a physical iPhone. Sharing destinations may need internet access. Review the eSpeak redistribution terms and instrument sample provenance before external distribution. See [score provenance](SCORE_PROVENANCE.md) and [patent screening](PATENT_REVIEW.md).

### Private iPhone build

Run `.venv\Scripts\python backend\phone_build_inputs.py stage` to prepare the pinned build inputs in `mobile-build-inputs`. The model and instrument bank use Git LFS on the private beta branch. Codemagic retrieves those inputs and checks their SHA-256 digests before copying the app into Xcode. Re-stage if the scores, voice or bank change. This is a build-time transfer. The installed app reads its own bundled assets.

The Codemagic workflow uses the Apple integration named `codemagic`. App Store Connect needs a Ditty app record whose bundle ID is `com.davidrabinovich.ditty`, and Codemagic needs an App Store profile for that same bundle. Run the workflow on the approved beta branch. After Apple processes the upload, assign the build to the intended internal tester. Keep public App Store distribution separate.

Imported GIFs use the same picker as photos. For online discovery, a separate search tab could use GIPHY with an app API key and provider attribution. GIPHY requires direct client requests and disallows storing copies of its media, so confirm export and offline-use rights before offering those assets as editable clip backgrounds. A library licensed for downloads and video reuse can support the local-only workflow.
