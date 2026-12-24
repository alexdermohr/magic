import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { getPlatform } from "@/platform";
import { useServerStore } from "@/stores/useServerStore";
import { RELAY_FEATURE, type RoomInfo } from "@/types/server";
import { rankedStatus } from "./ranked.utils";

interface RankedGameToggleProps {
  room: RoomInfo;
  isController: boolean;
}

export function RankedGameToggle({ room, isController }: RankedGameToggleProps) {
  const supported = useServerStore((s) => s.relayFeatures.includes(RELAY_FEATURE.RankedGames));
  if (!supported || !room.ranked) return null;
  return (
    <div className="flex items-center justify-center gap-2.5 px-3 pb-3">
      <Checkbox
        id="ranked-game"
        aria-describedby="ranked-game-status"
        checked={room.ranked.enabled}
        disabled={!isController || room.status !== "Lobby"}
        onCheckedChange={(enabled) =>
          void getPlatform()
            .server?.setRanked(enabled === true)
            .catch(() => toast.error("Could not change the ranked setting."))
        }
      />
      <div className="flex flex-wrap items-baseline gap-x-2 touch:min-h-11 touch:content-center">
        <label htmlFor="ranked-game" className="text-ui-label font-medium">
          Ranked game
        </label>
        <span id="ranked-game-status" className="text-ui-meta text-muted-foreground">
          {rankedStatus(room.ranked)}
        </span>
      </div>
    </div>
  );
}
