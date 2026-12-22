# HeicQuick — HEIC, Video & PDF Web Converter

A free, private, browser-based converter for **HEIC/HEIF photos, common video files, and PDFs**. Convert photos to **JPG/JPEG, PNG, WebP, PDF, animated GIF, or MP4 clips/slideshows**, video to **MP4, WebM, animated GIF, MP3, or M4A**, split a multi-page PDF into **single-page PDFs or one JPEG per page**, and merge several PDFs into **one PDF** — all locally in the browser. No media uploads or signup.

<img width="1200" height="630" alt="image" src="https://github.com/xieliaing/heic-web/blob/be69e8b63736a636c2f884fdace5ad48c3cb3bdc/og-image.png" />

🌐 **Live site:** <https://heicquick.com>

🎬 **Video converter:** <https://heicquick.com/video>

📄 **PDF split & merge:** <https://heicquick.com/pdf>



---

## Why this exists

iPhones and iPads save photos in HEIC and often record video in MOV containers with codecs that are not convenient everywhere. Windows, older software, websites, and messaging apps still have uneven support for both. Most online converters work by uploading personal media to a server, which adds an upload wait and leaves a copy outside your device.

HeicQuick performs conversion **entirely in the browser**. Photos are decoded with a WebAssembly build of libheif. Video uses the browser's native WebCodecs when possible and a WebAssembly build of FFmpeg as the general fallback. The required code is downloaded and cached, but the selected photo or video is never sent to the conversion server.

---

## Features

### Photo conversion

- 📱 **Made for Apple photos** — handles HEIC files exported, shared, or AirDropped from iPhone, iPad, and Mac
- 🎯 **Six output formats** — JPG/JPEG, PNG, WebP, PDF, animated GIF, and MP4
- 🎚 **Format-aware controls** — adjustable JPEG, WebP, and PDF quality; GIF frame delay and background colour
- 🎞 **Animated GIF builder** — combines an ordered batch of photos into one looping slideshow
- ✅ **Real HEIC validation** — inspects file headers instead of trusting the extension

HEIC-to-MP4 is available from the homepage photo converter, or directly at `/?format=mp4#heic`. Choose one silent clip per photo or a combined slideshow, with 1-60 seconds per photo and a maximum longest edge of 1920 pixels. H.264 encoding support is required. Live Photo motion must be supplied separately as MOV; it cannot be recovered from a still HEIC image.

### Video conversion

- 🎬 **Broad input support** — accepts MOV, MP4, M4V, AVI, MKV, WebM, MPEG, WMV, AVCHD transport streams, and other common containers
- 📤 **Five output formats** — MP4 (H.264/AAC), WebM (AV1, VP9, or VP8 with Opus), animated GIF, MP3, and M4A (AAC)
- ⚡ **Fast MOV/MP4 paths** — losslessly remuxes compatible H.264/AAC sources to MP4 and uses browser-native codecs for MP4/MOV-to-WebM when supported
- 🛠 **Output controls** — choose video quality and original, 1080p, 720p, or 480p resolution; GIF exports have configurable width and frame rate
- 📦 **Batch workflow** — queue multiple files, stop an active FFmpeg conversion, download results individually, or package small completed conversions in a ZIP

### PDF page splitting and merging

- ✂️ **Single-page PDFs** — copies each page into its own PDF with its text, fonts, and vector artwork intact; nothing is re-encoded, so the output stays selectable and searchable
- 🖼 **Page-to-JPEG** — renders every page as a picture at 96, 150, or 300 DPI with an adjustable JPEG quality
- 🧩 **Merge into one PDF** — combines several PDFs in list order (reorder with ▲ ▼); every page is scaled to fit the first PDF's page size and centred, with text and vectors copied rather than rasterised
- 📦 **Batch and ZIP** — drop several PDFs at once; download pages individually, per document, or as one ZIP with a folder per source file
- 🔐 **Honest about encryption** — a password-protected PDF is reported as such instead of producing blank pages
- ✅ **Header sniffing** — a file is read as a PDF only if it really starts with `%PDF-`

### Shared

