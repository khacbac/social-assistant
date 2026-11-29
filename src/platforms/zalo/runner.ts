/**
 * Một lượt đăng Zalo: mở chat.zalo.me → vào nhóm kho → chọn bài kế tiếp →
 * Chia sẻ tin chữ rồi tin ảnh vào tất cả nhóm đích (1 hộp thoại / 1 tin).
 */
import { randInt, sleep } from "@/core/humanize";
import { log } from "@/core/log";
import { getState, updateState } from "@/core/storage";
import { focusTab, sendToTab } from "@/background/messaging";
import type { ZaloRunMode } from "@/core/rpc";
import type { ZaloSettings } from "@/core/types";
import type {
  Box,
  ZaloListResponse,
  ZaloPingResponse,
  ZaloPost,
  ZaloShareResponse,
  ZaloSimpleResponse,
} from "./messages";

const ZALO_URL = "https://chat.zalo.me/";
/** Đích khi đăng thử: chỉ mình bạn thấy. */
const TEST_TARGET = "My Documents";

let running = false;

export async function runZalo(mode: ZaloRunMode): Promise<void> {
  if (running) {
    await log("warn", "Zalo: đang có lượt đăng khác chạy, bỏ qua.");
    return;
  }
  running = true;
  let createdTabId: number | null = null;
  try {
    const { zalo } = await getState();
    validate(zalo);

    const { tabId, created } = await openZaloTab();
    if (created) createdTabId = tabId;
    await waitReady(tabId);

    const opened = await sendToTab<ZaloSimpleResponse>(tabId, { type: "ZALO_OPEN_CONV", name: zalo.sourceGroup });
    if (!opened.ok) throw new Error(opened.error || `Không mở được nhóm kho "${zalo.sourceGroup}".`);

    const list = await sendToTab<ZaloListResponse>(tabId, { type: "ZALO_LIST_POSTS" });
    if (list.orphanPhotos > 0) {
      await log("warn", `Zalo: có ${list.orphanPhotos} tin ảnh đứng trước tin chữ đầu tiên trong nhóm kho, bị bỏ qua.`);
    }
    if (list.posts.length === 0) throw new Error(`Nhóm kho "${zalo.sourceGroup}" chưa có bài nào (cần 1 tin chữ + ảnh).`);

    const { post, newRound } = pickNext(list.posts, zalo.postedKeys);
    const label = `"${post.preview.slice(0, 50)}…" (${post.photoCount} ảnh)`;

    if (mode === "preview") {
      await log(
        "info",
        `Zalo xem trước: kho có ${list.posts.length} bài, bài kế tiếp là ${label}${newRound ? " — bắt đầu vòng mới" : ""}.`,
      );
      return;
    }

    const groups = mode === "test" ? [TEST_TARGET] : zalo.targetGroups;
    await log("info", `Zalo: đăng ${label} vào ${groups.length} nhóm${mode === "test" ? " (thử, My Documents)" : ""}…`);

    for (const [i, messageId] of post.messageIds.entries()) {
      const what = i === 0 ? "tin chữ" : "ảnh";
      // Zalo giới hạn số nhóm mỗi lần Chia sẻ → có thể phải gửi nhiều đợt.
      let pending = groups;
      let sentCount = 0;
      while (pending.length > 0) {
        const res = await shareWithHoverFallback(tabId, messageId, pending);
        if (!res.ok || !res.selected?.length) {
          const partial =
            i > 0 ? " (tin chữ đã gửi, phần ảnh lỗi)" : sentCount > 0 ? ` (đã gửi ${sentCount} nhóm)` : "";
          throw new Error(`chia sẻ ${what} lỗi${partial}: ${res.error || "không chọn được nhóm nào"}`);
        }
        sentCount += res.selected.length;
        pending = res.remaining ?? [];
        if (pending.length > 0) {
          const zaloNote = res.note ? ` Zalo báo: "${res.note}".` : "";
          await log(
            "info",
            `Zalo: mỗi lần chỉ chọn được ${res.selected.length} nhóm, đã gửi ${what} đợt này; còn ${pending.length} nhóm.${zaloNote}`,
          );
          await sleep(randInt(3000, 6000));
        }
      }
      // Tin chữ đã lên nhóm thì tính là đã đăng, để lượt sau không gửi lặp chữ.
      if (i === 0 && mode === "live") await markPosted(post, newRound);
      await sleep(randInt(2500, 5000));
    }

    await log("success", `Zalo: đã đăng ${label} vào ${groups.join(", ")}.`);
  } catch (err) {
    await log("error", `Zalo: ${(err as Error).message}`);
  } finally {
    if (createdTabId != null) {
      await chrome.tabs.remove(createdTabId).catch(() => {});
    }
    running = false;
  }
}

