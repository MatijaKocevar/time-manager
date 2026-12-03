"use server"

import { prisma } from "@/lib/prisma"
import { requireAuth } from "@/lib/auth-helpers"
import { APP_TIMEZONE } from "@/lib/utils"
import { formatInTimeZone } from "date-fns-tz"
import { getUrnikCookieForUser } from "@/app/(protected)/urnik-net-overview/_utils/urnik-session"
import { URNIK_USER_AGENT } from "../../_utils/constants"
import { getErrorMessage } from "../../_utils/helpers"
import type { UrnikTimeChangeMode } from "../_schemas/create-urnik-net-time-change-request-schema"

interface UrnikTimeInfoResponse {
    res?: string
    res2?: string
}

export interface UrnikDayTimeInfo {
    currentTime: string | null
    estimatedTime: string | null
}

function normalizeTime(value: string | undefined): string | null {
    if (!value) {
        return null
    }

    const normalized = value.trim()

    if (normalized === "" || normalized.toLowerCase().includes("ni ")) {
        return null
    }

    if (/^0?0:00$/.test(normalized)) {
        return null
    }

    return normalized
}

export async function fetchUrnikDayTimeInfo(
    mode: UrnikTimeChangeMode,
    date: Date
): Promise<{ success: boolean; data?: UrnikDayTimeInfo; error?: string }> {
    try {
        const session = await requireAuth()

        const cookie = await getUrnikCookieForUser(session.user.id)
        if (!cookie) {
            return { success: false, error: "Authentication failed" }
        }

        const user = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { urnikUserId: true },
        })

        if (!user?.urnikUserId) {
            return { success: false, error: "Urnik.net user ID not available" }
        }

        const url = new URL(`https://urnik.net/Api/WorkFromHome/${user.urnikUserId}`)
        url.searchParams.append("Setting", "9")
        url.searchParams.append("from", formatInTimeZone(date, APP_TIMEZONE, "yyyy/M/d"))
        url.searchParams.append("type", mode === "START" ? "0" : "1")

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
            return { success: false, error: `Failed to load day info: ${response.status}` }
        }

        const result = (await response.json().catch(() => null)) as UrnikTimeInfoResponse | null

        return {
            success: true,
            data: {
                currentTime: normalizeTime(result?.res),
                estimatedTime: normalizeTime(result?.res2),
            },
        }
    } catch (error) {
        return {
            success: false,
            error: getErrorMessage(error, "Failed to load day info"),
        }
    }
}