- 🔒 **100% private conversion** — user media never uploads; processing stays on the device
- 🚫 **No signup or server-side conversion limits**
- 💻 **Modern-browser support** — Chrome, Edge, Firefox, and Safari use the portable WebAssembly path; native codec acceleration varies by browser, codec, and hardware

---

## Tech stack

- Plain **HTML + CSS + vanilla JavaScript** — no framework, no build step
- [**heic-to**](https://github.com/hoppergee/heic-to) — actively maintained libheif WASM wrapper for HEIC decoding
- Browser-native **`canvas.toBlob()`** for JPEG / PNG / WebP re-encoding
- [**jsPDF**](https://github.com/parallax/jsPDF) for PDF export and [**gifenc**](https://github.com/mattdesl/gifenc) for animated GIF encoding (both loaded as ESM from a CDN)
- [**FFmpeg WebAssembly core**](https://github.com/ffmpegwasm/ffmpeg.wasm) running in a dedicated Web Worker for general video probing, remuxing, and transcoding
- Browser-native [**WebCodecs**](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API), plus [**MP4Box.js**](https://github.com/gpac/mp4box.js) and [**webm-muxer**](https://github.com/Vanilagy/webm-muxer), for the progressive MP4/M4V/MOV-to-WebM path
- [**pdf-lib**](https://github.com/Hopding/pdf-lib) for copying pages into single-page PDFs and merging PDFs, and [**pdf.js**](https://github.com/mozilla/pdf.js) for rendering PDF pages to canvas before JPEG encoding (both imported from a CDN on first use, so the PDF engines cost nothing until a PDF is dropped)
- [**JSZip**](https://github.com/Stuk/jszip) for bundling batch output into a single `.zip`
- Static multi-page deployment; the video UI is shared across the home page, the standalone `/video` page, and localized pages, and the PDF split & merge tool (`pdf-split.js`) injects its own localized section into every home page plus the standalone `/pdf` page

No backend receives or converts user media. That's the point.

---

## Video format support and limits

| Direction | Formats |
| --- | --- |
| Input containers | MP4, M4V, MOV/QT, AVI, MKV, WebM, TS, M2TS, MTS, FLV, WMV/ASF, MPG/MPEG/MPE, VOB, 3GP/3G2, OGV/OGG, DIVX, F4V, M2V |
| Video output | MP4 (H.264 + AAC), WebM (AV1/VP9/VP8 + Opus), animated GIF |
| Audio output | MP3, M4A (AAC) |

Container support does not guarantee that every codec inside that container can be decoded by every browser or FFmpeg build. In particular, AV1 input support depends on the browser-native path.

- Compatible H.264 video with AAC (or no audio), original resolution, and MP4 output is **remuxed without re-encoding**, preserving quality and finishing much faster.
- Inputs must be **smaller than 4 GiB** (4,294,967,296 bytes). MOV, AVI, MKV, WebM, MP4, and other supported containers use the same file-backed FFmpeg input path. Actual codec support still depends on the bundled FFmpeg build.
- FFmpeg mounts the source `File` through WORKERFS without reading it into a whole-file buffer. When available, output and intermediate files use OPFS (private local browser storage) through a seekable synchronous filesystem adapter. Completed output stays on disk until cleared; downloads do not require `FS.readFile()` or a whole-output `ArrayBuffer`.
- Inputs **over 1 GiB require OPFS**. Use a normal browser window with enough free disk space: private browsing may restrict storage or keep it in memory. Storage estimates are advisory, and quota failures stop the job with a storage error. High resolutions can still exhaust codec working memory. Disk-backed I/O does not make every codec or device supported.
- AV1 input at or below 1 GiB is converted to MP4 (H.264 + AAC) or WebM through the browser's own codecs, because this FFmpeg core cannot decode AV1. When the selected encoder runs on the CPU, decoding is kept on the CPU too: copying GPU-decoded frames back for a software encoder is serialised by Chrome and was the bottleneck (a 28-minute 720p AV1 MP4 to WebM went from 286 s to 117 s).
- At or below 1 GiB, MP4/M4V/MOV/QT-to-WebM can still use the existing native WebCodecs path. That path retains output in memory, so larger inputs are routed to disk-backed FFmpeg. Large AV1 video remains unsupported by this FFmpeg core; extending native disk-backed conversion is separate work.
- Browsers without OPFS retain the in-memory output fallback for inputs up to 1 GiB. Clear deletes temporary results; abandoned sessions are reclaimed on a subsequent conversion using Web Locks to protect other live tabs. Keep the page open until results are downloaded. Without Web Locks, automatic abandoned-session cleanup is skipped.
- ZIP packaging is limited to **256 MiB of combined output**. Larger results remain available as individual downloads.
- The FFmpeg engine is roughly 31 MB and is downloaded only when a job needs it, then cached by the browser.

---

## Run locally

Serve the repository over HTTP so the video Web Worker and root-relative assets can load. For the full multithreaded MP4 path, use the included development server, which sends the same cross-origin isolation headers as production:

```bash
python tools/coi-server.py
```

Then visit <http://127.0.0.1:8787/> or <http://127.0.0.1:8787/video/>.

For a basic single-threaded fallback, any local static server also works:

```bash
python -m http.server 8000
```

The first conversion needs internet access to fetch the CDN-hosted conversion libraries. The browser caches the FFmpeg engine after it is downloaded.

### Video integration tests

Requires Node.js, Python, and native `ffmpeg`/`ffprobe` on PATH:

```bash
npm install
npx playwright install chromium
npm run test:video:prepare
npm run test:video
```

Preparation caches the production-pinned FFmpeg cores and generates media under ignored `.tmp-video/`. Tests use a local server and regular, isolated browser profiles so OPFS exercises disk storage. Set `VIDEO_TEST_BROWSER` to an existing Chromium executable to use it instead of downloading a test browser.

The large input fixtures contain valid media after sparse container padding beyond 2 GiB, including an MP4 just below 4 GiB. They verify file offsets and decoding, not hours of sustained encoding. Set `VIDEO_LARGE_INPUT=1` to also generate over 1 GiB of actual video samples and transcode them to both MP4 and WebM. Set `VIDEO_LARGE_OUTPUT=1` to additionally remux a real MP4 output above 2 GiB and verify finalization, download, and playback near the end; allow roughly 7 GiB of temporary storage for both options. Test outputs are written to ignored `test-results/`.

HEIC-to-MP4 is available from the homepage photo converter, or directly at `/?format=mp4#heic`. Choose one silent clip per photo or a combined slideshow, with 1-60 seconds per photo and a maximum longest edge of 1920 pixels. H.264 encoding support is required. Live Photo motion must be supplied separately as MOV; it cannot be recovered from a still HEIC image.

### Video conversion benchmark

`tools/video-bench.mjs` times one real file through the full page pipeline (WebCodecs paths and ffmpeg.wasm), printing wall time, phase timings, output type and size, and the encoder used:

```bash
VIDEO_TEST_BROWSER="/path/to/chrome" node tools/video-bench.mjs path/to/input.webm mp4 2
```

Use an installed Chrome rather than the test browser to measure hardware codecs. Set `SAVE=out.mp4` to keep the result, and `HEADED=1` to watch it run.

---

## Deploy

This is a static site with zero build step. Deploy the **whole repository**, including `video-convert.js`, `video-webcodecs.js`, `video-worker.js`, `video-fs.js`, `video-storage.js`, and `video-convert.css`, to a static host. Exclude local test fixtures, browser profiles, and test results.

### Cloudflare Pages (recommended)

1. Push this repo to GitHub
2. dash.cloudflare.com → Workers & Pages → Create → Pages → Connect to Git
3. Framework preset: **None**. Build command: empty. Output directory: `/`
4. Deploy

### Netlify

Drag the folder containing `index.html` onto app.netlify.com, or connect via Git.

### GitHub Pages

Enable Pages on this repo, pick the main branch root, done.

The included `_headers` file sends `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`. Those headers enable `SharedArrayBuffer` and the multithreaded FFmpeg core used for MP4 encoding. Hosts that do not apply them still run the converter with the single-threaded fallback.

---

## Project structure

```
heic-web/
├── index.html                  # Homepage with photo and video converters
├── video.html                  # Standalone video-converter landing page
├── video-convert.css           # Shared video-converter styles
├── video-convert.js            # Video queue, controls, and FFmpeg orchestration
├── video-webcodecs.js          # Progressive, browser-native WebM fast path
├── video-worker.js             # Same-origin FFmpeg Web Worker
├── video-fs.js                 # Seekable OPFS adapter for FFmpeg output/intermediates
├── video-storage.js            # Local job storage and safe session cleanup
├── heic-to-jpg.html            # Landing page: HEIC → JPG (SEO + JPEG default)
├── heic-to-png.html            # Landing page: HEIC → PNG (SEO + PNG default)
├── heic-to-webp.html           # Landing page: HEIC → WebP (SEO + WebP default)
├── iphone-heic-windows.html    # Landing page: "Open iPhone HEIC on Windows"
├── de/, es/, fr/, ja/, ...     # Localized pages
├── tools/                      # Content generators, local COI server, video tests and benchmark
├── blog/                       # Generated articles
├── faq.html                    # Frequently asked questions
├── privacy.html                # Privacy policy
├── terms.html                  # Terms of service
├── sitemap.xml                 # Search-engine sitemap
├── robots.txt                  # Points crawlers to sitemap.xml
├── _headers                    # Cross-origin isolation headers
├── favicon.ico
├── wrangler.jsonc              # Cloudflare static-assets config
└── README.md
```

### About the landing pages

Each HEIC landing page (`heic-to-jpg.html`, `heic-to-png.html`, `heic-to-webp.html`, `iphone-heic-windows.html`) is a **fully functional, self-contained photo converter** — the same engine as the homepage, but with:

* A unique `<title>`, meta description, and canonical URL targeting a specific long-tail keyword
* `FAQPage` JSON-LD structured data for Google rich results
* A pre-selected default output format (e.g. JPEG on `heic-to-jpg.html`)
* Dedicated SEO copy explaining that format's use case
* Cross-links to the other landing pages for internal linking

This is a standard SEO "doorway page" pattern done ethically: every page provides a working tool, not a redirect trap.

The standalone `video.html` page contains the same shared video component as the homepage. `tools/build-video-sections.mjs` regenerates that component and its translations across all locale pages; edit the generator or its `tools/*-i18n.json` data rather than hand-editing generated regions.

Clean, trailing-slash URLs such as `/video/` are configured by `assets.html_handling` in `wrangler.jsonc`.

---

## Privacy

This site performs **zero server-side processing of user files**. Photo conversion runs through WebAssembly and canvas APIs; video conversion runs through WebCodecs or FFmpeg WebAssembly. No selected image, video, or extracted audio is uploaded, logged, or stored by the service.

See [privacy.html](privacy.html) for the full privacy policy, including any third-party analytics or advertising used on the live site.

---

## Roadmap

- [x] HEIC to PDF converter (combine multiple HEIC files into one PDF)
- [x] HEIC batch to animated GIF (slideshow with reorderable frames)
- [x] Local video converter (MP4, WebM, GIF, MP3, and M4A output)
- [ ] Progressive Web App (offline installable)
- [ ] Chrome/Edge extension for right-click-to-convert
- [ ] Embeddable widget for other sites

---

## Related project

A standalone Windows desktop version of this converter (Python + Tkinter) is available at:
👉 <https://github.com/xieliaing/heic-converter>

Use the desktop version if you prefer a native app or need to process very large batches without a browser in the way.

---

## License

MIT — see [LICENSE](LICENSE) for details.

---

## Acknowledgments

- [libheif](https://github.com/strukturag/libheif) — the underlying HEIC decoder
- [heic-to](https://github.com/hoppergee/heic-to) — the maintained JavaScript wrapper that makes this work
- [FFmpeg](https://ffmpeg.org/) and [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) — general-purpose video conversion in the browser
- [MP4Box.js](https://github.com/gpac/mp4box.js) and [webm-muxer](https://github.com/Vanilagy/webm-muxer) — progressive browser-native WebM conversion
