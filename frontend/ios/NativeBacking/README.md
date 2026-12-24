# Native backing sampler

The C target renders the existing Ditty event schedule using the existing SF2 bank. The bank is an input to the renderer and is not included in this package. It takes frame offsets and returns interleaved, unnormalized stereo floats. The application applies its existing stem processing and mix around this sampler.

The vendored `tsf.h` is the unmodified TinySoundFont header from the [tinysoundfont 0.3.7 source distribution](https://pypi.org/project/tinysoundfont/0.3.7/#files), which is the same release used by the desktop engine. The source archive SHA-256 is `13b560f35469303064d7b597c1584ec35f18193fd915c502c29fcba90ac11d31`. The header includes its MIT license. The desktop extension's optional Vorbis decoder and Python wrapper are unnecessary for the app's uncompressed SF2 format.

SwiftPM exposes `DittyBacking` with the C declarations in `DittyBacking.h`. CMake can compile the same target on the development PC without Xcode.
