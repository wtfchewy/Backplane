import { afterEach, expect, it, vi } from "vite-plus/test";

import type { HubConnection, HubInfo } from "../hub.ts";
import { showFile } from "./shownFile.ts";
import { designOf, panelsIn } from "./design.ts";

function standIn(reply: Record<string, unknown>) {
  let hear: (info: HubInfo) => void = () => undefined;
  const off = vi.fn();
  const call = vi.fn(async (method: string) =>
    method === "viewer.files" ? { pro: "/p/a.kicad_pro" } : reply,
  );
  const hub = {
    call,
    onInfo: (listener: (info: HubInfo) => void) => {
      hear = listener;
      return off;
    },
  } as unknown as HubConnection;
  return { hub, call, off, hear: (info: HubInfo) => hear(info) };
}

afterEach(() => vi.useRealTimers());

it("takes only its own project's panels", () => {
  expect(
    panelsIn({ "mgmt.bom.d1": '{"parts":2}', "mgmt.bom.d2": "{}", "mgmt.state.d1": "{}" }, "d1"),
  ).toEqual({ bom: { parts: 2 } });
});

it("keeps a value that comes before the answer naming the project", async () => {
  const { hub, hear } = standIn({ digest: "d1", project: "/p/a.kicad_pro", data: { bom: 1 } });
  const design = designOf(hub, "t1");
  const stop = design.subscribe(() => undefined);
  hear({ "mgmt.checks.d1": '{"total":3}' });
  await vi.waitFor(() =>
    expect(design.snapshot()).toEqual({
      project: "/p/a.kicad_pro",
      panels: { bom: 1, checks: { total: 3 } },
      error: null,
    }),
  );
  stop();
});

it("is shared while something shows it, and let go after", () => {
  const { hub, off } = standIn({ digest: "d1" });
  const design = designOf(hub, "t1");
  const first = design.subscribe(() => undefined);
  const second = design.subscribe(() => undefined);
  expect(designOf(hub, "t1")).toBe(design);
  first();
  expect(off).not.toHaveBeenCalled();
  second();
  expect(off).toHaveBeenCalledOnce();
  expect(designOf(hub, "t1")).not.toBe(design);
});

it("asks again before the hub stops following the project", async () => {
  vi.useFakeTimers();
  const { hub, call } = standIn({ digest: "d1" });
  const stop = designOf(hub, "t1").subscribe(() => undefined);
  await vi.advanceTimersByTimeAsync(6 * 60_000);
  expect(call.mock.calls.filter(([method]) => method === "mgmt.watch")).toHaveLength(2);
  stop();
});

it("follows the board on show, and drops the answer about the one before", async () => {
  const rows = [
    { label: "main", value: "main.kicad_pcb", default: true, pcb: "", sch: "", project: "/p" },
    {
      label: "psu",
      value: "psu.kicad_pcb",
      default: false,
      pcb: "/p/psu.kicad_pcb",
      sch: "/p/psu.kicad_sch",
      project: "/p/psu.kicad_pcb",
    },
  ];
  const watched: Array<string> = [];
  const hub = {
    call: async (method: string, params: { readonly project?: string }) => {
      if (method === "viewer.files") return { pro: "/p/main.kicad_pro", boards: rows };
      watched.push(params.project!);
      return { digest: params.project, project: params.project, data: {} };
    },
    onInfo: () => () => undefined,
  } as unknown as HubConnection;
  const design = designOf(hub, "boards");
  const off = design.subscribe(() => undefined);
  await vi.waitFor(() => expect(design.snapshot().project).toBe("/p/main.kicad_pro"));
  showFile("boards", "board", "psu.kicad_pcb");
  expect(design.snapshot().project).toBe("");
  await vi.waitFor(() => expect(design.snapshot().project).toBe("/p/psu.kicad_pcb"));
  showFile("boards", "board", "gone.kicad_pcb");
  await vi.waitFor(() => expect(design.snapshot().project).toBe("/p/main.kicad_pro"));
  expect(watched).toEqual(["/p/main.kicad_pro", "/p/psu.kicad_pcb", "/p/main.kicad_pro"]);
  off();
});
