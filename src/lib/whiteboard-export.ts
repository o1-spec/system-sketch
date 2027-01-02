import {
  buildSketchyDiamondPath,
  buildSketchyEllipsePath,
  buildSketchyRectPath,
  buildSketchySegment,
  computeArrowPath,
  getSelectionBounds,
  pointsToSmoothPath,
  resolveArrowEndpoints,
} from "@/lib/whiteboard-geometry";
import { getCanvasBackgroundColor } from "@/lib/canvas-background";
import type {
  CanvasBackground,
  ElementFillColor,
  ElementStrokeColor,
  ElementStrokeStyle,
  GuidedStep,
  WhiteboardElement,
} from "@/types/whiteboard";
import { exportBoardToMermaid } from "@/lib/whiteboard-to-mermaid";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function resolveStrokeColor(
  color: ElementStrokeColor,
  darkMode: boolean
): string {
  switch (color) {
    case "cobalt":
      return darkMode ? "#6C93FF" : "#1B4DFF";
    case "emerald":
      return darkMode ? "#34D399" : "#0F766E";
    case "amber":
      return darkMode ? "#FBBF24" : "#D97706";
    case "coral":
      return darkMode ? "#F87171" : "#DC2626";
    case "muted":
      return darkMode ? "#A8A29E" : "#7E786C";
    case "ink":
    default:
      return darkMode ? "#F5F2EB" : "#1B1A17";
  }
}

function resolveFillColor(
  fill: ElementFillColor | undefined,
  darkMode: boolean
): string {
  switch (fill) {
    case "none":
      return "none";
    case "paper":
      return darkMode ? "#1E1D1A" : "#F7F4EE";
    case "cobalt-tint":
      return darkMode ? "#1C2642" : "#EEF3FF";
    case "emerald-tint":
      return darkMode ? "#132E28" : "#ECFDF5";
    case "amber-tint":
      return darkMode ? "#332613" : "#FFFBEB";
    case "coral-tint":
      return darkMode ? "#351A1A" : "#FEF2F2";
    case "sheet":
    default:
      return darkMode ? "#262521" : "#FCFBF8";
  }
}

function resolveDashArray(
  style: ElementStrokeStyle | undefined,
  legacyDashed?: boolean
): string | null {
  if (style === "dashed" || (!style && legacyDashed)) return "6 4";
  if (style === "dotted") return "2 4";
  return null;
}

