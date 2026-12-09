import { useEffect, useState } from "react";
import { GEOMETRY } from "../theme.js";

// True on phone-sized screens, where the panels stack differently.
export function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(GEOMETRY.narrowQuery).matches);
  useEffect(() => {
    const mq = window.matchMedia(GEOMETRY.narrowQuery);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}
