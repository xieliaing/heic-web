/*
 * WebCodecs fast path for WebM output.
 *
 * Why this exists
 * ---------------
 * The ffmpeg.wasm build traps with "memory access out of bounds" when an HEVC
 * decode feeds the VP8 encoder on some machines, and it runs everything on the
 * CPU. The browser already has hardware decoders and encoders; WebCodecs
 * exposes them. On the reporting machine Chrome advertises HEVC/H.264/VP8/VP9/
 * AV1 decode and VP8/VP9/AV1 encode, so the exact combination that fails in
 * WASM is one the browser can do natively, and far faster.
 *
 * Scope, deliberately narrow
 * --------------------------
 * MP4/MOV input -> WebM output only. mp4box.js demuxes ISO-BMFF, which covers
 * MP4, M4V and MOV — the overwhelming majority of what people convert here,
 * and the reported failure. Everything else (AVI, MKV, WMV, TS, …, and every
 * non-WebM target) stays on ffmpeg.wasm, which also remains the fallback if
 * anything in here fails or is unsupported. Nothing in this file is required
 * for the converter to work.
 *
 * Note this path needs no cross-origin isolation and no 31 MB download.
 */
(function () {
  'use strict';

  const MP4BOX_URL = 'https://cdn.jsdelivr.net/npm/mp4box@0.5.2/dist/mp4box.all.min.js';
  // v5.1.0 can close an overlong cluster without waiting for another key frame;
  // older releases can fail late into a long hardware VP9 encode instead.
  const WEBM_MUXER_URL = 'https://cdn.jsdelivr.net/npm/webm-muxer@5.1.2/build/webm-muxer.js';
  // The regular fast path below stays deliberately small and only deals with
  // ISO-BMFF input. AV1 needs one wider fallback: ffmpeg.wasm's bundled AV1
  // decoder is unusable, while Chromium can normally decode the same stream
  // through WebCodecs. Mediabunny supplies the missing WebM demuxer and MP4
  // muxer for that narrow recovery path. Pin it: this is executable code.
  const MEDIABUNNY_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.55.1/dist/bundles/mediabunny.min.mjs';

  // Containers mp4box.js can parse. Anything else goes to ffmpeg.wasm.
  const ISOBMFF_EXTS = ['mp4', 'm4v', 'mov', 'qt'];

  // A WebM block's cluster-relative timecode is a signed 16-bit millisecond
  // value. webm-muxer therefore requires a key frame at least every 32.768s so
  // it can begin a new cluster. Some hardware encoders otherwise emit one very
  // long GOP, causing the muxer to reject everything after that boundary.
  // Ten seconds leaves ample room for timestamp rounding and makes seeking
  // reasonably responsive without adding excessive key-frame overhead.
  const KEY_FRAME_INTERVAL_US = 10 * 1e6;

  let libsPromise = null;
  let mediabunnyPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function loadLibs() {
    if (libsPromise) return libsPromise;
    libsPromise = (async () => {
      if (typeof MP4Box === 'undefined') await loadScript(MP4BOX_URL);
      if (typeof WebMMuxer === 'undefined') await loadScript(WEBM_MUXER_URL);
      if (typeof MP4Box === 'undefined' || typeof WebMMuxer === 'undefined' ||
          typeof DataStream === 'undefined') {
        throw new Error('WebCodecs helper libraries unavailable');
      }
    })().catch((e) => { libsPromise = null; throw e; });
    return libsPromise;
  }

  function loadMediabunny() {
    if (mediabunnyPromise) return mediabunnyPromise;
    mediabunnyPromise = import(MEDIABUNNY_URL)
      .catch((e) => { mediabunnyPromise = null; throw e; });
    return mediabunnyPromise;
  }

  const hasWebCodecs = () =>
    typeof VideoDecoder !== 'undefined' && typeof VideoEncoder !== 'undefined' &&
    typeof EncodedVideoChunk !== 'undefined';

  const extOf = (name) => {
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  };

  /*
   * Cheap pre-check. Codec support is confirmed for real once the track's exact
   * codec string is known, inside convert().
   */
  function isCandidate(file, fmt) {
    return fmt === 'webm' && hasWebCodecs() && ISOBMFF_EXTS.includes(extOf(file.name));
  }

  // Called only after ffmpeg's probe has identified AV1. Keep this pre-check
  // container-based: reading metadata here would duplicate the probe and make
  // ordinary H.264/VP9 jobs download another library for no benefit.
  function isAv1RecoveryCandidate(file, fmt) {
    return hasWebCodecs() && (fmt === 'mp4' || fmt === 'webm') &&
      (ISOBMFF_EXTS.includes(extOf(file.name)) || extOf(file.name) === 'webm');
  }

  /*
   * AV1 recovery path for WebM <-> MP4 and MP4/MOV <-> WebM.
   *
   * @ffmpeg/core 0.12's AV1 decoder aborts before a conversion begins. The
   * browser can often decode AV1 natively, but WebCodecs does not include
   * container parsing or muxing, so use Mediabunny for exactly those pieces.
   * This remains a fallback, not the general converter: the established
   * MP4/MOV -> WebM path above is more streaming-friendly for large files.
   */
  async function convertAv1Recovery(file, fmt, opts, onProgress, onEncoder) {
    const M = await loadMediabunny();
    const input = new M.Input({
      source: new M.BlobSource(file),
      formats: M.ALL_FORMATS,
    });
    const target = new M.BufferTarget();
    const output = new M.Output({
      format: fmt === 'mp4' ? new M.Mp4OutputFormat() : new M.WebMOutputFormat(),
      target,
    });
    const cap = Number(opts.cap) || 0;
    const outputVideoCodec = fmt === 'mp4' ? 'avc' : 'vp9';
    const outputAudioCodec = fmt === 'mp4' ? 'aac' : 'opus';
    const audioBitrate = fmt === 'mp4' ? 128e3 : 96e3;
    const sourceDuration = await input.computeDuration();
    const sourceBitrate = Number.isFinite(sourceDuration) && sourceDuration > 0
      ? file.size * 8 / sourceDuration
      : 0;
    const sourceRatio = 0.5 + (Math.max(1, Math.min(100, Number(opts.quality) || 75)) / 100) * 0.45;

    const conversion = await M.Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: async (track) => {
        const sourceWidth = await track.getDisplayWidth();
        const sourceHeight = await track.getDisplayHeight();
        const longestSide = Math.max(sourceWidth, sourceHeight);
        const scale = cap && longestSide > cap ? cap / longestSide : 1;
        const pixels = sourceWidth * scale * sourceHeight * scale;
        const qualityValue = Math.max(1, Math.min(100, Number(opts.quality) || 75));
        const resolutionTarget = Math.max(150000, Math.round(
          pixels * 30 * (0.05 + (qualityValue / 100) * 0.15) / 8,
        ));
        // Mediabunny's qualitative quality is resolution-based, which made a
        // low-bitrate source balloon dramatically. Keep the same source-aware
        // ceiling as the primary GPU path, reserving the audio bitrate first.
        const bitrate = sourceBitrate > 0
          ? Math.max(64000, Math.min(resolutionTarget, Math.round(sourceBitrate * sourceRatio - audioBitrate)))
          : resolutionTarget;
        // AVC requires even dimensions. Keeping both dimensions explicit also
        // makes the cap apply to portrait video, not just landscape clips.
        const width = Math.max(2, Math.floor(sourceWidth * scale / 2) * 2);
        const height = Math.max(2, Math.floor(sourceHeight * scale / 2) * 2);
        return {
          codec: outputVideoCodec,
          quality: new M.Quality({ bitrate }),
          width,
          height,
          fit: 'contain',
          hardwareAcceleration: 'prefer-hardware',
          keyFrameInterval: 10,
        };
      },
      audio: {
        codec: outputAudioCodec,
        quality: new M.Quality({ bitrate: audioBitrate }),
      },
    });
    if (!conversion.isValid) {
      throw new Error('Browser codecs cannot convert this AV1 video');
    }
    conversion.onProgress = (progress) => {
      if (onProgress && Number.isFinite(progress)) onProgress(Math.max(0, Math.min(1, progress)));
    };
    await conversion.execute();
    if (!target.buffer || target.buffer.byteLength === 0) {
      throw new Error('Browser AV1 conversion produced an empty file');
    }
    if (onEncoder) onEncoder({ name: fmt === 'mp4' ? 'H.264' : 'VP9', hardware: true });
    return new Blob([target.buffer], { type: fmt === 'mp4' ? 'video/mp4' : 'video/webm' });
  }

  /*
   * Parse only the MP4 metadata. appendBuffer() tells us which byte offset it
   * needs next, so an mdat-before-moov file can jump straight from the media
   * header to the moov at the end instead of retaining a 355 MB source in JS.
   */
  async function readMetadata(file, mp4boxFile) {
    const CHUNK = 1024 * 1024;
    const MAX_METADATA_BYTES = 64 * 1024 * 1024;
    const ranges = [];
    let bytesRead = 0;
    let info = null;
    let parseError = null;

    mp4boxFile.onReady = (value) => { info = value; };
    mp4boxFile.onError = (e) => { parseError = new Error('Could not parse this file: ' + e); };

    const addRange = (start, end) => {
      ranges.push({ start, end });
      ranges.sort((a, b) => a.start - b.start);
      for (let i = 1; i < ranges.length;) {
        if (ranges[i].start <= ranges[i - 1].end) {
          ranges[i - 1].end = Math.max(ranges[i - 1].end, ranges[i].end);
          ranges.splice(i, 1);
        } else {
          i++;
        }
      }
    };
    const firstUnread = (position) => {
      let result = position;
      for (const range of ranges) {
        if (result < range.start) break;
        if (result < range.end) result = range.end;
      }
      return result;
    };
    const readEnd = (start) => {
      let end = Math.min(file.size, start + CHUNK);
      for (const range of ranges) {
        if (range.start > start) {
          end = Math.min(end, range.start);
          break;
        }
      }
      return end;
    };

    let offset = 0;
    while (!info && !parseError) {
      offset = firstUnread(offset);
      if (offset >= file.size) {
        // A bad offset hint should not make us miss an unread metadata range.
        offset = firstUnread(0);
        if (offset >= file.size) break;
      }
      const end = readEnd(offset);
      if (end <= offset) break;
      const buffer = await file.slice(offset, end).arrayBuffer();
      if (!buffer.byteLength) break;
      buffer.fileStart = offset;
      let next;
      try {
        next = mp4boxFile.appendBuffer(buffer);
      } catch (e) {
        throw new Error('Could not parse this file: ' + (e && e.message ? e.message : e));
      }
      addRange(offset, offset + buffer.byteLength);
      bytesRead += buffer.byteLength;
      if (bytesRead > MAX_METADATA_BYTES) {
        throw new Error('MP4 metadata is too large');
      }
      if (info || parseError) break;

      // Some malformed files return the same offset repeatedly. Always make
      // progress, while still honoring a valid jump to a trailing moov box.
      offset = Number.isFinite(next) && next >= 0 && next !== offset
        ? next
        : end;
    }

    if (parseError) throw parseError;
    if (!info) throw new Error('Could not find MP4 metadata');
    return info;
  }

  /*
   * Read compressed samples through a small sliding window. Encoded*Chunk
   * copies its BufferSource, so the window can be discarded as soon as the
   * chunk is submitted to its decoder.
   */
  function createSampleReader(file) {
    const WINDOW = 2 * 1024 * 1024;
    const windows = [];

    return async (sample) => {
      const start = Number(sample.offset);
      const size = Number(sample.size);
      const end = start + size;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(size) ||
          start < 0 || size <= 0 || end > file.size) {
        throw new Error('Invalid MP4 sample range');
      }
      const hit = windows.findIndex(window =>
        start >= window.start && end <= window.start + window.buffer.byteLength);
      if (hit >= 0) {
        const window = windows.splice(hit, 1)[0];
        windows.unshift(window);
        return new Uint8Array(window.buffer, start - window.start, size);
      }

      // Align reads so adjacent audio and video samples share the same window;
      // keep the two most recent blocks for samples that straddle a boundary.
      const windowStart = Math.floor(start / WINDOW) * WINDOW;
      const windowEnd = Math.min(file.size, Math.max(end, windowStart + WINDOW));
      const windowBuffer = await file.slice(windowStart, windowEnd).arrayBuffer();
      const window = { start: windowStart, buffer: windowBuffer };
      windows.unshift(window);
      if (windows.length > 2) windows.pop();
      return new Uint8Array(windowBuffer, start - windowStart, size);
    };
  }

  /*
   * ArrayBufferTarget repeatedly grows one contiguous output buffer. Store the
   * muxer's positioned writes in fixed chunks instead, including its small
   * final header patches, then hand Blob immutable parts to Chrome.
   */
  function createChunkedOutput() {
    const CHUNK = 8 * 1024 * 1024;
    const chunks = [];
    let size = 0;
    let writeError = null;

    const target = new WebMMuxer.StreamTarget({
      chunked: true,
      chunkSize: CHUNK,
      onData: (data, position) => {
        try {
          if (!Number.isSafeInteger(position) || position < 0) {
            throw new Error('Invalid WebM output position');
          }
          let sourceOffset = 0;
          let outputOffset = position;
          while (sourceOffset < data.byteLength) {
            const index = Math.floor(outputOffset / CHUNK);
            const inner = outputOffset % CHUNK;
            const count = Math.min(data.byteLength - sourceOffset, CHUNK - inner);
            if (!chunks[index]) chunks[index] = new Uint8Array(CHUNK);
            chunks[index].set(data.subarray(sourceOffset, sourceOffset + count), inner);
            sourceOffset += count;
            outputOffset += count;
          }
          size = Math.max(size, position + data.byteLength);
        } catch (e) {
          writeError = writeError || e;
          throw e;
        }
      },
    });

    return {
      target,
      toBlob() {
        if (writeError) throw writeError;
        if (!size) throw new Error('WebCodecs produced an empty file');
        const parts = [];
        for (let i = 0; i * CHUNK < size; i++) {
          if (!chunks[i]) throw new Error('WebM output contains an unwritten range');
          const length = Math.min(CHUNK, size - i * CHUNK);
          parts.push(new Blob([chunks[i].subarray(0, length)]));
          chunks[i] = null;
        }
        return new Blob(parts, { type: 'video/webm' });
      },
    };
  }

  /*
   * mp4box exposes codec-specific extradata (avcC / hvcC / esds) as a box we
   * have to serialise ourselves; decoders need it as `description`. Without it
   * H.264 and HEVC decoders reject the very first chunk.
   */
  function descriptionFor(mp4boxFile, track) {
    const entry = mp4boxFile.getTrackById(track.id).mdia.minf.stbl.stsd.entries[0];
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    if (!box) return undefined;
    // mp4box.all.js publishes DataStream as its own global; MP4Box itself only
    // exports createFile.
    const stream = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
    box.write(stream);
    // The first 8 bytes are the box header, which the decoder must not see.
    return new Uint8Array(stream.buffer, 8);
  }

  function audioDescriptionFor(mp4boxFile, track) {
    const entry = mp4boxFile.getTrackById(track.id).mdia.minf.stbl.stsd.entries[0];
    const esds = entry.esds;
    if (!esds || !esds.esd) return undefined;
    try {
      // AudioSpecificConfig lives in the decoder-specific info of the ES descriptor.
      const descs = esds.esd.descs || [];
      for (const d of descs) {
        const inner = d.descs || [];
        for (const i of inner) if (i.data) return new Uint8Array(i.data);
      }
    } catch (_) {}
    return undefined;
  }

  // Longest-side cap, never upscaling, keeping both dimensions even.
  function targetSize(width, height, cap) {
    if (!cap || (width <= cap && height <= cap)) {
      return { w: width - (width % 2), h: height - (height % 2) };
    }
    const scale = Math.min(cap / width, cap / height);
    const w = Math.max(2, Math.round(width * scale));
    const h = Math.max(2, Math.round(height * scale));
    return { w: w - (w % 2), h: h - (h % 2) };
  }

  /*
   * Derive an average compressed bitrate from the MP4 sample table without
   * reading the media bytes. Using presentation timestamps also handles tracks
   * whose first sample does not start at zero.
   */
  function averageBitrate(samples) {
    let bytes = 0;
    let firstTimestamp = Infinity;
    let lastTimestamp = -Infinity;

    for (const sample of samples) {
      const size = Number(sample.size);
      const timescale = Number(sample.timescale);
      const cts = Number(sample.cts);
      const duration = Number(sample.duration);
      if (!Number.isFinite(size) || size < 0 || !Number.isFinite(timescale) || timescale <= 0 ||
          !Number.isFinite(cts) || !Number.isFinite(duration) || duration < 0) continue;
      bytes += size;
      firstTimestamp = Math.min(firstTimestamp, cts / timescale);
      lastTimestamp = Math.max(lastTimestamp, (cts + duration) / timescale);
    }

    const duration = lastTimestamp - firstTimestamp;
    return bytes > 0 && Number.isFinite(duration) && duration > 0
      ? bytes * 8 / duration
      : 0;
  }

  /*
   * WebCodecs exposes a target bitrate rather than a CRF-style quality value.
   * A resolution-only target can be much larger than a long, efficiently
   * compressed HEVC source. Keep that quality target, but cap it to 50-95% of
   * the source video bitrate. The remaining headroom absorbs encoder variance
   * and container overhead instead of turning a conversion into a larger file.
   */
  function bitrateFor(w, h, quality, sourceBitrate) {
    const pixels = w * h;
    const bitsPerPixel = 0.05 + (quality / 100) * 0.15;   // 0.05 .. 0.20
    const resolutionTarget = Math.max(150000, Math.round(pixels * 30 * bitsPerPixel / 8));
    if (!Number.isFinite(sourceBitrate) || sourceBitrate <= 0) return resolutionTarget;

    const sourceRatio = 0.5 + (quality / 100) * 0.45;
    return Math.max(64000, Math.min(resolutionTarget, Math.round(sourceBitrate * sourceRatio)));
  }

  function audioBitrateFor(sourceBitrate, numberOfChannels) {
    const preferred = numberOfChannels === 1 ? 64000 : 96000;
    if (!Number.isFinite(sourceBitrate) || sourceBitrate <= 0) return preferred;
    return Math.max(24000, Math.min(preferred, Math.round(sourceBitrate * 0.9)));
  }

  /*
   * WebM can carry AV1, VP9 or VP8. Probe the hardware-only configurations
   * first so an AV1-capable NVIDIA/AMD/Intel encoder is used when Chrome makes
   * it available. AV1 sources are the exception: their long GPU VP9 jobs have
   * proved unreliable on some drivers, so they deliberately use CPU encoding.
   */
  async function selectVideoEncoder(w, h, quality, sourceBitrate, preferSoftware) {
    const bitrate = bitrateFor(w, h, quality, sourceBitrate);
    const pixels = w * h;
    const candidates = preferSoftware ? [
      {
        name: 'VP9',
        codec: pixels > 2359296 ? 'vp09.00.50.08' : 'vp09.00.41.08',
        muxerCodec: 'V_VP9',
        hardwareAcceleration: 'prefer-software',
        hardware: false,
      },
      {
        name: 'VP8',
        codec: 'vp8',
        muxerCodec: 'V_VP8',
        hardwareAcceleration: 'prefer-software',
        hardware: false,
      },
    ] : [
      {
        name: 'AV1',
        codec: pixels > 2359296 ? 'av01.0.12M.08' : 'av01.0.08M.08',
        muxerCodec: 'V_AV1',
        hardwareAcceleration: 'prefer-hardware',
        hardware: true,
      },
      {
        name: 'VP9',
        codec: pixels > 2359296 ? 'vp09.00.50.08' : 'vp09.00.41.08',
        muxerCodec: 'V_VP9',
        hardwareAcceleration: 'prefer-hardware',
        hardware: true,
      },
      {
        name: 'VP8',
        codec: 'vp8',
        muxerCodec: 'V_VP8',
        hardwareAcceleration: 'prefer-hardware',
        hardware: true,
      },
      {
        name: 'VP8',
        codec: 'vp8',
        muxerCodec: 'V_VP8',
        hardwareAcceleration: 'no-preference',
        hardware: false,
      },
    ];

    for (const candidate of candidates) {
      const config = {
        codec: candidate.codec,
        width: w,
        height: h,
        bitrate,
        framerate: 30,
        hardwareAcceleration: candidate.hardwareAcceleration,
        latencyMode: 'quality',
      };
      const support = await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
      if (support.supported) return { ...candidate, config };
    }
    throw new Error('WebCodecs cannot encode WebM at this size');
  }

  /*
   * Convert an ISO-BMFF file to WebM. Resolves with a Blob, or throws — every
   * caller is expected to fall back to ffmpeg.wasm on a throw.
   *
   * opts: { quality (1-100), cap (px, 0 = original) }
   * onProgress: fraction 0..1
   * onEncoder: receives { name, hardware } after capability selection
   */
  async function convert(file, opts, onProgress, onEncoder) {
    await loadLibs();

    const mp4boxFile = MP4Box.createFile();
    const info = await readMetadata(file, mp4boxFile);

    const videoTrack = (info.videoTracks || [])[0];
    if (!videoTrack) throw new Error('No video track');
    let audioTrack = (info.audioTracks || [])[0];
    if (info.isFragmented) throw new Error('Fragmented MP4 is not supported by the WebCodecs path');

    // The moov sample tables contain offsets and timing without retaining the
    // media bytes. Those bytes are fetched on demand later in timestamp order.
    const videoSamples = mp4boxFile.getTrackSamplesInfo(videoTrack.id) || [];
    if (!videoSamples.length) throw new Error('No video samples');
    let audioSamples = audioTrack ? (mp4boxFile.getTrackSamplesInfo(audioTrack.id) || []) : [];
    if (!audioSamples.length) {
      audioTrack = null;
      audioSamples = [];
    }

    const srcW = videoTrack.video.width;
    const srcH = videoTrack.video.height;
    const { w, h } = targetSize(srcW, srcH, opts.cap || 0);

    // Confirm this machine can actually do both halves before committing.
    const decCfg = {
      codec: videoTrack.codec,
      codedWidth: srcW,
      codedHeight: srcH,
      description: descriptionFor(mp4boxFile, videoTrack),
      hardwareAcceleration: 'no-preference',
      // Ask the decoder to emit frames promptly instead of retaining a large
      // reorder/pipeline window; crucial when each 4K frame is ~12 MB.
      optimizeForLatency: true,
    };
    const decSupport = await VideoDecoder.isConfigSupported(decCfg);
    if (!decSupport.supported) throw new Error('WebCodecs cannot decode ' + videoTrack.codec);

    const selectedEncoder = await selectVideoEncoder(
      w,
      h,
      opts.quality,
      averageBitrate(videoSamples),
      /^av01(?:\.|$)|^av1$/i.test(videoTrack.codec || ''),
    );
    const encCfg = selectedEncoder.config;

    /*
     * Keep a CPU encoder fed from a CPU decoder. A GPU-decoded frame has to be
     * read back for every software encode, and Chrome serialises that copy:
     * measured on a 720p AV1 source with software VP9, GPU decode capped the
     * pipeline at ~207 fps however many encoders ran, CPU decode ran 449 fps.
     */
    if (!selectedEncoder.hardware) {
      const softwareDecCfg = { ...decCfg, hardwareAcceleration: 'prefer-software' };
      const softwareDec = await VideoDecoder.isConfigSupported(softwareDecCfg).catch(() => ({ supported: false }));
      if (softwareDec.supported) decCfg.hardwareAcceleration = 'prefer-software';
    }

    if (onEncoder) onEncoder({
      name: selectedEncoder.name,
      hardware: selectedEncoder.hardware,
    });

    // Audio is optional: if anything about it is unsupported, produce a silent
    // WebM rather than failing the whole conversion... except that losing audio
    // silently would be worse than falling back, so we throw and let ffmpeg run.
    let audioCfg = null;
    if (audioTrack) {
      const aDesc = audioDescriptionFor(mp4boxFile, audioTrack);
      const aDecCfg = {
        codec: audioTrack.codec,
        sampleRate: audioTrack.audio.sample_rate,
        numberOfChannels: audioTrack.audio.channel_count,
        description: aDesc,
      };
      const aDec = await AudioDecoder.isConfigSupported(aDecCfg).catch(() => ({ supported: false }));
      const aEncCfg = {
        codec: 'opus',
        sampleRate: audioTrack.audio.sample_rate,
        numberOfChannels: audioTrack.audio.channel_count,
        bitrate: audioBitrateFor(
          averageBitrate(audioSamples),
          audioTrack.audio.channel_count,
        ),
      };
      const aEnc = await AudioEncoder.isConfigSupported(aEncCfg).catch(() => ({ supported: false }));
      if (!aDec.supported || !aEnc.supported) throw new Error('WebCodecs cannot handle this audio track');
      audioCfg = { dec: aDecCfg, enc: aEncCfg };
    }

    const output = createChunkedOutput();
    const muxer = new WebMMuxer.Muxer({
      target: output.target,
      video: { codec: selectedEncoder.muxerCodec, width: w, height: h },
      audio: audioCfg
        ? { codec: 'A_OPUS', numberOfChannels: audioCfg.enc.numberOfChannels, sampleRate: audioCfg.enc.sampleRate }
        : undefined,
      firstTimestampBehavior: 'offset',
    });

    const totalVideo = videoSamples.length;
    let encodedFrames = 0;
    let fatal = null;
    let pendingVideoFrames = 0;
    let pendingAudioFrames = 0;
    let videoEncoder = null;
    let videoDecoder = null;
    let audioEncoder = null;
    let audioDecoder = null;
    let wakeFeeder = null;
    const notifyFeeder = () => {
      const wake = wakeFeeder;
      wakeFeeder = null;
      if (wake) wake();
    };
    const closeQuietly = (codec) => {
      try { if (codec && codec.state !== 'closed') codec.close(); } catch (_) {}
    };

    try {
      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (fatal) return;
          try {
            muxer.addVideoChunk(chunk, meta);
          } catch (e) {
            // Exceptions thrown by an output callback are not guaranteed to
            // reach VideoEncoder's error callback. Preserve them so a partial
            // WebM is never reported as a successful conversion.
            fatal = fatal || e;
          }
        },
        error: (e) => { fatal = fatal || e; },
      });
      videoEncoder.configure(encCfg);
      videoEncoder.addEventListener('dequeue', notifyFeeder);

      // Scaling happens here: draw each decoded frame into a canvas of the target
      // size, then re-wrap it as a VideoFrame for the encoder.
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d', { alpha: false });
      let nextKeyFrameTimestamp = null;
      const encodeVideoFrame = (frame) => {
        const keyFrame = nextKeyFrameTimestamp === null ||
          frame.timestamp >= nextKeyFrameTimestamp;
        videoEncoder.encode(frame, { keyFrame });
        if (keyFrame) nextKeyFrameTimestamp = frame.timestamp + KEY_FRAME_INTERVAL_US;
      };

      videoDecoder = new VideoDecoder({
        output: (frame) => {
          try {
            if (w === srcW && h === srcH) {
              encodeVideoFrame(frame);
            } else {
              ctx.drawImage(frame, 0, 0, w, h);
              const scaled = new VideoFrame(canvas, {
                timestamp: frame.timestamp,
                duration: frame.duration || undefined,
              });
              encodeVideoFrame(scaled);
              scaled.close();
            }
          } catch (e) {
            fatal = fatal || e;
          } finally {
            frame.close();
            pendingVideoFrames = Math.max(0, pendingVideoFrames - 1);
            notifyFeeder();
            encodedFrames++;
            if (onProgress && totalVideo) {
              // Reserve the last 10% for flushing and muxing.
              onProgress(Math.min(0.9, encodedFrames / totalVideo * 0.9));
            }
          }
        },
        error: (e) => { fatal = fatal || e; },
      });
      videoDecoder.configure(decCfg);

      if (audioCfg) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => {
            if (fatal) return;
            try {
              muxer.addAudioChunk(chunk, meta);
            } catch (e) {
              fatal = fatal || e;
            }
          },
          error: (e) => { fatal = fatal || e; },
        });
        audioEncoder.configure(audioCfg.enc);
        audioEncoder.addEventListener('dequeue', notifyFeeder);
        audioDecoder = new AudioDecoder({
          output: (data) => {
            try {
              audioEncoder.encode(data);
            } catch (e) {
              fatal = fatal || e;
            } finally {
              data.close();
              pendingAudioFrames = Math.max(0, pendingAudioFrames - 1);
              notifyFeeder();
            }
          },
          error: (e) => { fatal = fatal || e; },
        });
        audioDecoder.configure(audioCfg.dec);
      }

      const readSample = createSampleReader(file);
      const toChunk = async (s, Ctor) => new Ctor({
        type: s.is_sync ? 'key' : 'delta',
        timestamp: (s.cts * 1e6) / s.timescale,
        duration: (s.duration * 1e6) / s.timescale,
        data: await readSample(s),
      });

      /*
       * A hardware decoder can outrun a software VP8 encoder by a wide margin.
       * decodeQueueSize alone is not backpressure: it drops when Chrome accepts
       * work, before the decoded frame is emitted. Track submitted-but-not-yet-
       * emitted frames ourselves and bound both sides of both codec pipelines.
       */
      const queuesHigh = () =>
        pendingVideoFrames >= 16 || videoEncoder.encodeQueueSize >= 6 ||
        (audioDecoder && (pendingAudioFrames >= 64 || audioEncoder.encodeQueueSize >= 16));
      const queuesBusy = () =>
        pendingVideoFrames >= 16 || videoEncoder.encodeQueueSize > 2 ||
        (audioDecoder && (pendingAudioFrames >= 64 || audioEncoder.encodeQueueSize > 4));
      // Wake on the codec events that shrink a queue rather than polling with
      // setTimeout: timers clamp to >=4 ms, long enough for a fast encoder to
      // drain its queue and sit idle. The timeout only covers browsers that
      // lack the dequeue event.
      const applyBackpressure = async () => {
        if (!queuesHigh()) return;
        while (queuesBusy() && !fatal) {
          await new Promise(resolve => { wakeFeeder = resolve; setTimeout(resolve, 50); });
        }
      };

      /*
       * Feed video and audio in timestamp order. webm-muxer otherwise has to
       * retain the entire encoded video while it waits for the first audio
       * chunk, which its own documentation warns can exhaust memory.
       */
      let vi = 0;
      let ai = 0;
      while ((vi < videoSamples.length || ai < audioSamples.length) && !fatal) {
        const videoSample = videoSamples[vi];
        const audioSample = audioSamples[ai];
        const takeVideo = !audioSample || (videoSample &&
          videoSample.cts / videoSample.timescale <= audioSample.cts / audioSample.timescale);

        if (takeVideo) {
          pendingVideoFrames++;
          try {
            videoDecoder.decode(await toChunk(videoSample, EncodedVideoChunk));
          } catch (e) {
            pendingVideoFrames--;
            throw e;
          }
          vi++;
        } else {
          pendingAudioFrames++;
          try {
            audioDecoder.decode(await toChunk(audioSample, EncodedAudioChunk));
          } catch (e) {
            pendingAudioFrames--;
            throw e;
          }
          ai++;
        }
        await applyBackpressure();
      }

      if (fatal) throw fatal;

      await Promise.all([
        videoDecoder.flush(),
        ...(audioDecoder ? [audioDecoder.flush()] : []),
      ]);
      await Promise.all([
        videoEncoder.flush(),
        ...(audioEncoder ? [audioEncoder.flush()] : []),
      ]);
      if (fatal) throw fatal;

      muxer.finalize();
      if (onProgress) onProgress(1);

      return output.toBlob();
    } finally {
      // A failed hardware path falls through to ffmpeg.wasm. Release every
      // decoder and encoder first so their frame queues do not compete with the
      // WASM heap during that fallback.
      closeQuietly(videoDecoder);
      closeQuietly(videoEncoder);
      closeQuietly(audioDecoder);
      closeQuietly(audioEncoder);
    }
  }

  window.videoWebCodecs = {
    isCandidate,
    convert,
    isAv1RecoveryCandidate,
    convertAv1Recovery,
    hasWebCodecs,
  };
})();
