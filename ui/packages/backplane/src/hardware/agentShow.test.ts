import { beforeEach, expect, it, vi } from "vite-plus/test";

import type { HubConnection } from "../hub.ts";
import { showOf } from "./agentShow.ts";
import { askShow, onShowAsked, reportDrawing, reportFailure } from "./shownDrawing.ts";

const call = vi.fn(() => Promise.resolve({}));
const hub = { call } as unknown as HubConnection;
const show = { thread: "t1", view: "board", kind: "", path: "/amp/amp.kicad_pcb", token: "show-4" };

beforeEach(() => call.mockClear());

it("reads a show from the hub's push", () => {
  expect(showOf({ k: "show", ...show } as never)).toEqual(show);
  expect(showOf({ k: "turn", thread: "t1" } as never)).toBeNull();
});

it("answers an agent once, with the view it asked for", () => {
  const again = vi.fn();
  const stop = onShowAsked(again);
  askShow(hub, show);
  expect(again).toHaveBeenCalledWith(hub, "t1");
  stop();
  reportDrawing(hub, "t1", { open: "schematic", key: "1|/amp|" });
  expect(call).toHaveBeenLastCalledWith("viewer.state", {
    thread: "t1",
    state: { open: "schematic", key: "1|/amp|" },
  });
  const drawn = { open: "board", key: "0|/amp|" } as const;
  const answer = { kind: "", path: "/amp/amp.kicad_pcb", token: "show-4" };
  reportDrawing(hub, "t1", drawn);
  expect(call).toHaveBeenLastCalledWith("viewer.state", {
    thread: "t1",
    state: drawn,
    show: answer,
  });
  reportDrawing(hub, "t1", drawn);
  expect(call).toHaveBeenLastCalledWith("viewer.state", { thread: "t1", state: drawn });
});

it("says why a view could not be drawn", () => {
  reportFailure(hub, "t1", "board", "Nothing asked");
  expect(call).not.toHaveBeenCalled();
  askShow(hub, show);
  reportFailure(hub, "t1", "board", "No board");
  expect(call).toHaveBeenLastCalledWith("viewer.state", {
    thread: "t1",
    show: { kind: "", path: "/amp/amp.kicad_pcb", token: "show-4" },
    refused: "No board",
  });
});