export function exportBoardToSvgString(
  elements: WhiteboardElement[],
  options: { darkMode?: boolean; padding?: number; transparent?: boolean; backgroundColor?: string } = {}
): { svg: string; width: number; height: number } {
  const darkMode = Boolean(options.darkMode);
  const transparent = Boolean(options.transparent);
  const pad = options.padding ?? 48;
  const bounds = getSelectionBounds(elements, elements) ?? {
    x: 0,
    y: 0,
    width: 640,
    height: 360,
  };
  const vx = Math.floor(bounds.x - pad);
  const vy = Math.floor(bounds.y - pad);
  const width = Math.ceil(bounds.width + pad * 2);
  const height = Math.ceil(bounds.height + pad * 2);
  const bg = options.backgroundColor ?? (darkMode ? "#141413" : "#F7F4EE");
  const labelBg = darkMode ? "#1E1D1A" : "#FCFBF8";
  const strokeColors: ElementStrokeColor[] = [
    "ink",
    "cobalt",
    "emerald",
    "amber",
    "coral",
    "muted",
  ];

  const markers = strokeColors
    .map((c) => {
      const hex = resolveStrokeColor(c, darkMode);
      return `<marker id="exp-arrow-${c}" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 1.5 1.8 L 8.5 5 L 1.5 8.2" fill="none" stroke="${hex}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
    })
    .join("");

  const body = elements
    .map((el) => {
      const stroke = resolveStrokeColor(el.stroke, darkMode);
      const sw = el.strokeWidth ?? 1.65;
      const op = el.opacity ?? 1;
      const opAttr = op < 1 ? ` opacity="${op}"` : "";

      if (el.type === "frame") {
        const fill =
          el.fill && el.fill !== "sheet"
            ? resolveFillColor(el.fill, darkMode)
            : darkMode
              ? "rgba(255,255,255,0.025)"
              : "rgba(27,26,23,0.02)";
        const dash = resolveDashArray(el.strokeStyle ?? "dashed");
        const title = el.name || "Frame";
        const tabWidth = Math.min(Math.max(title.length * 7.2 + 18, 68), el.width);
        return `<g${opAttr}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="6" fill="${fill}" stroke="${stroke}" stroke-opacity="0.6" stroke-width="${el.strokeWidth ?? 1.25}"${dash ? ` stroke-dasharray="${dash}"` : ""}/><g transform="translate(${el.x}, ${el.y - 22})"><rect width="${tabWidth}" height="20" rx="3" fill="${labelBg}" stroke="${stroke}" stroke-opacity="0.45" stroke-width="1"/><text x="9" y="13.5" fill="${stroke}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="600">${escapeXml(title)}</text></g></g>`;
      }

      if (el.type === "rectangle") {
        const fill = resolveFillColor(el.fill, darkMode);
        const dash = resolveDashArray(el.strokeStyle, el.dashed);
        const rx = el.edgeStyle === "sharp" ? 0 : 6;
        const lines = (el.label ?? "").split("\n").filter(Boolean);
        const labelMarkup = lines.length
          ? `<text x="${el.x + el.width / 2}" y="${el.y + el.height / 2 - ((lines.length - 1) * 18) / 2}" text-anchor="middle" dominant-baseline="central" fill="${stroke}" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="500">${lines
              .map(
                (l, idx) =>
                  `<tspan x="${el.x + el.width / 2}" dy="${idx === 0 ? 0 : 18}">${escapeXml(l)}</tspan>`
              )
              .join("")}</text>`
          : "";
        if (el.roughness === 1) {
          const sketchy = buildSketchyRectPath(el.x, el.y, el.width, el.height, el.id);
          return `<g${opAttr}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx}" fill="${fill}" stroke="none"/><path d="${sketchy}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${labelMarkup}</g>`;
        }
        return `<g${opAttr}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${labelMarkup}</g>`;
      }

      if (el.type === "diamond") {
        const fill = resolveFillColor(el.fill, darkMode);
        const dash = resolveDashArray(el.strokeStyle, el.dashed);
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const pts = `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`;
        const lines = (el.label ?? "").split("\n").filter(Boolean);
        const labelMarkup = lines.length
          ? `<text x="${cx}" y="${cy - ((lines.length - 1) * 18) / 2}" text-anchor="middle" dominant-baseline="central" fill="${stroke}" font-family="system-ui, -apple-system, sans-serif" font-size="13.5" font-weight="500">${lines
              .map(
                (l, idx) =>
                  `<tspan x="${cx}" dy="${idx === 0 ? 0 : 18}">${escapeXml(l)}</tspan>`
              )
              .join("")}</text>`
          : "";
        if (el.roughness === 1) {
          const sketchy = buildSketchyDiamondPath(el.x, el.y, el.width, el.height, el.id);
          return `<g${opAttr}><polygon points="${pts}" fill="${fill}" stroke="none"/><path d="${sketchy}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${labelMarkup}</g>`;
        }
        return `<g${opAttr}><polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="${el.edgeStyle === "sharp" ? "miter" : "round"}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${labelMarkup}</g>`;
      }

      if (el.type === "ellipse") {
        const fill = resolveFillColor(el.fill, darkMode);
        const dash = resolveDashArray(el.strokeStyle);
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const lines = (el.label ?? "").split("\n").filter(Boolean);
        const labelMarkup = lines.length
          ? `<text x="${cx}" y="${cy - ((lines.length - 1) * 18) / 2}" text-anchor="middle" dominant-baseline="central" fill="${stroke}" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="500">${lines
              .map(
                (l, idx) =>
                  `<tspan x="${cx}" dy="${idx === 0 ? 0 : 18}">${escapeXml(l)}</tspan>`
              )
              .join("")}</text>`
          : "";
        if (el.roughness === 1) {
          const sketchy = buildSketchyEllipsePath(cx, cy, el.width / 2, el.height / 2, el.id);
          return `<g${opAttr}><ellipse cx="${cx}" cy="${cy}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${fill}" stroke="none"/><path d="${sketchy}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${labelMarkup}</g>`;
        }
        return `<g${opAttr}><ellipse cx="${cx}" cy="${cy}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${labelMarkup}</g>`;
      }

      if (el.type === "text") {
        const fontSize = el.fontSize ?? 16;
        const lineHeight = fontSize * 1.45;
        const lines = el.text.split("\n");
        const font =
          el.variant === "mono"
            ? "ui-monospace, SFMono-Regular, monospace"
            : "system-ui, -apple-system, sans-serif";
        return `<g${opAttr}><text x="${el.x}" y="${el.y + fontSize}" fill="${stroke}" font-family="${font}" font-size="${fontSize}">${lines
          .map(
            (l, idx) =>
              `<tspan x="${el.x}" dy="${idx === 0 ? 0 : lineHeight}">${escapeXml(l || " ")}</tspan>`
          )
          .join("")}</text></g>`;
      }

      if (el.type === "image") {
        return `<g${opAttr}><image href="${escapeXml(el.src)}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" preserveAspectRatio="xMidYMid meet"/></g>`;
      }

      if (el.type === "freehand") {
        const d = pointsToSmoothPath(el.points);
        const dash = resolveDashArray(el.strokeStyle);
        return `<g${opAttr}><path d="${d}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/></g>`;
      }

      const { start, end } = resolveArrowEndpoints(el, elements);
      const { d: routedPath, labelPos } = computeArrowPath(el, start, end);
      const pathD =
        el.roughness === 1 && (el.routing ?? "straight") === "straight"
          ? buildSketchySegment(start, end, el.id, 1)
          : routedPath;
      const dash = resolveDashArray(el.strokeStyle, el.dashed);
      const label = el.label?.trim();
      const labelWidth = label ? Math.max(label.length * 6.6 + 16, 62) : 0;
      const markerAttr = el.noArrowhead
        ? ""
        : ` marker-end="url(#exp-arrow-${el.stroke})"`;
      const labelMarkup = label
        ? `<g transform="translate(${labelPos.x - labelWidth / 2}, ${labelPos.y - 11})"><rect width="${labelWidth}" height="22" rx="3" fill="${labelBg}" stroke="${stroke}" stroke-width="1"/><text x="${labelWidth / 2}" y="14.5" text-anchor="middle" fill="${stroke}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="10.5" font-weight="500">${escapeXml(label)}</text></g>`
        : "";
      return `<g${opAttr}><path d="${pathD}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}${markerAttr}/>${labelMarkup}</g>`;
    })
    .join("");

  const bgRect = transparent
    ? ""
    : `<rect x="${vx}" y="${vy}" width="${width}" height="${height}" fill="${bg}"/>`;
  const svg = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vx} ${vy} ${width} ${height}"><defs>${markers}</defs>${bgRect}${body}</svg>`;

  return { svg, width, height };
}

