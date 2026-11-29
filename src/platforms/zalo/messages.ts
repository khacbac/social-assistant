/** Giao thức message background ↔ content script Zalo Web (chat.zalo.me). */

export type ZaloPageState = "ok" | "login_required" | "loading";

/** Một bài trong nhóm kho: 1 tin chữ + các tin ảnh ngay sau nó. */
export interface ZaloPost {
  /** Khoá ổn định = id tin chữ (dùng để nhớ đã đăng). */
  key: string;
  /** Id DOM (`bb_msg_id_…`) các tin cần chia sẻ, theo thứ tự: chữ trước, ảnh sau. */
  messageIds: string[];
  /** Vài chữ đầu để log/hiển thị. */
  preview: string;
  photoCount: number;
}

export interface Box {
  x: number;
  y: number;
}

export type ZaloRequest =
  | { type: "PING" }
  | { type: "ZALO_OPEN_CONV"; name: string }
  | { type: "ZALO_LIST_POSTS" }
  | { type: "ZALO_SHARE"; messageId: string; groups: string[]; skipHover?: boolean };

export interface ZaloPingResponse {
  ok: true;
  platform: "zalo";
  state: ZaloPageState;
}

export interface ZaloListResponse {
  ok: true;
  posts: ZaloPost[];
  /** Có tin ảnh đứng trước tin chữ đầu tiên (không thuộc bài nào) → cảnh báo. */
  orphanPhotos: number;
}

export interface ZaloShareResponse {
  ok: boolean;
  error?: string;
  /** Không hiện được menu bằng sự kiện giả → background rê chuột thật (CDP) vào toạ độ này rồi gọi lại. */
  needHover?: Box;
  selected?: string[];
  missing?: string[];
  /** Chạm giới hạn số nhóm/lần của Zalo: đã gửi `selected`, còn các nhóm này cho đợt sau. */
  remaining?: string[];
  /** Thông báo Zalo hiện lên lúc tick hỏng (nếu có), để ghi log. */
  note?: string;
}

export interface ZaloSimpleResponse {
  ok: boolean;
  error?: string;
}
