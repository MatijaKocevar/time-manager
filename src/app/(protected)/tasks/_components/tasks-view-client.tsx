"use client"

import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { useActiveTimer } from "@/app/(protected)/shared/_hooks/use-active-timer"
import { getLists } from "../_actions/list-actions"
import { useTasksStore } from "../_stores/tasks-store"
import { listKeys } from "../_constants/query-keys"
import { DeleteTaskDialog } from "./delete-task-dialog"
import { TimeEntriesDialog } from "./time-entries-dialog"
import { CreateListDialog } from "./create-list-dialog"
import { MoveTaskDialog } from "./move-task-dialog"
import { useTasksSSE } from "../_hooks/use-tasks-sse"
import { useTasksPusher } from "../_hooks/use-tasks-pusher"

interface TasksViewClientProps {
    listId: string | null
}

export function TasksViewClient({ listId }: TasksViewClientProps) {
    useTasksSSE()
    useTasksPusher()
    const setSelectedListId = useTasksStore((state) => state.setSelectedListId)

    useEffect(() => {
        setSelectedListId(listId)
    }, [listId, setSelectedListId])

    const { data: lists = [] } = useQuery({
        queryKey: listKeys.all,
        queryFn: getLists,
        staleTime: 30000,
    })

    useActiveTimer()

    return (
        <>
            <DeleteTaskDialog />
            <TimeEntriesDialog />
            <CreateListDialog />
            <MoveTaskDialog lists={lists} />
        </>
    )
}
