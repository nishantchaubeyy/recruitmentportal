// Keystroke filters for form fields. Each takes the raw value and returns what may stay in the field.

/** People, places, organisations: letters (any script), spaces and . , ' & ( ) / - only. */
export const textOnly = (value) => String(value ?? '').replace(/[^\p{L}\p{M}\s.,'’&()/-]/gu, '').replace(/\s{2,}/g, ' ');

/** Digits only, optionally capped. */
export const digitsOnly = (value, max) => {
  const digits = String(value ?? '').replace(/\D/g, '');
  return max ? digits.slice(0, max) : digits;
};

/** Marks / CGPA: digits and a single decimal point. */
export const decimalOnly = (value) => {
  const cleaned = String(value ?? '').replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  return rest.length ? `${whole}.${rest.join('')}` : whole;
};

export const hasDigits = (value) => /\d/.test(String(value ?? ''));
