# Changelog

Notable changes to HeicQuick. Dates are release dates (YYYY-MM-DD).

## 2026-12-10 — Faster video conversion

### Fixed
- **AV1 video to MP4 produced a WebM file.** The browser-native AV1 recovery path was called with the regular path's arguments, so the target format was lost: "MP4" output was really VP9 WebM, encoded in software and labelled `⚡ undefined · CPU`. It now produces a real H.264 + AAC MP4 using the hardware encoder.

### Performance
- **CPU-encoded WebM decodes on the CPU as well.** When the selected WebCodecs encoder is software (always the case for AV1 sources), the decoder now prefers software too. Chrome serialises the copy of GPU-decoded frames back to the CPU, which capped the pipeline at ~207 fps regardless of encoder count; with CPU decode a single pipeline runs ~449 fps.
- **Event-driven backpressure in the WebCodecs path.** The feeder now wakes on decoder output and encoder `dequeue` events instead of polling with `setTimeout` (clamped to ≥4 ms), so a fast encoder is not left idle.

Measured in Chrome on the reference machine:

| Input | Output | Before | After |
| --- | --- | --- | --- |
| 6.5 min AV1 WebM, 480×852 | MP4 | 51.1 s | 19.5 s (−62%) |
| 28 min AV1 MP4, 1280×720 | WebM | 286 s | 117 s (−59%) |

### Added
- `tools/video-bench.mjs` — times a real file through the full page conversion pipeline.
