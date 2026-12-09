"use client"

import { useState } from "react"
import { Play, Square, Clock, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { ArrivalDialog } from "@/components/arrival-dialog"
import { useTrackerStore } from "../_stores/tracker-store"
import { formatDuration } from "@/app/(protected)/tasks/_utils/time-helpers"
import { useTaskDialogStore } from "@/app/(protected)/tasks/_stores/task-dialog-stores"
import type { HourType } from "@/../../prisma/generated/client"
import {
    useTrackerSSE,
    useTrackerPusher,
    useTimerState,
    useTrackerMutations,
    useTaskEntryCount,
    useTrackerSelection,
} from "../_hooks"
import type { TrackerDisplayProps } from "../_types/tracker-display.types"
import { DailySummaryCard } from "./daily-summary-card"

export function TrackerDisplay({
    inProgressTasks,
    generalWorkTask,
    initialSelectedType,
    initialSelectedTaskId,
    initialActiveTimers,
    initialTaskEntryCount,
    initialDailySummary,
    translations,
}: TrackerDisplayProps) {
    const [showArrivalDialog, setShowArrivalDialog] = useState(false)
    const [hasApprovedWFH, setHasApprovedWFH] = useState(false)
    const [wfhLocation, setWfhLocation] = useState<string | null>(null)

    useTrackerSSE()
    useTrackerPusher()

    const trackerError = useTrackerStore((state) => state.error)

    const { activeTimers, now } = useTimerState({
        initialActiveTimers,
    })

    const latestActiveTimer = activeTimers[activeTimers.length - 1] ?? null

    const { selectedType, selectedTaskId, handleTypeChange, handleTaskChange } =
        useTrackerSelection({
            initialSelectedType,
            initialSelectedTaskId,
            activeTimerData: latestActiveTimer
                ? {
                      type: latestActiveTimer.type,
                      taskId: latestActiveTimer.taskId,
                  }
                : null,
        })

    const { startMutation, stopMutation, isLoading } = useTrackerMutations((hasWFH, location) => {
        setHasApprovedWFH(hasWFH)
        setWfhLocation(location)
        setShowArrivalDialog(true)
    })

    const { count: taskEntryCount } = useTaskEntryCount(selectedTaskId, initialTaskEntryCount)

    const isTaskType = selectedType === "WORK" || selectedType === "WORK_FROM_HOME"

    const selectedTimer = isTaskType
        ? activeTimers.find((timer) => timer.taskId === selectedTaskId)
        : activeTimers.find((timer) => timer.type === selectedType)

    const isTrackingCurrentSelection = Boolean(selectedTimer)

    const canStart =
        selectedType === "BREAK" ||
        selectedType === "PRIVATE" ||
        selectedType === "OVERTIME_USE" ||
        selectedType === "WORK" ||
        selectedType === "WORK_FROM_HOME"

    const selectedElapsedSeconds = selectedTimer
        ? Math.floor((now - new Date(selectedTimer.startTime).getTime()) / 1000)
        : 0

    const handlePlayStop = () => {
        if (selectedTimer) {
            stopMutation.mutate({ id: selectedTimer.id })
        } else if (canStart) {
            startMutation.mutate({
                type: selectedType,
                taskId: isTaskType ? (selectedTaskId ?? undefined) : undefined,
            })
        }
    }

    const handleViewEntries = () => {
        if (selectedTaskId) {
            useTaskDialogStore.getState().openTimeEntriesDialog(selectedTaskId)
        }
    }

    const getTypeLabel = (type: HourType) => {
        switch (type) {
            case "WORK":
                return translations.work
            case "WORK_FROM_HOME":
                return translations.workFromHome
            case "BREAK":
                return translations.break
            case "PRIVATE":
                return translations.private
            case "OVERTIME_USE":
                return translations.overtimeUse
            case "VACATION":
                return translations.vacation
            case "SICK_LEAVE":
                return translations.sickLeave
            default:
                return type
        }
    }

    const getSelectedTaskLabel = () => {
        if (!selectedTaskId) return translations.selectTask

        if (generalWorkTask && selectedTaskId === generalWorkTask.id) {
            return translations.generalWork
        }

        const task = inProgressTasks.find((t) => t.id === selectedTaskId)
        return task ? task.title : translations.selectTask
    }

    const getTimerTaskLabel = (taskId: string, title: string) => {
        if (generalWorkTask && taskId === generalWorkTask.id) {
            return translations.generalWork
        }

        return title
    }

    return (
        <Card className="h-full py-3 sm:py-6">
            <CardContent className="pt-4 h-full overflow-auto xl:overflow-visible flex flex-col">
                <div className="space-y-3 sm:space-y-4 flex-1 min-h-0 flex flex-col">
                    <div className="grid grid-cols-1 xl:grid-cols-[200px_1fr_auto] gap-4 items-end">
                        <div>
                            <label className="text-sm font-medium mb-2 block">
                                {translations.trackingType}
                            </label>
                            <Select
                                value={selectedType}
                                onValueChange={handleTypeChange}
                                disabled={isLoading}
                            >
                                <SelectTrigger
                                    id="tracker-hour-type"
                                    className="w-full"
                                    suppressHydrationWarning
                                >
                                    <SelectValue>{getTypeLabel(selectedType)}</SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="WORK">{translations.work}</SelectItem>
                                    <SelectItem value="WORK_FROM_HOME">
                                        {translations.workFromHome}
                                    </SelectItem>
                                    <SelectItem value="BREAK">{translations.break}</SelectItem>
                                    <SelectItem value="PRIVATE">{translations.private}</SelectItem>
                                    <SelectItem value="OVERTIME_USE">
                                        {translations.overtimeUse}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div>
                            <label className="text-sm font-medium mb-2 block">
                                {translations.selectTask}
                            </label>
                            <Select
                                value={selectedTaskId ?? ""}
                                onValueChange={handleTaskChange}
                                disabled={!isTaskType || isLoading}
                            >
                                <SelectTrigger
                                    id="tracker-task-select"
                                    className="w-full"
                                    suppressHydrationWarning
                                >
                                    <SelectValue>{getSelectedTaskLabel()}</SelectValue>
                                </SelectTrigger>
                                <SelectContent className="max-h-[300px]">
                                    {generalWorkTask && (
                                        <SelectItem value={generalWorkTask.id}>
                                            <div className="flex items-center gap-2">
                                                <span className="truncate">
                                                    {translations.generalWork}
                                                </span>
                                            </div>
                                        </SelectItem>
                                    )}
                                    {inProgressTasks.map((task) => (
                                        <SelectItem key={task.id} value={task.id}>
                                            <div className="flex items-center gap-2">
                                                {task.listColor && (
                                                    <span
                                                        className="h-2 w-2 rounded-full flex-shrink-0"
                                                        style={{
                                                            backgroundColor: task.listColor,
                                                        }}
                                                    />
                                                )}
                                                <span
                                                    className={`truncate ${task.parentId ? "pl-4" : ""}`}
                                                >
                                                    {task.parentId && "↳ "}
                                                    {task.title}
                                                </span>
                                                {task.listIsPrivate && (
                                                    <Lock className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                                )}
                                            </div>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <Button
                            id="tracker-time-entries"
                            variant="outline"
                            className="w-full xl:w-auto"
                            onClick={handleViewEntries}
                            disabled={taskEntryCount === 0}
                        >
                            <Clock className="mr-2 h-4 w-4" />
                            {translations.todayEntries} ({taskEntryCount})
                        </Button>
                    </div>

                    <div className="flex flex-col items-center justify-center gap-4 flex-1 xl:min-h-0 py-4">
                        <div
                            className="text-6xl font-mono font-bold tabular-nums"
                            suppressHydrationWarning
                        >
                            {formatDuration(selectedElapsedSeconds)}
                        </div>

                        <Button
                            id="tracker-timer-button"
                            size="lg"
                            onClick={handlePlayStop}
                            disabled={isLoading || (!isTrackingCurrentSelection && !canStart)}
                            className={`w-28 h-28 xl:w-40 xl:h-40 rounded-full text-white shadow-lg transition-all ${
                                isTrackingCurrentSelection
                                    ? "bg-red-600 hover:bg-red-700"
                                    : "bg-green-600 hover:bg-green-700"
                            }`}
                        >
                            {isTrackingCurrentSelection ? (
                                <Square className="h-10 w-10 xl:h-14 xl:w-14" fill="currentColor" />
                            ) : (
                                <Play className="h-10 w-10 xl:h-14 xl:w-14" fill="currentColor" />
                            )}
                        </Button>

                        {activeTimers.length > 0 && (
                            <div className="w-full max-w-2xl space-y-2">
                                <label className="text-sm font-medium block">
                                    {translations.runningTimers} ({activeTimers.length})
                                </label>
                                <div className="space-y-1">
                                    {activeTimers.map((timer) => (
                                        <div
                                            key={timer.id}
                                            className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium">
                                                    {getTimerTaskLabel(
                                                        timer.taskId,
                                                        timer.task.title
                                                    )}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    {getTypeLabel(timer.type)}
                                                </p>
                                            </div>
                                            <span className="text-sm font-mono tabular-nums">
                                                {formatDuration(
                                                    Math.floor(
                                                        (now -
                                                            new Date(timer.startTime).getTime()) /
                                                            1000
                                                    )
                                                )}
                                            </span>
                                            <Button
                                                variant="destructive"
                                                size="sm"
                                                className="h-8 w-8 p-0"
                                                disabled={isLoading}
                                                onClick={() =>
                                                    stopMutation.mutate({ id: timer.id })
                                                }
                                                aria-label={translations.stopTimer}
                                            >
                                                <Square className="h-4 w-4" fill="currentColor" />
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="min-h-[20px] text-sm text-destructive text-center">
                        {trackerError || ""}
                    </div>

                    <div id="tracker-daily-summary">
                        <DailySummaryCard
                            initialData={initialDailySummary}
                            translations={{
                                title: translations.dailySummaryTitle,
                                work: translations.work,
                                break: translations.break,
                                private: translations.private,
                                overtimeUse: translations.overtimeUse,
                            }}
                        />
                    </div>
                </div>
            </CardContent>
            <ArrivalDialog
                open={showArrivalDialog}
                onOpenChange={setShowArrivalDialog}
                hasApprovedWFH={hasApprovedWFH}
                wfhLocation={wfhLocation}
                translations={{
                    title: translations.arrivalDialogTitle,
                    message: translations.arrivalDialogMessage,
                    yesButton: translations.arrivalDialogYes,
                    noButton: translations.arrivalDialogNo,
                    successMessage: translations.arrivalDialogSuccess,
                    errorTitle: translations.errorTitle,
                    workFromHomeCheckbox: translations.arrivalDialogWorkFromHome,
                    workFromHomeApproved: translations.arrivalDialogWorkFromHomeApproved,
                }}
            />
        </Card>
    )
}
