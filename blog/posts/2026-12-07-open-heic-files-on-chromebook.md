---
title: How to Open HEIC Files on a Chromebook
description: Chromebooks don't reliably open iPhone HEIC photos, and Chrome can't display them in a tab. Here's the fastest fix that installs nothing.
date: 2026-12-07
keywords: open heic on chromebook, heic chromebook, view heic chromeos, heic to jpg chromebook, chromebook won't open heic, iphone photos chromebook, heicquick
image: /og-image.png
---

You got some photos from an iPhone, opened them on your Chromebook, and the Gallery app showed a blank preview, an "unsupported file" message, or nothing at all. The files end in `.heic`, and ChromeOS acts like it has no idea what they are. If you tried dragging one into a Chrome tab, you probably got the same result — a broken image icon instead of your photo.

This is a common snag when Apple photos meet ChromeOS, and it isn't a sign that anything is wrong with your files. Here's why it happens and the quickest way to actually see and use those photos on a Chromebook.

## The short answer

**ChromeOS support for HEIC is limited and inconsistent, and the Chrome browser can't render HEIC images in a web page at all.** The reliable fix is to convert the photos to a format ChromeOS handles everywhere — JPG or PNG. Open **HeicQuick** (heicquick.com) in your Chromebook's browser, drag the `.heic` files onto the page, and download [JPGs](/heic-to-jpg) that the Gallery app, Google Docs, and every website already understand. The conversion runs inside your browser on the Chromebook itself, so nothing is uploaded to a server — which matters on a shared school or work device.

## Why HEIC is a problem on ChromeOS

Since 2017, iPhones and iPads have saved photos as **HEIC** (High Efficiency Image Container) to shrink file sizes without an obvious drop in quality. The image inside is compressed with a codec called HEVC. That codec is efficient, but it's also patent-encumbered, and those licensing requirements are the main reason it isn't built into every platform by default — the same reason [HEIC won't open on Windows](/iphone-heic-windows) without extra components.

On a Chromebook this shows up in two places:

- **The browser.** Chrome can't decode HEIC, so a `.heic` file opened in a tab, or an `<img>` on a web page, simply won't display.
- **ChromeOS apps.** Native handling in the Gallery and Files apps is spotty and varies by ChromeOS version and device, so you may get a thumbnail on one Chromebook and a blank box on another.

The practical upshot is the same either way: you can't count on a Chromebook to open a HEIC photo as-is. Your picture isn't corrupted — ChromeOS just doesn't have a dependable way to read this particular container. To learn more about the format itself, see [what is a HEIC file](/blog/what-is-a-heic-file).

## The reliable fix: convert to JPG in the browser

Because the problem is the format, the cleanest solution is to change the format. **JPG** and **PNG** open on every Chromebook, in every app, and on every website, with nothing extra installed.

The fastest way to do that on ChromeOS — without the Play Store, without an extension, without admin rights — is a browser-based converter:

1. Open the [HeicQuick HEIC to JPG converter](/heic-to-jpg) in Chrome.
2. Drag your `.heic` files onto the page. You can drop a whole folder of them at once.
3. Download the converted JPGs to your Downloads folder.

That's the entire process. The JPGs preview instantly in the Gallery app, drop straight into Google Docs and Slides, attach to Gmail, and upload to any form or website.

> **Your photos never leave the Chromebook.** The conversion happens entirely inside the browser — the images are decoded and re-saved locally, with nothing sent to a server. That's especially useful on a managed school or work Chromebook, where you often can't install apps and shouldn't be uploading personal photos to a random website anyway.

Need something other than JPG? Use [HEIC to PNG](/heic-to-png) for a lossless copy or one with transparency, or [HEIC to WebP](/heic-to-webp) for the smallest files if the images are headed for a website you're building.

### Why this beats the Android-app route

Many Chromebooks can install Android apps from the Play Store, and you'll find HEIC viewers there. But that route has real downsides on ChromeOS: Android apps aren't available on every Chromebook (plenty of school and work devices block the Play Store entirely), they take up space, and many free converters upload your photos to their own servers to do the work. A converter that runs in the browser sidesteps all three problems — it works on any Chromebook with a browser, installs nothing, and keeps the images on your device.

## Just need to see the photo once?

If you only want to *look* at a HEIC photo rather than keep a copy, you can still use the converter as a quick viewer. Drag the file into the [main converter](/), let it decode in the browser, and the image appears right there on the page — a zero-install way to preview an iPhone photo on a Chromebook that isn't even yours.

## Stop the HEIC files at the source

If the photos are coming from *your own* iPhone or iPad, you can switch the camera to shoot JPG so they land on your Chromebook ready to open:

1. On the iPhone, open **Settings → Camera → Formats**.
2. Tap **Most Compatible**.

New photos will save as JPG from then on. The trade-off is larger files and giving up some HEIC-only features, so many people leave the camera on **High Efficiency** to save storage and just convert copies when they need them elsewhere. Note that this only affects *new* photos — everything already in your library stays HEIC, so you'll still convert those the first time. We cover the full trade-off in [make your iPhone take JPG instead of HEIC](/blog/make-iphone-take-jpg-instead-of-heic).

## The bottom line

A Chromebook struggles with HEIC because ChromeOS and Chrome lack a dependable HEVC decoder — not because your photo is broken. Rather than wrestle with inconsistent native support or a locked-down Play Store, convert the files to JPG right in the browser. It's free, it installs nothing, it works on even the most restricted managed Chromebook, and your photos stay on your device the whole time.

Ready now? **[Convert your HEIC files to JPG](/heic-to-jpg)** with HeicQuick, right in your Chromebook's browser — free, private, and nothing to install. Or open the [main converter](/) to pick whichever format you need.
