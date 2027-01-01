-- ValidCheck event platform.
--
-- Additive only: new tables, new indexes, and row level security. No existing
-- column or row is changed, so the previous release keeps working against a
-- migrated database, and the new release runs in a reduced "basic" mode against
-- an unmigrated one.

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('CONFIRMED', 'WAITLISTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "EventSettings" (
    "checkInPageId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "selfCheckIn" BOOLEAN NOT NULL DEFAULT true,
    "allowReentry" BOOLEAN NOT NULL DEFAULT true,
    "waitlistEnabled" BOOLEAN NOT NULL DEFAULT false,
    "sendConfirmations" BOOLEAN NOT NULL DEFAULT false,
    "questions" JSONB NOT NULL DEFAULT '[]',
    "consentText" TEXT,
    "retentionDays" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventSettings_pkey" PRIMARY KEY ("checkInPageId")
);

-- CreateTable
CREATE TABLE "TicketType" (
    "id" TEXT NOT NULL,
    "checkInPageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TicketType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Registration" (
    "id" TEXT NOT NULL,
    "checkInPageId" TEXT NOT NULL,
    "attendeeId" TEXT NOT NULL,
    "ticketTypeId" TEXT,
    "code" TEXT NOT NULL,
    "status" "RegistrationStatus" NOT NULL DEFAULT 'CONFIRMED',
    "source" TEXT NOT NULL DEFAULT 'SELF',
    "answers" JSONB NOT NULL DEFAULT '{}',
    "consentText" TEXT,
    "consentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Registration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckInDetail" (
    "checkInId" TEXT NOT NULL,
    "sessionKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "actor" TEXT,
    "clientId" TEXT,
    "checkedOutAt" TIMESTAMP(3),

    CONSTRAINT "CheckInDetail_pkey" PRIMARY KEY ("checkInId")
);

-- CreateTable
CREATE TABLE "AccessLink" (
    "id" TEXT NOT NULL,
    "checkInPageId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventMember" (
    "checkInPageId" TEXT NOT NULL,
    "organizerId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventMember_pkey" PRIMARY KEY ("checkInPageId","organizerId")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "TicketType_checkInPageId_name_key" ON "TicketType"("checkInPageId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_code_key" ON "Registration"("code");

-- CreateIndex
CREATE INDEX "Registration_checkInPageId_status_createdAt_idx" ON "Registration"("checkInPageId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Registration_attendeeId_idx" ON "Registration"("attendeeId");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_checkInPageId_attendeeId_key" ON "Registration"("checkInPageId", "attendeeId");

-- CreateIndex
CREATE UNIQUE INDEX "CheckInDetail_clientId_key" ON "CheckInDetail"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "AccessLink_tokenHash_key" ON "AccessLink"("tokenHash");

-- CreateIndex
CREATE INDEX "AccessLink_checkInPageId_idx" ON "AccessLink"("checkInPageId");

-- CreateIndex
CREATE INDEX "EventMember_organizerId_idx" ON "EventMember"("organizerId");

-- CreateIndex
CREATE INDEX "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");

-- CreateIndex
CREATE INDEX "AuditLog_organizerId_createdAt_idx" ON "AuditLog"("organizerId", "createdAt");

-- CreateIndex
CREATE INDEX "CheckIn_checkInPageId_checkedInAt_idx" ON "CheckIn"("checkInPageId", "checkedInAt");

-- CreateIndex
CREATE INDEX "CheckIn_attendeeId_idx" ON "CheckIn"("attendeeId");

-- AddForeignKey
ALTER TABLE "EventSettings" ADD CONSTRAINT "EventSettings_checkInPageId_fkey" FOREIGN KEY ("checkInPageId") REFERENCES "CheckInPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_checkInPageId_fkey" FOREIGN KEY ("checkInPageId") REFERENCES "CheckInPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_checkInPageId_fkey" FOREIGN KEY ("checkInPageId") REFERENCES "CheckInPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_attendeeId_fkey" FOREIGN KEY ("attendeeId") REFERENCES "Attendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckInDetail" ADD CONSTRAINT "CheckInDetail_checkInId_fkey" FOREIGN KEY ("checkInId") REFERENCES "CheckIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_checkInPageId_fkey" FOREIGN KEY ("checkInPageId") REFERENCES "CheckInPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventMember" ADD CONSTRAINT "EventMember_checkInPageId_fkey" FOREIGN KEY ("checkInPageId") REFERENCES "CheckInPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventMember" ADD CONSTRAINT "EventMember_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "Organizer"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row level security with no policies.
-- Supabase publishes every table in "public" through its Data API. Without RLS,
-- anyone holding the project's publishable key could read attendee details
-- straight from it. The app connects as the table owner, which RLS does not
-- restrict, so nothing changes for the app itself.
ALTER TABLE "Organizer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckInPage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Attendee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SessionCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EventSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TicketType" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Registration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckInDetail" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccessLink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EventMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RateLimit" ENABLE ROW LEVEL SECURITY;
