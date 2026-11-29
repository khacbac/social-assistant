/** Lịch Zalo theo khung giờ cố định trong ngày (giờ máy), dùng 1 alarm. */
import { log } from "@/core/log";
import { getState, updateState } from "@/core/storage";
import { runZalo } from "./runner";

export const ZALO_ALARM = "zalo::post";
/** Máy tắt/ngủ qua giờ đăng quá lâu thì bỏ lượt đó thay vì đăng muộn. */
const MAX_LATE_MS = 45 * 60_000;

/** Kiểm tra & chuẩn hoá "H:MM"/"HH:MM" → "HH:MM", sắp xếp, bỏ trùng. */
export function parseSlots(input: string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const m = raw.trim().match(/^(\d{1,2})[:h.](\d{2})$/i);
    if (!m) throw new Error(`Khung giờ không hợp lệ: "${raw}" (dạng 11:00).`);
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) throw new Error(`Khung giờ không hợp lệ: "${raw}".`);
    out.add(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return [...out].sort();
}

/** Thời điểm khung giờ kế tiếp sau `from`. */
export function nextSlotTime(slots: string[], from = Date.now()): number | null {
  let best: number | null = null;
  for (const slot of slots) {
    const [h, m] = slot.split(":").map(Number);
    const d = new Date(from);
    d.setHours(h!, m!, 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    if (best === null || d.getTime() < best) best = d.getTime();
  }
  return best;
}

export async function scheduleZalo(): Promise<void> {
  const { zalo } = await getState();
  await chrome.alarms.clear(ZALO_ALARM);
  const when = zalo.enabled ? nextSlotTime(zalo.slots) : null;
  if (when !== null) await chrome.alarms.create(ZALO_ALARM, { when });
  await updateState((draft) => {
    draft.zalo.nextAt = when;
  });
}

export async function setZaloEnabled(enabled: boolean): Promise<void> {
  await updateState((draft) => {
    draft.zalo.enabled = enabled;
  });
  await scheduleZalo();
}

export async function handleZaloAlarm(): Promise<void> {
  const { zalo } = await getState();
  if (!zalo.enabled) return;
  const late = zalo.nextAt ? Date.now() - zalo.nextAt : 0;
  if (late > MAX_LATE_MS) {
    await log("warn", `Zalo: bỏ lượt ${new Date(zalo.nextAt!).toLocaleString("vi-VN")} vì máy tắt/ngủ quá giờ.`);
  } else {
    await runZalo("live");
  }
  await scheduleZalo();
}
