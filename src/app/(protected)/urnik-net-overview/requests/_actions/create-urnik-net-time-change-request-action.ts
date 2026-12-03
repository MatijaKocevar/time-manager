"use server"

import { revalidatePath } from "next/cache"
import { formatInTimeZone } from "date-fns-tz"
import { prisma } from "@/lib/prisma"
import { requireAuth } from "@/lib/auth-helpers"
import { APP_TIMEZONE } from "@/lib/utils"
import { getUrnikCookie } from "@/app/(protected)/urnik-net-overview/_utils/urnik-session"
import { URNIK_USER_AGENT } from "../../_utils/constants"
import { getErrorMessage } from "../../_utils/helpers"
import {
    CreateUrnikNetTimeChangeRequestSchema,
    type CreateUrnikNetTimeChangeRequestInput,
} from "../_schemas/create-urnik-net-time-change-request-schema"

interface UrnikTimeChangeResponse {
    isError?: boolean
    isWarning?: boolean
    error?: string
}

export async function createUrnikNetTimeChangeRequest(
    input: CreateUrnikNetTimeChangeRequestInput
): Promise<{ success: boolean; trackingId?: string; warning?: string; error?: string }> {
    let recordId: string | undefined

    try {
        const session = await requireAuth()

        const validation = CreateUrnikNetTimeChangeRequestSchema.safeParse(input)
        if (!validation.success) {
            return {
                success: false,
                error: validation.error.issues[0]?.message || "Validation failed",
            }
        }

        const { mode, date, time, comment } = validation.data

        const cookie = await getUrnikCookie()
        if (!cookie) {
            return { success: false, error: "Authentication failed" }
        }

        const record = await prisma.urnikRequest.create({
            data: {
                userId: session.user.id,
                category: "TIME_CHANGE",
                date,
                startTime: mode === "START" ? time : null,
                endTime: mode === "END" ? time : null,
                type: "WORK",
                status: "PENDING",
            },
        })

        recordId = record.id

        const urnikComment =
            comment && comment.trim().length > 0 ? `${comment.trim()} ${record.id}` : record.id

        const url = new URL("https://urnik.net/App/Main")
        url.searchParams.append(
            "handler",
            mode === "START" ? "SendStartChangeRequest" : "SendEndChangeRequest"
        )
        url.searchParams.append("time", time)
        url.searchParams.append("comment", urnikComment)
        url.searchParams.append("dateTime", formatInTimeZone(date, APP_TIMEZONE, "yyyy/MM/dd"))

        const response = await fetch(url.toString(), {
            method: "GET",
            headers: {
                "User-Agent": URNIK_USER_AGENT,
                Cookie: cookie,
                Accept: "*/*",
                "Accept-Language": "en-GB,en;q=0.9,sl;q=0.8",
                "X-Requested-With": "XMLHttpRequest",
                Referer: "https://urnik.net/App/Main",
            },
        })

        if (!response.ok) {
            await prisma.urnikRequest.update({
                where: { id: record.id },
                data: {
                    status: "FAILED",
                    errorMessage: `HTTP ${response.status}: ${response.statusText}`,
                },
            })
            return { success: false, error: `Request failed with status ${response.status}` }
        }

        const result = (await response.json().catch(() => null)) as UrnikTimeChangeResponse | null

        if (result?.isError) {
            await prisma.urnikRequest.update({
                where: { id: record.id },
                data: {
                    status: "FAILED",
                    errorMessage: result.error || "Urnik.net rejected the request",
                },
            })
            return { success: false, error: result.error || "Urnik.net rejected the request" }
        }

        revalidatePath("/urnik-net-overview/requests")

        return {
            success: true,
            trackingId: record.id,
            warning: result?.isWarning ? result.error : undefined,
        }
    } catch (error) {
        const errorMessage = getErrorMessage(error, "Failed to submit request")

        if (recordId) {
            await prisma.urnikRequest
                .update({
                    where: { id: recordId },
                    data: { status: "FAILED", errorMessage },
                })
                .catch(() => {})
        }

        return {
            success: false,
            error: errorMessage,
        }
    }
}
