import { Button, DatePicker, Space } from "antd";
import dayjs from "dayjs";
import { addMonths } from "../lib/dates";

export function MonthPicker({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  return (
    <Space.Compact>
      <Button onClick={() => onChange(addMonths(month, -1))} aria-label="Month before">
        ‹
      </Button>
      <DatePicker
        picker="month"
        format="MMM YYYY"
        style={{ width: 130 }}
        value={dayjs(`${month}-01`)}
        onChange={(value) => {
          if (value) onChange(value.format("YYYY-MM"));
        }}
        allowClear={false}
      />
      <Button onClick={() => onChange(addMonths(month, 1))} aria-label="Month after">
        ›
      </Button>
    </Space.Compact>
  );
}
