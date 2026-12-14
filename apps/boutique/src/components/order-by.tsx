"use client";
import { useEffect, useState } from "react";
import { type Dispatch, dayLabel, nextDelivery } from "@/lib/dispatch";
import { Clock } from "./icons";

/** Live "order within X for delivery on Y" from the store's dispatch rules. Rendered only in the browser. */
export function OrderBy({ rules, extraDays = 0, compact }: { rules: Dispatch; extraDays?: number; compact?: boolean }) {
  const [text, setText] = useState<{ lead: string; date: string } | null>(null);
  useEffect(() => {
    const tick = () => {
      const { minutesLeft, arrive } = nextDelivery(new Date(), rules, extraDays);
      const lead =
        minutesLeft === null
          ? "Order now"
          : `Order within ${minutesLeft >= 60 ? `${Math.floor(minutesLeft / 60)}h ` : ""}${minutesLeft % 60}m`;
      setText({ lead, date: dayLabel(arrive) });
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [rules, extraDays]);
  if (compact) {
    return (
      <span>
        {text ? (
          <>
            <strong>{text.lead}</strong> for UK delivery on <strong>{text.date}</strong>
          </>
        ) : (
          "Order by 2pm on a weekday for next-day UK delivery"
        )}
      </span>
    );
  }
  return (
    <div className="orderby" data-gate-cap="stock-and-shipping">
      <p className="orderby-inner">
        <Clock />
        {text ? (
          <span>
            <strong>{text.lead}</strong> for next-day UK delivery on <strong>{text.date}</strong>, gift wrapped for
            free.
          </span>
        ) : (
          <span>Order by 2pm on a weekday for next-day UK delivery, gift wrapped for free.</span>
        )}
      </p>
    </div>
  );
}
