"use server"

import { validateInput } from "@/lib/validation"
import { requireAuth } from "@/lib/auth-helpers"
import { prisma } from "@/lib/prisma"
import {
    UpdateTaskTimeEntrySchema,
    DeleteTaskTimeEntrySchema,
    CreateTaskTimeEntrySchema,
    type UpdateTaskTimeEntryInput,
    type DeleteTaskTimeEntryInput,
    type CreateTaskTimeEntryInput,
} from "../_schemas/task-time-entry-schemas"
import { broadcastTimerEvent, refreshTimerData, type TimerBroadcastData } from "@/lib/timer-utils"

const DEFAULT_TIME_ENTRY_PAGE_SIZE = 50
const MAX_TIME_ENTRY_PAGE_SIZE = 200

export async function getTaskTimeEntries(
    taskId: string,
    options?: { limit?: number; offset?: number }
) {
    try {
        const session = await requireAuth()

        const task = await prisma.task.findUnique({
            where: { id: taskId },
        })

        if (!task || task.userId !== session.user.id) {
            throw new Error("Task not found")
        }

        const take = Math.min(
            Math.max(options?.limit ?? DEFAULT_TIME_ENTRY_PAGE_SIZE, 1),
            MAX_TIME_ENTRY_PAGE_SIZE
        )
        const skip = Math.max(options?.offset ?? 0, 0)

        const [entries, totalCount, totalDurationResult, descendantIds] = await Promise.all([
            prisma.taskTimeEntry.findMany({
                where: { taskId, userId: session.user.id },
                include: {
                    task: {
                        select: {
                            id: true,
                            title: true,
                            isSystemTask: true,
                        },
                    },
                },
                orderBy: { startTime: "desc" },
                take,
                skip,
            }),
            prisma.taskTimeEntry.count({
                where: { taskId, userId: session.user.id },
            }),
            prisma.taskTimeEntry.aggregate({
                where: { taskId, userId: session.user.id, endTime: { not: null } },
                _sum: { duration: true },
            }),
            prisma.$queryRaw<Array<{ id: string }>>`
                WITH RECURSIVE task_tree AS (
                    SELECT id, "parentId"
                    FROM "Task"
                    WHERE "parentId" = ${taskId}
                    
                    UNION ALL
                    
                    SELECT t.id, t."parentId"
                    FROM "Task" t
                    INNER JOIN task_tree tt ON t."parentId" = tt.id
                )
                SELECT id FROM task_tree
            `,
        ])

        let childAggregation = null
        if (descendantIds.length > 0) {
            const childIds = descendantIds.map((d) => d.id)
            const childTimeResult = await prisma.taskTimeEntry.aggregate({
                where: {
                    taskId: { in: childIds },
                    endTime: { not: null },
                },
                _sum: {
                    duration: true,
                },
            })

            const aggregatedDuration = childTimeResult._sum.duration ?? 0
            if (aggregatedDuration > 0) {
                childAggregation = {
                    isAggregation: true as const,
                    aggregatedDuration,
                }
            }
        }

        return {
            entries,
            totalCount,
            totalDuration: totalDurationResult._sum.duration ?? 0,
            childAggregation,
            hasMore: skip + entries.length < totalCount,
        }
    } catch (error) {
        if (error instanceof Error) {
            throw error
        }
        throw new Error("Failed to fetch time entries")
    }
}

export async function getTotalTaskTime(taskId: string): Promise<number> {
    try {
        const session = await requireAuth()

        const task = await prisma.task.findUnique({
            where: { id: taskId },
        })

        if (!task || task.userId !== session.user.id) {
            throw new Error("Task not found")
        }

        const result = await prisma.taskTimeEntry.aggregate({
            where: {
                taskId,
                userId: session.user.id,
                endTime: { not: null },
            },
            _sum: { duration: true },
        })

        return result._sum.duration ?? 0
    } catch (error) {
        if (error instanceof Error) {
            throw error
        }
        throw new Error("Failed to calculate total time")
    }
}

