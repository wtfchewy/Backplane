/**
 * A mouse's Back and Forward buttons, as Settings has them: the browser's own history, the thread
 * above or below in the sidebar, or nothing.
 */
import { useEffect } from "react";

import { stepThread } from "../threadStep";
import { mouseNavOf, mouseSettings, watchMouse } from "@t3tools/backplane/mouse";
import { useLiveHub } from "./useHardwareViews";

const BACK = 3;
const FORWARD = 4;

export function MouseNavHost() {
  const hub = useLiveHub();
  useEffect(() => {
    if (!hub) return;
    const onButton = (event: MouseEvent) => {
      if (event.button !== BACK && event.button !== FORWARD) return;
      const nav = mouseNavOf(mouseSettings(hub));
      if (nav === "history") return;
      event.preventDefault();
      if (nav === "threads" && event.type === "mouseup") {
        stepThread(event.button === BACK ? "previous" : "next");
      }
    };
    const stop = watchMouse(hub, () => undefined);
    window.addEventListener("mousedown", onButton, true);
    window.addEventListener("mouseup", onButton, true);
    return () => {
      stop();
      window.removeEventListener("mousedown", onButton, true);
      window.removeEventListener("mouseup", onButton, true);
    };
  }, [hub]);
  return null;
}
