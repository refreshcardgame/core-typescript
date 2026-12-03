export const CORE_NAMESPACE = "core" as const;
export const CORE_YEAR = 2026 as const;
export const CORE_MONTH = 1 as const;
export const CORE_DAY = 1 as const;
export const CORE_DATE = new Temporal.PlainDate(CORE_YEAR, CORE_MONTH, CORE_DAY).toZonedDateTime(
  "UTC",
);
export const CORE_EPOCH = CORE_DATE.epochMilliseconds;

export const CORE_TYPE_GENERIC = "TType" as const;
