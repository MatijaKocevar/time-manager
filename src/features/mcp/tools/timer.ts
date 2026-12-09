import { z } from "zod"
import type { McpServer } from "@modelcontextprotocol/server"
import {
    getActiveTimers,
    startTimer,
    stopTimer,
} from "@/app/(protected)/shared/_actions/timer-actions"
import { errorResult, jsonResult, runTool } from "../lib/tool-helpers"

const hourTypeSchema = z.enum([
    "WORK",
    "WORK_FROM_HOME",
    "BREAK",
    "PRIVATE",
    "VACATION",
    "SICK_LEAVE",
    "OVERTIME_USE",
])

export function registerTimerTools(server: McpServer) {
    server.registerTool(
        "get_active_timer",
        {
            title: "Get active timers",
            description:
                "Get all currently running timers with their entry id, task, hour type and start time. Returns an empty array when nothing is running.",
        },
        async (ctx) => runTool(ctx, async () => jsonResult(await getActiveTimers()))
    )

    server.registerTool(
        "start_timer",
        {
            title: "Start timer",
            description:
                "Start tracking time. Pass taskId to track a specific task, or type to track a category without a task. " +
                "Starting a timer keeps any other running timer running. " +
                "Type defaults to this token's configured default (usually WORK); BREAK, PRIVATE and OVERTIME_USE must not be combined with taskId. " +
                "VACATION and SICK_LEAVE require an approved request covering the current time.",
            inputSchema: z.object({
                taskId: z.string().optional().describe("Task id to track"),
                type: hourTypeSchema
                    .optional()
                    .describe("Hour type when no task is given (defaults to the token's default)"),
            }),
        },
        async ({ taskId, type }, ctx) =>
            runTool(ctx, async (identity) => {
                const result = await startTimer({
                    taskId,
                    type: type ?? identity.defaultHourType ?? undefined,
                })

                if (result.error) {
                    return errorResult(result.error)
                }

                return jsonResult(result)
            })
    )

    server.registerTool(
        "stop_timer",
        {
            title: "Stop timer",
            description:
                "Stop a running timer by entry id. When entryId is omitted it stops the only running timer; with several running timers it returns the list so you can choose.",
            inputSchema: z.object({
                entryId: z
                    .string()
                    .optional()
                    .describe("Time entry id. Defaults to the single active timer."),
            }),
        },
        async ({ entryId }, ctx) =>
            runTool(ctx, async () => {
                let id = entryId

                if (!id) {
                    const activeTimers = await getActiveTimers()

                    if (activeTimers.length === 0) {
                        return errorResult("No active timer")
                    }

                    if (activeTimers.length > 1) {
                        return jsonResult({
                            error: "Multiple timers are running, pass entryId",
                            activeTimers,
                        })
                    }

                    id = activeTimers[0].id
                }

                const result = await stopTimer({ id })

                if (result.error) {
                    return errorResult(result.error)
                }

                return jsonResult(result)
            })
    )
}
