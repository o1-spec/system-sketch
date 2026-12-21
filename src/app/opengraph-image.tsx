import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F7F4EE",
          backgroundImage:
            "linear-gradient(to right, rgba(27,26,23,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(27,26,23,0.06) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
          padding: "56px 64px",
          color: "#1B1A17",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "6px",
                border: "2.5px solid #1B4DFF",
                backgroundColor: "#EEF3FF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: "12px",
                  height: "12px",
                  borderRadius: "999px",
                  backgroundColor: "#1B4DFF",
                }}
              />
            </div>
            <span
              style={{
                fontSize: "26px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
              }}
            >
              System Sketch
            </span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 16px",
              borderRadius: "6px",
              border: "1.5px solid rgba(27,77,255,0.35)",
              backgroundColor: "#EEF3FF",
              color: "#1B4DFF",
              fontSize: "16px",
              fontWeight: 600,
              letterSpacing: "0.06em",
            }}
          >
            WHITEBOARD · GUIDED VIEW · PRACTICE
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "48px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              maxWidth: "560px",
            }}
          >
            <div
              style={{
                fontSize: "58px",
                fontWeight: 700,
                lineHeight: 1.06,
                letterSpacing: "-0.03em",
              }}
            >
              Draw the system. Walk people through it.
            </div>
            <div
              style={{
                marginTop: "22px",
                fontSize: "24px",
                lineHeight: 1.4,
                color: "#57534E",
              }}
            >
              A warm drafting whiteboard with step-by-step Guided Views, Mermaid
              import, and 24 interactive system design challenges.
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "18px",
              width: "430px",
              padding: "28px",
              borderRadius: "12px",
              border: "1.5px solid rgba(27,26,23,0.16)",
              backgroundColor: "#FCFBF8",
              boxShadow: "0 20px 50px -24px rgba(27,26,23,0.22)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div
                style={{
                  padding: "14px 18px",
                  borderRadius: "8px",
                  border: "2px solid #1B1A17",
                  backgroundColor: "#F7F4EE",
                  fontSize: "18px",
                  fontWeight: 600,
                }}
              >
                API Gateway
              </div>
              <div
                style={{
                  fontSize: "24px",
                  fontWeight: 700,
                  color: "#1B4DFF",
                }}
              >
                →
              </div>
              <div
                style={{
                  padding: "14px 18px",
                  borderRadius: "8px",
                  border: "2px solid #1B4DFF",
                  backgroundColor: "#EEF3FF",
                  color: "#1B4DFF",
                  fontSize: "18px",
                  fontWeight: 600,
                }}
              >
                Payment Svc
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: "8px",
              }}
            >
              <div
                style={{
                  padding: "14px 18px",
                  borderRadius: "8px",
                  border: "2px solid #0F766E",
                  backgroundColor: "#ECFDF5",
                  color: "#0F766E",
                  fontSize: "18px",
                  fontWeight: 600,
                }}
              >
                Primary DB
              </div>
              <div
                style={{
                  fontSize: "24px",
                  fontWeight: 700,
                  color: "#1B4DFF",
                }}
              >
                →
              </div>
              <div
                style={{
                  padding: "14px 18px",
                  borderRadius: "8px",
                  border: "2px dashed #D97706",
                  backgroundColor: "#FFFBEB",
                  color: "#B45309",
                  fontSize: "18px",
                  fontWeight: 600,
                }}
              >
                Durable Queue
              </div>
            </div>

            <div
              style={{
                marginTop: "10px",
                padding: "12px 14px",
                borderRadius: "6px",
                backgroundColor: "#1B4DFF",
                color: "#FFFFFF",
                fontSize: "15px",
                fontWeight: 600,
                display: "flex",
                justifyContent: "space-between",
              }}
            >
              <span>Step 2 of 4 · Verify webhook</span>
              <span>Play ▶</span>
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "16px",
            color: "#7E786C",
          }}
        >
          <span>systemsketch.app</span>
          <span>Local-first · Cloud sync · Public read-only walkthroughs</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
