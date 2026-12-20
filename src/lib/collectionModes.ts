export const DEFAULT_COLLECTION_TYPE_OPTIONS = [
  "EMI COLLECTION",
  "FULL AND FINAL PAYMENT",
  "PART SETTLEMENT",
  "FORE-CLOSURE",
  "PENAL COLLECTION",
] as const;

export function mergeCollectionTypeOptions(
  dynamicOptions?: readonly string[]
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const opt of DEFAULT_COLLECTION_TYPE_OPTIONS) {
    seen.add(opt.toLowerCase());
    merged.push(opt);
  }

  for (const opt of dynamicOptions ?? []) {
    const key = opt.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      merged.push(opt);
    }
  }

  return merged;
}

export const COLLECTION_MODE_OPTIONS = [
  "FIELD - CASH COLLECTION",
  "TELE CALLING - CASH COLLECTION",
  "DIRECT COLLECTION",
  "OTHER MODE",
  "FIELD - ONLINE PAYMENT",
  "TELE CALLING - ONLINE PAYMENT",
  "ECS CLEARANCE",
] as const;

export type CollectionModeOption = (typeof COLLECTION_MODE_OPTIONS)[number];
