import { useEffect, useState } from "react";
import { api } from "../api";

export function useHunterAvailability() {
  const [status, setStatus] = useState({ available: false, message: "Checking Hunter availability…" });
  useEffect(() => {
    let active = true;
    api("/integrations/status").then(({ hunter }) => {
      if (!active) return;
      const available = hunter?.locked === false && hunter.configured;
      setStatus({ available, paid: !!hunter?.paid, maxCandidates: hunter?.maxCandidates || 3, message: available ? "" : hunter?.locked ? "Hunter searches are locked." : "Hunter is unavailable." });
    }).catch(() => {
      if (active) setStatus({ available: false, message: "Could not check Hunter availability." });
    });
    return () => { active = false; };
  }, []);
  return status;
}
