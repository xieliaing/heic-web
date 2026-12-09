// Times real conversions through the full page pipeline (WebCodecs + ffmpeg.wasm).
// Usage: node tools/video-bench.mjs <file> <fmt> [runs]
// Starts tools/video-test-server.mjs itself; set VIDEO_TEST_BROWSER for real Chrome.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [file, fmt = 'mp4', runs = '1'] = process.argv.slice(2);
const server = spawn(process.execPath, ['tools/video-test-server.mjs'], { stdio: 'inherit' });
await new Promise(r => setTimeout(r, 800));
const profile = await mkdtemp(join(tmpdir(), 'vbench-'));
const context = await chromium.launchPersistentContext(profile, {
  headless: process.env.HEADED ? false : true,
  baseURL: 'http://127.0.0.1:8790',
  executablePath: process.env.VIDEO_TEST_BROWSER || undefined,
});
try {
  for (let run = 0; run < Number(runs); run++) {
    const page = await context.newPage();
    page.on('console', m => { if (/warn|error/.test(m.type())) console.log('  [console]', m.text().slice(0, 200)); });
    await page.goto('/harness');
    await page.addScriptTag({ url: '/video-webcodecs.js' });
    await page.locator(`[data-v="formatOptions"] input[value="${fmt}"]`).check();
    await page.locator('[data-v="fileInput"]').setInputFiles(resolve(file));
    const t0 = Date.now();
    await page.locator('[data-v="convertBtn"]').click();
    let state;
    let last = null;
    const phases = [];
    for (;;) {
      state = await page.evaluate(() => { const f = converter.files[0];
        return { status: f.status, error: f.error, size: f.outputBlob?.size, type: f.outputBlob?.type, note: f.note, progress: f.progress }; });
      if (state.status !== last) { phases.push(`${state.status}@${((Date.now() - t0) / 1000).toFixed(1)}`); last = state.status; }
      if (/^(ok|error|cancelled)$/.test(state.status)) break;
      await new Promise(r => setTimeout(r, 250));
    }
    const secs = (Date.now() - t0) / 1000;
    console.log(JSON.stringify({ run, file, fmt, secs, status: state.status, error: state.error,
      type: state.type, sizeMB: state.size && +(state.size / 1048576).toFixed(2), phases: phases.join(' '), note: (state.note || '').replace(/<[^>]+>/g, '') }));
    if (state.status === 'ok' && process.env.SAVE) {
      const waiting = page.waitForEvent('download');
      await page.locator('.download-link').first().click();
      await (await waiting).saveAs(resolve(process.env.SAVE));
    }
    await page.close();
  }
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
  server.kill();
}
