import { z } from "zod";

import { addressSchema } from "./address";
import { phoneSchema } from "./phone";

export const orderStatusSchema = z.enum([
  "pending",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

// Valid forward transitions, plus cancellation from an early state.
// Enforce this in the server action, not just the UI — see CLAUDE.md.
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const orderItemInputSchema = z.object({
  variantId: z.string().cuid(),
  quantity: z.number().int().min(1).max(20),
});
export type OrderItemInput = z.infer<typeof orderItemInputSchema>;

// Input for placeOrder: a shipping address (either an existing saved
// address or a new one to use for this order) plus which cart line items
// to order. This only carries *intent* — the server action re-reads prices
// and stock from the database inside a transaction rather than trusting
// anything the client sent, per the Data Security guidance in the Next.js
// Server Actions docs. See src/server/actions/order.ts (built in Phase 3).
export const fulfillmentMethodSchema = z.enum(["delivery", "pickup"]);
export type FulfillmentMethod = z.infer<typeof fulfillmentMethodSchema>;

// Who collects a pickup order. The phone is the WhatsApp number the shop
// messages when the order is ready.
export const pickupContactSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  // Staff message this number on WhatsApp when the order is ready.
  phone: phoneSchema,
});

export const placeOrderSchema = z.object({
  // Omitted = "delivery", so older callers keep working. Pickup orders
  // send pickupContact instead of address + deliveryZoneId; the
  // superRefine below enforces which fields each one needs.
  fulfillment: fulfillmentMethodSchema.optional(),
  pickupContact: pickupContactSchema.optional(),
  address: z.union([
    z.object({ savedAddressId: z.string().cuid() }),
    z.object({
      newAddress: addressSchema.omit({ isDefault: true, label: true }),
    }),
  ]).optional(),
  items: z.array(orderItemInputSchema).min(1, "Cart is empty"),
  // Required — every order placed from here on must pick a delivery area
  // (see DeliveryZone). Re-validated (existence, isActive, and the fee
  // itself) from scratch inside placeOrder's transaction rather than
  // trusted from this id alone — same "never trust client-supplied
  // prices" posture as the rest of this codebase.
  deliveryZoneId: z.string().cuid().optional(),
  // Order-level, not tied to either address shape above (a saved address
  // has no notes field, and a fresh note shouldn't get saved into the
  // address book the way a new address does) — same blank-string ->
  // undefined transform used for other optional free-text fields
  // elsewhere in this codebase (e.g. heroBannerFieldsSchema), but with
  // .optional() *after* .transform() rather than before it: unlike that
  // schema (only ever fed a fully-supplied plain object via safeParse),
  // PlaceOrderInput is a type real callers (CheckoutForm, tests) construct
  // by hand, and optional-before-transform infers a required "notes:
  // string | undefined" key rather than a truly optional "notes?:" one —
  // this ordering is what actually makes the key itself optional.
  notes: z
    .union([z.string().trim().max(500), z.literal("")])
    .transform((v) => (v ? v : undefined))
    .optional(),
  // Only meaningful for a signed-out caller — placeOrder itself decides
  // whether it's actually required (see order.ts), since that depends on
  // session state this schema has no way to see. Same blank-to-undefined
  // transform as notes, so an empty field from the form parses the same
  // as it being omitted entirely.
  guestEmail: z
    .union([z.string().trim().email(), z.literal("")])
    .transform((v) => (v ? v : undefined))
    .optional(),
}).superRefine((value, ctx) => {
  if (value.fulfillment === "pickup") {
    if (!value.pickupContact) {
      ctx.addIssue({ code: "custom", path: ["pickupContact"], message: "Pickup needs a name and phone." });
    }
    return;
  }
  if (!value.address) {
    ctx.addIssue({ code: "custom", path: ["address"], message: "Delivery needs an address." });
  }
  if (!value.deliveryZoneId) {
    ctx.addIssue({ code: "custom", path: ["deliveryZoneId"], message: "Delivery needs a delivery area." });
  }
});
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export const updateOrderStatusSchema = z.object({
  orderId: z.string().cuid(),
  status: orderStatusSchema,
  trackingNumber: z.string().trim().max(100).optional(),
});
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const markOrderViewedSchema = z.object({
  orderId: z.string().cuid(),
});
export type MarkOrderViewedInput = z.infer<typeof markOrderViewedSchema>;
