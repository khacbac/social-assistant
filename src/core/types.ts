/** Nền tảng được hỗ trợ. Thêm nền tảng = thêm giá trị ở đây. */
export type PlatformId = "tiktok" | "youtube";

export const PLATFORMS: PlatformId[] = ["tiktok", "youtube"];

/** Tất cả loại job (hợp của mọi nền tảng). Mỗi adapter chỉ làm phần của mình. */
export type JobKind = "comment" | "scroll" | "follow" | "like" | "subscribe";

export const JOB_KINDS: JobKind[] = ["comment", "scroll", "follow", "like", "subscribe"];

/** Ngôn ngữ comment của 1 kênh. */
export type CommentLanguage = "vi" | "en";

export const COMMENT_LANGUAGE_LABELS: Record<CommentLanguage, string> = {
  vi: "Tiếng Việt",
  en: "English",
};

/** Cấu hình lịch chạy cho 1 job (giãn cách ngẫu nhiên + chu kỳ làm/nghỉ). */
export interface ScheduleConfig {
  /** Giãn cách tối thiểu giữa 2 lần chạy (phút). */
  minMinutes: number;
  /** Giãn cách tối đa (phút). */
  maxMinutes: number;
  /** Số giờ làm liên tục trước khi nghỉ. 0 = không nghỉ. */
  workHours: number;
  /** Số giờ nghỉ sau mỗi chu kỳ làm. */
  restHours: number;
}

export const DEFAULT_SCHEDULE: ScheduleConfig = {
  minMinutes: 15,
  maxMinutes: 45,
  workHours: 0,
  restHours: 0,
};

/**
 * Một "kênh" của người dùng: mỗi kênh một chủ đề, có bộ từ khoá lọc và
 * system prompt riêng. Giải bài toán nhiều kênh nhiều topic.
 */
export interface ChannelProfile {
  id: string;
  name: string;
  platform: PlatformId;
  /** Ngôn ngữ viết comment. */
  commentLanguage: CommentLanguage;
  /** Mô tả chủ đề kênh cho Haiku xét liên quan (rộng, tự nhiên). */
  topic: string;
  /** Từ khoá — dùng cho lọc thô job follow (comment để Haiku xét). */
  keywords: string[];
  /** v1 chỉ hỗ trợ "soft". */
  relevanceMode: "soft";
  /** Điểm liên quan tối thiểu để nhận video (số keyword khớp). */
  minRelevanceScore: number;
  /** System prompt sinh comment cho kênh này. */
  systemPrompt: string;
  /** Nguồn video để bình luận. [] = For You. Hoặc @user / #hashtag / URL. */
  sources: string[];
  schedule: ScheduleConfig;
  /** Khoá các video đã bình luận (dedupe), mới nhất đứng đầu. */
  commentedKeys: string[];
  /** Handle các tài khoản đã follow (dedupe job follow). */
  followedKeys: string[];
}

/** Cấu hình AI (Anthropic). */
export interface AiSettings {
  apiKey: string;
  model: string;
  maxChars: number;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  apiKey: "",
  model: "claude-haiku-5-5",
  maxChars: 150,
};

/** Trạng thái bật/tắt + lần chạy kế tiếp của từng job trên từng nền tảng. */
export interface JobRuntime {
  enabled: boolean;
  nextAt: number | null;
}

export type PlatformRuntime = Record<JobKind, JobRuntime>;

export interface LogEntry {
  at: number;
  level: "info" | "success" | "warn" | "error";
  message: string;
}

/**
 * Đăng bài Zalo theo khung giờ cố định: lấy bài trong một nhóm "kho bài"
 * (mỗi bài = 1 tin chữ + ảnh ngay sau nó) rồi Chia sẻ vào các nhóm đích.
 * Tách khỏi PlatformId vì không dùng kênh/AI/lịch ngẫu nhiên.
 */
export interface ZaloSettings {
  /** Đang bật lịch đăng theo khung giờ. */
  enabled: boolean;
  /** Tên nhóm kho bài (chỉ chứa bài đăng). */
  sourceGroup: string;
  /** Tên các nhóm đích, khớp chính xác tên hiển thị trên Zalo. */
  targetGroups: string[];
  /** Khung giờ "HH:MM" theo giờ máy. */
  slots: string[];
  /** Khoá các bài đã đăng trong vòng hiện tại (hết bài thì bắt đầu vòng mới). */
  postedKeys: string[];
  /** Thời điểm lượt kế tiếp (ms) hoặc null khi tắt. */
  nextAt: number | null;
  /** Tóm tắt lần đăng gần nhất để hiện trên UI. */
  lastPost: { at: number; preview: string } | null;
}

export const DEFAULT_ZALO_SETTINGS: ZaloSettings = {
  enabled: false,
  sourceGroup: "Ngũ cốc nhà Thảo",
  targetGroups: [
    "CHỢ FPT 2",
    "Chợ Nội Bộ Plaza 2",
    "ChợCưDân FPT Plaza 3",
    "CHỢ NỘI BỘ FPT 3 ✅💗",
    "HỘI❤️CHỢ🧡CUNG💛CẦU💚ONLINE💙FPT",
    "Chợ Fpt Plaza2",
    "CHỢ FPT 3",
    "FPT: CHỢ CƯ DÂN FPT PLAZA 1,2,3",
  ],
  slots: ["11:00", "15:00", "21:00"],
  postedKeys: [],
  nextAt: null,
  lastPost: null,
};

/** Toàn bộ state được lưu trong chrome.storage.local. */
export interface AppState {
  zalo: ZaloSettings;
  profiles: ChannelProfile[];
  /** Kênh đang hoạt động theo từng nền tảng. */
  activeProfileId: Record<PlatformId, string | null>;
  ai: AiSettings;
  runtime: Record<PlatformId, PlatformRuntime>;
  workTabId: Record<PlatformId, number | null>;
  logs: LogEntry[];
}
