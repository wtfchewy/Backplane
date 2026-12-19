import { describe, expect, it } from "vite-plus/test";

import { BEAT_MS, LookReporter } from "./presence";

describe("LookReporter", () => {
  it("says what is on screen once, then again at each beat without faking a touch", () => {
    const reporter = new LookReporter();
    expect(reporter.looks("t1", true, 1_000)).toMatchObject({
      thread: "t1",
      focused: true,
      interacted_at_ms: 1_000,
    });
    expect(reporter.looks("t1", true, 2_000)).toBeNull();
    expect(reporter.looks("t1", true, 1_000 + BEAT_MS)?.interacted_at_ms).toBe(1_000);
  });

  it("says a change of thread or focus at once, and is silent while away", () => {
    const reporter = new LookReporter();
    reporter.looks("t1", true, 0);
    expect(reporter.looks("t2", true, 10)?.thread).toBe("t2");
    expect(reporter.looks("t2", false, 20)).toMatchObject({ focused: false, interacted_at_ms: 10 });
    expect(reporter.looks("t2", false, 20 + BEAT_MS * 5)).toBeNull();
  });

  it("reports touches at most every 15 seconds", () => {
    const reporter = new LookReporter();
    reporter.looks("t1", true, 0);
    expect(reporter.touched("t1", true, 5_000)).toBeNull();
    expect(reporter.touched("t1", true, 15_000)?.interacted_at_ms).toBe(15_000);
    expect(reporter.touched("t1", false, 60_000)).toBeNull();
  });
});
