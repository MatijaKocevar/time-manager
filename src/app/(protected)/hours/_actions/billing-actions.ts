"use server"

import { fromZonedTime } from "date-fns-tz"
import { requireAuth } from "@/lib/auth-helpers"
import { prisma } from "@/lib/prisma"
import { validateInput } from "@/lib/validation"
import { APP_TIMEZONE } from "@/lib/utils"
import { refreshDailyHourSummaryInTransaction } from "@/lib/materialized-views"
import { revalidateTimerPaths } from "@/lib/timer-utils"
import {
    BillingRangeSchema,
    type BillingApplyResult,
    type BillingPreviewResult,
    type BillingRangeInput,
    type BillingSegment,
} from "../_schemas/billing-schemas"

interface BillingWindowRange {
    start: Date
    end: Date
}

async function getUserTimeZone(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
    })

    return user?.timeZone || APP_TIMEZONE
}

function buildWindowRange(
    date: string,
    from: string,
    to: string,
    timeZone: string
): BillingWindowRange {
    const [year, month, day] = date.split("-").map(Number)
    const [fromHour, fromMinute] = from.split(":").map(Number)
    const [toHour, toMinute] = to.split(":").map(Number)

    const sameDayEnd = toHour * 60 + toMinute > fromHour * 60 + fromMinute

    return {
        start: fromZonedTime(new Date(year, month - 1, day, fromHour, fromMinute, 0, 0), timeZone),
        end: fromZonedTime(
            new Date(year, month - 1, sameDayEnd ? day : day + 1, toHour, toMinute, 0, 0),
            timeZone
        ),
    }
}

export async function getBillingPreview(input: BillingRangeInput): Promise<BillingPreviewResult> {
    try {
        const session = await requireAuth()
        const validation = validateInput(BillingRangeSchema, input)

        if (!validation.success) {
            return { error: validation.error }
        }

        const { date, from, to, taskId } = validation.data

        if (from >= to) {
            return { error: "End time must be after start time" }
        }

        const timeZone = await getUserTimeZone(session.user.id)
        const range = buildWindowRange(date, from, to, timeZone)
        const now = new Date()

        if (range.start < now) {
            const activeTimer = await prisma.taskTimeEntry.findFirst({
                where: {
                    userId: session.user.id,
                    endTime: null,
                    startTime: { lt: range.end },
                    ...(taskId ? { taskId } : {}),
                },
                select: { id: true },
            })

            if (activeTimer) {
                return { error: "Stop the running timer before applying" }
            }
        }

        const entries = await prisma.taskTimeEntry.findMany({
            where: {
                userId: session.user.id,
                startTime: { lt: range.end },
                endTime: { gt: range.start },
                ...(taskId ? { taskId } : {}),
            },
            orderBy: { startTime: "asc" },
            select: {
                id: true,
                taskId: true,
                startTime: true,
                endTime: true,
                duration: true,
                isBillable: true,
                task: {
                    select: { title: true },
                },
            },
        })

        const segments: BillingSegment[] = []
        let totalInsideSeconds = 0

        for (const entry of entries) {
            if (!entry.endTime) {
                continue
            }

            const entryStart = entry.startTime.getTime()
            const entryEnd = entry.endTime.getTime()
            const overlapStart = Math.max(entryStart, range.start.getTime())
            const overlapEnd = Math.min(entryEnd, range.end.getTime())

            if (overlapStart >= overlapEnd) {
                continue
            }

            const insideSeconds = Math.round((overlapEnd - overlapStart) / 1000)
            const isPartial = overlapStart > entryStart || overlapEnd < entryEnd

            totalInsideSeconds += insideSeconds

            segments.push({
                id: entry.id,
                taskId: entry.taskId,
                taskTitle: entry.task.title,
                startTime: new Date(overlapStart),
                endTime: new Date(overlapEnd),
                durationSeconds: insideSeconds,
                currentBillable: entry.isBillable,
                insideSeconds,
                action: isPartial ? "split" : "set",
            })
        }

        return {
            data: {
                rangeStart: range.start,
                rangeEnd: range.end,
                segments,
                totals: {
                    seconds: totalInsideSeconds,
                },
            },
        }
    } catch (error) {
        return { error: error instanceof Error ? error.message : "Failed to load preview" }
    }
}

