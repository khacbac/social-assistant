import type { AiSettings, ChannelProfile, JobKind, PlatformId, ZaloSettings } from "./types";

/** Chế độ chạy tay của Zalo: xem trước (không đăng), đăng thử vào My Documents, đăng thật. */
export type ZaloRunMode = "preview" | "test" | "live";

/** Lệnh UI gửi xuống service worker. UI đọc state trực tiếp từ storage. */
export type Command =
  | { type: "RUN_ONCE"; platform: PlatformId; kind: JobKind }
  | { type: "START_JOB"; platform: PlatformId; kind: JobKind }
  | { type: "STOP_JOB"; platform: PlatformId; kind: JobKind }
  | { type: "SAVE_PROFILE"; profile: ChannelProfile }
  | { type: "DELETE_PROFILE"; id: string }
  | { type: "SET_ACTIVE_PROFILE"; id: string }
  | { type: "SAVE_AI"; ai: AiSettings }
  | { type: "CLEAR_LOGS" }
  | { type: "ZALO_SAVE"; settings: Pick<ZaloSettings, "sourceGroup" | "targetGroups" | "slots"> }
  | { type: "ZALO_RUN"; mode: ZaloRunMode }
  | { type: "ZALO_SET_ENABLED"; enabled: boolean }
  | { type: "ZALO_RESET_ROUND" };

export interface CommandResult {
  ok: boolean;
  error?: string;
}

/** Gửi lệnh từ UI và chờ kết quả. */
export function sendCommand(cmd: Command): Promise<CommandResult> {
  return chrome.runtime.sendMessage(cmd);
}
