import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const OUT = process.env.ARTIFACT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(OUT, { recursive: true });

function attachLogging(page, bucket) {
  page.on("console", (msg) => {
    if (msg.type() === "error") bucket.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => bucket.push(`pageerror: ${err.message}`));
}

async function waitForBridge(page) {
  await page.getByRole("heading", { name: "Havvarsel" }).waitFor({ timeout: 20000 });
  await page.getByTestId("ocean-hero").waitFor({ timeout: 30000 });
  await page.getByTestId("hourly-strip").waitFor({ timeout: 15000 });
  await page.locator(".compass-wrap svg").waitFor({ timeout: 15000 });
  await page.getByText("Vind og kast").waitFor({ timeout: 15000 });
}

async function overflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
}

async function runViewport(browser, name, viewport) {
  const errors = [];
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  attachLogging(page, errors);
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 45000 });
  await waitForBridge(page);
  const verdict = await page.locator(".hero-badge").innerText();
  const wind = await page.locator(".hero-numbers strong").first().innerText();
  const ov = await overflow(page);
  await page.screenshot({ path: path.join(OUT, `${name}_bridge.png`), fullPage: true });

  await page.getByRole("button", { name: name === "mobile" ? "Kart" : "Sjøkart" }).click();
  await page.locator("[data-testid='sea-map']").waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  const tiles = await page.locator(".leaflet-tile-loaded, img.leaflet-tile").count();
  const before = await page.locator(".meta").first().innerText();
  const map = page.locator("[data-testid='sea-map']");
  const box = await map.boundingBox();
  if (!box) throw new Error("Sea map has no bounding box");
  await page.screenshot({ path: path.join(OUT, `${name}_sjokart.png`), fullPage: false });
  await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.48);
  await page.waitForFunction(
    (prev) => document.querySelector(".meta")?.textContent !== prev,
    before,
    { timeout: 20000 },
  );
  await page.waitForTimeout(2000);
  const after = await page.locator(".place-name").innerText();
  const coords = await page.locator(".meta").first().innerText();
  await page.screenshot({ path: path.join(OUT, `${name}_after_map_click.png`), fullPage: false });

  await page.close();
  return { name, verdict, wind, overflow: ov, tiles, before, after, coords, errors };
}

const browser = await chromium.launch({ headless: true });
try {
  const mobile = await runViewport(browser, "mobile", { width: 390, height: 844 });
  const desktop = await runViewport(browser, "desktop", { width: 1440, height: 900 });
  const report = { mobile, desktop };
  fs.writeFileSync(path.join(OUT, "ui_verify_report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  const problems = [];
  for (const result of [mobile, desktop]) {
    const unexpected = result.errors.filter((line) => !/422/.test(line));
    if (unexpected.length) problems.push(`${result.name} errors: ${unexpected.join(" | ")}`);
    if (result.overflow.overflow > 2) problems.push(`${result.name} horizontal overflow ${result.overflow.overflow}px`);
    if (result.tiles < 4) problems.push(`${result.name} too few map tiles: ${result.tiles}`);
    if (result.before === result.coords) {
      problems.push(`${result.name} map click did not change location`);
    }
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
} finally {
  await browser.close();
}
