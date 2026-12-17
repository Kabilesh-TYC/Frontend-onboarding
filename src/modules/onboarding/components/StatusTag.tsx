import { Tag } from "antd";
import { labelOf, type StatusLabel } from "../labels";

/** A status value as a coloured Tag with its plain label (labels.ts). */
const StatusTag = ({ list, value, suffix }: { list: StatusLabel[]; value: string; suffix?: string }) => {
  const status = labelOf(list, value);
  return (
    <Tag color={status.color}>
      {status.label}
      {suffix}
    </Tag>
  );
};

export default StatusTag;
