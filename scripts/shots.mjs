import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const pass = process.argv[2] ?? "1";
const out = `/opt/cursor/artifacts/sharkgg-pass${pass}`;
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = [
  ["lobby", "http://127.0.0.1:3001/"],
  ["preflop", "http://127.0.0.1:3001/?shot=preflop"],
  ["turn", "http://127.0.0.1:3001/?shot=turn"],
  ["plo5", "http://127.0.0.1:3001/?shot=plo5"],
  ["showdown", "http://127.0.0.1:3001/?shot=showdown"],
];
for (const [name, url] of shots) {
  await page.goto(url, { waitUntil: "networkidle" });
  if (name === "lobby") await page.waitForSelector(".jackpot");
  else await page.waitForSelector(".table-screen");
  await page.waitForTimeout(400);
  const metrics = await page.evaluate(() => {
    const dock = document.querySelector(".action-dock");
    const box = dock?.getBoundingClientRect();
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      dock: box ? { height: box.height, width: box.width, bottom: box.bottom } : null,
      felt: document.querySelector(".felt")?.className ?? null,
      state: document.querySelector(".table-screen")?.getAttribute("data-state") ?? "lobby",
    };
  });
  console.log(name, JSON.stringify(metrics));
  await page.screenshot({ path: `${out}/${name}.png` });
}
await browser.close();
