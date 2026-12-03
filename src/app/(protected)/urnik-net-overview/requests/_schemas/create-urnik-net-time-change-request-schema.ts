import { z } from "zod"

const timeRegex = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/

export const UrnikTimeChangeModeSchema = z.enum(["START", "END"])

export type UrnikTimeChangeMode = z.infer<typeof UrnikTimeChangeModeSchema>

export const CreateUrnikNetTimeChangeRequestSchema = z.object({
    mode: UrnikTimeChangeModeSchema,
    date: z.date(),
    time: z.string().regex(timeRegex, "Time must be in HH:mm format"),
    comment: z.string().optional(),
})

export type CreateUrnikNetTimeChangeRequestInput = z.infer<
    typeof CreateUrnikNetTimeChangeRequestSchema
>