export async function applyBillingRange(input: BillingRangeInput): Promise<BillingApplyResult> {
    try {
        const session = await requireAuth()
        const validation = validateInput(BillingRangeSchema, input)

        if (!validation.success) {
            return { error: validation.error }
        }

        const { date, from, to, taskId, isBillable } = validation.data

        if (from >= to) {
            return { error: "End time must be after start time" }
        }

        const timeZone = await getUserTimeZone(session.user.id)
        const range = buildWindowRange(date, from, to, timeZone)
        const now = new Date()

        const result = await prisma.$transaction(async (tx) => {
            if (range.start < now) {
                const activeTimer = await tx.taskTimeEntry.findFirst({
                    where: {
                        userId: session.user.id,
                        endTime: null,
                        startTime: { lt: range.end },
                        ...(taskId ? { taskId } : {}),
                    },
                    select: { id: true },
                })

                if (activeTimer) {
                    throw new Error("Stop the running timer before applying")
                }
            }

            const entries = await tx.taskTimeEntry.findMany({
                where: {
                    userId: session.user.id,
                    startTime: { lt: range.end },
                    endTime: { gt: range.start },
                    ...(taskId ? { taskId } : {}),
                },
                orderBy: { startTime: "asc" },
            })

            let updated = 0
            let created = 0
            let totalSeconds = 0

            for (const entry of entries) {
                if (!entry.endTime) {
                    continue
                }

                const entryStart = entry.startTime.getTime()
                const entryEnd = entry.endTime.getTime()
                const overlapStart = Math.max(entryStart, range.start.getTime())
                const overlapEnd = Math.min(entryEnd, range.end.getTime())

                if (overlapStart >= overlapEnd) {
                    continue
                }

                const insideSeconds = Math.round((overlapEnd - overlapStart) / 1000)
                const startsBefore = overlapStart > entryStart
                const endsAfter = overlapEnd < entryEnd

                totalSeconds += insideSeconds

                if (!startsBefore && !endsAfter) {
                    if (entry.isBillable !== isBillable) {
                        await tx.taskTimeEntry.update({
                            where: { id: entry.id },
                            data: { isBillable },
                        })
                    }

                    updated += 1
                    continue
                }

                if (!startsBefore) {
                    await tx.taskTimeEntry.update({
                        where: { id: entry.id },
                        data: {
                            endTime: new Date(overlapEnd),
                            duration: insideSeconds,
                            isBillable,
                        },
                    })
                    updated += 1

                    await tx.taskTimeEntry.create({
                        data: {
                            taskId: entry.taskId,
                            userId: session.user.id,
                            startTime: new Date(overlapEnd),
                            endTime: entry.endTime,
                            duration: Math.round((entryEnd - overlapEnd) / 1000),
                            type: entry.type,
                            isBillable: entry.isBillable,
                        },
                    })
                    created += 1
                    continue
                }

                if (!endsAfter) {
                    await tx.taskTimeEntry.update({
                        where: { id: entry.id },
                        data: {
                            endTime: new Date(overlapStart),
                            duration: Math.round((overlapStart - entryStart) / 1000),
                        },
                    })
                    updated += 1

                    await tx.taskTimeEntry.create({
                        data: {
                            taskId: entry.taskId,
                            userId: session.user.id,
                            startTime: new Date(overlapStart),
                            endTime: entry.endTime,
                            duration: insideSeconds,
                            type: entry.type,
                            isBillable,
                        },
                    })
                    created += 1
                    continue
                }

                await tx.taskTimeEntry.update({
                    where: { id: entry.id },
                    data: {
                        endTime: new Date(overlapStart),
                        duration: Math.round((overlapStart - entryStart) / 1000),
                    },
                })
                updated += 1

                await tx.taskTimeEntry.create({
                    data: {
                        taskId: entry.taskId,
                        userId: session.user.id,
                        startTime: new Date(overlapStart),
                        endTime: new Date(overlapEnd),
                        duration: insideSeconds,
                        type: entry.type,
                        isBillable,
                    },
                })
                created += 1

                await tx.taskTimeEntry.create({
                    data: {
                        taskId: entry.taskId,
                        userId: session.user.id,
                        startTime: new Date(overlapEnd),
                        endTime: entry.endTime,
                        duration: Math.round((entryEnd - overlapEnd) / 1000),
                        type: entry.type,
                        isBillable: entry.isBillable,
                    },
                })
                created += 1
            }

            await refreshDailyHourSummaryInTransaction(tx)

            return { updated, created, seconds: totalSeconds }
        })

        await revalidateTimerPaths()

        return { data: result }
    } catch (error) {
        return { error: error instanceof Error ? error.message : "Failed to apply billing range" }
    }
}
