// Text copied from the controlled form REL-F4-04 Rev D (main sheet, Appendix A, Appendix B).
// Do not edit wording here without a form revision.
import type { CriteriaClass, TestCategory } from "@/generated/prisma/enums";

export const FORM_CODE = "REL-F4-04";
export const FORM_REV = "Rev E";

export const TEST_CATEGORY_LABEL: Record<TestCategory, string> = {
  CLIMATIC: "Climatic",
  ESD: "ESD",
  XENON: "Xenon",
  SALT_SPRAY: "Salt Spray",
  VIBRATION: "Vibration",
  OTHER: "Other",
};

export const TEST_CATEGORIES: TestCategory[] = ["CLIMATIC", "ESD", "XENON", "SALT_SPRAY", "VIBRATION", "OTHER"];

/** Test Setup Checklist blocks (Y / N items), exact form text. */
export const CHECKLIST: Record<Exclude<TestCategory, "OTHER">, { key: string; label: string }[]> = {
  CLIMATIC: [
    { key: "climatic.incoming_utilities", label: "Incoming utilities is available" },
    { key: "climatic.emergency_switch", label: "Emergency Switch Function" },
    { key: "climatic.over_temp_limit", label: "Over temp limit already set" },
  ],
  ESD: [
    { key: "esd.verify_gun_2kv", label: "Verify ESD Gun with 2kV Voltage" },
    { key: "esd.plate_ground", label: "Metal Test Plate properly ground" },
    { key: "esd.discharge_tip", label: "Suitable ESD Gun Discharge Tip" },
  ],
  XENON: [
    { key: "xenon.incoming_utilities", label: "Incoming utilities is available" },
    { key: "xenon.filters", label: "Correct inner and outer filter" },
    { key: "xenon.rack_motor", label: "Rack motor switch is turn on" },
  ],
  SALT_SPRAY: [
    { key: "salt.ph_meter_buffer", label: "Verify pH meter with buffer 7.0" },
    { key: "salt.solution_ph", label: "Salt solution pH between 6.5 - 7.2" },
    { key: "salt.spray_pressure", label: "Spray pressure at 0.8 - 1.0 bar" },
  ],
  VIBRATION: [
    { key: "vibration.accelerometer", label: "Secure the Accelerometer" },
    { key: "vibration.amplifier_gain", label: "Set the Amplifier gain" },
    { key: "vibration.shaker_centering", label: "Level the Shaker centering" },
  ],
};

export function checklistFor(category: TestCategory | null | undefined) {
  if (!category || category === "OTHER") return [];
  return CHECKLIST[category];
}

export const ALL_CHECKLIST_ITEMS = Object.entries(CHECKLIST).flatMap(([category, items]) =>
  items.map((i) => ({ ...i, category: category as TestCategory })),
);

// Appendix B – ESD Test Information (Part.1)
export const ESD_DEFAULT_TEST_METHOD = "IEC 61000-4-2";
export const ESD_DEFAULT_IMPEDANCE = "330 Ohm / 150 pF";
export const ESD_OPERATION_MODES = ["Operating", "Non-operating"] as const;
export const ESD_TEST_SETUPS = ["Table Top", "Floor Standing"] as const;
export const ESD_GROUNDING = ["Grounded", "Ungrounded"] as const; // Rev E

export const CD_LEVELS: { level: string; kv: number | null }[] = [
  { level: "1", kv: 2 },
  { level: "2", kv: 4 },
  { level: "3", kv: 6 },
  { level: "4", kv: 8 },
  { level: "X", kv: null },
];

export const AD_LEVELS: { level: string; kv: number | null }[] = [
  { level: "1", kv: 2 },
  { level: "2", kv: 4 },
  { level: "3", kv: 8 },
  { level: "4", kv: 15 },
  { level: "X", kv: null },
];

/** Note on level X, verbatim from Appendix B (including the form's spelling). */
export const LEVEL_X_NOTE =
  "X' can be any level above, below or in between the others. The level shall be specified in the dedicated equipment specification. If higher voltages thn those shown are specified, special test equipment may be needed.";

export const CRITERIA_CLASSES: CriteriaClass[] = ["A", "B", "C", "D"];

/** Performance Criteria, verbatim from Appendix B. */
export const CRITERIA_TEXT: Record<CriteriaClass, string> = {
  A: "Normal performance within limits specified by the manufacturer, requester or purchased",
  B: "Temporary loss of function or degradation of performance which the equipment under test recovers its normal performance, without operator intervention",
  C: "Temporary loss of function or degradation of performance, the correction of which requires operator intervention",
  D: "Loss of function or degradation of performance which is not recoverable, owing to damage to hardware or software, or loss of data",
};

export const LMS_ADDITION_NOTE = "LMS addition – not on REL-F4-04 Rev D";

export const POLARITY_LABEL = { POSITIVE: "+", NEGATIVE: "−", BOTH: "both (+/−)" } as const;
