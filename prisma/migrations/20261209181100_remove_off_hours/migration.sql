-- DropMaterializedView
DROP MATERIALIZED VIEW "daily_hour_summary";

-- ConvertOffHoursData
UPDATE "TaskTimeEntry" SET "type" = 'WORK', "isBillable" = false WHERE "type" = 'OFF_HOURS';
UPDATE "HourEntry" SET "type" = 'WORK', "isBillable" = false WHERE "type" = 'OFF_HOURS';
UPDATE "UrnikRequest" SET "type" = 'WORK' WHERE "type" = 'OFF_HOURS';
UPDATE "User" SET "trackerSelectedType" = 'WORK' WHERE "trackerSelectedType" = 'OFF_HOURS';
UPDATE "ApiToken" SET "defaultHourType" = 'WORK' WHERE "defaultHourType" = 'OFF_HOURS';

-- DropForeignKey
ALTER TABLE "HourEntry" DROP CONSTRAINT "HourEntry_offHoursWindowId_fkey";

-- DropForeignKey
ALTER TABLE "TaskTimeEntry" DROP CONSTRAINT "TaskTimeEntry_offHoursWindowId_fkey";

-- DropForeignKey
ALTER TABLE "OffHoursWindow" DROP CONSTRAINT "OffHoursWindow_userId_fkey";

-- DropIndex
DROP INDEX "HourEntry_offHoursWindowId_idx";

-- DropIndex
DROP INDEX "TaskTimeEntry_offHoursWindowId_idx";

-- AlterTable
ALTER TABLE "HourEntry" DROP COLUMN "offHoursWindowId";

-- AlterTable
ALTER TABLE "TaskTimeEntry" DROP COLUMN "offHoursWindowId";

-- DropTable
DROP TABLE "OffHoursWindow";

-- AlterEnum
CREATE TYPE "HourType_new" AS ENUM ('WORK', 'VACATION', 'SICK_LEAVE', 'WORK_FROM_HOME', 'BREAK', 'PRIVATE', 'OVERTIME_USE');
ALTER TABLE "HourEntry" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "TaskTimeEntry" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "trackerSelectedType" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "trackerSelectedType" TYPE "HourType_new" USING ("trackerSelectedType"::text::"HourType_new");
ALTER TABLE "ApiToken" ALTER COLUMN "defaultHourType" TYPE "HourType_new" USING ("defaultHourType"::text::"HourType_new");
ALTER TABLE "HourEntry" ALTER COLUMN "type" TYPE "HourType_new" USING ("type"::text::"HourType_new");
ALTER TABLE "TaskTimeEntry" ALTER COLUMN "type" TYPE "HourType_new" USING ("type"::text::"HourType_new");
ALTER TABLE "UrnikRequest" ALTER COLUMN "type" TYPE "HourType_new" USING ("type"::text::"HourType_new");
ALTER TYPE "HourType" RENAME TO "HourType_old";
ALTER TYPE "HourType_new" RENAME TO "HourType";
DROP TYPE "HourType_old";
ALTER TABLE "HourEntry" ALTER COLUMN "type" SET DEFAULT 'WORK';
ALTER TABLE "TaskTimeEntry" ALTER COLUMN "type" SET DEFAULT 'WORK';
ALTER TABLE "User" ALTER COLUMN "trackerSelectedType" SET DEFAULT 'WORK';

