import { useState } from "react";
import { Trophy } from "lucide-react";
import { RankedRecordDialog } from "@/components/lobby/RankedRecordDialog";
import { Button } from "@/components/ui/button";
import { useServerStore } from "@/stores/useServerStore";
import { RELAY_FEATURE } from "@/types/server";

export function RankedRecordButton() {
  const [open, setOpen] = useState(false);
  const supported = useServerStore((s) => s.relayFeatures.includes(RELAY_FEATURE.RankedGames));
  if (!supported) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto touch:min-h-11"
        onClick={() => setOpen(true)}
      >
        <Trophy /> Record
      </Button>
      {open && <RankedRecordDialog onClose={() => setOpen(false)} />}
    </>
  );
}
