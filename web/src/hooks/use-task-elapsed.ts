import { useSyncExternalStore } from "react";
import { useLocaleStore } from "@/stores/use-locale-store";

import { formatTaskElapsed, idleTaskTickerSubscribe, subscribeTaskTicker, taskTickerSnapshot } from "@/lib/canvas/task-ticker";

const localeSnapshot = () => useLocaleStore.getState().locale;

/** 生成任务已用时：共用一个每秒时钟；终态时不再订阅，耗时冻结在完成时刻。 */
export function useTaskElapsed(createdAt?: string, completedAt?: string) {
    // Static rendering must use the same current locale as translated labels,
    // rather than Zustand's pre-hydration initial locale.
    const locale = useSyncExternalStore(useLocaleStore.subscribe, localeSnapshot, localeSnapshot);
    const live = Boolean(createdAt) && !completedAt;
    const now = useSyncExternalStore(live ? subscribeTaskTicker : idleTaskTickerSubscribe, taskTickerSnapshot, taskTickerSnapshot);
    return formatTaskElapsed(createdAt, now, completedAt, locale);
}