export async function updateTaskTimeEntry(input: UpdateTaskTimeEntryInput) {
    try {
        const session = await requireAuth()

        const validation = validateInput(UpdateTaskTimeEntrySchema, input)
        if (!validation.success) {
            return { error: validation.error }
        }

        const { id, startTime, endTime, isBillable } = validation.data

        const existing = await prisma.taskTimeEntry.findUnique({
            where: { id },
        })

        if (!existing || existing.userId !== session.user.id) {
            return { error: "Time entry not found" }
        }

        if (endTime && startTime >= endTime) {
            return { error: "Start time must be before end time" }
        }

        if (startTime > new Date()) {
            return { error: "Start time cannot be in the future" }
        }

        if (endTime && endTime > new Date()) {
            return { error: "End time cannot be in the future" }
        }

        let duration = existing.duration
        if (endTime) {
            duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000)
        } else if (existing.endTime) {
            duration = Math.floor((existing.endTime.getTime() - startTime.getTime()) / 1000)
        }

        await prisma.$transaction(async (tx) => {
            await tx.taskTimeEntry.update({
                where: { id },
                data: {
                    startTime,
                    endTime: endTime !== undefined ? endTime : existing.endTime,
                    duration,
                    ...(isBillable !== undefined ? { isBillable } : {}),
                },
            })
        })

        await refreshTimerData()

        const broadcastData: TimerBroadcastData = {
            entryId: id,
            startTime,
            duration,
        }

        await broadcastTimerEvent(session.user.id, "time-entry-updated", broadcastData)

        return { success: true }
    } catch (error) {
        if (error instanceof Error) {
            return { error: error.message }
        }
        return { error: "Failed to update time entry" }
    }
}

export async function deleteTaskTimeEntry(input: DeleteTaskTimeEntryInput) {
    try {
        const session = await requireAuth()

        const validation = validateInput(DeleteTaskTimeEntrySchema, input)
        if (!validation.success) {
            return { error: validation.error }
        }

        const { id } = validation.data

        const existing = await prisma.taskTimeEntry.findUnique({
            where: { id },
        })

        if (!existing || existing.userId !== session.user.id) {
            return { error: "Time entry not found" }
        }

        await prisma.$transaction(async (tx) => {
            await tx.taskTimeEntry.delete({
                where: { id },
            })
        })

        await refreshTimerData()

        const broadcastData: TimerBroadcastData = {
            entryId: id,
            taskId: existing.taskId,
        }

        await broadcastTimerEvent(session.user.id, "time-entry-updated", broadcastData)

        return { success: true }
    } catch (error) {
        if (error instanceof Error) {
            return { error: error.message }
        }
        return { error: "Failed to delete time entry" }
    }
}

export async function createTaskTimeEntry(input: CreateTaskTimeEntryInput) {
    try {
        const session = await requireAuth()

        const validation = validateInput(CreateTaskTimeEntrySchema, input)
        if (!validation.success) {
            return { error: validation.error }
        }

        const { taskId, startTime, endTime, isBillable } = validation.data

        const task = await prisma.task.findUnique({
            where: { id: taskId },
        })

        if (!task || task.userId !== session.user.id) {
            return { error: "Task not found" }
        }

        if (startTime >= endTime) {
            return { error: "Start time must be before end time" }
        }

        if (startTime > new Date()) {
            return { error: "Start time cannot be in the future" }
        }

        if (endTime > new Date()) {
            return { error: "End time cannot be in the future" }
        }

        const duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000)

        const createdEntry = await prisma.$transaction((tx) =>
            tx.taskTimeEntry.create({
                data: {
                    taskId,
                    userId: session.user.id,
                    startTime,
                    endTime,
                    duration,
                    ...(isBillable !== undefined ? { isBillable } : {}),
                },
            })
        )

        await refreshTimerData()

        const broadcastData: TimerBroadcastData = {
            entryId: createdEntry.id,
            taskId,
            startTime,
            duration,
        }

        await broadcastTimerEvent(session.user.id, "time-entry-updated", broadcastData)

        return { success: true }
    } catch (error) {
        if (error instanceof Error) {
            return { error: error.message }
        }
        return { error: "Failed to create time entry" }
    }
}
