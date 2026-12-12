import assert from "node:assert/strict";
import test from "node:test";
import { maintenanceNoticeVisible, maintenanceWindow } from "./maintenance-notice";

test("maintenance notice is off when unset or malformed", () => {
  for (const value of [undefined, "", "tomorrow", "2026-12-13T00:00:00+07:00", "2026-02-30T00:00:00Z"]) {
    assert.equal(maintenanceWindow(value), null);
    assert.equal(maintenanceNoticeVisible(maintenanceWindow(value), 0), false);
  }
});

test("notice uses an explicit UTC start and expires after two hours", () => {
  const schedule = maintenanceWindow("2026-12-13T00:00:00Z");
  assert.ok(schedule);
  assert.equal(schedule.start.toISOString(), "2026-12-13T00:00:00.000Z");
  assert.equal(schedule.end.toISOString(), "2026-12-13T02:00:00.000Z");
  assert.equal(maintenanceNoticeVisible(schedule, schedule.start.getTime() - 1), true);
  assert.equal(maintenanceNoticeVisible(schedule, schedule.end.getTime() - 1), true);
  assert.equal(maintenanceNoticeVisible(schedule, schedule.end.getTime()), false);
});
