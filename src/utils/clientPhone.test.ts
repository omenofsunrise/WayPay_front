import { describe, expect, it } from "vitest";
import { formatClientPhoneInput, isValidClientPhone } from "./clientPhone";

describe("client phone", () => {
  it("keeps the existing Russian mask", () => {
    expect(formatClientPhoneInput("89281234567")).toBe("8 (928) 123-45-67");
    expect(isValidClientPhone("8 (928) 123-45-67")).toBe(true);
  });

  it("accepts and normalizes an international phone input", () => {
    expect(formatClientPhoneInput("+43 681 20234522", true)).toBe(
      "+43 681 20234522"
    );
    expect(isValidClientPhone("+4368120234522")).toBe(true);
  });

  it("formats numbers according to their country code", () => {
    expect(formatClientPhoneInput("+971501234567", true)).toBe(
      "+971 50 123 4567"
    );
    expect(formatClientPhoneInput("+4915123456789", true)).toBe(
      "+49 1512 3456789"
    );
  });

  it("rejects incomplete international numbers", () => {
    expect(isValidClientPhone("+43681")).toBe(false);
  });
});
