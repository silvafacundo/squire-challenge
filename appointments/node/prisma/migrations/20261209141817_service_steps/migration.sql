-- CreateEnum
CREATE TYPE "step_kind" AS ENUM ('busy', 'free');

-- CreateTable
CREATE TABLE "service_steps" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "step_kind" NOT NULL,
    "duration_min" INTEGER NOT NULL,

    CONSTRAINT "service_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_segments" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "kind" "step_kind" NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointment_segments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_steps_service_id_position_key" ON "service_steps"("service_id", "position");

-- CreateIndex
CREATE INDEX "appointment_segments_appointment_id_idx" ON "appointment_segments"("appointment_id");

-- CreateIndex
CREATE INDEX "appointment_segments_staff_id_start_at_idx" ON "appointment_segments"("staff_id", "start_at");

-- AddForeignKey
ALTER TABLE "service_steps" ADD CONSTRAINT "service_steps_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_segments" ADD CONSTRAINT "appointment_segments_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_segments" ADD CONSTRAINT "appointment_segments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written below this line. Prisma cannot model these statements.

-- AddCheckConstraint
ALTER TABLE "service_steps" ADD CONSTRAINT "service_steps_duration_positive" CHECK ("duration_min" > 0);
ALTER TABLE "service_steps" ADD CONSTRAINT "service_steps_position_not_negative" CHECK ("position" >= 0);
ALTER TABLE "appointment_segments" ADD CONSTRAINT "appointment_segments_end_after_start" CHECK ("end_at" > "start_at");

-- Backfill: each existing service gets one busy step for its full duration.
INSERT INTO "service_steps" ("id", "service_id", "position", "kind", "duration_min")
SELECT gen_random_uuid(), "id", 0, 'busy', "duration_min" FROM "services";

-- Backfill: each booked appointment gets one busy segment for its full span.
-- Cancelled appointments get no segments, because they do not block time.
INSERT INTO "appointment_segments" ("id", "appointment_id", "staff_id", "kind", "start_at", "end_at")
SELECT gen_random_uuid(), "id", "staff_id", 'busy', "start_at", "end_at" FROM "appointments" WHERE "status" = 'booked';

-- AddExclusionConstraint: busy segments of one staff member cannot overlap.
-- The ranges are half-open, so a segment can start when another one ends.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "appointment_segments" ADD CONSTRAINT "appointment_segments_no_busy_overlap"
  EXCLUDE USING gist ("staff_id" WITH =, tstzrange("start_at", "end_at") WITH &&)
  WHERE ("kind" = 'busy');
