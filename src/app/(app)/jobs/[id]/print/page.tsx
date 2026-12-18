import { notFound } from "next/navigation";
import type { CriteriaClass } from "@/generated/prisma/enums";
import { formatDateTime, formatDbDate } from "@/lib/dates";
import { db } from "@/lib/db";
import {
  AD_LEVELS,
  CD_LEVELS,
  CHECKLIST,
  CRITERIA_CLASSES,
  CRITERIA_TEXT,
  FORM_CODE,
  FORM_REV,
  LEVEL_X_NOTE,
  LMS_ADDITION_NOTE,
  POLARITY_LABEL,
  TEST_CATEGORY_LABEL,
} from "@/lib/jis/form-text";
import { loadJob } from "@/lib/jis/server";
import { STATUS_LABEL } from "@/lib/jis/workflow";
import { requireUser } from "@/lib/session";
import { PrintButton } from "./print-button";

const cell = "border border-black px-1.5 py-1 align-top";
const head = `${cell} bg-slate-100 font-semibold`;

function yn(v: boolean | null | undefined) {
  return v === true ? "Y" : v === false ? "N" : "Y / N";
}

function FormHeader({ title, page }: { title: string; page: string }) {
  return (
    <div className="mb-3 flex items-start justify-between border-b-2 border-black pb-2">
      <div>
        <div className="font-bold">{FORM_CODE}</div>
        <div className="text-xs">MIMOS Internal Use Only</div>
      </div>
      <div className="text-center text-base font-bold">{title}</div>
      <div className="text-right text-xs">
        {FORM_REV}
        <br />
        {page}
      </div>
    </div>
  );
}

