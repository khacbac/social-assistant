import { useState } from "react";
import type { AppState } from "@/core/types";
import { sendCommand, type Command } from "@/core/rpc";

export function ZaloPage({ state }: { state: AppState }) {
  const z = state.zalo;
  const [sourceGroup, setSourceGroup] = useState(z.sourceGroup);
  const [groupsText, setGroupsText] = useState(z.targetGroups.join("\n"));
  const [slotsText, setSlotsText] = useState(z.slots.join(", "));
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const flash = (text: string, error = false) => {
    setMsg({ text, error });
    setTimeout(() => setMsg(null), 3000);
  };

  const run = async (cmd: Command, okText: string) => {
    const res = await sendCommand(cmd);
    flash(res.ok ? okText : res.error || "Lỗi", !res.ok);
  };

  const save = () =>
    run(
      {
        type: "ZALO_SAVE",
        settings: {
          sourceGroup,
          targetGroups: groupsText.split("\n"),
          slots: slotsText.split(/[,\n]/).filter((s) => s.trim()),
        },
      },
      "Đã lưu ✓",
    );

  return (
    <section className="stack">
      <div className="card">
        <div className="card__head">
          <div>
            <strong>Đăng bài theo khung giờ</strong>
            <p className="muted">
              Mỗi lượt lấy bài kế tiếp trong nhóm kho (1 tin chữ + ảnh ngay sau nó) và Chia sẻ vào
              tất cả nhóm bên dưới. Hết bài thì quay vòng lại từ bài đầu.
            </p>
          </div>
          <span className={`badge ${z.enabled ? "on" : ""}`}>{z.enabled ? "Đang bật lịch" : "Tắt"}</span>
        </div>
        {z.enabled && z.nextAt && (
          <p className="muted">Lượt kế tiếp: {new Date(z.nextAt).toLocaleString("vi-VN")}</p>
        )}
        {z.lastPost && (
          <p className="muted">
            Lần đăng gần nhất: {new Date(z.lastPost.at).toLocaleString("vi-VN")} — "{z.lastPost.preview.slice(0, 50)}…"
          </p>
        )}
        <p className="muted">Đã đăng trong vòng này: {z.postedKeys.length} bài.</p>
        <div className="row">
          <button onClick={() => void run({ type: "ZALO_RUN", mode: "preview" }, "Đang xem trước — xem tab Nhật ký")}>
            Xem trước bài kế tiếp
          </button>
          <button onClick={() => void run({ type: "ZALO_RUN", mode: "test" }, "Đang đăng thử — xem tab Nhật ký")}>
            Đăng thử vào My Documents
          </button>
          <button onClick={() => void run({ type: "ZALO_RUN", mode: "live" }, "Đang đăng — xem tab Nhật ký")}>
            Đăng ngay
          </button>
          {z.enabled ? (
            <button className="danger" onClick={() => void run({ type: "ZALO_SET_ENABLED", enabled: false }, "Đã tắt lịch")}>
              Tắt lịch
            </button>
          ) : (
            <button className="primary" onClick={() => void run({ type: "ZALO_SET_ENABLED", enabled: true }, "Đã bật lịch")}>
              Bật lịch
            </button>
          )}
          <button className="ghost" onClick={() => void run({ type: "ZALO_RESET_ROUND" }, "Sẽ đăng lại từ bài đầu")}>
            Bắt đầu lại từ bài đầu
          </button>
        </div>
      </div>

      <label className="field">
        <span>Nhóm kho bài</span>
        <input value={sourceGroup} onChange={(e) => setSourceGroup(e.target.value)} />
        <small className="muted">Chỉ chứa bài đăng. Mỗi bài: gửi tin chữ trước, rồi gửi ảnh.</small>
      </label>

      <label className="field">
        <span>Nhóm đích (mỗi dòng 1 nhóm, đúng tên trên Zalo)</span>
        <textarea rows={9} value={groupsText} onChange={(e) => setGroupsText(e.target.value)} />
        <small className="muted">
          So khớp chính xác tên (bỏ qua khoảng trắng, hoa/thường). Thiếu 1 nhóm là huỷ cả lượt, không đăng thiếu.
        </small>
      </label>

      <label className="field">
        <span>Khung giờ (cách nhau bởi dấu phẩy)</span>
        <input value={slotsText} onChange={(e) => setSlotsText(e.target.value)} placeholder="11:00, 15:00, 21:00" />
      </label>

      <div className="row">
        <button className="primary" onClick={() => void save()}>
          Lưu cài đặt Zalo
        </button>
        {msg && <span className={msg.error ? "err" : "muted"}>{msg.text}</span>}
      </div>

      <p className="muted">
        Cần: Chrome đang mở và đã đăng nhập chat.zalo.me. Bot dùng tab Zalo đang mở (nếu có), không thì tự mở
        rồi đóng sau khi đăng.
      </p>
    </section>
  );
}
