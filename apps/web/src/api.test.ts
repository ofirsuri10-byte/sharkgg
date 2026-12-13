import { describe, expect, it } from "vitest";
import { resolveApiUrl, resolveSocketUrl } from "./api";

describe("api urls", () => {
  it("stays same-origin when the backend url is unset", () => {
    expect(resolveApiUrl("/api/session")).toBe("/api/session");
    expect(resolveApiUrl("/api/health", "")).toBe("/api/health");
    expect(resolveSocketUrl()).toBe("");
    expect(resolveSocketUrl(undefined, "")).toBe("");
  });

  it("prefixes API calls and defaults the socket url to the API url", () => {
    expect(resolveApiUrl("/api/session", "https://sharkgg-api.onrender.com/")).toBe(
      "https://sharkgg-api.onrender.com/api/session",
    );
    expect(resolveSocketUrl("https://sharkgg-api.onrender.com")).toBe("https://sharkgg-api.onrender.com");
    expect(resolveSocketUrl("https://api.example", "https://sockets.example/")).toBe("https://sockets.example");
  });
});
