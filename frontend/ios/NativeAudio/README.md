# Native WORLD voice processing

`DittyNativeAudio` exposes the same WORLD analysis and synthesis used by the Windows renderer as the Swift Package Manager library `DittyWorld`. The library processes voice buffers. It does not select notes, generate words, run the voice model, or depend on a network connection.

Add this directory as a local Swift package and depend on the `DittyWorld` product in the native target. The exported C header defines the interface and buffer shapes. Swift can call the functions with `UnsafeBufferPointer<Double>` and `UnsafeMutableBufferPointer<Double>`. Keep the frame count, sample rate and buffer sizes synchronized when supplying retimed spectral data.

1. Call `ditty_world_dimensions` and allocate two frame arrays for fundamental pitch and timestamps, plus two row-major matrices for the harmonic spectrum and aperiodicity.
2. Call `ditty_world_analyze` to fill those arrays at 5 ms intervals.
3. Pass the retimed matrices and assigned fundamental frequencies to `ditty_world_synthesize`. Size its waveform with `ditty_world_output_count`.

The vendored analyzer and synthesizer are unchanged from [WORLD revision 8d79b88b7dd92e8a132996cf74080b2d6f881b98](https://github.com/mmorise/World/tree/8d79b88b7dd92e8a132996cf74080b2d6f881b98), the commit used by [pyworld 0.3.5](https://github.com/JeremyCCHsu/Python-Wrapper-for-World-Vocoder/tree/v0.3.5/lib). The [upstream license](Sources/DittyWorld/Vendor/World/LICENSE.txt) accompanies the source. Include it with redistributions of the binary.

## Windows parity check

From the repository root, with the existing Python environment and the Visual Studio 2022 C++ tools installed:

```powershell
cmake -S frontend/ios/NativeAudio -B <build-directory> -G "Visual Studio 17 2022" -A x64
cmake --build <build-directory> --config Release
.venv\Scripts\python frontend/ios/NativeAudio/tests/check_parity.py <build-directory>/Release/DittyWorld.dll
```

This compares frame counts, analysis arrays, and resynthesis after a pitch change to pyworld. The library was tested with MSVC. It still needs integration into the iOS target and a device build.
