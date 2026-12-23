import { formatPhoneNumberIntl } from "react-phone-number-input";

const INTERNATIONAL_PHONE_MIN_DIGITS = 8;
const INTERNATIONAL_PHONE_MAX_DIGITS = 15;

const digitsOnly = (value: string): string => value.replace(/\D/g, "");

export const formatClientPhoneInput = (
  value: string,
  allowInternational = false
): string => {
  const trimmedStart = value.trimStart();
  const digits = digitsOnly(value);
  const isInternational =
    trimmedStart.startsWith("+") && !digits.startsWith("7");

  if (allowInternational && (isInternational || trimmedStart === "+")) {
    const international = `+${digits.slice(0, INTERNATIONAL_PHONE_MAX_DIGITS)}`;
    return formatPhoneNumberIntl(international) || international;
  }

  const limited = digits.slice(0, 11);
  if (!limited) return "";

  let formatted = "8";
  if (limited.length > 1) formatted += ` (${limited.slice(1, 4)}`;
  if (limited.length > 4) formatted += `) ${limited.slice(4, 7)}`;
  if (limited.length > 7) formatted += `-${limited.slice(7, 9)}`;
  if (limited.length > 9) formatted += `-${limited.slice(9, 11)}`;

  return formatted;
};

export const isValidClientPhone = (value: string): boolean => {
  const trimmed = value.trim();
  const digits = digitsOnly(trimmed);

  if (trimmed.startsWith("+") && !digits.startsWith("7")) {
    return (
      digits.length >= INTERNATIONAL_PHONE_MIN_DIGITS &&
      digits.length <= INTERNATIONAL_PHONE_MAX_DIGITS &&
      digits[0] !== "0"
    );
  }

  return /^(\+7|8)\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/.test(
    trimmed
  );
};