function safeFileName(title: string, ext: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "system-sketch"}.${ext}`;
}

export function downloadBoardSvg(
  elements: WhiteboardElement[],
  title: string,
  darkMode = false,
  transparent = false,
  backgroundColor?: string
): void {
  const { svg } = exportBoardToSvgString(elements, { darkMode, transparent, backgroundColor });
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeFileName(title, "svg");
  a.click();
  URL.revokeObjectURL(url);
}

function renderElementsToCanvas(
  elements: WhiteboardElement[],
  options: { darkMode?: boolean; transparent?: boolean; scale?: number; backgroundColor?: string } = {}
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number } | null> {
  const scale = options.scale ?? 2;
  return new Promise((resolve) => {
    const { svg, width, height } = exportBoardToSvgString(elements, {
      darkMode: options.darkMode,
      transparent: options.transparent,
      backgroundColor: options.backgroundColor,
    });
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(null);
          return;
        }
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve({ canvas, width, height });
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function downloadBoardPng(
  elements: WhiteboardElement[],
  title: string,
  darkMode = false,
  scale = 2,
  transparent = false,
  backgroundColor?: string
): Promise<boolean> {
  const rendered = await renderElementsToCanvas(elements, {
    darkMode,
    transparent,
    scale,
    backgroundColor,
  });
  if (!rendered) return false;
  return new Promise((resolve) => {
    rendered.canvas.toBlob((pngBlob) => {
      if (!pngBlob) {
        resolve(false);
        return;
      }
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = safeFileName(title, "png");
      a.click();
      URL.revokeObjectURL(pngUrl);
      resolve(true);
    }, "image/png");
  });
}

export async function copyBoardPngToClipboard(
  elements: WhiteboardElement[],
  darkMode = false,
  transparent = false,
  backgroundColor?: string
): Promise<boolean> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
    return false;
  }
  const rendered = await renderElementsToCanvas(elements, {
    darkMode,
    transparent,
    scale: 2,
    backgroundColor,
  });
  if (!rendered) return false;
  const blob = await new Promise<Blob | null>((resolve) =>
    rendered.canvas.toBlob((b) => resolve(b), "image/png")
  );
  if (!blob) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

function buildSingleImagePdf(
  jpegBytes: Uint8Array,
  imgPxWidth: number,
  imgPxHeight: number,
  pageWidthPt: number,
  pageHeightPt: number
): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;

  const pushStr = (s: string) => {
    const bytes = enc.encode(s);
    chunks.push(bytes);
    length += bytes.length;
  };

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    length += bytes.length;
  };

  const startObj = (num: number) => {
    offsets[num] = length;
    pushStr(`${num} 0 obj\n`);
  };

  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  startObj(1);
  pushStr("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  startObj(2);
  pushStr("<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

  const pw = pageWidthPt.toFixed(2);
  const ph = pageHeightPt.toFixed(2);

  startObj(3);
  pushStr(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  startObj(4);
  pushStr(
    `<< /Type /XObject /Subtype /Image /Width ${imgPxWidth} /Height ${imgPxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr("\nendstream\nendobj\n");

  const contentStream = `q\n${pw} 0 0 ${ph} 0 0 cm\n/Im0 Do\nQ\n`;
  startObj(5);
  pushStr(
    `<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  const xrefOffset = length;
  pushStr("xref\n0 6\n0000000000 65535 f \n");
  for (let i = 1; i <= 5; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  const out = new Uint8Array(length);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export async function downloadBoardPdf(
  elements: WhiteboardElement[],
  title: string,
  darkMode = false,
  backgroundColor?: string
): Promise<boolean> {
  const rendered = await renderElementsToCanvas(elements, {
    darkMode,
    transparent: false,
    scale: 2,
    backgroundColor,
  });
  if (!rendered) return false;

  const dataUrl = rendered.canvas.toDataURL("image/jpeg", 0.94);
  const base64 = dataUrl.split(",")[1];
  if (!base64) return false;

  const binary = atob(base64);
  const jpegBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    jpegBytes[i] = binary.charCodeAt(i);
  }

  const maxPt = 842;
  const aspect = rendered.width / Math.max(rendered.height, 1);
  const pageWidthPt = aspect >= 1 ? maxPt : maxPt * aspect;
  const pageHeightPt = aspect >= 1 ? maxPt / aspect : maxPt;

  const pdfBytes = buildSingleImagePdf(
    jpegBytes,
    rendered.canvas.width,
    rendered.canvas.height,
    pageWidthPt,
    pageHeightPt
  );

  const pdfCopy = new Uint8Array(pdfBytes.length);
  pdfCopy.set(pdfBytes);
  const blob = new Blob([pdfCopy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeFileName(title, "pdf");
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

export function downloadBoardFile(
  title: string,
  elements: WhiteboardElement[],
  steps: GuidedStep[],
  canvasBackground: CanvasBackground = "paper"
): void {
  const payload = {
    format: "system-sketch",
    version: 1,
    title,
    exportedAt: new Date().toISOString(),
    canvasBackground,
    elements,
    steps,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeFileName(title, "systemsketch");
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadBoardArchive(
  title: string,
  elements: WhiteboardElement[],
  steps: GuidedStep[],
  darkMode = false,
  canvasBackground: CanvasBackground = "paper"
): void {
  const { svg } = exportBoardToSvgString(elements, {
    darkMode,
    backgroundColor: getCanvasBackgroundColor(canvasBackground, darkMode),
  });
  const mermaid = exportBoardToMermaid(elements);
  const payload = {
    format: "system-sketch-archive",
    version: 1,
    title,
    exportedAt: new Date().toISOString(),
    board: {
      canvasBackground,
      elements,
      steps,
    },
    mermaid,
    svg,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeFileName(`${title}-archive`, "json");
  a.click();
  URL.revokeObjectURL(url);
}
