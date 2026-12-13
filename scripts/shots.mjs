import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const pass = process.argv[2] ?? "v2";
const out = "/opt/cursor/artifacts";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = [
  ["sharkgg-lobby-v2", "http://127.0.0.1:3001/"],
  ["sharkgg-preflop-v2", "http://127.0.0.1:3001/?shot=preflop"],
  ["sharkgg-turn-v2", "http://127.0.0.1:3001/?shot=turn"],
  ["sharkgg-plo5-v2", "http://127.0.0.1:3001/?shot=plo5"],
  ["sharkgg-showdown-v2", "http://127.0.0.1:3001/?shot=showdown"],
];
for (const [name, url] of shots) {
  await page.goto(url, { waitUntil: "networkidle" });
  if (name.includes("lobby")) await page.waitForSelector(".jackpot");
  else await page.waitForSelector(".table-screen");
  await page.waitForTimeout(400);
  const metrics = await page.evaluate(() => {
    const dock = document.querySelector(".action-dock");
    const box = dock?.getBoundingClientRect();
    const hits = (selector) => [...document.querySelectorAll(selector)].map((node) => node.getBoundingClientRect());
    const cards = hits(".card-row .pcard");
    const blockers = hits(".nameplate, .empty-seat, .avatar-wrap, .hand-banner");
    const overlaps = [];
    for (const card of cards) {
      for (const block of blockers) {
        const hit = !(card.right < block.left + 1 || card.left > block.right - 1 || card.bottom < block.top + 1 || card.top > block.bottom - 1);
        if (hit) overlaps.push({ card: [Math.round(card.left), Math.round(card.top)], block: block.width > 70 ? "wide" : "seat" });
      }
    }
    const badges = hits(".vpip, .flag");
    const plates = hits(".nameplate");
    let clipped = 0;
    for (const badge of badges) {
      for (const plate of plates) {
        const cover = badge.top < plate.bottom - 2 && badge.bottom > plate.top + 2 && badge.left < plate.right && badge.right > plate.left;
        if (cover && badge.top >= plate.top) clipped += 1;
      }
    }
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      dock: box ? { height: Math.round(box.height), width: Math.round(box.width) } : null,
      pre: document.querySelector(".preactions")?.getBoundingClientRect().width ?? null,
      tens: document.body.innerText.includes("10"),
      overlaps: overlaps.length,
      clipped,
      state: document.querySelector(".table-screen")?.getAttribute("data-state") ?? "lobby",
    };
  });
  console.log(name, JSON.stringify(metrics));
  await page.screenshot({ path: `${out}/${name}.png` });
}
await browser.close();
