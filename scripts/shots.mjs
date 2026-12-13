import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const pass = process.argv[2] ?? "v2";
const out = "/opt/cursor/artifacts";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = [
  ["sharkgg-lobby-v4", "http://127.0.0.1:3001/?role=owner", "lobby"],
  ["sharkgg-counter-v4", "http://127.0.0.1:3001/?role=owner&sheet=counter", "counter"],
  ["sharkgg-table-turn-v4", "http://127.0.0.1:3001/?shot=turn", "table"],
  ["sharkgg-table-plo5-v4", "http://127.0.0.1:3001/?shot=plo5", "table"],
  ["sharkgg-table-showdown-v4", "http://127.0.0.1:3001/?shot=showdown", "table"],
];
for (const [name, url, kind] of shots) {
  await page.goto(url, { waitUntil: "networkidle" });
  if (kind === "counter") await page.waitForSelector(".counter");
  else if (kind === "lobby") await page.waitForSelector(".lobby[data-role='owner'] .jackpot");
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
    const bets = hits(".bet-pill");
    const plates = hits(".nameplate");
    let betHits = 0;
    for (const bet of bets) {
      for (const plate of plates) {
        const hit = !(bet.right < plate.left + 2 || bet.left > plate.right - 2 || bet.bottom < plate.top + 2 || bet.top > plate.bottom - 2);
        if (hit) betHits += 1;
      }
    }
    const equities = hits(".equity");
    const avatars = hits(".avatar-wrap");
    let equityHits = 0;
    for (const equity of equities) {
      for (const avatar of avatars) {
        const hit = !(equity.right < avatar.left + 1 || equity.left > avatar.right - 1 || equity.bottom < avatar.top + 1 || equity.top > avatar.bottom - 1);
        if (hit) equityHits += 1;
      }
    }
    const badges = hits(".vpip, .flag");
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
      betHits,
      equityHits,
      credit: document.querySelectorAll(".balance.credit").length,
      clipped,
      state: document.querySelector(".table-screen")?.getAttribute("data-state") ?? "lobby",
    };
  });
  console.log(name, JSON.stringify(metrics));
  await page.screenshot({ path: `${out}/${name}.png` });
}
await browser.close();
