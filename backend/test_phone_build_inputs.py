import json
import tempfile
import unittest
from pathlib import Path

from phone_build_inputs import FILES, WASM, install, sha256


class PhoneBuildInputs(unittest.TestCase):
    def test_installs_checked_inputs_with_runtime_and_rejects_lfs_pointer(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "input"
            source.mkdir()
            for name in FILES:
                (source / name).write_bytes(("fixture " + name).encode())
            hashes = {name: sha256(source / name) for name in FILES}
            (source / "sha256.json").write_text(json.dumps(hashes), encoding="utf8")
            wasm = root / "runtime.wasm"
            wasm.write_bytes(b"test binary")
            dest = root / "dist"
            install(source, dest, wasm)
            self.assertEqual({name: sha256(dest / name) for name in FILES}, hashes)
            self.assertEqual((dest / WASM).read_bytes(), wasm.read_bytes())
            (source / "voice.onnx").write_bytes(b"version https://git-lfs.github.com/spec/v1")
            bad_dest = root / "must not install"
            with self.assertRaisesRegex(ValueError, "voice.onnx"):
                install(source, bad_dest, wasm)
            self.assertFalse(bad_dest.exists())
