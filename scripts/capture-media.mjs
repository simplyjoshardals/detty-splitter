// Captures the README screenshots and demo clips. Throwaway helper, not part of the app.
// Usage: node scripts/capture-media.mjs [url] [--headed]
// Default url is the live site. Use http://localhost:3100 against a local `yarn serve out`.
import { spawnSync } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const headed = args.includes("--headed");
const BASE = (args.find((a) => !a.startsWith("--")) ?? "https://detty-splitter.pages.dev").replace(
  /\/$/,
  "",
);
const SHOTS = "docs/screenshots";
const DEMO = "docs/demo";
const RAW = "docs/demo/.raw";
const VIEWPORT = { width: 390, height: 844 };
const BEAT = 900; // pause between steps in the clips, so a viewer can follow
let keepRaw = false; // set when ffmpeg is missing, so the .webm files survive

const wait = (page, ms = BEAT) => page.waitForTimeout(ms);

async function openContext(browser, { dark = false, video = false } = {}) {
  return browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: video ? 1 : 2,
    colorScheme: dark ? "dark" : "light",
    permissions: ["clipboard-read", "clipboard-write"],
    ...(video ? { recordVideo: { dir: RAW, size: VIEWPORT } } : {}),
  });
}

async function load(page, path = "/") {
  await page.goto(BASE + path);
  await page.waitForLoadState("networkidle");
  await page.getByRole("region", { name: "Receipt" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
}

// The radios are 1px sr-only inputs, so tap the visible label, like a finger does.
const tapRadio = (page, name, exact = false) =>
  page
    .locator("label")
    .filter({ has: page.getByRole("radio", { name, exact }) })
    .click();

async function setPrice(page, name, value) {
  const field = page.getByRole("textbox", { name }).first();
  await field.fill(value);
  await field.press("Enter");
  return field;
}

const transportPrice = (page, value) => setPrice(page, /Price per day/, value); // first match is Transport

async function screenshots(browser) {
  // 1 to 4: one fresh session, so each shot builds on the last.
  let context = await openContext(browser);
  let page = await context.newPage();
  await load(page);
  await page.screenshot({ path: `${SHOTS}/home.png` });

  const price = await transportPrice(page, "150000");
  await price.scrollIntoViewIfNeeded();
  await wait(page, 700);
  await page.screenshot({ path: `${SHOTS}/edit.png` });

  await tapRadio(page, "USD", true);
  const rates = page.getByRole("button", { name: /^Rates/ });
  await rates.click();
  const rate = page.getByRole("textbox", { name: /₦ per \$1/ }).first();
  await rate.fill("1500");
  await rate.press("Enter");
  await rate.scrollIntoViewIfNeeded();
  await wait(page, 700);
  await page.screenshot({ path: `${SHOTS}/rates.png` });

  await rates.click(); // close the panel
  await price.scrollIntoViewIfNeeded(); // the meter shows while the receipt is out of view
  await wait(page, 700);
  await page.screenshot({ path: `${SHOTS}/meter.png` });
  await context.close();

  // 5: the exported PNG itself, from a fresh Soft Life session in naira.
  context = await openContext(browser);
  page = await context.newPage();
  await load(page);
  await transportPrice(page, "150000");
  const exportButton = page.getByRole("button", { name: /Export receipt/ });
  await exportButton.waitFor(); // reads "Printing…" until the PNG is ready
  const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
  await download.saveAs(`${SHOTS}/receipt.png`);
  await context.close();

  // 6: dark mode.
  context = await openContext(browser, { dark: true });
  page = await context.newPage();
  await load(page);
  await page.screenshot({ path: `${SHOTS}/dark.png` });
  await context.close();

  // 7: a tampered link.
  context = await openContext(browser);
  page = await context.newPage();
  await load(page, "/#v1-garbage");
  await page.getByText(/couldn't read that link/).waitFor();
  await page.screenshot({ path: `${SHOTS}/bad-link.png` });
  await context.close();
}

async function record(browser, name, steps) {
  const context = await openContext(browser, { video: true });
  const page = await context.newPage();
  const video = page.video();
  await steps(page);
  await context.close(); // finishes the recording
  await video.saveAs(`${RAW}/${name}.webm`);
  toGif(`${RAW}/${name}.webm`, `${DEMO}/${name}.gif`);
}

function toGif(webm, gif) {
  const filter =
    "fps=12,scale=390:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];" +
    "[s1][p]paletteuse=dither=bayer:bayer_scale=4";
  const run = spawnSync("ffmpeg", ["-y", "-ss", "0.6", "-i", webm, "-vf", filter, "-loop", "0", gif], {
    stdio: "ignore",
  });
  if (run.status !== 0) {
    keepRaw = true;
    console.warn(`ffmpeg failed or is missing. Kept ${webm}; convert it by hand.`);
  }
}

async function clips(browser) {
  await record(browser, "instant", async (page) => {
    await load(page);
    await wait(page);
    await tapRadio(page, /Outside on a Budget/);
    await wait(page);
    await tapRadio(page, /Baller/);
    await wait(page);
    await tapRadio(page, /Soft Life/);
    await wait(page);
    await transportPrice(page, "150000");
    await wait(page);
    await tapRadio(page, "USD", true);
    await wait(page);
    await tapRadio(page, "GBP", true);
    await wait(page, 1500);
  });

  await record(browser, "full-loop", async (page) => {
    await load(page);
    await wait(page);
    await transportPrice(page, "150000");
    await wait(page);
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
    await page.getByText("Link copied. Drop it in the group chat.").waitFor();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    await wait(page);
    // Stand-in for "open it on a second phone": change the numbers, then open the link.
    await tapRadio(page, /Baller/);
    await wait(page);
    await page.goto(link);
    await wait(page, 1500);
    const exportButton = page.getByRole("button", { name: /Export receipt/ });
    await exportButton.waitFor();
    await Promise.all([page.waitForEvent("download"), exportButton.click()]);
    await page.getByText("Receipt saved. Check your downloads.").waitFor();
    await wait(page, 1500);
  });
}

await mkdir(SHOTS, { recursive: true });
await mkdir(RAW, { recursive: true });
const browser = await chromium.launch({ headless: !headed });
try {
  await screenshots(browser);
  await clips(browser);
} finally {
  await browser.close();
  if (!keepRaw) await rm(RAW, { recursive: true, force: true });
}
console.log(`Done. Check ${SHOTS}/ and ${DEMO}/.`);
