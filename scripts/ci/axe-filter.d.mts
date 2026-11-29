export function splitViolations<T extends { impact?: string | null }>(violations: T[]): { blocking: T[]; warnings: T[] };