-- CreateMaterializedView
CREATE MATERIALIZED VIEW "daily_hour_summary" AS
 WITH date_range AS (
         SELECT DISTINCT "HourEntry"."userId" AS user_id,
            date(("HourEntry".date AT TIME ZONE 'UTC'::text)) AS normalized_date,
            "HourEntry".type
           FROM public."HourEntry"
          WHERE (("HourEntry"."taskId" IS NULL) AND (("HourEntry".type <> ALL (ARRAY['WORK'::public."HourType", 'WORK_FROM_HOME'::public."HourType"])) OR "HourEntry"."isBillable"))
        UNION
         SELECT DISTINCT "TaskTimeEntry"."userId" AS user_id,
            date(("TaskTimeEntry"."startTime" AT TIME ZONE 'UTC'::text)) AS normalized_date,
            "TaskTimeEntry".type
           FROM public."TaskTimeEntry"
          WHERE (("TaskTimeEntry"."endTime" IS NOT NULL) AND ("TaskTimeEntry".duration IS NOT NULL) AND (("TaskTimeEntry".type <> ALL (ARRAY['WORK'::public."HourType", 'WORK_FROM_HOME'::public."HourType"])) OR "TaskTimeEntry"."isBillable"))
        UNION
         SELECT DISTINCT "Request"."userId" AS user_id,
            date((date_in_range.date_in_range AT TIME ZONE 'UTC'::text)) AS normalized_date,
                CASE "Request".type
                    WHEN 'VACATION'::public."RequestType" THEN 'VACATION'::public."HourType"
                    WHEN 'SICK_LEAVE'::public."RequestType" THEN 'SICK_LEAVE'::public."HourType"
                    WHEN 'WORK_FROM_HOME'::public."RequestType" THEN 'WORK_FROM_HOME'::public."HourType"
                    ELSE 'WORK'::public."HourType"
                END AS type
           FROM public."Request",
            LATERAL generate_series("Request"."startDate", "Request"."endDate", '1 day'::interval) date_in_range(date_in_range)
          WHERE (("Request".status = 'APPROVED'::public."RequestStatus") AND ("Request"."affectsHourType" = true) AND ("Request"."cancelledAt" IS NULL) AND (EXTRACT(dow FROM date_in_range.date_in_range) <> ALL (ARRAY[(0)::numeric, (6)::numeric])))
        ), manual_hours AS (
         SELECT "HourEntry"."userId" AS user_id,
            date(("HourEntry".date AT TIME ZONE 'UTC'::text)) AS normalized_date,
            "HourEntry".type,
            COALESCE(sum("HourEntry".hours), (0)::double precision) AS manual_hours
           FROM public."HourEntry"
          WHERE (("HourEntry"."taskId" IS NULL) AND (("HourEntry".type <> ALL (ARRAY['WORK'::public."HourType", 'WORK_FROM_HOME'::public."HourType"])) OR "HourEntry"."isBillable"))
          GROUP BY "HourEntry"."userId", (date(("HourEntry".date AT TIME ZONE 'UTC'::text))), "HourEntry".type
        ), tracked_hours_base AS (
         SELECT s.user_id,
            s.normalized_date,
            s.type,
            COALESCE(sum(EXTRACT(EPOCH FROM (upper(r.rng) - lower(r.rng)))), (0)::numeric) AS tracked_hours_seconds
           FROM ( SELECT "TaskTimeEntry"."userId" AS user_id,
                    date(("TaskTimeEntry"."startTime" AT TIME ZONE 'UTC'::text)) AS normalized_date,
                    "TaskTimeEntry".type,
                    range_agg(tstzrange("TaskTimeEntry"."startTime", "TaskTimeEntry"."endTime", '[)'::text)) AS ranges
                   FROM public."TaskTimeEntry"
                  WHERE (("TaskTimeEntry"."endTime" IS NOT NULL) AND ("TaskTimeEntry".duration IS NOT NULL) AND (("TaskTimeEntry".type <> ALL (ARRAY['WORK'::public."HourType", 'WORK_FROM_HOME'::public."HourType"])) OR "TaskTimeEntry"."isBillable"))
                  GROUP BY 1, 2, 3) s
          CROSS JOIN LATERAL unnest(s.ranges) AS r(rng)
          GROUP BY 1, 2, 3
        ), request_hour_types AS (
         SELECT DISTINCT ON ("Request"."userId", (date((date_in_range.date_in_range AT TIME ZONE 'UTC'::text)))) "Request"."userId" AS user_id,
            date((date_in_range.date_in_range AT TIME ZONE 'UTC'::text)) AS normalized_date,
                CASE "Request".type
                    WHEN 'VACATION'::public."RequestType" THEN 'VACATION'::public."HourType"
                    WHEN 'SICK_LEAVE'::public."RequestType" THEN 'SICK_LEAVE'::public."HourType"
                    WHEN 'WORK_FROM_HOME'::public."RequestType" THEN 'WORK_FROM_HOME'::public."HourType"
                    ELSE 'WORK'::public."HourType"
                END AS hour_type
           FROM public."Request",
            LATERAL generate_series("Request"."startDate", "Request"."endDate", '1 day'::interval) date_in_range(date_in_range)
          WHERE (("Request".status = 'APPROVED'::public."RequestStatus") AND ("Request"."affectsHourType" = true) AND ("Request"."cancelledAt" IS NULL))
          ORDER BY "Request"."userId", (date((date_in_range.date_in_range AT TIME ZONE 'UTC'::text))), "Request"."approvedAt" DESC
        ), all_combinations AS (
         SELECT DISTINCT COALESCE(dr.user_id, mh_1.user_id, th_1.user_id) AS user_id,
            COALESCE(dr.normalized_date, mh_1.normalized_date, th_1.normalized_date) AS normalized_date,
            dr.type
           FROM ((date_range dr
             FULL JOIN manual_hours mh_1 ON (((dr.user_id = mh_1.user_id) AND (dr.normalized_date = mh_1.normalized_date) AND (dr.type = mh_1.type))))
             FULL JOIN tracked_hours_base th_1 ON (((COALESCE(dr.user_id, mh_1.user_id) = th_1.user_id) AND (COALESCE(dr.normalized_date, mh_1.normalized_date) = th_1.normalized_date) AND (dr.type = th_1.type))))
        )
 SELECT gen_random_uuid() AS id,
    ac.user_id AS "userId",
    ac.normalized_date AS date,
    ac.type,
    COALESCE(mh.manual_hours, (0)::double precision) AS "manualHours",
    COALESCE(th.tracked_hours_seconds, (0)::numeric) AS "trackedHours",
    (COALESCE(mh.manual_hours, (0)::double precision) + (COALESCE(th.tracked_hours_seconds, (0)::numeric))::double precision) AS "totalHours",
    now() AS "createdAt",
    now() AS "updatedAt"
   FROM (((all_combinations ac
     LEFT JOIN manual_hours mh ON (((ac.user_id = mh.user_id) AND (ac.normalized_date = mh.normalized_date) AND (ac.type = mh.type))))
     LEFT JOIN tracked_hours_base th ON (((ac.user_id = th.user_id) AND (ac.normalized_date = th.normalized_date) AND (ac.type = th.type))))
     LEFT JOIN request_hour_types rht ON (((ac.user_id = rht.user_id) AND (ac.normalized_date = rht.normalized_date))))
  WHERE ((COALESCE(mh.manual_hours, (0)::double precision) > (0)::double precision) OR (COALESCE(th.tracked_hours_seconds, (0)::numeric) > (0)::numeric))
  WITH NO DATA;

CREATE UNIQUE INDEX "daily_hour_summary_unique" ON "daily_hour_summary" ("userId", "date", "type");

REFRESH MATERIALIZED VIEW "daily_hour_summary";
