import { unionSeconds } from "@/lib/request-hour-type"
import type { TimeInterval } from "@/lib/request-hour-type"
import type { TaskTimeEntry, Task, List, TaskStatus } from "../../../../../prisma/generated/client"
import type { TimeEntryDisplay } from "../_schemas/time-sheet-schemas"

export type TimeEntryWithTask = TaskTimeEntry & {
    task: Task & {
        list: List | null
    }
}

export interface TaskDateEntry {
    taskId: string
    taskTitle: string
    listName: string
    durationInSeconds: number
}

export interface AggregatedTimeSheet {
    tasks: Map<
        string,
        {
            taskId: string
            taskTitle: string
            listName: string
            status: TaskStatus
            listColor: string | null
            listIcon: string | null
            byDate: Map<string, number>
            totalDuration: number
            firstTrackedAt: Date
        }
    >
    dates: string[]
    dailyTotals: Map<string, number>
}

function shouldCountEntry(entry: TimeEntryWithTask | TimeEntryDisplay): boolean {
    if (entry.type === "WORK" || entry.type === "WORK_FROM_HOME") {
        return entry.isBillable !== false
    }

    return true
}

export function aggregateTimeEntriesByTaskAndDate(
    entries: TimeEntryWithTask[] | TimeEntryDisplay[],
    allDates: Date[],
    currentTime?: Date
): AggregatedTimeSheet {
    const tasks = new Map<
        string,
        {
            taskId: string
            taskTitle: string
            listName: string
            status: TaskStatus
            listColor: string | null
            listIcon: string | null
            byDate: Map<string, number>
            totalDuration: number
            firstTrackedAt: Date
        }
    >()

    const taskIntervals = new Map<string, Map<string, TimeInterval[]>>()
    const dailyIntervals = new Map<string, TimeInterval[]>()
    const dateStrings = allDates.map((date) => normalizeToDateString(date))

    for (const entry of entries) {
        if (!shouldCountEntry(entry)) {
            continue
        }

        const end = entry.endTime ?? currentTime

        if (!end) {
            continue
        }

        const start = new Date(entry.startTime)
        const endDate = new Date(end)

        if (endDate.getTime() <= start.getTime()) {
            continue
        }

        const dateKey = normalizeToDateString(entry.startTime)

        if (!tasks.has(entry.taskId)) {
            tasks.set(entry.taskId, {
                taskId: entry.taskId,
                taskTitle: entry.task.title,
                listName: entry.task.list?.name ?? "No List",
                status: entry.task.status as TaskStatus,
                listColor: entry.task.list?.color ?? null,
                listIcon: entry.task.list?.icon ?? null,
                byDate: new Map(),
                totalDuration: 0,
                firstTrackedAt: new Date(entry.startTime),
            })
        }

        const taskData = tasks.get(entry.taskId)

        if (taskData && new Date(entry.startTime) < taskData.firstTrackedAt) {
            taskData.firstTrackedAt = new Date(entry.startTime)
        }

        if (!taskIntervals.has(entry.taskId)) {
            taskIntervals.set(entry.taskId, new Map())
        }

        const byDate = taskIntervals.get(entry.taskId)

        if (byDate) {
            const existing = byDate.get(dateKey) ?? []

            existing.push({ start, end: endDate })
            byDate.set(dateKey, existing)
        }

        const daily = dailyIntervals.get(dateKey) ?? []

        daily.push({ start, end: endDate })
        dailyIntervals.set(dateKey, daily)
    }

    for (const [taskId, byDate] of taskIntervals) {
        const taskData = tasks.get(taskId)

        if (!taskData) {
            continue
        }

        for (const [dateKey, intervals] of byDate) {
            const seconds = unionSeconds(intervals)

            taskData.byDate.set(dateKey, seconds)
            taskData.totalDuration += seconds
        }
    }

    const dailyTotals = new Map<string, number>()
    dateStrings.forEach((dateStr) => {
        const intervals = dailyIntervals.get(dateStr) ?? []

        dailyTotals.set(dateStr, unionSeconds(intervals))
    })

    return {
        tasks,
        dates: dateStrings,
        dailyTotals,
    }
}

export function normalizeToDateString(date: Date): string {
    const d = new Date(date)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}
