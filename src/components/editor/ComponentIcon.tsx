import type { ComponentKind } from "@/types/editor";

interface ComponentIconProps {
  kind: ComponentKind;
  className?: string;
}

export function ComponentIcon({ kind, className = "h-3.5 w-3.5" }: ComponentIconProps) {
  switch (kind) {
    case "client":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="3.5" y="1.75" width="9" height="12.5" rx="1.75" />
          <line x1="6.5" y1="11.5" x2="9.5" y2="11.5" />
        </svg>
      );

    case "api-service":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="2" y="2.5" width="12" height="11" rx="1.75" />
          <line x1="5" y1="6.25" x2="11" y2="6.25" />
          <line x1="5" y1="9.75" x2="9" y2="9.75" />
        </svg>
      );

    case "database":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <ellipse cx="8" cy="4" rx="5.25" ry="2" />
          <path d="M2.75 4V12C2.75 13.1 5.1 14 8 14C10.9 14 13.25 13.1 13.25 12V4" />
          <path d="M2.75 8C2.75 9.1 5.1 10 8 10C10.9 10 13.25 9.1 13.25 8" />
        </svg>
      );

    case "queue":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M2.25 4.25H13.75" />
          <path d="M2.25 11.75H13.75" />
          <rect x="4" y="6.25" width="2.5" height="3.5" rx="0.5" />
          <rect x="8.5" y="6.25" width="2.5" height="3.5" rx="0.5" />
          <path d="M12.5 8H14" />
        </svg>
      );

    case "worker":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="2.25" />
          <path d="M8 2.25V3.75M8 12.25V13.75M2.25 8H3.75M12.25 8H13.75M3.95 3.95L5 5M11 11L12.05 12.05M12.05 3.95L11 5M5 11L3.95 12.05" />
        </svg>
      );

    case "external-service":
      return (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect
            x="2.25"
            y="2.75"
            width="11.5"
            height="10.5"
            rx="1.75"
            strokeDasharray="2.4 1.8"
          />
          <path d="M6.5 9.5L10.5 5.5M7.75 5.5H10.5V8.25" />
        </svg>
      );
  }
}
