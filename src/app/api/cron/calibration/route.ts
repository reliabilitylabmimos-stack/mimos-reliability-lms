// Vercel Cron: "0 0 * * *" (08:00 MYT; on the Hobby plan it may run any time in that hour).
// Rejects any request without `Authorization: Bearer ${CRON_SECRET}`.
import { runCalibrationCheck } from "@/lib/calibration/check";
import { cronAuthorized } from "@/lib/cron-auth";
import { todayMyt } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const s = await runCalibrationCheck({ today: todayMyt(), source: "cron" });
  // Counts only in the response/logs: no equipment or customer details.
  return Response.json({
    today: s.today,
    newTriggers: s.newTriggers.length,
    notifications: s.notificationsCreated,
    emailsQueued: s.emailsQueued,
    sent: s.sent,
    failed: s.failed,
  });
}
