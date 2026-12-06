// Dock badge « in uso » (design board « Badge »): which apps use the microphone or the camera right now, read every
// 3 s from the registry Windows' own privacy indicator uses. One poll shared by every dock icon.

import { useEffect, useState } from "react";
import { ipc } from "./ipc";
import type { AppEntry } from "../types/dora";

type Use = { mic: string[]; cam: string[] };
let current: Use = { mic: [], cam: [] };
const listeners = new Set<(u: Use) => void>();
let timer: number | null = null;

function poll() {
  void ipc
    .capabilityInUse()
    .then((u) => {
      if (JSON.stringify(u) === JSON.stringify(current)) return;
      current = u;
      listeners.forEach((l) => l(u));
    })
    .catch(() => undefined);
}

/** "cam" | "mic" while this app uses the camera / the microphone (the camera wins), else null. */
export function useCapabilityUse(app: Pick<AppEntry, "id" | "exePath" | "iconKey" | "launchPath" | "pinnedPath">): "cam" | "mic" | null {
  const [use, setUse] = useState(current);
  useEffect(() => {
    listeners.add(setUse);
    if (timer === null) {
      poll();
      timer = window.setInterval(poll, 3000);
    }
    return () => {
      listeners.delete(setUse);
      if (listeners.size === 0 && timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  const exe = app.exePath?.toLowerCase() ?? "";
  const keys = [app.id, app.iconKey, app.launchPath ?? "", app.pinnedPath ?? ""].map((k) => k.toLowerCase());
  // Desktop apps by exe path; Store apps by package family name, found in their AUMID.
  const hit = (list: string[]) => list.some((id) => (id.includes("\\") ? id === exe : keys.some((k) => k.includes(id))));
  return hit(use.cam) ? "cam" : hit(use.mic) ? "mic" : null;
}
