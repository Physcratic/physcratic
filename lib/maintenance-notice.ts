const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export function maintenanceWindow(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return null;
  const start = new Date(value);
  if (!Number.isFinite(start.getTime()) || start.toISOString() !== value.replace("Z", ".000Z")) return null;
  return { start, end: new Date(start.getTime() + TWO_HOURS_MS) };
}

export function maintenanceNoticeVisible(window: ReturnType<typeof maintenanceWindow>, now: number) {
  return window !== null && now < window.end.getTime();
}
