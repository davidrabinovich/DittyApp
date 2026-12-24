#include "DittyWorld.h"

#include <cstddef>
#include <vector>

#include "world/cheaptrick.h"
#include "world/d4c.h"
#include "world/dio.h"
#include "world/stonemask.h"
#include "world/synthesis.h"

namespace {
constexpr double frame_period_ms = 5.0;
constexpr int maximum_seconds = 30;

bool supported_rate(int sample_rate) {
    return sample_rate >= 16000 && sample_rate <= 96000;
}

CheapTrickOption spectral_options(int sample_rate) {
    CheapTrickOption options;
    InitializeCheapTrickOption(sample_rate, &options);
    options.f0_floor = 71.0;
    options.q1 = -0.15;
    options.fft_size = GetFFTSizeForCheapTrick(sample_rate, &options);
    return options;
}

template <typename Value>
std::vector<Value *> matrix_rows(Value *data, int frames, int bins) {
    std::vector<Value *> rows(frames);
    for (int i = 0; i < frames; ++i) {
        rows[i] = data + static_cast<std::size_t>(i) * bins;
    }
    return rows;
}
}  // namespace

int ditty_world_dimensions(int sample_count, int sample_rate, int *frames, int *bins) {
    if (!frames || !bins || !supported_rate(sample_rate) ||
        sample_count < (sample_rate + 199) / 200 ||
        sample_count > maximum_seconds * sample_rate) {
        return DITTY_WORLD_INVALID_ARGUMENT;
    }
    *frames = GetSamplesForDIO(sample_rate, sample_count, frame_period_ms);
    *bins = spectral_options(sample_rate).fft_size / 2 + 1;
    return DITTY_WORLD_OK;
}

int ditty_world_analyze(const double *samples, int sample_count, int sample_rate,
                        int frames, int bins, double *f0, double *times,
                        double *spectrogram, double *aperiodicity) {
    int required_frames = 0;
    int required_bins = 0;
    if (!samples || !f0 || !times || !spectrogram || !aperiodicity ||
        ditty_world_dimensions(sample_count, sample_rate, &required_frames, &required_bins)
            != DITTY_WORLD_OK ||
        frames != required_frames || bins != required_bins) {
        return DITTY_WORLD_INVALID_ARGUMENT;
    }
    try {
        std::vector<double> coarse_f0(frames);
        auto spectral_rows = matrix_rows(spectrogram, frames, bins);
        auto aperiodic_rows = matrix_rows(aperiodicity, frames, bins);
        DioOption dio;
        InitializeDioOption(&dio);
        dio.f0_floor = 90.0;
        dio.f0_ceil = 800.0;
        dio.frame_period = frame_period_ms;
        dio.channels_in_octave = 2.0;
        dio.speed = 1;
        dio.allowed_range = 0.1;
        Dio(samples, sample_count, sample_rate, &dio, times, coarse_f0.data());
        StoneMask(samples, sample_count, sample_rate, times, coarse_f0.data(), frames, f0);

        const auto spectral = spectral_options(sample_rate);
        CheapTrick(samples, sample_count, sample_rate, times, f0, frames,
                   &spectral, spectral_rows.data());
        D4COption noise;
        InitializeD4COption(&noise);
        noise.threshold = 0.85;
        D4C(samples, sample_count, sample_rate, times, f0, frames, spectral.fft_size,
            &noise, aperiodic_rows.data());
        return DITTY_WORLD_OK;
    } catch (...) {
        // Propagate failures via the C ABI without unwinding into Swift.
        return DITTY_WORLD_PROCESSING_ERROR;
    }
}

int ditty_world_output_count(int frames, int sample_rate) {
    if (!supported_rate(sample_rate) || frames < 2 ||
        frames > maximum_seconds * 200 + 1) {
        return 0;
    }
    return static_cast<int>(frames * frame_period_ms * sample_rate / 1000);
}

int ditty_world_synthesize(const double *f0, int frames, const double *spectrogram,
                           const double *aperiodicity, int bins, int sample_rate,
                           int sample_count, double *waveform) {
    const int required = ditty_world_output_count(frames, sample_rate);
    if (!f0 || !spectrogram || !aperiodicity || !waveform || required == 0 ||
        sample_count != required || bins != spectral_options(sample_rate).fft_size / 2 + 1) {
        return DITTY_WORLD_INVALID_ARGUMENT;
    }
    try {
        auto spectral_rows = matrix_rows(spectrogram, frames, bins);
        auto aperiodic_rows = matrix_rows(aperiodicity, frames, bins);
        Synthesis(f0, frames, spectral_rows.data(), aperiodic_rows.data(),
                  2 * (bins - 1), frame_period_ms, sample_rate, sample_count, waveform);
        return DITTY_WORLD_OK;
    } catch (...) {
        return DITTY_WORLD_PROCESSING_ERROR;
    }
}
