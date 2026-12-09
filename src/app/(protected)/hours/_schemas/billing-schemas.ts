import { z } from "zod"

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/

export const BillingRangeSchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    from: z.string().regex(timePattern),
    to: z.string().regex(timePattern),
    taskId: z.string().optional(),
    isBillable: z.boolean(),
})

export type BillingRangeInput = z.input<typeof BillingRangeSchema>

export interface BillingSegment {
    id: string
    taskId: string
    taskTitle: string
    startTime: Date
    endTime: Date
    durationSeconds: number
    currentBillable: boolean
    insideSeconds: number
    action: "set" | "split"
}

export interface BillingPreview {
    rangeStart: Date
    rangeEnd: Date
    segments: BillingSegment[]
    totals: {
        seconds: number
    }
}

export type BillingPreviewResult = { data: BillingPreview } | { error: string }

export type BillingApplyResult =
    | { data: { updated: number; created: number; seconds: number } }
    | { error: string }
