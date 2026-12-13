import { afterEach, describe, expect, it } from "vitest";
import { clientAddress, originAllowed } from "../src/cors.ts";
import { postgresSsl } from "../../../scripts/pg-ssl.mjs";

const previousNodeEnv = process.env.NODE_ENV;

describe("split deploy", () => {
  afterEach(() => {
    delete process.env.RENDER;
    delete process.env.TRUST_PROXY;
    delete process.env.DATABASE_SSL;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });

  it("allows exact origins and a host wildcard, and blocks everything when unset", () => {
    const list = "https://sharkgg.vercel.app, https://*.vercel.app";
    expect(originAllowed("https://sharkgg.vercel.app", list)).toBe(true);
    expect(originAllowed("https://sharkgg-git-main.vercel.app", list)).toBe(true);
    expect(originAllowed("https://evil.example", list)).toBe(false);
    expect(originAllowed("https://sharkgg.vercel.app.evil.com", list)).toBe(false);
    expect(originAllowed("https://sharkgg.vercel.app", "")).toBe(false);
    expect(originAllowed(undefined, list)).toBe(true);
  });

  it("trusts only the forwarding hop Render appended", () => {
    const req = {
      socket: { remoteAddress: "10.0.0.5" },
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.50" },
    };
    expect(clientAddress(req)).toBe("10.0.0.5");
    process.env.RENDER = "true";
    expect(clientAddress(req)).toBe("203.0.113.50");
  });

  it("turns on relaxed SSL for remote production Postgres and leaves local hosts alone", () => {
    expect(postgresSsl("postgres://localhost/shark")).toBeUndefined();
    process.env.NODE_ENV = "production";
    expect(postgresSsl("postgres://dpg-abc-a/shark")).toBeUndefined();
    expect(postgresSsl("postgres://dpg-abc-a.oregon-postgres.render.com/shark")).toEqual({
      rejectUnauthorized: false,
    });
    process.env.DATABASE_SSL = "false";
    expect(postgresSsl("postgres://dpg-abc-a.oregon-postgres.render.com/shark")).toBeUndefined();
    process.env.DATABASE_SSL = "true";
    expect(postgresSsl("postgres://localhost/shark")).toEqual({ rejectUnauthorized: false });
  });
});
