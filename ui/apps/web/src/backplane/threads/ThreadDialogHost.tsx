import { Dialog, DialogPopup } from "~/components/ui/dialog";
import { MoveMachine } from "./MoveMachineDialog";
import { ThreadContext } from "./ThreadContext";
import { closeThreadDialog, useThreadDialog } from "./threadDialogStore";

export function ThreadDialogHost() {
  const { kind, thread } = useThreadDialog();
  const change = (open: boolean) => {
    if (!open) closeThreadDialog();
  };
  return (
    <>
      <Dialog open={kind === "context"} onOpenChange={change}>
        <DialogPopup className="sm:max-w-3xl">
          {thread ? <ThreadContext key={thread.threadId} thread={thread.threadId} /> : null}
        </DialogPopup>
      </Dialog>
      <Dialog open={kind === "move"} onOpenChange={change}>
        <DialogPopup className="sm:max-w-md">
          {thread ? <MoveMachine key={thread.threadId} thread={thread} /> : null}
        </DialogPopup>
      </Dialog>
    </>
  );
}
