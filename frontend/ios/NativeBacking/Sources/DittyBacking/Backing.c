#include "DittyBacking.h"

#define TSF_IMPLEMENTATION
#include "vendor/tsf.h"

static int valid_schedule(
    int32_t frames,
    const int32_t programs[16],
    const DittyBackingEvent *events,
    size_t event_count
) {
    for (int channel = 0; channel < 16; channel++) {
        if (programs[channel] < -1 || programs[channel] > 127) return 0;
    }
    int32_t previous = 0;
    for (size_t i = 0; i < event_count; i++) {
        DittyBackingEvent event = events[i];
        if (event.frame < previous || event.frame > frames ||
            event.velocity < 0 || event.velocity > 127 ||
            event.channel < 0 || event.channel > 15 ||
            event.key < 0 || event.key > 127 ||
            programs[event.channel] < 0) return 0;
        previous = event.frame;
    }
    return 1;
}

static int configure(tsf *synth, int32_t sample_rate, const int32_t programs[16]) {
    tsf_set_output(synth, TSF_STEREO_INTERLEAVED, sample_rate, -9.0f);
    if (!tsf_set_max_voices(synth, 256)) return 0;
    for (int channel = 0; channel < 16; channel++) {
        if (programs[channel] < 0) continue;
        int drums = channel == 9;
        if (!tsf_channel_set_bank(synth, channel, drums ? 128 : 0) ||
            !tsf_channel_set_presetnumber(synth, channel, programs[channel], drums)) return 0;
        if ((channel == 1 || channel == 2) &&
            !tsf_channel_midi_control(synth, channel, 10, channel == 1 ? 31 : 97)) return 0;
    }
    return 1;
}

int32_t ditty_backing_render(
    const char *bank_path,
    int32_t sample_rate,
    int32_t frames,
    const int32_t programs[16],
    const DittyBackingEvent *events,
    size_t event_count,
    float *interleaved
) {
    if (!bank_path || !programs || !interleaved || (event_count && !events) ||
        sample_rate <= 0 || frames <= 0 || frames > INT32_MAX / 2 ||
        !valid_schedule(frames, programs, events, event_count)) return -1;

    tsf *synth = tsf_load_filename(bank_path);
    if (!synth) return -2;
    if (!configure(synth, sample_rate, programs)) {
        tsf_close(synth);
        return -3;
    }

    int32_t cursor = 0;
    for (size_t i = 0; i < event_count; i++) {
        DittyBackingEvent event = events[i];
        if (event.frame > cursor) {
            tsf_render_float(synth, interleaved + 2 * cursor, event.frame - cursor, 0);
            cursor = event.frame;
        }
        if (event.velocity == 0) {
            tsf_channel_note_off(synth, event.channel, event.key);
        } else if (!tsf_channel_note_on(synth, event.channel, event.key, event.velocity / 127.0f)) {
            tsf_close(synth);
            return -3;
        }
    }
    if (frames > cursor) tsf_render_float(synth, interleaved + 2 * cursor, frames - cursor, 0);
    tsf_close(synth);
    return 0;
}
