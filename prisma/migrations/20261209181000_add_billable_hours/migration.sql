-- AlterTable
ALTER TABLE "HourEntry" ADD COLUMN "isBillable" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "TaskTimeEntry" ADD COLUMN "isBillable" BOOLEAN NOT NULL DEFAULT true;
