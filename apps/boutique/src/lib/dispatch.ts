// The store's dispatch rules, for the live "order by" line. Mirrors the catalogue's store.dispatch:
// working days Monday to Friday, 2pm UK cut-off, England and Wales bank holidays (GB deliveries only).
export interface Dispatch {
  cutoff_local: string;
  dispatch_weekdays: number[];
  holidays: { date: string }[];
}

const london = (d: Date) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return parts as Record<string, string>;
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Next dispatch moment and the next-day delivery date, from `now`. */
export function nextDelivery(now: Date, rules: Dispatch, extraDays = 0) {
  const holidays = new Set(rules.holidays.map((h) => h.date));
  const [ch, cm] = rules.cutoff_local.split(":").map(Number) as [number, number];
  const isWorkday = (d: Date) => {
    const p = london(d);
    return (
      rules.dispatch_weekdays.includes(DAYS.indexOf(p.weekday ?? "")) && !holidays.has(`${p.year}-${p.month}-${p.day}`)
    );
  };
  const p = london(now);
  const minutesNow = Number(p.hour) * 60 + Number(p.minute);
  let day = new Date(now);
  let minutesLeft: number | null = null;
  if (isWorkday(day) && minutesNow < ch * 60 + cm) minutesLeft = ch * 60 + cm - minutesNow;
  else {
    do day = new Date(day.getTime() + 86_400_000);
    while (!isWorkday(day));
  }
  let arrive = day;
  for (let n = 0; n < 1 + extraDays; n++) {
    do arrive = new Date(arrive.getTime() + 86_400_000);
    while (!isWorkday(arrive));
  }
  return { minutesLeft, dispatchDay: day, arrive };
}

export const dayLabel = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(d);
