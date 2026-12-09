"use server"

import { requireAuth } from "@/lib/auth-helpers"
import { getDayBoundsInTimeZone, APP_TIMEZONE } from "@/lib/utils"
import { prisma } from "@/lib/prisma"
import { resolveActiveRequestHourType, unionSeconds } from "@/lib/request-hour-type"
import type { HourType } from "@/../../prisma/generated/client"
import type { TaskDisplay } from "@/app/(protected)/tasks/_schemas/task-schemas"
import { TASK_STATUS } from "@/app/(protected)/tasks/_constants/task-statuses"

export async function getInProgressTasksForTracker(): Promise<TaskDisplay[]> {
    try {
        const session = await requireAuth()

        const [tasks, latestEntries] = await Promise.all([
            prisma.task.findMany({
                where: {
                    userId: session.user.id,
                    status: TASK_STATUS.IN_PROGRESS,
                    isSystemTask: false,
                },
                select: {
                    id: true,
                    userId: true,
                    listId: true,
                    title: true,
                    description: true,
                    status: true,
                    parentId: true,
                    order: true,
                    isExpanded: true,
                    isSystemTask: true,
                    createdAt: true,
                    updatedAt: true,
                    list: {
                        select: {
                            name: true,
                            color: true,
                            icon: true,
                            isPrivate: true,
                        },
                    },
                },
            }),
            prisma.taskTimeEntry.groupBy({
                by: ["taskId"],
                where: {
                    userId: session.user.id,
                    task: {
                        status: TASK_STATUS.IN_PROGRESS,
                        isSystemTask: false,
                    },
                },
                _max: {
                    startTime: true,
                },
            }),
        ])

        const latestEntryMap = new Map(latestEntries.map((e) => [e.taskId, e._max.startTime]))

        const taskDisplays: TaskDisplay[] = tasks.map((task) => {
            const { list, ...taskData } = task
            return {
                ...taskData,
                listName: list?.name ?? null,
                listColor: list?.color ?? null,
                listIcon: list?.icon ?? null,
                listIsPrivate: list?.isPrivate ?? null,
            }
        })

        return taskDisplays.sort((a, b) => {
            const aList = a.listName ?? ""
            const bList = b.listName ?? ""
            if (aList !== bList) return aList.localeCompare(bList)

            const aLatest = latestEntryMap.get(a.id)
            const bLatest = latestEntryMap.get(b.id)
            if (aLatest && bLatest) return bLatest.getTime() - aLatest.getTime()
            if (aLatest) return -1
            if (bLatest) return 1
            return a.title.localeCompare(b.title)
        })
    } catch {
        return []
    }
}

export async function getLastTimeEntryToday(): Promise<{
    type: HourType
    taskId: string
} | null> {
    try {
        const session = await requireAuth()

        const user = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { timeZone: true },
        })

        const { start: today } = getDayBoundsInTimeZone(user?.timeZone || APP_TIMEZONE)

        const lastEntry = await prisma.taskTimeEntry.findFirst({
            where: {
                userId: session.user.id,
                startTime: { gte: today },
            },
            orderBy: { startTime: "desc" },
            select: { type: true, taskId: true },
        })

        return lastEntry ?? null
    } catch {
        return null
    }
}

export async function getTrackerPreferences() {
    try {
        const session = await requireAuth()

        const user = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: {
                trackerSelectedType: true,
                trackerSelectedTaskId: true,
            },
        })

        return {
            selectedType: user?.trackerSelectedType ?? "WORK",
            selectedTaskId: user?.trackerSelectedTaskId ?? null,
        }
    } catch {
        return {
            selectedType: "WORK" as HourType,
            selectedTaskId: null,
        }
    }
}

export async function saveTrackerPreferences(
    selectedType: HourType,
    selectedTaskId: string | null
) {
    try {
        const session = await requireAuth()

        await prisma.user.update({
            where: { id: session.user.id },
            data: {
                trackerSelectedType: selectedType,
                trackerSelectedTaskId: selectedTaskId,
            },
        })

        return { success: true }
    } catch {
        return { success: false, error: "Failed to save preferences" }
    }
}

export async function getGeneralWorkTask() {
    try {
        const session = await requireAuth()

        const generalTask = await prisma.task.findFirst({
            where: {
                userId: session.user.id,
                title: "System: General Work",
                isSystemTask: true,
            },
        })

        return generalTask
    } catch {
        return null
    }
}

export async function getSystemTaskByType(type: "BREAK" | "PRIVATE" | "OVERTIME_USE") {
    try {
        const session = await requireAuth()
        const title = `System: ${type}`

        const systemTask = await prisma.task.findFirst({
            where: {
                userId: session.user.id,
                title,
                isSystemTask: true,
            },
        })

        return systemTask
    } catch {
        return null
    }
}

export async function getTaskTimeEntryCount(taskId?: string) {
    try {
        const session = await requireAuth()

        if (!taskId) {
            return 0
        }

        return await prisma.taskTimeEntry.count({
            where: {
                userId: session.user.id,
                taskId,
            },
        })
    } catch (error) {
        if (error instanceof Error) {
            throw error
        }
        throw new Error("Failed to count task time entries")
    }
}

export async function getTodayApprovedRequestType(): Promise<HourType | null> {
    try {
        const session = await requireAuth()

        return await resolveActiveRequestHourType(prisma, session.user.id)
    } catch {
        return null
    }
}

export async function getTodayTimeSummary() {
    try {
        const session = await requireAuth()

        const user = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { timeZone: true },
        })

        const { start: today, end: tomorrow } = getDayBoundsInTimeZone(
            user?.timeZone || APP_TIMEZONE
        )

        const [entries, activeTimers] = await Promise.all([
            prisma.taskTimeEntry.findMany({
                where: {
                    userId: session.user.id,
                    startTime: {
                        gte: today,
                        lt: tomorrow,
                    },
                    endTime: { not: null },
                },
                select: {
                    id: true,
                    type: true,
                    startTime: true,
                    endTime: true,
                },
            }),
            prisma.taskTimeEntry.findMany({
                where: {
                    userId: session.user.id,
                    endTime: null,
                },
                select: {
                    id: true,
                    type: true,
                    taskId: true,
                    startTime: true,
                },
                orderBy: { startTime: "asc" },
            }),
        ])

        const intervals = entries.flatMap((entry) =>
            entry.endTime
                ? [
                      {
                          type: entry.type,
                          startTime: entry.startTime,
                          endTime: entry.endTime,
                      },
                  ]
                : []
        )

        const totals: Record<"WORK" | "BREAK" | "PRIVATE" | "OVERTIME_USE", number> = {
            WORK: 0,
            BREAK: 0,
            PRIVATE: 0,
            OVERTIME_USE: 0,
        }

        for (const type of ["WORK", "BREAK", "PRIVATE", "OVERTIME_USE"] as const) {
            const matching = intervals.filter((interval) =>
                type === "WORK"
                    ? interval.type === "WORK" || interval.type === "WORK_FROM_HOME"
                    : interval.type === type
            )

            totals[type] =
                unionSeconds(
                    matching.map((interval) => ({
                        start: interval.startTime,
                        end: interval.endTime,
                    }))
                ) / 3600
        }

        return {
            totals,
            intervals,
            activeTimers,
        }
    } catch (error) {
        if (error instanceof Error) {
            throw error
        }
        throw new Error("Failed to fetch today's time summary")
    }
}
