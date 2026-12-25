"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { LoadRail } from "./load-rail";

const BASE = [
  { name: "Van A", load: 490, cap: 500 },
  { name: "Van B", load: 270, cap: 300 },
  { name: "Auto C", load: 60, cap: 200 },
];

/** Interactive proof of the one rule that never bends: a refused move changes nothing. */
export function CapacityDemo() {
  const [tried, setTried] = useState(false);
  const c = BASE[2]!;
  const projected = c.load + 180;
  return (
    <div className="rounded-panel border border-graphite bg-charcoal p-5">
      <div className="flex flex-col gap-5">
        {BASE.map((v) => <LoadRail key={v.name} name={v.name} load={v.load} capacity={v.cap} refusedExcessKg={tried && v.name === "Auto C" ? projected - c.cap : undefined} />)}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={() => setTried(true)} disabled={tried}>Move O1 (180 kg) onto Auto C</Button>
        {tried ? <Button variant="ghost" onClick={() => setTried(false)}><RotateCcw className="size-4" aria-hidden />Reset</Button> : null}
      </div>
      <p className="mt-3 min-h-10 text-[14px] leading-5" role="status" aria-live="polite">
        {tried ? `Auto C would carry ${projected} kg. Its limit is ${c.cap} kg. Remove ${projected - c.cap} kg. The plan is unchanged.` : "Auto C has 140 kg free. Try to give it an order that does not fit."}
      </p>
    </div>
  );
}
