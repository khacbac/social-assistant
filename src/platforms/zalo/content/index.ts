/**
 * Content script Zalo Web (isolated world). Nhận lệnh từ background để:
 * mở hội thoại theo tên, đọc danh sách bài trong nhóm kho, và Chia sẻ một tin
 * vào nhiều nhóm qua hộp thoại "Chia sẻ" có sẵn của Zalo.
 */
import { randInt, sleep } from "@/core/humanize";
import { ZL, normName } from "../selectors";
import type { Box, ZaloPageState, ZaloPost, ZaloRequest, ZaloShareResponse } from "../messages";

declare global {
  interface Window {
    __SA_ZALO_CONTENT__?: boolean;
  }
}

if (!window.__SA_ZALO_CONTENT__) {
  window.__SA_ZALO_CONTENT__ = true;

  let actionLock = false;

  chrome.runtime.onMessage.addListener((message: ZaloRequest, _sender, sendResponse) => {
    handle(message)
      .then(sendResponse)
      .catch((err: Error) => sendResponse({ ok: false, error: err.message || String(err) }));
    return true;
  });

  async function handle(message: ZaloRequest): Promise<unknown> {
    if (message.type === "PING") {
      return { ok: true, platform: "zalo", state: pageState() };
    }
    if (pageState() !== "ok") throw new Error("Zalo Web chưa đăng nhập hoặc chưa tải xong.");
    if (actionLock) return { ok: false, error: "Đang có thao tác Zalo khác." };
    actionLock = true;
    try {
      switch (message.type) {
        case "ZALO_OPEN_CONV":
          return await openConversation(message.name);
        case "ZALO_LIST_POSTS":
          return await listPosts();
        case "ZALO_SHARE":
          return await shareMessage(message.messageId, message.groups, message.skipHover);
        default:
          return { ok: false, error: `Zalo không xử lý lệnh ${(message as { type: string }).type}.` };
      }
    } finally {
      actionLock = false;
    }
  }

  // ---- helpers ----
  function textOf(el: Element | null): string {
    if (!el) return "";
    return String((el as HTMLElement).innerText || el.textContent || "").trim();
  }
  function visible(el: Element | null): el is HTMLElement {
    if (!(el instanceof HTMLElement)) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none";
  }
  async function waitFor<T>(fn: () => T, timeout = 6000, step = 200): Promise<T> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return fn();
  }
  function center(el: Element): Box {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  }
  /** Gán giá trị cho input do React quản lý rồi bắn sự kiện input. */
  function setInputValue(input: HTMLInputElement, value: string): void {
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function hover(el: Element): void {
    const { x, y } = center(el);
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window };
    for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) {
      const Ctor = type.startsWith("pointer") ? PointerEvent : MouseEvent;
      el.dispatchEvent(new Ctor(type, init));
    }
  }

  function pageState(): ZaloPageState {
    if (document.querySelector(ZL.mainSearch)) return "ok";
    if (ZL.loginHints.some((s) => document.querySelector(s))) return "login_required";
    return "loading";
  }

  // ---- mở hội thoại ----
  function currentConvName(): string {
    return textOf(document.querySelector(ZL.headerTitle));
  }

  async function openConversation(name: string): Promise<unknown> {
    const want = normName(name);
    if (normName(currentConvName()) === want) return { ok: true };

    // 1) Có sẵn trong danh sách hội thoại đang hiển thị.
    const inList = [...document.querySelectorAll(ZL.convItem)].find(
      (item) => normName(textOf(item.querySelector(ZL.convName))) === want,
    );
    if (inList instanceof HTMLElement) {
      (inList.querySelector(".conv-item") as HTMLElement | null ?? inList).click();
    } else {
      // 2) Tìm qua ô tìm kiếm chính, bấm đúng dòng trùng tên.
      const search = document.querySelector(ZL.mainSearch) as HTMLInputElement | null;
      if (!search) throw new Error("Không thấy ô tìm kiếm Zalo.");
      search.click();
      setInputValue(search, name);
      const hit = await waitFor(() => {
        const leaves = [...document.querySelectorAll("#container .truncate, #container [class*='name']")];
        return leaves.find(
          (el) =>
            visible(el) &&
            !el.closest("#header, #messageView, #chatInfo") &&
            normName(textOf(el)) === want,
        ) as HTMLElement | undefined;
      }, 5000);
      if (!hit) throw new Error(`Không tìm thấy hội thoại "${name}".`);
      (hit.closest("[class*='item']") as HTMLElement | null ?? hit).click();
    }

    const opened = await waitFor(() => normName(currentConvName()) === want, 8000);
    if (!opened) throw new Error(`Không mở được hội thoại "${name}".`);
    await sleep(1200);
    return { ok: true };
  }

  // ---- đọc bài trong nhóm kho ----
  async function scrollToConversationStart(): Promise<void> {
    const scroller = document.querySelector(ZL.messageScroll) as HTMLElement | null;
    if (!scroller) return;
    for (let i = 0; i < 40 && !document.querySelector(ZL.convStart); i++) {
      scroller.scrollTop = 0;
      await sleep(800);
    }
  }

  async function listPosts(): Promise<unknown> {
    await scrollToConversationStart();
    const nodes = [...document.querySelectorAll(`#messageViewScroll ${ZL.messageNode}`)];
    const posts: ZaloPost[] = [];
    let orphanPhotos = 0;
    for (const node of nodes) {
      // Bỏ node con lồng trong 1 node tin khác.
      if (node.parentElement?.closest(ZL.messageNode)) continue;
      const isText = Boolean(node.querySelector(ZL.textMessage));
      const isPhoto = !isText && Boolean(node.querySelector(ZL.photoMessage));
      if (isText) {
        posts.push({
          key: node.id.replace(/^bb_msg_id_/, ""),
          messageIds: [node.id],
          preview: textOf(node.querySelector(ZL.textMessage)).replace(/\s+/g, " ").slice(0, 70),
          photoCount: 0,
        });
      } else if (isPhoto) {
        const last = posts[posts.length - 1];
        if (!last) {
          orphanPhotos += 1;
          continue;
        }
        last.messageIds.push(node.id);
        last.photoCount += node.querySelectorAll("img.zimg-el").length || 1;
      }
    }
    // Cuộn lại cuối để giao diện như cũ.
    const scroller = document.querySelector(ZL.messageScroll) as HTMLElement | null;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    return { ok: true, posts, orphanPhotos };
  }

  // ---- chia sẻ ----
  function findShareButton(node: Element): HTMLElement | null {
    const item = node.closest(".chat-item") ?? node;
    const scopes = [...item.querySelectorAll(ZL.floatingMenu), item];
    const pattern =
      '[title="Chia sẻ"], [data-id*="Share" i], [data-id*="Forward" i], i[class*="share" i], i[class*="forward" i]';
    for (const scope of scopes) {
      for (const el of scope.querySelectorAll(pattern)) {
        // Không lấy nút chia sẻ của TỪNG ảnh trong album (sẽ chỉ gửi 1 ảnh).
        if (el.closest(".album, #album-container")) continue;
        const btn = (el.closest('.z--btn--v2, [role="button"], button') as HTMLElement | null) ?? (el as HTMLElement);
        if (visible(btn)) return btn;
      }
    }
    return null;
  }

  function findShareModal(): HTMLElement | null {
    const modals = [...document.querySelectorAll(ZL.modal)].filter(visible);
    return (
      modals.find((m) => normName(textOf(m.querySelector(ZL.modalTitle))) === normName("Chia sẻ")) ?? null
    );
  }

  function footerButton(modal: Element, label: string): HTMLElement | null {
    return (
      ([...modal.querySelectorAll(ZL.modalFooterButtons)].find(
        (b) => normName(textOf(b)) === normName(label),
      ) as HTMLElement | undefined) ?? null
    );
  }

  async function cancelModal(modal: Element): Promise<void> {
    footerButton(modal, "Hủy")?.click();
    await sleep(600);
  }

  /**
   * Các cách gõ tìm 1 nhóm, từ chặt tới lỏng. Ô tìm của Zalo có thể không ra kết
   * quả khi tên có dấu câu (":", ","), nên thử thêm bản bỏ dấu câu và vài chữ đầu.
   * Dù gõ gì, vẫn chỉ tick dòng có tên khớp chính xác.
   */
  function searchQueries(group: string): string[] {
    const plain = group.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    const words = plain.split(" ");
    const queries = [group, plain, words.slice(0, 4).join(" "), words.slice(0, 2).join(" ")];
    return [...new Set(queries.filter((s) => s.length >= 2))];
  }

  async function tickGroup(
    modal: HTMLElement,
    input: HTMLInputElement,
    group: string,
  ): Promise<"ok" | "not_found" | "not_ticked"> {
    const want = normName(group);
    const findRow = () =>
      [...modal.querySelectorAll(ZL.shareRow)].find(
        (r) =>
          !r.classList.contains("invalid-item") &&
          normName(textOf(r.querySelector(ZL.shareRowName))) === want,
      ) as HTMLElement | undefined;

    let row: HTMLElement | undefined;
    for (const query of searchQueries(group)) {
      setInputValue(input, query);
      row = await waitFor(findRow, 2500);
      if (row) break;
    }
    if (!row) return "not_found";

    const box = row.querySelector(ZL.shareRowCheckbox);
    const before = box?.innerHTML ?? "";
    row.click();
    await sleep(350 + randInt(0, 250));
    if (box && box.innerHTML === before) {
      (box as HTMLElement).click();
      await sleep(350);
    }
    // Ô tick đổi hình = đã chọn. Không đọc được ô tick thì tin vào cú click.
    return !box || box.innerHTML !== before ? "ok" : "not_ticked";
  }

  async function shareMessage(
    messageId: string,
    groups: string[],
    skipHover?: boolean,
  ): Promise<ZaloShareResponse> {
    const node = document.getElementById(messageId);
    if (!node) return { ok: false, error: "Không thấy tin trong nhóm kho (đã bị xoá hoặc chưa tải)." };
    node.scrollIntoView({ block: "center" });
    await sleep(500);

    const frame = node.querySelector('[id^="message-frame_"]') ?? node;
    if (!skipHover) {
      hover(frame);
      hover(node);
    }
    const shareBtn = await waitFor(() => findShareButton(node), skipHover ? 2500 : 1500);
    if (!shareBtn) {
      if (skipHover) return { ok: false, error: 'Không thấy nút "Chia sẻ" khi rê chuột vào tin.' };
      return { ok: false, needHover: center(frame) };
    }
    shareBtn.click();

    const modal = await waitFor(() => findShareModal(), 5000);
    if (!modal) return { ok: false, error: 'Bấm "Chia sẻ" nhưng hộp thoại không mở.' };
    const input = modal.querySelector(ZL.shareSearch) as HTMLInputElement | null;
    if (!input) {
      await cancelModal(modal);
      return { ok: false, error: "Không thấy ô tìm kiếm trong hộp thoại Chia sẻ." };
    }

    const selected: string[] = [];
    const missing: string[] = [];
    const reasons: string[] = [];
    const queue = [...new Set(groups)];
    let remaining: string[] = [];
    let note = "";
    for (const [i, group] of queue.entries()) {
      const result = await tickGroup(modal, input, group);
      if (result === "ok") selected.push(group);
      else if (result === "not_ticked" && selected.length > 0) {
        // Zalo giới hạn số nhóm mỗi lần chia sẻ → gửi đợt này, phần còn lại để đợt sau.
        note = toastText();
        remaining = queue.slice(i);
        break;
      } else {
        if (result === "not_ticked") note = toastText();
        missing.push(group);
        reasons.push(`"${group}" (${result === "not_found" ? "không tìm thấy trong hộp Chia sẻ" : "tìm thấy nhưng không tick được"})`);
      }
      await sleep(250 + randInt(0, 300));
    }
    setInputValue(input, "");
    await sleep(400);

    if (missing.length > 0) {
      await cancelModal(modal);
      const extra = note ? ` — Zalo báo: "${note}"` : "";
      return { ok: false, error: `Không chọn được nhóm: ${reasons.join("; ")}${extra}`, selected, missing, note };
    }
    const selectedList = modal.querySelector(ZL.shareSelectedList);
    if (selectedList?.classList.contains("empty-list")) {
      await cancelModal(modal);
      return { ok: false, error: "Đã tick nhưng danh sách đã chọn vẫn trống.", selected, missing };
    }

    const send = footerButton(modal, "Chia sẻ");
    if (!send || /disabled/i.test(send.className) || send.getAttribute("aria-disabled") === "true") {
      await cancelModal(modal);
      return { ok: false, error: 'Nút "Chia sẻ" đang tắt.', selected, missing };
    }
    await sleep(300 + randInt(0, 400));
    send.click();

    const closed = await waitFor(() => !findShareModal(), 10_000);
    if (!closed) return { ok: false, error: 'Đã bấm "Chia sẻ" nhưng hộp thoại không đóng.', selected, missing };
    await sleep(800);
    return { ok: true, selected, missing, remaining, note };
  }

  /** Đọc thông báo nổi (toast) Zalo đang hiện, nếu có. */
  function toastText(): string {
    const nodes = document.querySelectorAll(
      '.zl-mini-notification, [class*="toast" i], [class*="snackbar" i], [class*="notification__content" i]',
    );
    for (const el of nodes) {
      const t = textOf(el).replace(/\s+/g, " ");
      if (visible(el) && t) return t.slice(0, 160);
    }
    return "";
  }
}

export {};
