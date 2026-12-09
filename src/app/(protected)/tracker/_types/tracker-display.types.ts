import type { TaskDisplay } from "@/app/(protected)/tasks/_schemas/task-schemas"
import type { TimerDisplay } from "@/app/(protected)/shared/_schemas/timer-schemas"
import type { HourType } from "@/../../prisma/generated/client"

export interface DailySummaryData {
    totals: Record<"WORK" | "BREAK" | "PRIVATE" | "OVERTIME_USE", number>
    intervals: Array<{
        type: HourType
        startTime: Date
        endTime: Date
    }>
    activeTimers: Array<{
        id: string
        type: HourType
        taskId: string
        startTime: Date
    }>
}

export interface TrackerDisplayProps {
    inProgressTasks: TaskDisplay[]
    generalWorkTask: { id: string; title: string } | null
    initialSelectedType: HourType
    initialSelectedTaskId: string | null
    initialActiveTimers: TimerDisplay[]
    initialTaskEntryCount: number
    initialDailySummary: DailySummaryData
    translations: {
        selectType: string
        selectTask: string
        trackingType: string
        todayEntries: string
        work: string
        workFromHome: string
        break: string
        private: string
        overtimeUse: string
        vacation: string
        sickLeave: string
        noTasksAvailable: string
        generalWork: string
        dailySummaryTitle: string
        runningTimers: string
        stopTimer: string
        arrivalDialogTitle: string
        arrivalDialogMessage: string
        arrivalDialogYes: string
        arrivalDialogNo: string
        arrivalDialogSuccess: string
        errorTitle: string
        arrivalDialogWorkFromHome: string
        arrivalDialogWorkFromHomeApproved: string
    }
}