async function markPosted(post: ZaloPost, newRound: boolean): Promise<void> {
  await updateState((draft) => {
    const base = newRound ? [] : draft.zalo.postedKeys;
    draft.zalo.postedKeys = [post.key, ...base.filter((k) => k !== post.key)];
    draft.zalo.lastPost = { at: Date.now(), preview: post.preview };
  });
}

function validate(zalo: ZaloSettings): void {
  if (!zalo.sourceGroup.trim()) throw new Error("Chưa nhập tên nhóm kho bài.");
  if (zalo.targetGroups.length === 0) throw new Error("Chưa có nhóm đích nào.");
}

/** Bài cũ nhất chưa đăng trong vòng này; hết bài thì quay về bài đầu (vòng mới). */
export function pickNext(posts: ZaloPost[], postedKeys: string[]): { post: ZaloPost; newRound: boolean } {
  const done = new Set(postedKeys);
  const fresh = posts.find((p) => !done.has(p.key));
  if (fresh) return { post: fresh, newRound: false };
  return { post: posts[0]!, newRound: true };
}

/** Dùng tab chat.zalo.me đang mở (Zalo Web không thích nhiều tab); không có thì mở mới. */
async function openZaloTab(): Promise<{ tabId: number; created: boolean }> {
  const [existing] = await chrome.tabs.query({ url: "https://chat.zalo.me/*" });
  if (existing?.id != null) return { tabId: existing.id, created: false };
  const tab = await chrome.tabs.create({ url: ZALO_URL, active: false });
  if (tab.id == null) throw new Error("Không mở được tab Zalo.");
  return { tabId: tab.id, created: true };
}

async function waitReady(tabId: number): Promise<void> {
  let start = Date.now();
  let last: ZaloPingResponse["state"] | "no_script" = "no_script";
  let reloaded = false;
  while (Date.now() - start < 45_000) {
    try {
      const ping = await sendToTab<ZaloPingResponse>(tabId, { type: "PING" });
      last = ping.state;
      if (ping.state === "ok") {
        await sleep(1500);
        return;
      }
    } catch {
      last = "no_script";
      // Tab mở từ trước khi cài/reload extension thì chưa có content script → tải lại 1 lần.
      if (!reloaded && Date.now() - start > 3000) {
        reloaded = true;
        await log("info", "Zalo: tab Zalo chưa nhận extension, đang tải lại tab…");
        await chrome.tabs.reload(tabId);
        start = Date.now();
      }
    }
    await sleep(1000);
  }
  if (last === "login_required") throw new Error("Zalo Web chưa đăng nhập. Mở chat.zalo.me và đăng nhập trước.");
  if (last === "no_script") {
    throw new Error("Extension không kết nối được tab Zalo. Reload extension ở chrome://extensions rồi F5 tab chat.zalo.me.");
  }
  throw new Error("Zalo Web mở được nhưng không thấy giao diện chat (ô tìm kiếm) sau 45 giây.");
}

/**
 * Nút "Chia sẻ" chỉ hiện khi rê chuột vào tin. Thử sự kiện giả trước; nếu Zalo
 * không phản ứng thì rê chuột thật (chrome.debugger) vào tin rồi thử lại.
 */
async function shareWithHoverFallback(tabId: number, messageId: string, groups: string[]): Promise<ZaloShareResponse> {
  const first = await sendToTab<ZaloShareResponse>(tabId, { type: "ZALO_SHARE", messageId, groups });
  if (first.ok || !first.needHover) return first;

  await trustedHover(tabId, first.needHover);
  return sendToTab<ZaloShareResponse>(tabId, { type: "ZALO_SHARE", messageId, groups, skipHover: true });
}

async function trustedHover(tabId: number, at: Box): Promise<void> {
  await focusTab(tabId);
  await sleep(300);
  const target: chrome.debugger.Debuggee = { tabId };
  try {
    await chrome.debugger.attach(target, "1.3");
  } catch (error) {
    if (!/already attached/i.test(String((error as Error)?.message || error))) {
      throw new Error("Không rê chuột được vào tab Zalo (quyền debugger). Đóng DevTools trên tab Zalo rồi thử lại.");
    }
  }
  try {
    // Đi vài bước tới tin để Zalo nhận mouseenter như người thật.
    for (const dx of [-60, -30, -10, 0]) {
      await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: at.x + dx,
        y: at.y,
        button: "none",
        pointerType: "mouse",
      });
      await sleep(60 + randInt(0, 60));
    }
    await sleep(300);
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}
