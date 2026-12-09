import { getActiveTimers } from "@/app/(protected)/shared/_actions/timer-actions"
import type { HourType } from "@/../../prisma/generated/client"
import { TaskDescriptionDialog } from "@/app/(protected)/tasks/_components/task-description-dialog"
import {
    getGeneralWorkTask,
    getTrackerPreferences,
    getTaskTimeEntryCount,
    getSystemTaskByType,
    getTodayApprovedRequestType,
    getTodayTimeSummary,
    getInProgressTasksForTracker,
    getLastTimeEntryToday,
} from "./_actions/tracker-actions"
import { TrackerDisplay } from "./_components/tracker-display"
import { TimeEntriesDialog } from "@/app/(protected)/tasks/_components/time-entries-dialog"
import { DayEntriesDialog } from "@/app/(protected)/time-sheets/_components/day-entries-dialog"
import { getTranslations } from "next-intl/server"
import { getTutorialsSeen, PageTour } from "@/features/tutorial"

function resolveSelectedType(type: HourType, requestType: HourType | null): HourType {
    if (type === "VACATION" || type === "SICK_LEAVE") {
        return requestType === type ? type : "WORK"
    }

    return type
}

export default async function TrackerPage() {
    const t = await getTranslations("tasks.tracker")
    const tTypes = await getTranslations("hours.types")
    const tDialog = await getTranslations("timeSheets.dayEntriesDialog")
    const tClock = await getTranslations("clock")
    const tCommon = await getTranslations("common")
    const tTutorial = await getTranslations("tutorial")
    const tTrackerTour = await getTranslations("tutorial.tracker")

    const [
        inProgressTasks,
        activeTimers,
        generalWorkTask,
        trackerPreferences,
        dailySummary,
        tutorialsSeen,
        lastEntry,
        requestType,
    ] = await Promise.all([
        getInProgressTasksForTracker(),
        getActiveTimers(),
        getGeneralWorkTask(),
        getTrackerPreferences(),
        getTodayTimeSummary(),
        getTutorialsSeen(),
        getLastTimeEntryToday(),
        getTodayApprovedRequestType(),
    ])

    const latestActiveTimer = activeTimers[activeTimers.length - 1] ?? null

    const initialSelectedType = resolveSelectedType(
        latestActiveTimer?.type ??
            requestType ??
            lastEntry?.type ??
            trackerPreferences.selectedType,
        requestType
    )

    let finalSelectedTaskId = latestActiveTimer
        ? latestActiveTimer.taskId
        : requestType
          ? trackerPreferences.selectedTaskId
          : lastEntry
            ? lastEntry.taskId
            : trackerPreferences.selectedTaskId

    if (
        !latestActiveTimer &&
        (initialSelectedType === "BREAK" ||
            initialSelectedType === "PRIVATE" ||
            initialSelectedType === "OVERTIME_USE")
    ) {
        const systemTask = await getSystemTaskByType(initialSelectedType)
        finalSelectedTaskId = systemTask?.id ?? null
    }

    const initialTaskEntryCount = await getTaskTimeEntryCount(finalSelectedTaskId ?? undefined)

    const translations = {
        selectType: t("selectType"),
        selectTask: t("selectTask"),
        trackingType: t("trackingType"),
        todayEntries: t("todayEntries"),
        work: tTypes("work"),
        workFromHome: tTypes("workFromHome"),
        break: tTypes("break"),
        private: tTypes("private"),
        overtimeUse: tTypes("overtimeUse"),
        vacation: tTypes("vacation"),
        sickLeave: tTypes("sickLeave"),
        noTasksAvailable: t("noTasksAvailable"),
        generalWork: "General",
        dailySummaryTitle: t("dailySummaryTitle"),
        runningTimers: t("runningTimers"),
        stopTimer: t("stopTimer"),
        arrivalDialogTitle: tClock("arrivalDialog.title"),
        arrivalDialogMessage: tClock("arrivalDialog.message"),
        arrivalDialogYes: tClock("arrivalDialog.yesButton"),
        arrivalDialogNo: tClock("arrivalDialog.noButton"),
        arrivalDialogSuccess: tClock("arrivalDialog.successMessage"),
        errorTitle: tCommon("messages.error"),
        arrivalDialogWorkFromHome: tClock("arrivalDialog.workFromHomeCheckbox"),
        arrivalDialogWorkFromHomeApproved: tClock("arrivalDialog.workFromHomeApproved"),
    }

    return (
        <div className="flex flex-col h-full overflow-hidden">
            <PageTour
                pageKey="/tracker"
                seenPages={tutorialsSeen}
                nextLabel={tTutorial("next")}
                prevLabel={tTutorial("previous")}
                doneLabel={tTutorial("done")}
                steps={[
                    {
                        element: "#tracker-hour-type",
                        title: tTrackerTour("hourType.title"),
                        description: tTrackerTour("hourType.description"),
                        side: "bottom",
                    },
                    {
                        element: "#tracker-task-select",
                        title: tTrackerTour("taskSelect.title"),
                        description: tTrackerTour("taskSelect.description"),
                        side: "bottom",
                    },
                    {
                        element: "#tracker-time-entries",
                        title: tTrackerTour("timeEntries.title"),
                        description: tTrackerTour("timeEntries.description"),
                        side: "bottom",
                    },
                    {
                        element: "#tracker-timer-button",
                        title: tTrackerTour("timerButton.title"),
                        description: tTrackerTour("timerButton.description"),
                        side: "top",
                    },
                    {
                        element: "#tracker-daily-summary",
                        title: tTrackerTour("dailySummary.title"),
                        description: tTrackerTour("dailySummary.description"),
                        side: "left",
                    },
                ]}
            />
            <div className="flex-1 overflow-auto">
                <TrackerDisplay
                    inProgressTasks={inProgressTasks}
                    generalWorkTask={generalWorkTask}
                    initialSelectedType={initialSelectedType}
                    initialSelectedTaskId={finalSelectedTaskId}
                    initialActiveTimers={activeTimers}
                    initialTaskEntryCount={initialTaskEntryCount}
                    initialDailySummary={dailySummary}
                    translations={translations}
                />
            </div>
            <DayEntriesDialog
                translations={{
                    title: tDialog("title"),
                    description: tDialog("description"),
                    startedAt: tDialog("startedAt"),
                    endedAt: tDialog("endedAt"),
                    duration: tDialog("duration"),
                    task: tDialog("task"),
                    active: tDialog("active"),
                    noEntries: tDialog("noEntries"),
                    close: tDialog("close"),
                    billable: tDialog("billable"),
                    nonBillable: tDialog("nonBillable"),
                }}
            />
            <TimeEntriesDialog />
            <TaskDescriptionDialog />
        </div>
    )
}
