"""Bundle the existing, locally installed audio engine resources for iOS."""

import argparse
import json
import shutil
from pathlib import Path

import onnx

from export_catalog import catalog_data
from voice_model import expose_durations

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "backend" / "models"
FRONTEND = ROOT / "frontend"
FILES = {
    "config.json": "config.json",
    "af_heart.bin": "voice-style.bin",
    "GeneralUser-GS.sf2": "bank.sf2",
    "LICENSE.txt": "SoundFont-LICENSE.txt",
}
RUNTIME = ("ort-wasm-simd-threaded.wasm",)
NOTICES = {
    FRONTEND / "licenses/onnxruntime-web-1.31.1.txt": "ONNX-Runtime-LICENSE.txt",
    FRONTEND / "node_modules/phonemizer/LICENSE": "Phonemizer-LICENSE.txt",
    FRONTEND / "ios/NativeAudio/Sources/DittyWorld/Vendor/World/LICENSE.txt": "WORLD-LICENSE.txt",
}


def prepare(destination):
    wasm = FRONTEND / "node_modules" / "onnxruntime-web" / "dist"
    required = [
        *(MODELS / name for name in FILES),
        MODELS / "model_quantized.onnx",
        MODELS / "pauses.json",
        *(wasm / name for name in RUNTIME),
        *NOTICES,
    ]
    missing = [str(path) for path in required if not path.is_file()]
    if missing:
        raise ValueError("Missing local build resources: " + ", ".join(missing))

    catalog = json.dumps(catalog_data(), ensure_ascii=False, allow_nan=False)
    graph = expose_durations(onnx.load(MODELS / "model_quantized.onnx"))
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "catalog.json").write_text(catalog + "\n", encoding="utf8")
    onnx.save(graph, destination / "voice.onnx")
    for source, target in FILES.items():
        shutil.copyfile(MODELS / source, destination / target)
    for name in RUNTIME:
        shutil.copyfile(wasm / name, destination / name)
    for source, target in NOTICES.items():
        shutil.copyfile(source, destination / target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--destination", type=Path, default=FRONTEND / "dist" / "offline-audio"
    )
    args = parser.parse_args()
    if args.destination.resolve() == MODELS.resolve():
        parser.error("Choose a separate destination for packaged audio resources.")
    try:
        prepare(args.destination)
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
