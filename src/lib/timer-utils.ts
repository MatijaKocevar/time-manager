import { refreshDailyHourSummary } from "@/lib/materialized-views"
import { revalidatePath, revalidateTag } from "next/cache"
import { broadcastUserEvent } from "@/lib/user-events"
import { resolveActiveRequestHourType } from "@/lib/request-hour-type"
import type { HourType, Prisma } from "@/../../prisma/generated/client"

export interface TimerBroadcastData {
    entryId: string
    taskId?: string
    startTime?: Date
    type?: HourType
    duration?: number | null
}

export async function broadcastTimerEvent(
    userId: string,
    event: "timer-started" | "timer-stopped" | "time-entry-updated",
    data: TimerBroadcastData
) {
    await broadcastUserEvent(userId, event, data)
}

export async function findActiveTimers(tx: Prisma.TransactionClient, userId: string) {
    return await tx.taskTimeEntry.findMany({
        where: {
            userId,
            endTime: null,
        },
        orderBy: {
            startTime: "asc",
        },
    })
}

export async function stopActiveTimers(tx: Prisma.TransactionClient, userId: string) {
    const timers = await findActiveTimers(tx, userId)

    if (timers.length === 0) {
        return 0
    }

    const endTime = new Date()

    for (const timer of timers) {
        await tx.taskTimeEntry.update({
            where: { id: timer.id },
            data: {
                endTime,
                duration: Math.floor((endTime.getTime() - timer.startTime.getTime()) / 1000),
            },
        })
    }

    return timers.length
}

export async function determineHourType(
    tx: Prisma.TransactionClient,
    userId: string,
    baseType: HourType,
    isBreak: boolean,
    isPrivate: boolean
): Promise<HourType> {
    if (isBreak) {
        return "BREAK"
    }

    if (isPrivate) {
        return "PRIVATE"
    }

    if (baseType === "WORK") {
        const requestType = await resolveActiveRequestHourType(tx, userId, new Date(), [
            "VACATION",
            "SICK_LEAVE",
        ])

        if (requestType) {
            return requestType
        }
    }

    return baseType
}

export async function revalidateTimerPaths() {
    revalidatePath("/tracker")
    revalidatePath("/tasks")
    revalidatePath("/hours")
    revalidatePath("/time-sheets")
}

export async function refreshTimerData() {
    await refreshDailyHourSummary()
    await revalidateTimerPaths()
    revalidateTag("time-sheets-data", { expire: 0 })
}
