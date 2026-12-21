import { describe, expect, it } from "vitest";
import { isWhatsAppChannelConnected } from "./whatsappChannelStatus";

describe("isWhatsAppChannelConnected", () => {
  it.each([
    "Connected",
    "connected",
    "CONNECTED",
    " CONNECTION_STATUS_CONNECTED ",
    "ConnectionStatusConnected",
  ])("recognizes connected status %s", (status) => {
    expect(isWhatsAppChannelConnected(status)).toBe(true);
  });

  it.each([
    undefined,
    null,
    "",
    "Disconnected",
    "AwaitingScan",
    "Expired",
    "Unknown",
  ])("does not treat %s as connected", (status) => {
    expect(isWhatsAppChannelConnected(status)).toBe(false);
  });
});
