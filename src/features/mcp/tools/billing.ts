import { z } from "zod"
import type { McpServer } from "@modelcontextprotocol/server"
import {
    applyBillingRange,
    getBillingPreview,
} from "@/app/(protected)/hours/_actions/billing-actions"
import { errorResult, jsonResult, runTool } from "../lib/tool-helpers"

const dateSchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Date in YYYY-MM-DD format")

const timeSchema = z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .describe("Time of day in HH:mm format, e.g. 09:00")

export function registerBillingTools(server: McpServer) {
    server.registerTool(
        "get_billing_preview",
        {
            title: "Preview billable range",
            description:
                "Preview which time entries a billable/non-billable change would affect in a time window on a date " +
                "(in the user's timezone). Returns each overlapping entry with its task, overlap times, duration in " +
                "seconds, current billable flag and whether it would be set or split. Use apply_billing_range to apply. " +
                "The window must end later than it starts; a running timer overlapping a past window blocks the change.",
            inputSchema: z.object({
                date: dateSchema.describe("Date of the window (YYYY-MM-DD)"),
                from: timeSchema.describe("Window start in HH:mm"),
                to: timeSchema.describe("Window end in HH:mm, later than from"),
                taskId: z.string().optional().describe("Only entries of this task"),
            }),
        },
        async ({ date, from, to, taskId }, ctx) =>
            runTool(ctx, async () => {
                const result = await getBillingPreview({ date, from, to, taskId, isBillable: true })

                if ("error" in result) {
                    return errorResult(result.error)
                }

                return jsonResult(result.data)
            })
    )

    server.registerTool(
        "apply_billing_range",
        {
            title: "Apply billable range",
            description:
                "Mark every time entry in a time window on a date (in the user's timezone) as billable or " +
                "non-billable, optionally on one task only. Entries that only partly overlap the window are split so " +
                "only the overlapping part changes. Non-billable work counts toward the task and list but not toward " +
                "working hours. Use get_billing_preview first to see what will change.",
            inputSchema: z.object({
                date: dateSchema.describe("Date of the window (YYYY-MM-DD)"),
                from: timeSchema.describe("Window start in HH:mm"),
                to: timeSchema.describe("Window end in HH:mm, later than from"),
                taskId: z.string().optional().describe("Only entries of this task"),
                isBillable: z.boolean().describe("true to mark billable, false for non-billable"),
            }),
        },
        async ({ date, from, to, taskId, isBillable }, ctx) =>
            runTool(ctx, async () => {
                const result = await applyBillingRange({ date, from, to, taskId, isBillable })

                if ("error" in result) {
                    return errorResult(result.error)
                }

                return jsonResult(result.data)
            })
    )
}
