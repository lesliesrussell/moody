import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webURL } from "../model";

const jpeg = (bytes: Uint8Array) => `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;

export async function captureWebsite(input: string) {
  const url = webURL(input);
  const chrome = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    join(process.env.HOME ?? "", "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
  ].find(existsSync);
  if (!chrome) throw new Error("Install Google Chrome to capture websites.");
  const packaged = join(import.meta.dir, "../vendor/playwright-core/index.mjs");
  const playwrightPath = existsSync(packaged) ? packaged : "playwright-core";
  const { chromium } = await import(playwrightPath) as typeof import("playwright-core");
  const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true, timeout: 15_000 });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 20_000 });
    await page.waitForLoadState("load", { timeout: 4_000 }).catch(() => {});
    const image = await page.screenshot({ type: "jpeg", quality: 87, animations: "disabled", timeout: 8_000 });
    return { title: (await page.title()).trim().slice(0, 200) || url.hostname, url: url.href, data: jpeg(image) };
  } finally {
    await browser.close();
  }
}

export async function captureWindow() {
  const folder = await mkdtemp(join(tmpdir(), "moody-"));
  const path = join(folder, "capture.jpg");
  try {
    const process = Bun.spawn(["/usr/sbin/screencapture", "-i", "-w", "-o", "-x", "-t", "jpg", path], {
      stdout: "ignore", stderr: "pipe",
    });
    const [status, error] = await Promise.all([process.exited, new Response(process.stderr).text()]);
    const file = Bun.file(path);
    if (await file.exists() && file.size > 0) return jpeg(await file.bytes());
    if (status !== 0 && error.trim()) {
      throw new Error("Window capture failed. Check Screen & System Audio Recording in macOS System Settings.");
    }
    return null;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export async function pickColor(helper: string) {
  const process = Bun.spawn([helper], { stdout: "pipe", stderr: "pipe" });
  const [status, output, error] = await Promise.all([
    process.exited, new Response(process.stdout).text(), new Response(process.stderr).text(),
  ]);
  if (status !== 0) throw new Error(error.trim() || "The macOS color picker could not start.");
  const color = output.trim();
  return /^#[0-9A-F]{6}$/.test(color) ? color : null;
}