export default async function PrintJobPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const job = await loadJob(id);
  if (!job) notFound();

  const userIds = [
    job.inspectionVerifiedById,
    job.testInfo?.assignedTechnicianId,
    job.testInfo?.setupPerformedById,
    job.testInfo?.setupVerifiedById,
    ...job.inspectionRows.map((r) => r.performedById),
  ].filter((x): x is string => !!x);
  const names = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const name = (uid: string | null | undefined) => (uid ? names.get(uid) ?? "" : "");

  const t = job.testInfo;
  const e = job.esdPlan;
  const checklist = new Map(job.checklistItems.map((c) => [c.itemKey, c.value]));
  const photos = job.attachments.filter((a) => a.kind === "INSPECTION_PHOTO");
  const drawings = (kind: "ESD_CD_DRAWING" | "ESD_AD_DRAWING") => job.attachments.filter((a) => a.kind === kind);
  const isEsd = t?.testCategory === "ESD";
  const criteria = (c: CriteriaClass) => e?.criteria.find((x) => x.class === c);

  const inspectionTable = (rows: typeof job.inspectionRows) => (
    <table className="w-full border-collapse text-[11px]">
      <thead>
        <tr>
          <th className={head} rowSpan={2}>Test Hour</th>
          <th className={head} rowSpan={2}>Date</th>
          <th className={head} rowSpan={2}>No</th>
          <th className={head} rowSpan={2}>Client Unit ID</th>
          <th className={head} rowSpan={2}>Test Unit ID</th>
          <th className={head} colSpan={3}>Lab Condition</th>
          <th className={head} rowSpan={2}>Picture Taken</th>
          <th className={head} colSpan={2}>Inspection Result</th>
          <th className={head} rowSpan={2}>Performed By</th>
        </tr>
        <tr>
          <th className={head}>Temp (°C)</th>
          <th className={head}>Humidity (%RH)</th>
          <th className={head}>Atm Press (kPa)</th>
          <th className={head}>Visual</th>
          <th className={head}>Functional</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className={cell}>{r.testHour}</td>
            <td className={cell}>{formatDbDate(r.date)}</td>
            <td className={cell}>{r.no}</td>
            <td className={cell}>{r.clientUnitId}</td>
            <td className={cell}>{r.testUnitId}</td>
            <td className={cell}>{r.labTempC?.toString()}</td>
            <td className={cell}>{r.labHumidityRh?.toString()}</td>
            <td className={cell}>{r.labAtmPressKpa?.toString()}</td>
            <td className={cell}>{yn(r.pictureTaken)}</td>
            <td className={cell}>{r.inspectionVisual}</td>
            <td className={cell}>{r.inspectionFunctional}</td>
            <td className={cell}>{name(r.performedById)}</td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td className={cell} colSpan={12}>
              &nbsp;
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  const drawingBlock = (kind: "ESD_CD_DRAWING" | "ESD_AD_DRAWING", type: "CD" | "AD") => {
    const ds = drawings(kind);
    const pins = ds.flatMap((d) => d.testPoints).sort((a, b) => a.number - b.number);
    return (
      <div className="mb-4">
        <h3 className="mb-1 font-bold">Test Points : {type === "CD" ? "Contact Discharge" : "Air Discharge"}</h3>
        {ds.length === 0 && <p className="text-xs italic">No drawing attached.</p>}
        {ds.map((d) => (
          <div key={d.id} className="relative mb-2 break-inside-avoid border border-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/files/${d.id}${d.previewBlobPathname ? "?variant=preview" : ""}`} alt={d.originalFilename} className="block h-auto w-full" />
            {d.testPoints.map((p) => (
              <span
                key={p.id}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white px-1 text-[10px] font-bold text-white ${type === "CD" ? "bg-blue-700" : "bg-red-700"}`}
              >
                {p.type}
                {p.number}
              </span>
            ))}
          </div>
        ))}
        {pins.length > 0 && (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                <th className={head}>Point</th>
                <th className={head}>Location description</th>
                <th className={head}>Test voltage (kV)</th>
                <th className={head}>Polarity</th>
                <th className={head}>Result class</th>
                <th className={head}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {pins.map((p) => (
                <tr key={p.id}>
                  <td className={cell}>
                    {p.type}
                    {p.number}
                  </td>
                  <td className={cell}>{p.location}</td>
                  <td className={cell}>{p.voltageKv?.toString()}</td>
                  <td className={cell}>{p.polarity ? POLARITY_LABEL[p.polarity] : ""}</td>
                  <td className={cell}>{p.resultClass}</td>
                  <td className={cell}>{p.remarks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  };

  const level = (levels: typeof CD_LEVELS, selected: string | null | undefined, special: unknown) => (
    <table className="w-full border-collapse text-[11px]">
      <thead>
        <tr>
          <th className={head}>Level</th>
          <th className={head}>Test Voltage (kV)</th>
        </tr>
      </thead>
      <tbody>
        {levels.map((l) => (
          <tr key={l.level} className={selected === l.level ? "font-bold" : ""}>
            <td className={cell}>{selected === l.level ? <span className="rounded-full border-2 border-black px-1.5">{l.level}</span> : l.level}</td>
            <td className={cell}>{l.kv ?? `Special ${selected === "X" && special ? `${special} kV` : "___"}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="mx-auto max-w-[210mm] bg-white p-4 text-[12px] text-black print:p-0">
      <style>{`@page { size: A4; margin: 12mm; } @media print { header { display: none !important; } main { padding: 0 !important; max-width: none !important; } }`}</style>
      <div className="no-print mb-4 flex items-center gap-3">
        <PrintButton />
        <span className="text-sm text-muted-foreground">Use “Save as PDF” in the print dialog to export a PDF.</span>
      </div>

      {/* ── Page 1: REL-F4-04 ── */}
      <section>
        <FormHeader title="JOB INFORMATION SHEET" page={`Status: ${STATUS_LABEL[job.status]}`} />
        <table className="mb-3 w-full border-collapse">
          <tbody>
            <tr>
              <td className={head}>Job No.</td>
              <td className={cell}>{job.jobNo}</td>
              <td className={head}>PO No.</td>
              <td className={cell}>{job.poNo}</td>
            </tr>
            <tr>
              <td className={head}>Client ID.</td>
              <td className={cell}>{job.clientId}</td>
              <td className={head}>Submission Date</td>
              <td className={cell}>{formatDbDate(job.submissionDate)}</td>
            </tr>
            <tr>
              <td className={head}>Product Description:</td>
              <td className={`${cell} whitespace-pre-line`} colSpan={3}>
                {job.productDescription}
              </td>
            </tr>
            <tr>
              <td className={head}>Quantity</td>
              <td className={cell}>{job.quantity}</td>
              <td className={head}>
                Dimension ({job.dimensionUnit}) / Weight ({job.weightUnit})
              </td>
              <td className={cell}>
                {job.dimensionMm} / {job.weightKg?.toString()}
              </td>
            </tr>
          </tbody>
        </table>

        <h2 className="mb-1 font-bold">TEST SAMPLE Incoming Inspection</h2>
        {inspectionTable(job.inspectionRows.slice(0, 3))}
        {job.inspectionRows.length > 3 && <p className="mt-1 text-[11px] italic">* Continued in Appendix A ({job.inspectionRows.length} samples in total).</p>}

        <h2 className="mb-1 mt-3 font-bold">TEST Information</h2>
        <table className="mb-3 w-full border-collapse">
          <tbody>
            <tr>
              <td className={head}>Test Name</td>
              <td className={cell}>{t?.testName}</td>
              <td className={head}>Test Method</td>
              <td className={cell}>{t?.testMethod}</td>
            </tr>
            <tr>
              <td className={head}>Test Parameter</td>
              <td className={`${cell} whitespace-pre-line`} colSpan={3}>
                {t?.testParameter}
              </td>
            </tr>
            <tr>
              <td className={head}>Special Instruction</td>
              <td className={`${cell} whitespace-pre-line`} colSpan={3}>
                {t?.specialInstruction}
              </td>
            </tr>
            <tr>
              <td className={head}>Test START</td>
              <td className={cell}>{formatDateTime(t?.testStart)}</td>
              <td className={head}>Test END</td>
              <td className={cell}>{formatDateTime(t?.testEnd)}</td>
            </tr>
          </tbody>
        </table>
        <table className="mb-3 w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <td className={cell} colSpan={4}>
                <i>{LMS_ADDITION_NOTE}:</i> Planned {formatDateTime(t?.plannedStart)} – {formatDateTime(t?.plannedEnd)} · Assigned Technician: {name(t?.assignedTechnicianId)} · Test
                Category: {t?.testCategory ? TEST_CATEGORY_LABEL[t.testCategory] : ""}
              </td>
            </tr>
          </tbody>
        </table>

        <h2 className="mb-1 font-bold">TEST Setup Checklist</h2>
        <table className="w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <td className={head}>General</td>
              <td className={cell} colSpan={2}>
                <b>Equipment ID:</b>{" "}
                {job.equipment.map((je) => `${je.equipment.eqtId ?? je.equipment.modelNo}${je.notForAccredited ? " (NOT for accredited results)" : ""}`).join(", ")}
                <br />
                <b>Program File Name:</b> {t?.programFileName}
                <br />
                <b>Calibration date:</b>{" "}
                {job.equipment.map((je) => `${je.equipment.eqtId ?? je.equipment.modelNo}: ${formatDbDate(je.calibrationDateAtUse)} (due ${formatDbDate(je.dueDateAtUse)})`).join("; ")}
                {job.equipment
                  .filter((je) => je.dueBeforePlannedEndReason)
                  .map((je) => (
                    <div key={je.id}>
                      ⚠ {je.equipment.eqtId}: calibration due before Planned End – reason: {je.dueBeforePlannedEndReason}
                    </div>
                  ))}
              </td>
            </tr>
            {(Object.keys(CHECKLIST) as (keyof typeof CHECKLIST)[]).map((cat) =>
              CHECKLIST[cat].map((item, i) => (
                <tr key={item.key} className={t?.testCategory === cat ? "" : "text-slate-400"}>
                  {i === 0 && (
                    <td className={head} rowSpan={3}>
                      {TEST_CATEGORY_LABEL[cat]}
                    </td>
                  )}
                  <td className={cell}>{item.label}</td>
                  <td className={`${cell} w-16 text-center font-semibold`}>{t?.testCategory === cat ? yn(checklist.get(item.key)) : "Y / N"}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
          <div>
            Note: Appendix A - Sample Information and Inspection
            <br />
            Appendix B - ESD Test Information Part.1 and Part.2
          </div>
          <div>
            Perform By : {name(t?.setupPerformedById)}
            <br />
            Verified By : {name(t?.setupVerifiedById)}
            <br />
            Date : {formatDbDate(t?.setupDate)}
          </div>
        </div>
        {job.verifiedAt && (
          <p className="mt-2 text-[11px]">
            JIS verified by {job.verifiedBy?.name} on {formatDateTime(job.verifiedAt)}.
          </p>
        )}
      </section>

      {/* ── Appendix A ── */}
      <section className="mt-8 break-before-page">
        <FormHeader title="APPENDIX A : Product Information and Inspection" page="" />
        {inspectionTable(job.inspectionRows.slice(3))}
        {photos.length > 0 && (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {photos.map((p) => {
              const row = job.inspectionRows.find((r) => r.id === p.inspectionRowId);
              return (
                <figure key={p.id} className="break-inside-avoid">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${p.id}`} alt={p.originalFilename} className="h-32 w-full border border-black object-cover" />
                  <figcaption className="text-[10px]">Sample {row?.no ?? ""} {row?.testUnitId ?? ""}</figcaption>
                </figure>
              );
            })}
          </div>
        )}
        <div className="mt-3 border border-black p-2">
          <b>Monitoring and Observation :</b>
          <div className="min-h-24 whitespace-pre-line">{job.monitoringObservation}</div>
        </div>
        <div className="mt-2 text-right text-[11px]">
          Verified By : {name(job.inspectionVerifiedById)}
          <br />
          Date : {formatDbDate(job.inspectionVerifiedDate)}
        </div>
      </section>

      {/* ── Appendix B ── */}
      {(isEsd || e) && (
        <>
          <section className="mt-8 break-before-page">
            <FormHeader title="APPENDIX B : ESD Test Information (Part.1)" page="" />
            <h3 className="font-bold">TEST PLAN</h3>
            <table className="mb-2 w-full border-collapse">
              <tbody>
                <tr>
                  <td className={head}>Test Method :</td>
                  <td className={cell}>{e?.testMethod}</td>
                  <td className={head}>Impedance Module:</td>
                  <td className={cell}>{e?.impedanceModule}</td>
                </tr>
                <tr>
                  <td className={head}>Operation Mode :</td>
                  <td className={cell}>{e?.operationMode}</td>
                  <td className={head}>Test Setup :</td>
                  <td className={cell}>
                    {e?.testSetup}
                    {e?.testSetupGrounding && ` / ${e.testSetupGrounding}`}
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mb-1 font-semibold">Test Levels (circle the requirement)</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="font-semibold">Contact Discharge (CD)</p>
                {level(CD_LEVELS, e?.cdLevel, e?.cdSpecialKv)}
              </div>
              <div>
                <p className="font-semibold">Air Discharge (AD)</p>
                {level(AD_LEVELS, e?.adLevel, e?.adSpecialKv)}
              </div>
            </div>
            <p className="mt-1 text-[10px]">{LEVEL_X_NOTE}</p>
            <table className="my-2 w-full border-collapse">
              <tbody>
                <tr>
                  <td className={head}>CD No. of Test Point :</td>
                  <td className={cell}>{e?.cdTestPointCount}</td>
                  <td className={head}>AD No. of Test Point :</td>
                  <td className={cell}>{e?.adTestPointCount}</td>
                </tr>
                <tr>
                  <td className={head}>No. of Discharge</td>
                  <td className={cell}>{e?.cdDischargeCount}</td>
                  <td className={head}>No. of Discharge</td>
                  <td className={cell}>{e?.adDischargeCount}</td>
                </tr>
              </tbody>
            </table>
            <h3 className="font-bold">TEST RESULT</h3>
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr>
                  <th className={head} colSpan={2}>
                    Performance Criteria
                  </th>
                  <th className={head} rowSpan={2}>
                    Requirement
                  </th>
                  <th className={head} colSpan={2}>
                    Observation
                  </th>
                </tr>
                <tr>
                  <th className={head}>Class</th>
                  <th className={head}>Criteria</th>
                  <th className={head}>CD Result</th>
                  <th className={head}>AD Result</th>
                </tr>
              </thead>
              <tbody>
                {CRITERIA_CLASSES.map((c) => (
                  <tr key={c}>
                    <td className={`${cell} text-center font-bold`}>{c}</td>
                    <td className={cell}>{CRITERIA_TEXT[c]}</td>
                    <td className={`${cell} text-center`}>{criteria(c)?.requirement === true ? "✔ Required" : criteria(c)?.requirement === false ? "—" : ""}</td>
                    <td className={cell}>{criteria(c)?.cdResult}</td>
                    <td className={cell}>{criteria(c)?.adResult}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 border border-black p-2">
              <b>Observation :</b>
              <div className="min-h-16 whitespace-pre-line">{e?.observation}</div>
            </div>
          </section>
          <section className="mt-8 break-before-page">
            <FormHeader title="APPENDIX B : ESD Test Information (Part.2)" page="" />
            {drawingBlock("ESD_CD_DRAWING", "CD")}
            {drawingBlock("ESD_AD_DRAWING", "AD")}
          </section>
        </>
      )}
    </div>
  );
}
