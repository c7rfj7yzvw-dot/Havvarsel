"use client";

import { useState } from "react";
import { formatUpdated } from "@/lib/format";
import type { MarineAlert } from "@/lib/types";

function severityLabel(alert: MarineAlert): string {
  switch (alert.severity) {
    case "red":
      return "Rødt nivå";
    case "orange":
      return "Oransje nivå";
    case "yellow":
      return "Gult nivå";
    case "unknown":
      return "Farevarsel";
    default: {
      const exhaustive: never = alert.severity;
      return exhaustive;
    }
  }
}

export function AlertStrip({ alerts }: { alerts: MarineAlert[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!alerts.length) return null;

  return (
    <div className="alert-strip" data-testid="alert-strip">
      {alerts.map((alert) => {
        const open = openId === alert.id;
        return (
          <article key={alert.id} className={`alert-chip ${alert.severity} ${open ? "open" : ""}`}>
            <button
              type="button"
              className="alert-chip-toggle"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : alert.id)}
            >
              <span className="alert-chip-kicker">{severityLabel(alert)}</span>
              <strong>
                {alert.eventName} · {alert.area}
              </strong>
              <span className="tiny">{open ? "Skjul detaljer" : "Trykk for detaljer"}</span>
            </button>
            {open && (
              <div className="alert-chip-body">
                {alert.onset && <div className="tiny">Fra {formatUpdated(alert.onset)}</div>}
                {alert.description && <p>{alert.description}</p>}
                {alert.instruction && <p>{alert.instruction}</p>}
                {alert.consequences && <p className="tiny">{alert.consequences}</p>}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
