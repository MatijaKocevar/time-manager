export interface UrnikNetRequest {
    no: string
    requestDate: string
    requestType: string
    period: string
    days: string
    hours: string
    current: string
    requested: string
    status: string
    confirmedBy: string
    notes: string
    hasActions: boolean
}

export function getStatusColor(status: string): string {
    const normalized = status.toLowerCase()
    if (normalized.includes("confirm")) return "text-green-600"
    if (normalized.includes("reject") || normalized.includes("cancel")) return "text-red-600"
    return "text-muted-foreground"
}
