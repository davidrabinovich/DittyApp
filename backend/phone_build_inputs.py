"""Stage verified iPhone audio inputs for the private macOS build."""

import argparse
import hashlib
import json
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUTS = ROOT / "mobile-build-inputs"
FRONTEND = ROOT / "frontend"
DESTINATION = FRONTEND / "dist" / "offline-audio"
FILES = (
    "catalog.json",
    "config.json",
    "voice.onnx",
    "voice-style.bin",
    "bank.sf2",
    "SoundFont-LICENSE.txt",
    "ONNX-Runtime-LICENSE.txt",
    "Phonemizer-LICENSE.txt",
    "WORLD-LICENSE.txt",
)
WASM = "ort-wasm-simd-threaded.wasm"


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def verified_files(source, hashes):
    if set(hashes) != set(FILES):
        raise ValueError("Audio input manifest does not match the required files.")
    for name in FILES:
        file = source / name
        if not file.is_file() or sha256(file) != hashes[name]:
            raise ValueError(f"Invalid audio input {name}. Check the original package and Git LFS checkout.")


def stage():
    from prepare_phone_audio import prepare

    with tempfile.TemporaryDirectory() as temporary:
        build = Path(temporary)
        prepare(build)
        INPUTS.mkdir(exist_ok=True)
        hashes = {name: sha256(build / name) for name in FILES}
        for name in FILES:
            shutil.copyfile(build / name, INPUTS / name)
        (INPUTS / "sha256.json").write_text(
            json.dumps(hashes, indent=2) + "\n", encoding="utf8", newline="\n"
        )


def install(source, destination, wasm):
    hashes = json.loads((source / "sha256.json").read_text(encoding="utf8"))
    verified_files(source, hashes)
    if not wasm.is_file():
        raise ValueError("Install the pinned frontend dependencies to provide the ONNX runtime.")
    destination.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(source / name, destination / name)
    shutil.copyfile(wasm, destination / WASM)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("stage", "install"))
    args = parser.parse_args()
    if args.command == "stage":
        stage()
    else:
        install(INPUTS, DESTINATION, FRONTEND / "node_modules" / "onnxruntime-web" / "dist" / WASM)


if __name__ == "__main__":
    main()
