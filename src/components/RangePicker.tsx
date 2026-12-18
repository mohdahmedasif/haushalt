import { DatePicker } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { addMonths, currentMonth, monthEnd, monthStart, type DateRange } from "../lib/dates";

function preset(from: string, to: string): [Dayjs, Dayjs] {
  return [dayjs(from), dayjs(to)];
}

export function RangePicker({ range, onChange }: { range: DateRange; onChange: (range: DateRange) => void }) {
  const now = currentMonth();
  const year = now.slice(0, 4);
  return (
    <DatePicker.RangePicker
      value={[dayjs(range.from), dayjs(range.to)]}
      format="DD.MM.YYYY"
      allowClear={false}
      presets={[
        { label: "This month", value: preset(monthStart(now), monthEnd(now)) },
        { label: "Last month", value: preset(monthStart(addMonths(now, -1)), monthEnd(addMonths(now, -1))) },
        { label: "Last 3 months", value: preset(monthStart(addMonths(now, -2)), monthEnd(now)) },
        { label: "Last 6 months", value: preset(monthStart(addMonths(now, -5)), monthEnd(now)) },
        { label: "This year", value: preset(`${year}-01-01`, `${year}-12-31`) },
        { label: "Last year", value: preset(`${Number(year) - 1}-01-01`, `${Number(year) - 1}-12-31`) },
      ]}
      onChange={(values) => {
        const [from, to] = values ?? [];
        if (from && to) onChange({ from: from.format("YYYY-MM-DD"), to: to.format("YYYY-MM-DD") });
      }}
    />
  );
}
