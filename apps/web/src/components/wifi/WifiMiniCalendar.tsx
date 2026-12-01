import Link from "next/link";
import { Icon } from "@/components/icons/Icon";

export interface MiniDay {
  key: string;
  day: number;
  out: boolean;
  today: boolean;
  /** Birthday, reminder or busy day on this date. */
  marked: boolean;
}

/** Dashboard → this month at a glance. Days with a birthday or reminder get a dot; any day opens the full calendar. */
export function WifiMiniCalendar({ title, days, calendarHref, prevHref, nextHref }: { title: string; days: MiniDay[]; calendarHref: string; prevHref: string; nextHref: string }) {
  return (
    <div className="card wf-card">
      <div className="wf-card-h">
        <div>
          <h3>Calendar</h3>
          <p>{title}</p>
        </div>
        <div className="wf-mini-arrows">
          <Link href={prevHref} className="icon-btn" aria-label="Previous month">
            <Icon name="chevronLeft" size={15} />
          </Link>
          <Link href={nextHref} className="icon-btn" aria-label="Next month">
            <Icon name="chevronRight" size={15} />
          </Link>
        </div>
      </div>
      <div className="wf-mini">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span className="dn" key={d}>
            {d}
          </span>
        ))}
        {days.map((d) => (
          <Link key={d.key} href={calendarHref} className={`d${d.out ? " out" : ""}${d.today ? " today" : ""}${d.marked ? " dot" : ""}`}>
            {d.day}
          </Link>
        ))}
      </div>
    </div>
  );
}
