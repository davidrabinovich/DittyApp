#ifndef DITTY_WORLD_H
#define DITTY_WORLD_H

#ifdef __cplusplus
extern "C" {
#endif

enum DittyWorldStatus {
    DITTY_WORLD_OK = 0,
    DITTY_WORLD_INVALID_ARGUMENT = 1,
    DITTY_WORLD_PROCESSING_ERROR = 2
};

// All samples and matrices are Float64. Counts are element counts, not bytes.
// Analysis uses 5 ms frames and the same DIO/StoneMask/CheapTrick/D4C
// settings as the desktop pipeline. Supported rates are 16–96 kHz, with a
// maximum input of 30 seconds.
int ditty_world_dimensions(int sample_count, int sample_rate, int *frames, int *bins);

// The caller allocates frames samples for F0 and time (in seconds), and
// frames * bins samples for each row-major spectral matrix.
int ditty_world_analyze(const double *samples, int sample_count, int sample_rate,
                        int frames, int bins, double *f0, double *times,
                        double *spectrogram, double *aperiodicity);

// Returns 0 for an unsupported frame count or rate.
int ditty_world_output_count(int frames, int sample_rate);

// The caller can retime the rows and replace the pitch track before synthesis.
// Use 0 for unvoiced F0. The waveform buffer must hold the output count above.
int ditty_world_synthesize(const double *f0, int frames, const double *spectrogram,
                           const double *aperiodicity, int bins, int sample_rate,
                           int sample_count, double *waveform);

#ifdef __cplusplus
}
#endif
#endif
