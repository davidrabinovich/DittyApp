#ifndef DITTY_BACKING_H
#define DITTY_BACKING_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int32_t frame;
    int32_t velocity;
    int32_t channel;
    int32_t key;
} DittyBackingEvent;

/* programs has 16 entries, with -1 for unused channels. Channel 9 is drums.
 * events are sorted by frame. Zero velocity means note-off.
 * interleaved has room for 2 * frames floats. Gain is -9 dB.
 * Returns 0 on success, -1 for invalid input, -2 if the bank cannot be opened,
 * and -3 if the bank cannot configure a channel or play a note.
 */
int32_t ditty_backing_render(
    const char *bank_path,
    int32_t sample_rate,
    int32_t frames,
    const int32_t programs[16],
    const DittyBackingEvent *events,
    size_t event_count,
    float *interleaved
);

#ifdef __cplusplus
}
#endif

#endif
