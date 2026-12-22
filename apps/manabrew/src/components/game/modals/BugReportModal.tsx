import { useImperativeHandle, useState, type Ref } from "react";
import { boardDiagnostics } from "@/pixi/visibility";
import { offlineLifecycleSummary } from "@/lib/offlineResumeDiagnostics";
import { Button } from "@/components/ui/button";
import { openExternal } from "@/lib/openExternal";
import { BugReportAttachments } from "./BugReportAttachments";
import { Modal } from "./Modal";

interface BugReportModalProps {
  ref: Ref<() => void>;
  round: number;
  players: number;
  multiplayer: boolean;
  crashed: boolean;
  graphics?: boolean;
}

const privateInbox = window.location.origin === "https://magic.commonthing.net";
const NEW_ISSUE = "https://github.com/alexdermohr/magic/issues/new";
const COPY_FAILED = "Could not copy. Select the report below and copy it manually.";

// Chromium only; WebKit exposes no heap size to pages.
function memoryUsage(): string | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? `JS heap ${Math.round(memory.usedJSHeapSize / 1048576)} MB` : null;
}

async function post(path: string, headers: HeadersInit, body: BodyInit, timeoutMs: number) {
  const response = await fetch(path, {
    method: "POST",
    mode: "same-origin",
    credentials: "same-origin",
    redirect: "error",
    referrerPolicy: "origin",
    headers,
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return {
    status: response.status,
    receipt: response.status === 201 || response.status === 200 ? await response.text() : null,
  };
}

export function BugReportModal({
  ref,
  round,
  players,
  multiplayer,
  crashed,
  graphics,
}: BugReportModalProps) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("");
  const [delivery, setDelivery] = useState<{
    id: string;
    report: string;
    state: "sending" | "sent" | "retry";
    received: boolean;
    uploaded: number;
  } | null>(null);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [snapshot, setSnapshot] = useState("");
  useImperativeHandle(
    ref,
    () => () => {
      if (!delivery) setSnapshot(boardDiagnostics());
      setOpen(true);
    },
    [delivery],
  );

  if (!open) return null;
  const close = () => {
    if (graphics && delivery?.state === "sent") {
      setDelivery(null);
      setDescription("");
      setAttachments([]);
    }
    setOpen(false);
    setStatus("");
  };
  const details = [
    `ManaBrew ${__APP_BUILD_ID__}`,
    multiplayer ? "Multiplayer" : "Single player",
    `${players} players`,
    graphics ? `Round ${round}` : `Final round: ${round}`,
    crashed ? "Engine crashed" : null,
    snapshot,
    offlineLifecycleSummary(),
    memoryUsage(),
    attachments.length ? `Attachments: ${attachments.length}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const report = `${description.trim()}\n\n${details}`;
  const empty = !description.trim();

  const locked = delivery?.state === "sending" || delivery?.state === "sent";

  async function send() {
    if (!privateInbox || empty || locked) return;
    // A retry must resend the exact text: the inbox rejects a known ID with other text.
    const progress = {
      id: delivery?.id ?? crypto.randomUUID(),
      report: delivery?.report ?? report,
      received: delivery?.received ?? false,
      uploaded: delivery?.uploaded ?? 0,
    };
    const { id } = progress;
    const confirm = (status: number, delivered: boolean) => {
      if (status === 401) setStatus("Sign in to ManaBrew again before retrying.");
      if (!delivered) setDelivery({ ...progress, state: "retry" });
      return delivered;
    };
    setDelivery({ ...progress, state: "sending" });
    setStatus("");
    try {
      if (!progress.received) {
        const { status, receipt } = await post(
          "/__bug-report",
          { "Content-Type": "text/plain;charset=UTF-8", "X-Report-Id": id },
          progress.report,
          15000,
        );
        if (!confirm(status, receipt === id)) return;
        progress.received = true;
      }
      while (progress.uploaded < attachments.length) {
        setDelivery({ ...progress, state: "sending" });
        const file = attachments[progress.uploaded];
        const position = progress.uploaded + 1;
        const { status, receipt } = await post(
          "/__bug-report/attachment",
          {
            "Content-Type": file.type || "application/octet-stream",
            "X-Report-Id": id,
            "X-Attachment-Index": String(position),
            "X-Attachment-Name": encodeURIComponent(file.name),
          },
          file,
          300000,
        );
        if (!confirm(status, receipt === `${id}/${position}`)) return;
        progress.uploaded = position;
      }
      setDelivery({ ...progress, state: "sent" });
    } catch {
      // A lost response can follow a successful write. Reuse this ID on retry.
      setDelivery({ ...progress, state: "retry" });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setStatus("Report copied.");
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
            readOnly={locked}
            value={description}
            onChange={(event) => {
              setDelivery(null);
              setDescription(event.target.value);
              setStatus("");
            }}
          />
        </label>
        {privateInbox && (
          <BugReportAttachments
            files={attachments}
            locked={locked}
            onChange={(files) => {
              setDelivery(null);
              setAttachments(files);
              setStatus("");
            }}
          />
        )}
        <p className="text-ui-meta text-muted-foreground break-all">{details}</p>
        <p>
          {privateInbox
            ? "Send your text, the files and the details above to the private ManaBrew server inbox. Copy, share and save include only the text."
            : "Only your text and the details above are included."}{" "}
          Leave out personal information. Save a copy before leaving the results.
        </p>
        <p role="status" className="break-all">
          {delivery?.state === "sent" && `Received privately. Report ID: ${delivery.id}`}
          {delivery?.state === "retry" &&
            (delivery.received
              ? `Text received, but file ${delivery.uploaded + 1} of ${attachments.length} is unconfirmed. Retry to send the rest.`
              : "Delivery unconfirmed. Retry or save a copy.")}
        </p>
        <div className="flex flex-wrap gap-3">
          {!privateInbox && (
            <Button
              variant="link"
              className="px-0"
              onClick={() =>
                void openExternal(NEW_ISSUE).catch(() => setStatus("Could not open GitHub."))
              }
            >
              Open public issue form
            </Button>
          )}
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
        <Button variant={privateInbox ? "outline" : "primary"} disabled={empty} onClick={copy}>
          Copy report
        </Button>
        {privateInbox && (
          <Button variant="primary" disabled={empty || locked} onClick={send}>
            {delivery?.state === "sending"
              ? delivery.received
                ? `Sending file ${delivery.uploaded + 1} of ${attachments.length}…`
                : "Sending…"
              : delivery?.state === "sent"
                ? "Sent"
                : delivery?.state === "retry"
                  ? "Retry"
                  : "Send privately"}
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
}
