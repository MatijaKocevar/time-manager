"use server"

import { validateInput } from "@/lib/validation"
import { requireAuth } from "@/lib/auth-helpers"
import { prisma } from "@/lib/prisma"
import {
    broadcastTimerEvent,
    determineHourType,
    findActiveTimers,
    refreshTimerData,
    type TimerBroadcastData,
} from "@/lib/timer-utils"
import { resolveActiveRequestHourType } from "@/lib/request-hour-type"
import {
    getOrCreateSystemTask,
    getOrCreateSystemTaskForHourType,
    type SystemTaskType,
} from "@/app/(protected)/tracker/_utils/system-task-helpers"
import {
    StartTimerSchema,
    StopTimerSchema,
    type StartTimerInput,
    type StopTimerInput,
    type TimerDisplay,
} from "../_schemas/timer-schemas"
import {
    hasLoggedArrivalToday,
    getTodayWorkFromHomeStatus,
} from "@/app/(protected)/urnik-net-overview/_utils/clock-status"

export async function getActiveTimers(): Promise<TimerDisplay[]> {
    try {
        const session = await requireAuth()

        return await prisma.taskTimeEntry.findMany({
            where: {
                userId: session.user.id,
                endTime: null,
            },
            include: {
                task: {
                    select: {
                        id: true,
                        title: true,
                        isSystemTask: true,
                    },
                },
            },
            orderBy: { startTime: "asc" },
        })
    } catch (error) {
        if (error instanceof Error) {
            throw error
        }
        throw new Error("Failed to fetch active timers")
    }
}

export async function startTimer(input: StartTimerInput) {
    try {
        const session = await requireAuth()

        const validation = validateInput(StartTimerSchema, input)
        if (!validation.success) {
            return { error: validation.error }
        }

        const { type = "WORK", taskId } = validation.data

        if ((type === "BREAK" || type === "PRIVATE" || type === "OVERTIME_USE") && taskId) {
            return { error: "Task should not be provided for this type" }
        }

        if (taskId) {
            const task = await prisma.task.findUnique({
                where: { id: taskId },
            })

            if (!task || task.userId !== session.user.id) {
                return { error: "Task not found" }
            }
        }

        const newEntry = await prisma.$transaction(async (tx) => {
            if (type === "VACATION" || type === "SICK_LEAVE") {
                const requestType = await resolveActiveRequestHourType(tx, session.user.id)

                if (requestType !== type) {
                    throw new Error("No approved request covers this time")
                }
            }

            let finalTaskId = taskId

            if (type === "BREAK" || type === "PRIVATE" || type === "OVERTIME_USE" || !finalTaskId) {
                const systemTask =
                    type === "BREAK" || type === "PRIVATE" || type === "OVERTIME_USE"
                        ? await getOrCreateSystemTask(tx, session.user.id, type as SystemTaskType)
                        : await getOrCreateSystemTaskForHourType(tx, session.user.id, type)

                finalTaskId = systemTask.id
            }

            const existingTimer = await tx.taskTimeEntry.findFirst({
                where: {
                    userId: session.user.id,
                    taskId: finalTaskId,
                    endTime: null,
                },
                select: { id: true },
            })

            if (existingTimer) {
                throw new Error("Timer already running for this task")
            }

            const isBreak = type === "BREAK"
            const isPrivate = type === "PRIVATE"
            const finalType = await determineHourType(tx, session.user.id, type, isBreak, isPrivate)

            const entry = await tx.taskTimeEntry.create({
                data: {
                    taskId: finalTaskId,
                    userId: session.user.id,
                    startTime: new Date(),
                    type: finalType,
                },
            })

            return { entry, taskId: finalTaskId }
        })

        await refreshTimerData()

        const broadcastData: TimerBroadcastData = {
            entryId: newEntry.entry.id,
            taskId: newEntry.taskId,
            startTime: newEntry.entry.startTime,
            type: newEntry.entry.type,
        }

        await broadcastTimerEvent(session.user.id, "timer-started", broadcastData)

        const skipUrnik = process.env.DEBUG_SKIP_URNIK_LOGIN === "true"

        const userWithCredentials = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { urnikUsername: true },
        })

        const shouldShowArrivalDialog =
            !skipUrnik && !!userWithCredentials?.urnikUsername && !(await hasLoggedArrivalToday())
        const wfhStatus = shouldShowArrivalDialog
            ? await getTodayWorkFromHomeStatus()
            : { hasApprovedWFH: false, location: null }

        return {
            success: true,
            entryId: newEntry.entry.id,
            shouldShowArrivalDialog,
            hasApprovedWFH: wfhStatus.hasApprovedWFH,
            wfhLocation: wfhStatus.location,
        }
    } catch (error) {
        if (error instanceof Error) {
            return { error: error.message }
        }
        return { error: "Failed to start timer" }
    }
}

export async function stopAllTimers() {
    try {
        const session = await requireAuth()
        const endTime = new Date()

        const timers = await prisma.$transaction(async (tx) => {
            const activeTimers = await findActiveTimers(tx, session.user.id)

            for (const timer of activeTimers) {
                await tx.taskTimeEntry.update({
                    where: { id: timer.id },
                    data: {
                        endTime,
                        duration: Math.floor(
                            (endTime.getTime() - timer.startTime.getTime()) / 1000
                        ),
                    },
                })
            }

            return activeTimers
        })

        if (timers.length === 0) {
            return { success: true, stopped: 0 }
        }

        await refreshTimerData()

        for (const timer of timers) {
            await broadcastTimerEvent(session.user.id, "timer-stopped", {
                entryId: timer.id,
                duration: Math.floor((endTime.getTime() - timer.startTime.getTime()) / 1000),
            })
        }

        return { success: true, stopped: timers.length }
    } catch (error) {
        if (error instanceof Error) {
            return { error: error.message }
        }
        return { error: "Failed to stop timers" }
    }
}

export async function stopTimer(input: StopTimerInput) {
    try {
        const session = await requireAuth()

        const validation = validateInput(StopTimerSchema, input)
        if (!validation.success) {
            return { error: validation.error }
        }

        const { id: entryId } = validation.data

        const entry = await prisma.taskTimeEntry.findUnique({
            where: { id: entryId },
        })

        if (!entry || entry.userId !== session.user.id) {
            return { error: "Timer entry not found" }
        }

        if (entry.endTime) {
            return { error: "Timer already stopped" }
        }

        const endTime = new Date()
        const duration = Math.floor((endTime.getTime() - entry.startTime.getTime()) / 1000)

        await prisma.taskTimeEntry.update({
            where: { id: entryId },
            data: {
                endTime,
                duration,
            },
        })

        await refreshTimerData()

        const broadcastData: TimerBroadcastData = {
            entryId,
            duration,
        }

        await broadcastTimerEvent(session.user.id, "timer-stopped", broadcastData)

        return { success: true }
    } catch (error) {
        if (error instanceof Error) {
            return { error: error.message }
        }
        return { error: "Failed to stop timer" }
    }
}
