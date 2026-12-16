import type { EquipmentStatus, IsoScope } from "@/generated/prisma/enums";
import type { JobForm } from "@/lib/jis/payload";
import type { StorageMode } from "@/lib/storage-mode";
import type { AttachmentView } from "../actions";
import type { UserOption } from "./fields";

export interface EquipmentOption {
  id: string;
  eqtId: string | null;
  type: "EQUIPMENT" | "TOOL";
  description: string;
  modelNo: string | null;
  status: EquipmentStatus;
  isoScope: IsoScope;
  calibrationDate: string | null; // ISO
  dueDate: string | null; // ISO
  parentEqtId: string | null;
}

export interface StepProps {
  jobId: string;
  form: JobForm;
  patch: (fn: (f: JobForm) => void) => void;
  editable: boolean;
  users: UserOption[];
  engineers: UserOption[];
  meId: string;
  today: string;
  fieldErrors: Record<string, string>;
  attachments: AttachmentView[];
  setAttachments: (fn: (a: AttachmentView[]) => AttachmentView[]) => void;
  storageMode: StorageMode;
  /** Saves pending changes now (resolves when saved). */
  saveNow: () => Promise<boolean>;
  equipmentOptions: EquipmentOption[];
}
