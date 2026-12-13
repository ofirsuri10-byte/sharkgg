import { cp, rm } from "node:fs/promises";

await rm("public", { recursive: true, force: true });
await cp("apps/web/dist", "public", { recursive: true });
console.log("copied apps/web/dist to public");
