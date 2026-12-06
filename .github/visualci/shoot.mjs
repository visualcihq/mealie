// Screenshots Mealie's main pages at desktop and phone widths, in light and dark,
// against the data seed.mjs creates. Writes PNGs to visualci-out/.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(process.env.PLAYWRIGHT_DIR ? join(process.env.PLAYWRIGHT_DIR, "x.js") : import.meta.url);
const { chromium } = require("playwright-core");

const BASE = process.env.MEALIE_URL || "http://localhost:9000";
const OUT = process.env.OUT || "visualci-out";
const { list } = JSON.parse(process.env.SEED);

const recipes = ["overnight-oats", "tomato-basil-soup", "sheet-pan-chicken-fajitas", "classic-banana-bread", "lemon-garlic-pasta", "blueberry-pancakes"];
const pages = [
  ["recipes", "/g/home"],
  ...recipes.map((slug) => [`recipe/${slug}`, `/g/home/r/${slug}`]),
  ["categories", "/g/home/recipes/categories"],
  ["tags", "/g/home/recipes/tags"],
  ["tools", "/g/home/recipes/tools"],
  ["cookbook", "/g/home/cookbooks/weeknight-dinners"],
  ["shopping-lists", "/shopping-lists"],
  ["shopping-list", `/shopping-lists/${list}`],
  ["meal-plan", "/household/mealplan/planner/view"],
  ["labels", "/group/data/labels"],
];
// The user profile page is left out: in CI its illustrations sometimes never appear in
// the dark desktop screenshot, even after every image reports loaded.
const prints = ["tomato-basil-soup", "classic-banana-bread"];
const viewports = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

// Flags for deterministic rendering (as used by screenshot-testing tools).
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--disable-partial-raster", "--run-all-compositor-stages-before-draw", "--disable-checker-imaging", "--disable-threaded-animation", "--disable-threaded-scrolling", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text"],
});

let shots = 0, failed = 0, unstable = 0;

async function capture(page, name, fullPage = true) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => !document.querySelector(".v-progress-circular, .v-progress-linear--active, .v-skeleton-loader"), null, { timeout: 15000 }).catch(() => {});
  // Vuetify's v-img adds its <img> only once it scrolls into view, so scroll through
  // the page until every v-img has a loaded image.
  // Images that can't come into view (a closed drawer, hidden in print) are skipped.
  const allLoaded = () => [...document.querySelectorAll(".v-img")].every((v) => {
    const box = v.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || box.right <= 0 || box.left >= window.innerWidth) return true;
    const img = v.querySelector("img.v-img__img");
    return img && img.complete;
  });
  for (let pass = 0; pass < 3 && !(await page.evaluate(allLoaded)); pass++) {
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    });
    await page.waitForFunction(allLoaded, null, { timeout: 5000 }).catch(() => {});
  }
  if (!(await page.evaluate(allLoaded))) console.log(`${name}: some images did not load`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  // Like Playwright's toHaveScreenshot: capture until two shots in a row match.
  const shot = () => page.screenshot({ fullPage, animations: "disabled", caret: "hide" });
  let previous = await shot();
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.waitForTimeout(200);
    const current = await shot();
    if (current.equals(previous)) break;
    previous = current;
    unstable++;
  }
  const file = join(OUT, `${name}.png`);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, previous);
  shots++;
}

async function openContext(scheme, viewport, locale) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: "reduce", locale, timezoneId: "UTC" });
  await context.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}";
      document.head.append(style);
    });
    let seed = 42;
    Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  });
  await context.route("**/*", (route) => (route.request().url().startsWith(BASE) || route.request().url().startsWith("data:") ? route.continue() : route.abort()));
  await context.clock.setFixedTime(new Date("2026-01-15T10:00:00Z"));
  return context;
}

async function signIn(page) {
  // Logging in through the API sets the session cookie for the page as well.
  const login = await page.request.post(BASE + "/api/auth/token", { form: { username: "changeme@example.com", password: "MyPassword" } });
  if (!login.ok()) throw new Error(`login failed: ${login.status()}`);
}

async function shootPages(page, prefix, list) {
  for (const [name, path] of list) {
    try {
      await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 60000 });
      await capture(page, `${prefix}/${name}`);
    } catch (error) { failed++; console.log(`failed ${prefix}/${name}: ${error.message.split("\n")[0]}`); }
  }
}

for (const scheme of ["light", "dark"]) {
  for (const [size, viewport] of Object.entries(viewports)) {
    const context = await openContext(scheme, viewport, "en-US");
    const page = await context.newPage();

    try {
      await page.goto(BASE + "/login", { waitUntil: "networkidle" });
      await capture(page, `${scheme}/${size}/login`);
    } catch (error) { failed++; console.log(`failed login: ${error.message.split("\n")[0]}`); }

    await signIn(page);
    await shootPages(page, `${scheme}/${size}`, pages);
    if (size === "desktop") {
      for (const slug of prints) {
        try {
          await page.goto(BASE + `/g/home/r/${slug}`, { waitUntil: "networkidle" });
          await page.emulateMedia({ media: "print" });
          await capture(page, `${scheme}/print/${slug}`);
        } catch (error) { failed++; console.log(`failed print ${slug}: ${error.message.split("\n")[0]}`); }
        await page.emulateMedia({ media: "screen" });
      }
    }
    await context.close();
  }
}

// Longer translations break layouts first: Dutch on a small 360 px phone.
{
  const context = await openContext("light", { width: 360, height: 740 }, "nl-NL");
  const page = await context.newPage();
  await signIn(page);
  await shootPages(page, "nl/phone-360", pages.filter(([name]) => name === "recipes" || name.startsWith("recipe/") || name === "shopping-list"));
  await context.close();
}
await browser.close();
console.log(`${shots} screenshots, ${failed} failed, ${unstable} extra captures until two matched`);
if (failed) process.exitCode = 1;
