import type { NoDrawing } from "@t3tools/backplane/hardware/noDrawing";
import type { useGT } from "gt-react-native";

export interface EmptyWords {
  readonly title: string;
  readonly detail: string;
  readonly failed: boolean;
}

export function noDrawingWords(why: NoDrawing, gt: ReturnType<typeof useGT>): EmptyWords {
  const said = (title: string, detail: string, failed = false) => ({ title, detail, failed });
  switch (why.kind) {
    case "missing":
      return said(gt`This file is not there`, gt`${{ name: why.file }} was moved or deleted.`);
    case "unread":
      return said(
        gt`Could not show this view`,
        gt`This version of the file could not be read.`,
        true,
      );
    case "failed":
      return said(gt`Could not show this view`, why.text, true);
    case "none":
      if (/another machine/i.test(why.text)) return said(gt`Not shown here`, why.text);
      switch (why.view) {
        case "schematic":
          return said(gt`No schematic yet`, gt`Ask an agent to draw one.`);
        case "board":
          return said(gt`No board yet`, gt`Ask an agent to lay one out.`);
        case "3d":
          return said(gt`No 3D model yet`, gt`Ask an agent to lay out a board.`);
        case "gerbers":
          return why.text.endsWith("against.")
            ? said(
                gt`No board to compare with`,
                gt`Add a board to this project to compare these Gerbers.`,
              )
            : said(
                gt`No Gerber files yet`,
                gt`Ask an agent to export fabrication files into mfg/.`,
              );
        case "mech":
          return said(
            gt`No mechanical parts yet`,
            gt`Ask an agent to model one, or add a .sc or STEP file to mech/.`,
          );
      }
  }
}
