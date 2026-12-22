import { useRef, useState, type ChangeEvent } from "react";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/stores/useAssetStore";

interface BugReportAttachmentsProps {
  files: File[];
  locked: boolean;
  onChange: (files: File[]) => void;
}

// ops/commonserver/bug-report.py and its Caddyfile enforce the same limits.
const MAX_FILES = 5;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export function BugReportAttachments({ files, locked, onChange }: BugReportAttachmentsProps) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");

  function add(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!picked.length) return;
    const usable = picked.filter((file) => file.size > 0 && file.size <= MAX_FILE_BYTES);
    const next = [...files, ...usable].slice(0, MAX_FILES);
    if (usable.length < picked.length) {
      setProblem(`Skipped files that are empty or larger than ${formatBytes(MAX_FILE_BYTES)}.`);
    } else if (files.length + usable.length > MAX_FILES) {
      setProblem(`Only ${MAX_FILES} files fit in one report.`);
    } else {
      setProblem("");
    }
    if (next.length > files.length) onChange(next);
  }

  return (
    <div className="space-y-2">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept="image/*,video/*,text/*,.log,.json,.zip"
        onChange={add}
      />
      <Button
        variant="outline"
        disabled={locked || files.length >= MAX_FILES}
        onClick={() => input.current?.click()}
      >
        <Paperclip />
        Add images or files
      </Button>
      <p className="text-ui-meta text-muted-foreground">
        Screenshots, videos or logs. Up to {MAX_FILES} files, {formatBytes(MAX_FILE_BYTES)} each.
      </p>
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((file, index) => (
            <li key={index} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-ui-label">{file.name}</span>
              <span className="text-ui-meta text-muted-foreground">{formatBytes(file.size)}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${file.name}`}
                disabled={locked}
                onClick={() => {
                  setProblem("");
                  onChange(files.filter((_, position) => position !== index));
                }}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p role="status">{problem}</p>
    </div>
  );
}
