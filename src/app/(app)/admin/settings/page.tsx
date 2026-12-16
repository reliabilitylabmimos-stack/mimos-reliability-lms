import { Card, CardTitle } from "@/components/ui";
import { demoJobCount, MAX_DEMO_JOBS } from "@/lib/demo";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { DemoControls } from "./demo-controls";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  await requireUser("ADMIN");
  const [settings, demoCount] = await Promise.all([getSettings(), demoJobCount()]);
  return (
    <div className="max-w-2xl space-y-6">
      <Card>
        <CardTitle>Settings</CardTitle>
        <SettingsForm jobNoPattern={settings.jobNoPattern} allowedEmailDomains={settings.allowedEmailDomains.join(", ")} />
      </Card>
      <Card>
        <CardTitle>Demo data</CardTitle>
        <p className="mb-3 text-sm text-muted-foreground">
          Up to {MAX_DEMO_JOBS} sample jobs (Job No. DEMO-nn, client DEMO-CLIENT-n), flagged as demo, dated around today and using real equipment. They show the
          schedule&apos;s states, a double-booking and a calibration expiry. Deleting removes them permanently; real jobs are never touched.
        </p>
        <DemoControls count={demoCount} />
      </Card>
    </div>
  );
}
