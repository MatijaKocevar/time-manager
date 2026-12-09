import { create } from "zustand"
import type { TaskStatus } from "../_schemas"
import { TASK_STATUS } from "../_constants/task-statuses"
import { STATUS_SECTIONS_COOKIE, serializeStatusSections } from "../_utils/status-sections"

interface ActiveTimer {
    taskId: string
    entryId: string
    startTime: Date
}

interface TasksStoreState {
    expansionOverrides: Map<string, boolean>
    expandedStatusSections: Map<string, Set<TaskStatus>>
    activeTimers: ActiveTimer[]
    selectedListId: string | null
    taskOperations: Map<string, { isLoading: boolean }>
    deletingListId: string | null
}

interface TasksStoreActions {
    setTaskExpansion: (taskId: string, isExpanded: boolean) => void
    toggleStatusSection: (listId: string | null, status: TaskStatus) => void
    hydrateExpansionState: () => void
    setActiveTimer: (taskId: string, entryId: string, startTime: Date) => void
    removeActiveTimer: (entryId: string) => void
    clearActiveTimers: () => void
    setSelectedListId: (listId: string | null) => void
    setTaskOperationLoading: (taskId: string, isLoading: boolean) => void
    clearTaskOperationLoading: (taskId: string) => void
    setDeletingListId: (listId: string | null) => void
    deleteList: (listId: string, confirmMessage: string) => Promise<boolean>
}

const EXPANSION_OVERRIDES_STORAGE_KEY = "taskExpansionOverrides"

const saveExpansionOverrides = (overrides: Map<string, boolean>) => {
    if (typeof window === "undefined") return
    try {
        localStorage.setItem(
            EXPANSION_OVERRIDES_STORAGE_KEY,
            JSON.stringify(Array.from(overrides.entries()))
        )
    } catch {
        return
    }
}

const loadExpansionOverrides = (): Map<string, boolean> => {
    if (typeof window === "undefined") return new Map()
    try {
        const stored = localStorage.getItem(EXPANSION_OVERRIDES_STORAGE_KEY)
        if (stored) {
            return new Map(JSON.parse(stored) as [string, boolean][])
        }
    } catch {
        return new Map()
    }
    return new Map()
}

const saveExpandedStatusSections = (expandedSections: Map<string, Set<TaskStatus>>) => {
    if (typeof window === "undefined") return

    document.cookie = `${STATUS_SECTIONS_COOKIE}=${serializeStatusSections(expandedSections)}; path=/; max-age=31536000; samesite=lax`
}

export const useTasksStore = create<TasksStoreState & TasksStoreActions>((set) => ({
    expansionOverrides: new Map(),
    setTaskExpansion: (taskId, isExpanded) =>
        set((state) => {
            const newOverrides = new Map(state.expansionOverrides)

            newOverrides.set(taskId, isExpanded)
            saveExpansionOverrides(newOverrides)

            return { expansionOverrides: newOverrides }
        }),

    expandedStatusSections: new Map(),
    toggleStatusSection: (listId, status) =>
        set((state) => {
            const key = listId || "no-list"
            const newExpanded = new Map(state.expandedStatusSections)
            const currentStatuses =
                newExpanded.get(key) || new Set([TASK_STATUS.IN_PROGRESS, TASK_STATUS.TODO])
            const newStatuses = new Set(currentStatuses)

            if (newStatuses.has(status)) {
                newStatuses.delete(status)
            } else {
                newStatuses.add(status)
            }

            newExpanded.set(key, newStatuses)
            saveExpandedStatusSections(newExpanded)
            return { expandedStatusSections: newExpanded }
        }),

    hydrateExpansionState: () =>
        set(() => ({
            expansionOverrides: loadExpansionOverrides(),
        })),

    activeTimers: [],
    setActiveTimer: (taskId, entryId, startTime) =>
        set((state) => ({
            activeTimers: [
                ...state.activeTimers.filter(
                    (timer) => timer.entryId !== entryId && timer.taskId !== taskId
                ),
                { taskId, entryId, startTime },
            ],
        })),
    removeActiveTimer: (entryId) =>
        set((state) => ({
            activeTimers: state.activeTimers.filter((timer) => timer.entryId !== entryId),
        })),
    clearActiveTimers: () =>
        set(() => ({
            activeTimers: [],
        })),

    selectedListId: null,
    setSelectedListId: (listId) => set(() => ({ selectedListId: listId })),

    taskOperations: new Map(),
    deletingListId: null,
    setTaskOperationLoading: (taskId, isLoading) =>
        set((state) => {
            const newOperations = new Map(state.taskOperations)
            if (isLoading) {
                newOperations.set(taskId, { isLoading: true })
            } else {
                newOperations.delete(taskId)
            }
            return { taskOperations: newOperations }
        }),
    clearTaskOperationLoading: (taskId) =>
        set((state) => {
            const newOperations = new Map(state.taskOperations)
            newOperations.delete(taskId)
            return { taskOperations: newOperations }
        }),

    setDeletingListId: (listId) => set(() => ({ deletingListId: listId })),

    deleteList: async (listId, confirmMessage) => {
        if (!confirm(confirmMessage)) {
            return false
        }

        set(() => ({ deletingListId: listId }))

        try {
            const { deleteList: deleteListAction } = await import("../_actions/list-actions")
            const result = await deleteListAction({ id: listId })

            if (result.success) {
                return true
            } else if (result.error) {
                alert(result.error)
                return false
            }
            return false
        } catch (error) {
            console.error("Failed to delete list:", error)
            alert("Failed to delete list")
            return false
        } finally {
            set(() => ({ deletingListId: null }))
        }
    },
}))
