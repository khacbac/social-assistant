/**
 * Selector Zalo Web, lấy từ HTML thật của chat.zalo.me (11/2026).
 * Zalo đổi giao diện thì sửa ở đây trước.
 */
export const ZL = {
  /** Có ô này = đã đăng nhập và app đã load. */
  mainSearch: "#contact-search-input",
  /** Trang đăng nhập (QR / mật khẩu). */
  loginHints: ['[class*="qrcode"]', '[class*="login-"]', 'a[href*="id.zalo.me"]'],

  convItem: ".msg-item",
  convName: ".conv-item-title__name .truncate",
  headerTitle: "#header .header-title",

  messageScroll: "#messageViewContainer",
  /** Chỉ có khi đã cuộn tới đầu hội thoại. */
  convStart: ".message-view__groupName",
  chatItem: "#messageViewScroll .chat-item",
  messageNode: '[id^="bb_msg_id_"]',
  textMessage: '.text-message__container, [data-id$="Msg_Text"]',
  photoMessage: '.card--group-photo, #album-container, .chat-message-picture__photooverlay, img.zimg-el',
  floatingMenu: ".floating-menu-wrapper",

  modal: ".zl-modal",
  modalTitle: ".zl-modal__dialog__header__title-text",
  shareSearch: 'input[data-id="txt_SpamMsg_Search"]',
  shareRow: ".share-msg__conv-item",
  shareRowName: ".share-msg__conv-item__name .truncate",
  shareRowCheckbox: ".share-msg__conv-item__check-box",
  shareSelectedList: ".share-msg__selected-list",
  modalFooterButtons: ".zl-modal__footer .zl-modal__footer__button",
} as const;

/**
 * Chuẩn hoá tên nhóm để so khớp CHÍNH XÁC (không phải "chứa"): bỏ ký tự ẩn của
 * emoji, bỏ mọi khoảng trắng (Zalo hiển thị emoji có/không cách tuỳ chỗ), không
 * phân biệt hoa/thường. "CHỢ FPT 3" vẫn khác "CHỢ NỘI BỘ FPT 3".
 */
export function normName(s: string): string {
  return String(s || "")
    .normalize("NFC")
    .replace(/[​-‍︎️⁠]/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}
