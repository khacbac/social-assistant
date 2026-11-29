import { defaultState, getState, setState, updateState } from "@/core/storage";
import { log } from "@/core/log";
import type { Command, CommandResult } from "@/core/rpc";
import { runJob } from "./job-runner";
import { handleAlarm, startJob, stopJob } from "./scheduler";
import { runZalo } from "@/platforms/zalo/runner";
import {
  ZALO_ALARM,
  handleZaloAlarm,
  parseSlots,
  scheduleZalo,
  setZaloEnabled,
} from "@/platforms/zalo/schedule";

const STORAGE_KEY = "social-assistant:state";

// Mở lại trình duyệt: đảm bảo alarm Zalo còn (nếu đang bật lịch).
chrome.runtime.onStartup.addListener(async () => {
  const state = await getState();
  if (state.zalo.enabled && !(await chrome.alarms.get(ZALO_ALARM))) await scheduleZalo();
});

// Khởi tạo state lần đầu cài đặt.
chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  if (!stored[STORAGE_KEY]) {
    await setState(defaultState());
    await log("info", "Social Assistant đã cài đặt. Kênh mẫu: IELTS.");
  }
});

// Alarm -> chạy job.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ZALO_ALARM) void handleZaloAlarm();
  else void handleAlarm(alarm.name);
});

// Lệnh từ UI.
chrome.runtime.onMessage.addListener((msg: Command, _sender, sendResponse) => {
  handleCommand(msg)
    .then(sendResponse)
    .catch((err: Error) => sendResponse({ ok: false, error: err.message }));
  return true; // phản hồi bất đồng bộ
});

async function handleCommand(cmd: Command): Promise<CommandResult> {
  switch (cmd.type) {
    case "RUN_ONCE":
      void runJob(cmd.platform, cmd.kind);
      return { ok: true };

    case "START_JOB": {
      const state = await getState();
      const profile = state.profiles.find(
        (p) => p.id === state.activeProfileId[cmd.platform] && p.platform === cmd.platform,
      );
      if (!profile) return { ok: false, error: `Chưa chọn kênh ${cmd.platform} hoạt động.` };
      await startJob(cmd.platform, cmd.kind, profile.schedule);
      return { ok: true };
    }

    case "STOP_JOB":
      await stopJob(cmd.platform, cmd.kind);
      return { ok: true };

    case "SAVE_PROFILE":
      await updateState((draft) => {
        const idx = draft.profiles.findIndex((p) => p.id === cmd.profile.id);
        if (idx >= 0) draft.profiles[idx] = cmd.profile;
        else draft.profiles.push(cmd.profile);
      });
      return { ok: true };

    case "DELETE_PROFILE":
      await updateState((draft) => {
        const gone = draft.profiles.find((p) => p.id === cmd.id);
        draft.profiles = draft.profiles.filter((p) => p.id !== cmd.id);
        if (gone && draft.activeProfileId[gone.platform] === cmd.id) {
          draft.activeProfileId[gone.platform] =
            draft.profiles.find((p) => p.platform === gone.platform)?.id ?? null;
        }
      });
      return { ok: true };

    case "SET_ACTIVE_PROFILE":
      await updateState((draft) => {
        const p = draft.profiles.find((x) => x.id === cmd.id);
        if (p) draft.activeProfileId[p.platform] = cmd.id;
      });
      return { ok: true };

    case "SAVE_AI":
      await updateState((draft) => {
        draft.ai = cmd.ai;
      });
      return { ok: true };

    case "CLEAR_LOGS":
      await updateState((draft) => {
        draft.logs = [];
      });
      return { ok: true };

    case "ZALO_SAVE": {
      const slots = parseSlots(cmd.settings.slots);
      const targetGroups = [...new Set(cmd.settings.targetGroups.map((g) => g.trim()).filter(Boolean))];
      await updateState((draft) => {
        draft.zalo.sourceGroup = cmd.settings.sourceGroup.trim();
        draft.zalo.targetGroups = targetGroups;
        draft.zalo.slots = slots;
      });
      await scheduleZalo();
      return { ok: true };
    }

    case "ZALO_RUN":
      void runZalo(cmd.mode);
      return { ok: true };

    case "ZALO_SET_ENABLED": {
      const state = await getState();
      if (cmd.enabled && state.zalo.slots.length === 0) return { ok: false, error: "Chưa có khung giờ nào." };
      await setZaloEnabled(cmd.enabled);
      return { ok: true };
    }

    case "ZALO_RESET_ROUND":
      await updateState((draft) => {
        draft.zalo.postedKeys = [];
      });
      return { ok: true };

    default: {
      const _exhaustive: never = cmd;
      return { ok: false, error: `Lệnh không hỗ trợ: ${JSON.stringify(_exhaustive)}` };
    }
  }
}
