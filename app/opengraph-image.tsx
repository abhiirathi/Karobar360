import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The picture shown when a Sankhya OS link is shared on WhatsApp, LinkedIn or X.
export const alt = "Sankhya OS: software for natural stone businesses";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const mark = await readFile(join(process.cwd(), "public/brand/sankhyaos-mark.png"));
  const markSrc = `data:image/png;base64,${mark.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#0f1412", color: "#e9ede9" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={markSrc} width={151} height={120} alt="" />
          <div style={{ fontSize: 56, fontWeight: 700, letterSpacing: -1.5 }}>SankhyaOS</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ fontSize: 92, fontWeight: 700, letterSpacing: -3, lineHeight: 1 }}>Every block, from quarry to invoice.</div>
          <div style={{ fontSize: 36, color: "rgba(233,237,233,0.7)" }}>Software for marble, granite and sandstone businesses, in Hindi and English.</div>
        </div>
      </div>
    ),
    size,
  );
}
