-- JIS step 5 Monitoring: "Perform By" (Verified By / Date reuse the existing columns). Additive.
ALTER TABLE "Job" ADD COLUMN "monitoringPerformedById" TEXT;
ALTER TABLE "Job" ADD CONSTRAINT "Job_monitoringPerformedById_fkey" FOREIGN KEY ("monitoringPerformedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
