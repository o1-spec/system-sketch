"use client";

import { useEffect, useMemo, useState } from "react";
import { parseMermaidFlowchart } from "@/lib/mermaid-to-whiteboard";
import { getSelectionBounds } from "@/lib/whiteboard-geometry";
import type { WhiteboardElement } from "@/types/whiteboard";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  useWhiteboardIdPrefix,
} from "./WhiteboardElementsLayer";

interface MermaidImportDialogProps {
  open: boolean;
  existingElements: WhiteboardElement[];
  onClose: () => void;
  onInsert: (elements: WhiteboardElement[]) => void;
}

const TEMPLATES: { label: string; code: string }[] = [
  {
    label: "Payment Flow",
    code: `flowchart TB
  Customer["Customer app"]
  PSP["External payment provider"]
  subgraph App["Food delivery platform"]
    API["Checkout and status API"]
    Pay["Payment service"]
    Intake["Webhook intake"]
    DB["Payment DB: attempts, inbox, outbox"]
    Worker["Payment worker"]
    Reconcile["Reconciliation job"]
    Orders["Order Service and order store"]
  end
  Customer -->|"Create checkout / read status"| API
  API --> Pay
  Pay -->|"Create provider session"| PSP
  Pay -->|"Save attempt"| DB
  PSP -.->|"Deliver event"| Intake
  Intake -->|"Persist verified event"| DB
  DB -.->|"Read inbox and dispatch outbox"| Worker
  Worker -.->|"Apply idempotent paid transition"| Orders
  Reconcile -->|"Query payment status"| PSP
  Reconcile -->|"Record reconciliation result"| DB`,
  },
  {
    label: "Message Search",
    code: `flowchart TB
  N1["Chat clients"]
  N2["Search clients"]
  subgraph System["System boundary"]
    N3["Message API"]
    N4["Message store and outbox"]
    N5["Index queue"]
    N6["Destination batcher"]
    N7["Index workers"]
    N8["Search shards"]
    N9["Search API"]
  end
  N1 -->|"Send message"| N3
  N3 -->|"Commit message and outbox"| N4
  N4 -.->|"Publish index job"| N5
  N5 -.->|"Group by destination"| N6
  N6 -.->|"Send isolated batch"| N7
  N7 -->|"Upsert message IDs"| N8
  N2 -->|"Query messages"| N9
  N9 -->|"Read shards"| N8`,
  },
  {
    label: "Simple API + Cache",
    code: `flowchart LR
  Client((Client)) -->|GET /item| Gateway[API Gateway]
  Gateway -->|Read| Cache[(Redis Cache)]
  Cache -.->|Miss| DB[(Primary DB)]`,
  },
];

export function MermaidImportDialog({
  open,
  existingElements,
  onClose,
  onInsert,
}: MermaidImportDialogProps) {
  const [code, setCode] = useState(TEMPLATES[0].code);
  const idPrefix = useWhiteboardIdPrefix();

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const parsed = useMemo(
    () => parseMermaidFlowchart(code, []),
    [code]
  );

  const previewViewBox = useMemo(() => {
    if (!parsed.ok || parsed.elements.length === 0) return "0 0 800 420";
    const bounds = getSelectionBounds(parsed.elements, parsed.elements);
    if (!bounds) return "0 0 800 420";
    const pad = 44;
    return `${Math.round(bounds.x - pad)} ${Math.round(bounds.y - pad)} ${Math.round(bounds.width + pad * 2)} ${Math.round(bounds.height + pad * 2)}`;
  }, [parsed]);

  if (!open) return null;

  function handleInsert() {
    const finalParsed = parseMermaidFlowchart(code, existingElements);
    if (!finalParsed.ok) return;
    onInsert(finalParsed.elements);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Insert diagram from Mermaid"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-3 backdrop-blur-[1px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-rule-strong bg-sheet text-ink shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-cobalt">
              Insert · From Mermaid
            </div>
            <h2 className="font-display text-base font-semibold text-ink">
              Code to Editable Diagram
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mermaid dialog"
            className="rounded border border-rule bg-paper px-2 py-1 font-mono text-xs text-ink-muted hover:text-ink"
          >
            Esc
          </button>
        </div>

        <div className="grid flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                Mermaid Flowchart
              </span>
              <div className="flex flex-wrap gap-1">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setCode(tpl.code)}
                    className="rounded border border-rule bg-paper px-2 py-0.5 font-mono text-[10px] text-ink-muted hover:border-cobalt hover:text-cobalt"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              rows={14}
              placeholder="flowchart LR&#10;  A[Client] -->|HTTP| B[API]"
              className="min-h-[260px] flex-1 rounded-md border border-rule bg-paper p-3 font-mono text-xs leading-relaxed text-ink focus:border-cobalt focus:outline-none"
            />
            <p className="font-mono text-[10px] text-ink-subtle">
              Supports flowchart TB/LR, [Box], ((Ellipse)), [(DB)], --&gt;|label|, -.-&gt;|dashed|, and subgraph ... end.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                Live Preview
              </span>
              {parsed.ok ? (
                <span className="font-mono text-[10px] text-emerald-700">
                  {parsed.stats.nodes} nodes · {parsed.stats.edges} arrows
                  {parsed.stats.subgraphs > 0
                    ? ` · ${parsed.stats.subgraphs} boundaries`
                    : ""}
                </span>
              ) : (
                <span className="font-mono text-[10px] text-red-700">
                  Cannot import
                </span>
              )}
            </div>

            <div className="flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-md border border-rule bg-paper">
              {parsed.ok ? (
                <svg
                  viewBox={previewViewBox}
                  preserveAspectRatio="xMidYMid meet"
                  className="h-full max-h-[360px] w-full"
                  role="img"
                  aria-label="Mermaid diagram preview"
                >
                  <WhiteboardDefs idPrefix={idPrefix} />
                  <WhiteboardElementsLayer
                    elements={parsed.elements}
                    idPrefix={idPrefix}
                  />
                </svg>
              ) : (
                <div className="max-w-sm rounded-md border border-red-200 bg-red-50 p-3 text-center text-xs text-red-800">
                  {parsed.error}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-paper px-4 py-3">
          <span className="text-xs text-ink-muted">
            Inserted elements are selected immediately and undoable in one step.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-rule bg-sheet px-3 py-1.5 font-mono text-xs text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsed.ok}
              onClick={handleInsert}
              className="rounded bg-cobalt px-3.5 py-1.5 font-mono text-xs font-medium text-white transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              Insert diagram
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
