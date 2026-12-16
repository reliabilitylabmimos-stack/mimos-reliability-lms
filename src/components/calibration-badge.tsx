import { Badge } from "@/components/ui";
import { CALIBRATION_STATUS_LABEL, type CalibrationStatus } from "@/lib/calibration/status";

const TONE: Record<CalibrationStatus, "red" | "amber" | "yellow" | "green" | "gray" | "purple"> = {
  OVERDUE: "red",
  DUE_30: "amber",
  DUE_60: "yellow",
  VALID: "green",
  NO_CAL_REQUIRED: "purple",
  OUT_OF_SERVICE: "gray",
  NO_CAL_DATA: "gray",
};

export function CalibrationBadge({ status, daysRemaining }: { status: CalibrationStatus; daysRemaining: number | null }) {
  const days =
    daysRemaining === null || status === "VALID" || status === "NO_CAL_REQUIRED" || status === "OUT_OF_SERVICE"
      ? ""
      : daysRemaining < 0
        ? ` (${-daysRemaining} d overdue)`
        : ` (${daysRemaining} d)`;
  return (
    <Badge tone={TONE[status]} title={CALIBRATION_STATUS_LABEL[status]}>
      {CALIBRATION_STATUS_LABEL[status]}
      {days}
    </Badge>
  );
}
