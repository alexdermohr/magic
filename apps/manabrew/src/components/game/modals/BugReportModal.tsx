import { useImperativeHandle, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { openExternal } from "@/lib/openExternal";
import { Modal } from "./Modal";

interface BugReportModalProps {
  ref: Ref<() => void>;
  round: number;
  players: number;
  multiplayer: boolean;
  crashed: boolean;
}

const NEW_ISSUE = "https://github.com/alexdermohr/magic/issues/new";
const COPY_FAILED = "Could not copy. Select the report below and copy it manually.";

export function BugReportModal({ ref, round, players, multiplayer, crashed }: BugReportModalProps) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("");
  useImperativeHandle(ref, () => () => setOpen(true), []);

  if (!open) return null;
  const close = () => {
    setOpen(false);
    setStatus("");
  };
  const details = [
    `ManaBrew ${__APP_BUILD_ID__}`,
    multiplayer ? "Multiplayer" : "Single player",
    `${players} players`,
    `Final round: ${round}`,
    crashed ? "Engine crashed" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const report = `${description.trim()}\n\n${details}`;
  const empty = !description.trim();

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setStatus("Copied. Paste the report into a message or a new GitHub issue.");
    } catch {
      setStatus(COPY_FAILED);
    }
  }

  function save() {
    const url = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "manabrew-bug-report.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function share() {
    setStatus("");
    try {
      await navigator.share({ title: "ManaBrew bug report", text: report });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setStatus("Could not share. Copy the report instead.");
    }
  }

  return (
    <Modal onClose={close} maxWidth="max-w-lg">
      <Modal.Header onClose={close}>
        <h2 className="font-semibold">Report a bug</h2>
      </Modal.Header>
      <Modal.Body className="space-y-3">
        <label className="block space-y-1">
          <span className="text-ui-label font-medium">What went wrong?</span>
          <textarea
            data-autofocus
            className="block w-full rounded-md border border-input bg-background p-3 text-ui-input"
            rows={5}
            maxLength={4000}
            placeholder="Which card or action was involved? What did you expect, and what happened instead?"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setStatus("");
            }}
          />
        </label>
        <p className="text-ui-meta text-muted-foreground">{details}</p>
        <p>Only your text and the details above are included. Leave out personal information.</p>
        <p className="text-ui-meta">
          Your draft stays here until you leave the results. To report on GitHub, copy it and paste
          it into a public issue. Nothing is posted automatically.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="link"
            className="px-0"
            onClick={() =>
              void openExternal(NEW_ISSUE).catch(() => setStatus("Could not open GitHub."))
            }
          >
            Open public issue form
          </Button>
          <Button variant="link" className="px-0" disabled={empty} onClick={save}>
            Save as text
          </Button>
        </div>
        <p role="status">{status}</p>
        {status === COPY_FAILED && (
          <textarea
            aria-label="Full report"
            className="w-full rounded-md border bg-background p-2 text-ui-input"
            readOnly
            rows={4}
            value={report}
            onFocus={(event) => event.target.select()}
          />
        )}
      </Modal.Body>
      <Modal.Footer>
        <Modal.Close variant="ghost" onClose={close}>
          Back
        </Modal.Close>
        {typeof navigator.share === "function" && (
          <Button variant="outline" disabled={empty} onClick={share}>
            Share…
          </Button>
        )}
        <Button variant="primary" disabled={empty} onClick={copy}>
          Copy report
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
