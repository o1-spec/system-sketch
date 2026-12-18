import type { SystemDiagram } from "@/types/walkthrough";

/**
 * Food delivery payment architecture used on the landing page.
 * Both desktop (840x430) and mobile (360x504) layouts are authored on clean
 * orthogonal drafting grids with zero crossing connectors.
 */
export const PAYMENT_FLOW_DIAGRAM: SystemDiagram = {
  id: "food-delivery-payments",
  title: "Food Delivery · Payment Flow",
  sheetCode: "SHEET 01 / PAYMENTS",
  desktopViewBox: { width: 840, height: 430 },
  mobileViewBox: { width: 360, height: 504 },
  nodes: [
    {
      id: "customer-app",
      label: "Customer App",
      kind: "client",
      role: "CLIENT",
      desktop: { x: 42, y: 174, width: 164, height: 76 },
      mobile: { x: 92, y: 20, width: 176, height: 58 },
    },
    {
      id: "payment-service",
      label: "Payment Service",
      kind: "service",
      role: "SERVICE",
      desktop: { x: 324, y: 172, width: 180, height: 80 },
      mobile: { x: 88, y: 152, width: 184, height: 62 },
    },
    {
      id: "payment-provider",
      label: "Payment Provider",
      kind: "external",
      role: "EXTERNAL PSP",
      desktop: { x: 616, y: 68, width: 180, height: 76 },
      mobile: { x: 192, y: 300, width: 152, height: 58 },
    },
    {
      id: "payment-db",
      label: "Payment DB",
      kind: "database",
      role: "POSTGRES",
      desktop: { x: 330, y: 326, width: 168, height: 74 },
      mobile: { x: 16, y: 300, width: 152, height: 58 },
    },
    {
      id: "order-service",
      label: "Order Service",
      kind: "service",
      role: "SERVICE",
      desktop: { x: 622, y: 294, width: 174, height: 76 },
      mobile: { x: 92, y: 424, width: 176, height: 58 },
    },
  ],
  edges: [
    {
      id: "app-to-payment",
      from: "customer-app",
      to: "payment-service",
      // Horizontal outbound lane (upper)
      desktopPath: "M 206 198 L 320 198",
      desktopLabelPos: { x: 263, y: 182 },
      // Vertical outbound lane (left)
      mobilePath: "M 166 78 L 166 148",
      mobileLabelPos: { x: 100, y: 114 },
    },
    {
      id: "payment-to-app",
      from: "payment-service",
      to: "customer-app",
      // Horizontal return lane (lower)
      desktopPath: "M 324 226 L 210 226",
      desktopLabelPos: { x: 267, y: 248 },
      // Vertical return lane (right)
      mobilePath: "M 194 152 L 194 82",
      mobileLabelPos: { x: 262, y: 114 },
    },
    {
      id: "payment-to-db",
      from: "payment-service",
      to: "payment-db",
      // Straight vertical down
      desktopPath: "M 414 252 L 414 322",
      desktopLabelPos: { x: 492, y: 289 },
      // Elbow down-left to Payment DB
      mobilePath: "M 134 214 L 134 252 Q 134 260 126 260 L 100 260 Q 92 260 92 268 L 92 296",
      mobileLabelPos: { x: 86, y: 244 },
    },
    {
      id: "payment-to-provider",
      from: "payment-service",
      to: "payment-provider",
      // Clean orthogonal elbow up-right (inner lane)
      desktopPath: "M 504 196 L 548 196 Q 556 196 556 188 L 556 100 Q 556 92 564 92 L 612 92",
      desktopLabelPos: { x: 556, y: 74 },
      // Elbow down-right (inner lane)
      mobilePath: "M 218 214 L 218 252 Q 218 260 226 260 L 246 260 Q 254 260 254 268 L 254 296",
      mobileLabelPos: { x: 274, y: 246 },
    },
    {
      id: "provider-to-payment",
      from: "payment-provider",
      to: "payment-service",
      // Clean orthogonal elbow down-left (outer lane, zero crossing)
      desktopPath: "M 616 122 L 580 122 Q 572 122 572 130 L 572 206 Q 572 214 564 214 L 508 214",
      desktopLabelPos: { x: 646, y: 170 },
      // Elbow up-left (outer lane, zero crossing)
      mobilePath: "M 284 300 L 284 246 Q 284 238 276 238 L 246 238 Q 238 238 238 230 L 238 218",
      mobileLabelPos: { x: 284, y: 268 },
    },
    {
      id: "payment-to-order",
      from: "payment-service",
      to: "order-service",
      // Orthogonal elbow down-right to Order Service
      desktopPath: "M 504 234 L 554 234 Q 562 234 562 242 L 562 324 Q 562 332 570 332 L 618 332",
      desktopLabelPos: { x: 632, y: 272 },
      // Straight center corridor between Payment DB and Payment Provider
      mobilePath: "M 180 214 L 180 420",
      mobileLabelPos: { x: 180, y: 392 },
    },
  ],
  routes: [
    {
      id: "start-checkout",
      name: "Start checkout",
      summary: "Create a pending payment attempt and return a hosted checkout URL.",
      steps: [
        {
          id: "checkout-1",
          edgeId: "app-to-payment",
          from: "customer-app",
          to: "payment-service",
          requestLabel: "POST /checkout",
          caption:
            "The Customer App requests checkout from the Payment Service with the order reference and total.",
        },
        {
          id: "checkout-2",
          edgeId: "payment-to-db",
          from: "payment-service",
          to: "payment-db",
          requestLabel: "INSERT pending",
          caption:
            "The Payment Service creates a pending payment attempt in the Payment DB before calling external providers.",
        },
        {
          id: "checkout-3",
          edgeId: "payment-to-provider",
          from: "payment-service",
          to: "payment-provider",
          requestLabel: "POST /sessions",
          caption:
            "The Payment Service asks the Payment Provider for a hosted checkout URL tied to this attempt.",
        },
        {
          id: "checkout-4",
          edgeId: "payment-to-app",
          from: "payment-service",
          to: "customer-app",
          requestLabel: "200 checkout_url",
          caption:
            "The Payment Service returns the checkout URL to the Customer App so the customer can complete payment.",
        },
      ],
    },
    {
      id: "confirm-payment",
      name: "Confirm payment",
      summary: "Verify the provider webhook, record confirmation, and update the order.",
      steps: [
        {
          id: "confirm-1",
          edgeId: "provider-to-payment",
          from: "payment-provider",
          to: "payment-service",
          requestLabel: "POST /webhook",
          caption:
            "The Payment Provider sends a signed webhook to the Payment Service once the charge succeeds.",
        },
        {
          id: "confirm-2",
          edgeId: "payment-to-db",
          from: "payment-service",
          to: "payment-db",
          requestLabel: "VERIFY & UPDATE",
          caption:
            "The Payment Service verifies the payment and records the confirmed result in the Payment DB.",
        },
        {
          id: "confirm-3",
          edgeId: "payment-to-order",
          from: "payment-service",
          to: "order-service",
          requestLabel: "POST /orders/paid",
          caption:
            "The Payment Service tells the Order Service to mark the order as paid so the kitchen can begin.",
        },
      ],
    },
  ],
};
