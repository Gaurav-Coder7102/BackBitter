import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#11110f",
        color: "#f5f4ec",
        padding: 70,
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 24, fontWeight: 700 }}>
        <span style={{ width: 46, height: 46, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 13, background: "#d7f36a", color: "#11110f" }}>b.</span>
        <span>backbiter</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ color: "#ff775c", fontSize: 22, letterSpacing: 6, textTransform: "uppercase" }}>The group chat, in real life</div>
        <div style={{ display: "flex", flexWrap: "wrap", maxWidth: 980, fontSize: 78, lineHeight: 1.02, letterSpacing: -5 }}>
          <span>How well do you </span>
          <span style={{ color: "#d7f36a" }}>read the room?</span>
        </div>
      </div>
      <div style={{ color: "#a3a39a", fontSize: 21 }}>A little mind-reading. A lot of “I knew you’d say that.”</div>
    </div>,
    size,
  );
}
