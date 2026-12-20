import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4173/Havvarsel/";
const OUT = process.env.ARTIFACT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(OUT, { recursive: true });

const LIVE_HOSTS = [
  "api.met.no",
  "vannstand.kartverket.no",
  "ws.geonorge.no",
  "nominatim.openstreetmap.org",
  "cache.kartverket.no",
];

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const consoleErrors = [];
  const pageErrors = [];
  const failed = [];
  const responses = [];
  const preflights = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("requestfailed", (req) => {
    failed.push(`${req.failure()?.errorText || "failed"} ${req.method()} ${req.url()}`);
  });
  page.on("request", (req) => {
    if (req.method() === "OPTIONS" && LIVE_HOSTS.includes(hostOf(req.url()))) {
      preflights.push(req.url());
    }
  });
  page.on("response", (res) => {
    const url = res.url();
    const host = hostOf(url);
    if (LIVE_HOSTS.includes(host) || url.includes("/Havvarsel/")) {
      responses.push({ url, status: res.status(), host });
    }
  });

  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.getByRole("heading", { name: "Havvarsel" }).waitFor({ timeout: 20000 });
  await page.getByTestId("ocean-hero").waitFor({ timeout: 45000 });
  await page.getByTestId("hourly-strip").waitFor({ timeout: 15000 });
  await page.locator(".stat").first().waitFor({ timeout: 15000 });

  const bridge = await page.evaluate(() => {
    const stats = [...document.querySelectorAll(".stat")].map((el) => ({
      label: el.querySelector(".label")?.textContent ?? "",
      value: el.querySelector(".value")?.textContent ?? "",
      sub: el.querySelector(".sub")?.textContent ?? "",
    }));
    return {
      place: document.querySelector(".place-name")?.textContent ?? "",
      updated: document.querySelector(".tiny")?.textContent ?? "",
      verdict: document.querySelector(".hero-badge")?.textContent ?? "",
      stats,
      alerts: [...document.querySelectorAll(".alert, .alert-banner, .warn-banner")].map((el) => el.textContent),
      bodyText: document.body.innerText.slice(0, 2500),
    };
  });

  await page.screenshot({ path: path.join(OUT, "pages_mobile_bridge.png"), fullPage: true });

  await page.getByLabel("Søk etter sted").fill("Tromsø");
  await page.locator(".search-hits button").first().waitFor({ timeout: 20000 });
  const searchHits = await page.locator(".search-hits button").allInnerTexts();
  await page.screenshot({ path: path.join(OUT, "pages_mobile_search.png"), fullPage: false });

  await page.getByRole("button", { name: "Kart" }).click();
  await page.locator(".leaflet-tile").first().waitFor({ timeout: 25000 });
  await page.waitForTimeout(1500);
  const tiles = await page.locator(".leaflet-tile-loaded, img.leaflet-tile").count();
  await page.screenshot({ path: path.join(OUT, "pages_mobile_map.png"), fullPage: true });

  const corsProbe = await page.evaluate(async () => {
    const urls = {
      forecast: "https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=68.2342&lon=14.5683",
      ocean: "https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=68.15&lon=14.20",
      alerts: "https://api.met.no/weatherapi/metalerts/2.0/current.json?lat=68.2342&lon=14.5683&lang=no",
      tide: "https://vannstand.kartverket.no/tideapi.php?lat=68.2342&lon=14.5683&refcode=cd&lang=nb&tide_request=locationdata&datatype=tab&fromtime=2026-12-20T12:00&totime=2026-12-22T12:00",
      search: "https://ws.geonorge.no/stedsnavn/v1/navn?sok=Svolv%C3%A6r&utkoordsys=4258&treffPerSide=3",
      tile: "https://cache.kartverket.no/v1/wmts/1.0.0/sjokartraster/default/webmercator/8/74/133.png",
    };
    const out = {};
    for (const [key, url] of Object.entries(urls)) {
      try {
        const res = await fetch(url);
        const text = await res.text();
        out[key] = { ok: res.ok, status: res.status, bytes: text.length, sample: text.slice(0, 80) };
      } catch (err) {
        out[key] = { ok: false, error: String(err) };
      }
    }
    return out;
  });

  const sw = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { supported: false };
    const reg = await navigator.serviceWorker.getRegistration();
    return {
      supported: true,
      scope: reg?.scope ?? null,
      script: reg?.active?.scriptURL ?? reg?.installing?.scriptURL ?? reg?.waiting?.scriptURL ?? null,
    };
  });

  await browser.close();

  const live = responses.filter((item) => LIVE_HOSTS.includes(item.host));
  const needed = {
    forecast: live.some((item) => item.url.includes("locationforecast") && item.status === 200),
    ocean: live.some((item) => item.url.includes("oceanforecast") && item.status === 200),
    alerts: live.some((item) => item.url.includes("metalerts") && item.status === 200),
    tide: live.some((item) => item.url.includes("tideapi.php") && item.status === 200),
    search: live.some((item) => item.url.includes("stedsnavn") && item.status === 200),
    tiles: live.some((item) => item.url.includes("sjokartraster") && item.status === 200),
  };

  const corsErrors = [...consoleErrors, ...pageErrors, ...failed].filter((line) =>
    /cors|access-control|failed to fetch|net::err/i.test(line),
  );

  const report = {
    base: BASE,
    bridge,
    searchHits,
    tiles,
    corsProbe,
    sw,
    needed,
    liveCount: live.length,
    liveStatuses: live.map((item) => `${item.status} ${item.url}`),
    consoleErrors,
    pageErrors,
    failed,
    preflights,
    corsErrors,
  };
  fs.writeFileSync(path.join(OUT, "pages_verify.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const missing = Object.entries(needed).filter(([, ok]) => !ok).map(([key]) => key);
  const probeFail = Object.entries(corsProbe).filter(([, value]) => !value.ok).map(([key]) => key);
  if (
    consoleErrors.length ||
    pageErrors.length ||
    failed.length ||
    preflights.length ||
    missing.length ||
    probeFail.length ||
    tiles < 1
  ) {
    console.error("VERIFY_FAILED", { missing, probeFail, tiles, consoleErrors, pageErrors, failed, preflights });
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
