/**
 * Converts a Prisma BigInt COP amount into a JavaScript safe number for JSON responses.
 */
export function toCopNumber(value: bigint): number {
  const num = Number(value);
  if (!Number.isSafeInteger(num)) {
    throw new RangeError(`COP amount exceeds safe integer range: ${value}`);
  }
  return num;
}

/**
 * Converts a non-negative integer COP number into BigInt for Prisma persistence.
 */
export function toCopBigInt(value: number): bigint {
  return BigInt(Math.trunc(value));
}
