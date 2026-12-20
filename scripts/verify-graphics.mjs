import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const OUT = process.env.ARTIFACT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(OUT, { recursive: true });

async function inspect(browser, name, viewport) {
  const errors = [];
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 45000 });
  await page.getByTestId("ocean-hero").waitFor({ timeout: 30000 });
  await page.getByTestId("hourly-strip").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const canvasOk = await page.evaluate(() => {
    const canvas = document.querySelector(".ocean-hero-canvas");
    return canvas instanceof HTMLCanvasElement && canvas.width > 0 && canvas.height > 0;
  });
  await page.screenshot({ path: path.join(OUT, `${name}_hero_bridge.png`), fullPage: false });
  await page.locator(".compass-wrap").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, `${name}_instruments.png`), fullPage: false });
  await page.getByText("Vind og kast").scrollIntoViewIfNeeded();
  const chart = page.locator(".chart-svg").first();
  const box = await chart.boundingBox();
  if (box) await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.4);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, `${name}_meteogram.png`), fullPage: false });
  await page.getByText("Tidevann · flo og fjære").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, `${name}_tide.png`), fullPage: false });

  await page.getByRole("button", { name: name === "mobile" ? "Kart" : "Sjøkart" }).click();
  await page.locator("[data-testid='sea-map']").waitFor();
  await page.waitForTimeout(2200);
  const tiles = await page.locator("img.leaflet-tile").count();
  await page.screenshot({ path: path.join(OUT, `${name}_sjokart_wind.png`), fullPage: false });

  await page.getByRole("button", { name: name === "mobile" ? "Bro" : "Bro" }).click();
  await page.getByRole("button", { name: "Dagslys" }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${name}_dagslys.png`), fullPage: false });

  await page.close();
  return { name, errors, overflow, canvasOk, tiles };
}

const browser = await chromium.launch({ headless: true });
try {
  const mobile = await inspect(browser, "mobile", { width: 390, height: 844 });
  const desktop = await inspect(browser, "desktop", { width: 1440, height: 900 });
  const report = { mobile, desktop };
  fs.writeFileSync(path.join(OUT, "graphics_verify_report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  const problems = [];
  for (const result of [mobile, desktop]) {
    if (result.errors.length) problems.push(`${result.name} errors: ${result.errors.join(" | ")}`);
    if (result.overflow > 2) problems.push(`${result.name} overflow ${result.overflow}`);
    if (!result.canvasOk) problems.push(`${result.name} hero canvas missing`);
    if (result.tiles < 4) problems.push(`${result.name} map tiles ${result.tiles}`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
} finally {
  await browser.close();
}
