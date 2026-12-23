import { describe, expect, it } from "vitest";
import { isAllowed, type Caller } from "./access";

const phone = { host: "mac.example.ts.net", user: "me@example.com" };
const call = (change: Partial<Caller>): Caller => ({ host: "localhost:3100", forwardedHost: null, tailscaleUser: null, ...change });

describe("access", () => {
  it("lets this machine in, with or without phone access", () => {
    expect(isAllowed(call({}), {})).toBe(true);
    expect(isAllowed(call({ host: "127.0.0.1:3000" }), phone)).toBe(true);
  });
  it("lets the owner in through Tailscale", () => {
    expect(isAllowed(call({ host: phone.host, tailscaleUser: "Me@example.com" }), phone)).toBe(true);
    expect(isAllowed(call({ forwardedHost: phone.host, tailscaleUser: phone.user }), phone)).toBe(true);
  });
  it("keeps out everyone else on the network, including devices without a user", () => {
    expect(isAllowed(call({ host: phone.host, tailscaleUser: "guest@example.com" }), phone)).toBe(false);
    expect(isAllowed(call({ host: phone.host }), phone)).toBe(false);
    expect(isAllowed(call({ tailscaleUser: "guest@example.com" }), phone)).toBe(false);
  });
  it("keeps out other hostnames, and Tailscale before it is set up", () => {
    expect(isAllowed(call({ host: "evil.example" }), phone)).toBe(false);
    expect(isAllowed(call({ host: "evil.example", tailscaleUser: phone.user }), phone)).toBe(false);
    expect(isAllowed(call({ host: phone.host, tailscaleUser: phone.user }), {})).toBe(false);
    expect(isAllowed(call({ host: null }), phone)).toBe(false);
  });
});
