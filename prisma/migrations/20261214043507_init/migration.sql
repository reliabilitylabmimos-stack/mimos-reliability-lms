-- CreateEnum
CREATE TYPE "Role" AS ENUM ('TECHNICIAN', 'ENGINEER', 'LAB_MANAGER', 'ADMIN');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('DRAFT', 'REGISTERED', 'SAMPLE_RECEIVED', 'IN_TEST', 'TEST_COMPLETED', 'VERIFIED', 'CLOSED', 'ON_HOLD', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TestCategory" AS ENUM ('CLIMATIC', 'ESD', 'XENON', 'SALT_SPRAY', 'VIBRATION', 'OTHER');

-- CreateEnum
CREATE TYPE "EquipmentType" AS ENUM ('EQUIPMENT', 'TOOL');

-- CreateEnum
CREATE TYPE "EquipmentStatus" AS ENUM ('ACTIVE', 'UNDER_MAINTENANCE', 'NOT_IN_USE', 'CALIBRATION_IN_PROGRESS', 'ENGINEERING_USE_ONLY', 'NO_CALIBRATION_REQUIRED');

-- CreateEnum
CREATE TYPE "IsoScope" AS ENUM ('ISO_SCOPE', 'NOT_ISO_SCOPE', 'NOT_STATED');

-- CreateEnum
CREATE TYPE "AvailabilityMode" AS ENUM ('CONTINUOUS_24H', 'WORKING_DAYS_8H');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('INSPECTION_PHOTO', 'ESD_CD_DRAWING', 'ESD_AD_DRAWING', 'CALIBRATION_CERTIFICATE');

-- CreateEnum
CREATE TYPE "DischargeType" AS ENUM ('CD', 'AD');

-- CreateEnum
CREATE TYPE "Polarity" AS ENUM ('POSITIVE', 'NEGATIVE', 'BOTH');

-- CreateEnum
CREATE TYPE "CriteriaClass" AS ENUM ('A', 'B', 'C', 'D');

-- CreateEnum
CREATE TYPE "CalibrationSource" AS ENUM ('IMPORT', 'MANUAL');

-- CreateEnum
CREATE TYPE "CalibrationTriggerType" AS ENUM ('DAYS_30', 'DAYS_14', 'DAYS_7', 'DUE_DATE', 'OVERDUE_WEEKLY');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('PREVIEW', 'COMMITTED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "ImportIssueSeverity" AS ENUM ('ERROR', 'WARNING', 'INFO');

-- CreateEnum
CREATE TYPE "ImportIssueResolution" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "role" "Role" NOT NULL DEFAULT 'TECHNICIAN',
    "passwordHash" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedAt" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "jobNo" TEXT,
    "poNo" TEXT,
    "clientId" TEXT,
    "submissionDate" DATE,
    "productDescription" TEXT,
    "quantity" INTEGER,
    "dimensionMm" TEXT,
    "weightKg" DECIMAL(12,3),
    "status" "JobStatus" NOT NULL DEFAULT 'DRAFT',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "monitoringObservation" TEXT,
    "inspectionVerifiedById" TEXT,
    "inspectionVerifiedDate" DATE,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "statusBeforeHold" "JobStatus",
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionRow" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "testHour" TEXT,
    "date" DATE,
    "no" TEXT,
    "clientUnitId" TEXT,
    "testUnitId" TEXT,
    "labTempC" DECIMAL(6,2),
    "labHumidityRh" DECIMAL(6,2),
    "pictureTaken" BOOLEAN,
    "inspectionVisual" TEXT,
    "inspectionFunctional" TEXT,
    "performedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "InspectionRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestInfo" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "testName" TEXT,
    "testMethod" TEXT,
    "testParameter" TEXT,
    "specialInstruction" TEXT,
    "testStart" TIMESTAMP(3),
    "testEnd" TIMESTAMP(3),
    "plannedStart" TIMESTAMP(3),
    "plannedEnd" TIMESTAMP(3),
    "assignedTechnicianId" TEXT,
    "testCategory" "TestCategory",
    "programFileName" TEXT,
    "setupPerformedById" TEXT,
    "setupVerifiedById" TEXT,
    "setupDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestInfo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobEquipment" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "calibrationDateAtUse" DATE,
    "dueDateAtUse" DATE,
    "dueBeforePlannedEndReason" TEXT,
    "notForAccredited" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "JobEquipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistItem" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "category" "TestCategory" NOT NULL,
    "itemKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" BOOLEAN,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EsdPlan" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "testMethod" TEXT DEFAULT 'IEC 61000-4-2',
    "impedanceModule" TEXT DEFAULT '330 Ohm / 150 pF',
    "operationMode" TEXT,
    "testSetup" TEXT,
    "cdLevel" TEXT,
    "cdSpecialKv" DECIMAL(8,2),
    "adLevel" TEXT,
    "adSpecialKv" DECIMAL(8,2),
    "cdTestPointCount" INTEGER,
    "adTestPointCount" INTEGER,
    "cdDischargeCount" INTEGER,
    "adDischargeCount" INTEGER,
    "observation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EsdPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EsdCriteriaResult" (
    "id" TEXT NOT NULL,
    "esdPlanId" TEXT NOT NULL,
    "class" "CriteriaClass" NOT NULL,
    "requirement" BOOLEAN,
    "cdResult" TEXT,
    "adResult" TEXT,

    CONSTRAINT "EsdCriteriaResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestPoint" (
    "id" TEXT NOT NULL,
    "attachmentId" TEXT NOT NULL,
    "type" "DischargeType" NOT NULL,
    "number" INTEGER NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "location" TEXT,
    "voltageKv" DECIMAL(8,2),
    "polarity" "Polarity",
    "resultClass" "CriteriaClass",
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "TestPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "blobPathname" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "previewBlobPathname" TEXT,
    "jobId" TEXT,
    "inspectionRowId" TEXT,
    "equipmentId" TEXT,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" TEXT NOT NULL,
    "importKey" TEXT NOT NULL,
    "eqtId" TEXT,
    "type" "EquipmentType" NOT NULL,
    "parentId" TEXT,
    "sourceSheet" TEXT,
    "sourceRow" INTEGER,
    "sourceNo" TEXT,
    "manufacturer" TEXT,
    "name" TEXT,
    "modelNo" TEXT,
    "description" TEXT,
    "calibrationDate" DATE,
    "dueDate" DATE,
    "intervalYears" DECIMAL(4,1),
    "remarks" TEXT,
    "calibratedVia" TEXT,
    "isoScope" "IsoScope" NOT NULL DEFAULT 'NOT_STATED',
    "status" "EquipmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "ownerId" TEXT,
    "availabilityMode" "AvailabilityMode" NOT NULL DEFAULT 'WORKING_DAYS_8H',
    "hoursPerDay" DECIMAL(4,1),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentStatusHistory" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "status" "EquipmentStatus" NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalibrationRecord" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "calibrationDate" DATE,
    "dueDate" DATE,
    "intervalYears" DECIMAL(4,1),
    "dueDateOverrideReason" TEXT,
    "certificateId" TEXT,
    "source" "CalibrationSource" NOT NULL,
    "importBatchId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,

    CONSTRAINT "CalibrationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentRecipient" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT,
    "userId" TEXT,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "EquipmentRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'PREVIEW',
    "parsedRows" JSONB NOT NULL,
    "summary" JSONB,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportIssue" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "severity" "ImportIssueSeverity" NOT NULL,
    "sheet" TEXT NOT NULL,
    "row" INTEGER NOT NULL,
    "itemKey" TEXT NOT NULL,
    "eqtId" TEXT,
    "message" TEXT NOT NULL,
    "detail" JSONB,
    "resolution" "ImportIssueResolution" NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "resolutionValue" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ImportIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalibrationTrigger" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "triggerType" "CalibrationTriggerType" NOT NULL,
    "overdueWeek" INTEGER NOT NULL DEFAULT 0,
    "triggerDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalibrationTrigger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailOutbox" (
    "id" TEXT NOT NULL,
    "digestKey" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "recipientUserId" TEXT,
    "subject" TEXT NOT NULL,
    "textBody" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailLog" (
    "id" TEXT NOT NULL,
    "outboxId" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "smtpResponse" TEXT,
    "items" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changes" JSONB,
    "reason" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PublicHoliday" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PublicHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Job_jobNo_key" ON "Job"("jobNo");

-- CreateIndex
CREATE INDEX "Job_status_idx" ON "Job"("status");

-- CreateIndex
CREATE INDEX "Job_isDemo_idx" ON "Job"("isDemo");

-- CreateIndex
CREATE INDEX "InspectionRow_jobId_idx" ON "InspectionRow"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "TestInfo_jobId_key" ON "TestInfo"("jobId");

-- CreateIndex
CREATE INDEX "TestInfo_plannedStart_idx" ON "TestInfo"("plannedStart");

-- CreateIndex
CREATE INDEX "TestInfo_testStart_idx" ON "TestInfo"("testStart");

-- CreateIndex
CREATE INDEX "JobEquipment_equipmentId_idx" ON "JobEquipment"("equipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "JobEquipment_jobId_equipmentId_key" ON "JobEquipment"("jobId", "equipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistItem_jobId_itemKey_key" ON "ChecklistItem"("jobId", "itemKey");

-- CreateIndex
CREATE UNIQUE INDEX "EsdPlan_jobId_key" ON "EsdPlan"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "EsdCriteriaResult_esdPlanId_class_key" ON "EsdCriteriaResult"("esdPlanId", "class");

-- CreateIndex
CREATE INDEX "TestPoint_attachmentId_idx" ON "TestPoint"("attachmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_blobPathname_key" ON "Attachment"("blobPathname");

-- CreateIndex
CREATE INDEX "Attachment_jobId_idx" ON "Attachment"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_importKey_key" ON "Equipment"("importKey");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_eqtId_key" ON "Equipment"("eqtId");

-- CreateIndex
CREATE INDEX "Equipment_dueDate_idx" ON "Equipment"("dueDate");

-- CreateIndex
CREATE INDEX "EquipmentStatusHistory_equipmentId_fromDate_idx" ON "EquipmentStatusHistory"("equipmentId", "fromDate");

-- CreateIndex
CREATE UNIQUE INDEX "CalibrationRecord_certificateId_key" ON "CalibrationRecord"("certificateId");

-- CreateIndex
CREATE INDEX "CalibrationRecord_equipmentId_createdAt_idx" ON "CalibrationRecord"("equipmentId", "createdAt");

-- CreateIndex
CREATE INDEX "EquipmentRecipient_equipmentId_idx" ON "EquipmentRecipient"("equipmentId");

-- CreateIndex
CREATE INDEX "ImportIssue_batchId_idx" ON "ImportIssue"("batchId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "CalibrationTrigger_equipmentId_dueDate_triggerType_overdueW_key" ON "CalibrationTrigger"("equipmentId", "dueDate", "triggerType", "overdueWeek");

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_digestKey_key" ON "EmailOutbox"("digestKey");

-- CreateIndex
CREATE INDEX "EmailOutbox_status_createdAt_idx" ON "EmailOutbox"("status", "createdAt");

-- CreateIndex
CREATE INDEX "EmailLog_outboxId_idx" ON "EmailLog"("outboxId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PublicHoliday_date_key" ON "PublicHoliday"("date");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_inspectionVerifiedById_fkey" FOREIGN KEY ("inspectionVerifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionRow" ADD CONSTRAINT "InspectionRow_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionRow" ADD CONSTRAINT "InspectionRow_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestInfo" ADD CONSTRAINT "TestInfo_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestInfo" ADD CONSTRAINT "TestInfo_assignedTechnicianId_fkey" FOREIGN KEY ("assignedTechnicianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestInfo" ADD CONSTRAINT "TestInfo_setupPerformedById_fkey" FOREIGN KEY ("setupPerformedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestInfo" ADD CONSTRAINT "TestInfo_setupVerifiedById_fkey" FOREIGN KEY ("setupVerifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobEquipment" ADD CONSTRAINT "JobEquipment_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobEquipment" ADD CONSTRAINT "JobEquipment_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EsdPlan" ADD CONSTRAINT "EsdPlan_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EsdCriteriaResult" ADD CONSTRAINT "EsdCriteriaResult_esdPlanId_fkey" FOREIGN KEY ("esdPlanId") REFERENCES "EsdPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestPoint" ADD CONSTRAINT "TestPoint_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_inspectionRowId_fkey" FOREIGN KEY ("inspectionRowId") REFERENCES "InspectionRow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentStatusHistory" ADD CONSTRAINT "EquipmentStatusHistory_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalibrationRecord" ADD CONSTRAINT "CalibrationRecord_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalibrationRecord" ADD CONSTRAINT "CalibrationRecord_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "Attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalibrationRecord" ADD CONSTRAINT "CalibrationRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentRecipient" ADD CONSTRAINT "EquipmentRecipient_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentRecipient" ADD CONSTRAINT "EquipmentRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportIssue" ADD CONSTRAINT "ImportIssue_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportIssue" ADD CONSTRAINT "ImportIssue_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalibrationTrigger" ADD CONSTRAINT "CalibrationTrigger_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_outboxId_fkey" FOREIGN KEY ("outboxId") REFERENCES "EmailOutbox"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
