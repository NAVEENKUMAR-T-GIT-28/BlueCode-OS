// Validate raw input before trimming, including UTF-16 length and malformed Unicode.
export function validManualBody(value) {
  return typeof value === 'string' && value.length <= 10000 && !!value.trim() &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cs}]/u.test(value);
}
