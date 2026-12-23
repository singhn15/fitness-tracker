import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The readiness ring, for the phone's home screen. */
export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#14161b" }}>
        <svg width="112" height="112" viewBox="0 0 112 112">
          <circle cx="56" cy="56" r="46" fill="none" stroke="#1f3a5a" strokeWidth="14" />
          <circle cx="56" cy="56" r="46" fill="none" stroke="#338ced" strokeWidth="14" strokeLinecap="round" strokeDasharray="217 289" transform="rotate(-90 56 56)" />
        </svg>
      </div>
    ), size);
}
