import type { HourType } from "@/../../prisma/generated/client"

export const WORK_HOUR_TYPES: HourType[] = ["WORK", "WORK_FROM_HOME", "VACATION", "SICK_LEAVE"]

export const NON_WORK_HOUR_TYPES: HourType[] = ["BREAK", "PRIVATE", "OVERTIME_USE"]

export function countsTowardWorkHours(type: HourType, isBillable = true): boolean {
    if (type === "VACATION" || type === "SICK_LEAVE") {
        return true
    }

    if (type === "WORK" || type === "WORK_FROM_HOME") {
        return isBillable
    }

    return false
}
