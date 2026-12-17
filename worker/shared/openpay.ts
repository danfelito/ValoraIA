// Utilidades compartidas de Openpay: ambiente, consulta del cargo y estado de la solicitud.
// Las usan el webhook (aviso de Openpay) y el seguimiento al regresar de la pasarela,
// para que ambos apliquen exactamente la misma regla al confirmar o rechazar un pago.

type Admin = any;

export type PaymentOutcome = "paid" | "failed" | "cancelled" | "refunded" | "pending";

// Mensajes que pide el checklist de validación técnica de Openpay, por código de error.
// Códigos documentados en https://documents.openpay.mx/docs/errors y /docs/testing.
const DECLINES: Record<string, { title: string; text: string }> = {
  "3001": { title: "Tarjeta rechazada", text: "El pago no pudo ser realizado, intenta de nuevo o usa otra tarjeta." },
  "3002": { title: "Tarjeta vencida", text: "Tu tarjeta ha expirado. Intenta con otra tarjeta." },
  "3003": { title: "Fondos insuficientes", text: "Tu pago no pudo ser realizado. Intenta con otra tarjeta." },
  "3004": { title: "Tarjeta rechazada", text: "El pago no pudo ser realizado. Comunícate con tu banco o intenta con otra tarjeta." },
  "3005": { title: "Tarjeta rechazada", text: "El pago no pudo ser realizado por seguridad. Comunícate con tu banco o intenta con otra tarjeta." },
  "3006": { title: "Transacción fallida", text: "Tu tarjeta no permite este tipo de pago. Intenta con otra tarjeta." },
  "3008": { title: "Transacción fallida", text: "Tu tarjeta no acepta pagos en línea. Intenta con otra tarjeta." },
  "3009": { title: "Tarjeta rechazada", text: "El pago no pudo ser realizado. Comunícate con tu banco o intenta con otra tarjeta." },
  "3010": { title: "Tarjeta rechazada", text: "Tu banco restringió la tarjeta. Comunícate con tu banco o intenta con otra tarjeta." },
  "3011": { title: "Tarjeta rechazada", text: "El pago no pudo ser realizado. Comunícate con tu banco o intenta con otra tarjeta." },
  "3012": { title: "Transacción fallida", text: "Tu banco pide autorizar este pago. Comunícate con tu banco e intenta de nuevo." },
};
const GENERIC = { title: "Transacción fallida", text: "Ocurrió un error, intenta de nuevo o comunícate con tu banco." };

export function declineMessage(code?: unknown, message?: unknown): string {
  const known = DECLINES[String(code ?? "").trim()];
  if (known) return `${known.title} – ${known.text}`;
  const raw = String(message ?? "").toLowerCase();
  if (raw.includes("fondos")) return `${DECLINES["3003"].title} – ${DECLINES["3003"].text}`;
  if (raw.includes("expir") || raw.includes("vencid")) return `${DECLINES["3002"].title} – ${DECLINES["3002"].text}`;
  if (raw.includes("rechaz") || raw.includes("declin")) return `${DECLINES["3001"].title} – ${DECLINES["3001"].text}`;
  return `${GENERIC.title} – ${GENERIC.text}`;
}

// Traduce el estado del cargo de Openpay al estado de pago de la solicitud.
export function chargeOutcome(charge: any, eventType = ""): PaymentOutcome {
  const status = String(charge?.status || "");
  if (status === "completed") return "paid";
  if (status === "refunded" || eventType === "charge.refunded") return "refunded";
  if (status === "cancelled" || eventType === "charge.cancelled") return "cancelled";
  if (status === "failed" || eventType === "charge.failed") return "failed";
  return "pending"; // in_progress, charge_pending (3D Secure), etc.
}

export async function openpayContext(admin: Admin, organizationId?: string) {
  const merchant = Deno.env.get("OPENPAY_MERCHANT_ID"), privateKey = Deno.env.get("OPENPAY_PRIVATE_KEY");
  if (!merchant || !privateKey) return null;
  let org = organizationId;
  if (!org) org = (await admin.from("platform_configuration").select("organization_id").eq("singleton", true).single()).data?.organization_id;
  const { data: settings } = await admin.from("app_settings").select("openpay_environment").eq("organization_id", org).single();
  const environment = settings?.openpay_environment === "production" ? "production" : "sandbox";
  const base = environment === "production" ? "https://api.openpay.mx" : "https://sandbox-api.openpay.mx";
  return { base: `${base}/v1/${merchant}`, auth: `Basic ${btoa(`${privateKey}:`)}`, environment };
}

export async function getCharge(ctx: { base: string; auth: string }, transactionId: string) {
  const response = await fetch(`${ctx.base}/charges/${encodeURIComponent(transactionId)}`, { headers: { Authorization: ctx.auth } });
  const charge = await response.json().catch(() => null);
  if (!response.ok) throw new Error(charge?.description || "No se pudo verificar el cargo");
  return charge;
}

// Busca el cargo más reciente de una orden (cuando el cliente regresa sin el id del cargo).
export async function latestChargeForOrder(ctx: { base: string; auth: string }, orderId: string) {
  const response = await fetch(`${ctx.base}/charges?order_id=${encodeURIComponent(orderId)}&limit=10`, { headers: { Authorization: ctx.auth } });
  if (!response.ok) return null;
  const list = await response.json().catch(() => null);
  if (!Array.isArray(list) || !list.length) return null;
  return [...list].sort((a, b) => String(b.creation_date || "").localeCompare(String(a.creation_date || "")))[0];
}

// Una solicitud puede tener varias órdenes (VAL-<id> y, tras un rechazo, VAL-<id>-<sufijo>).
export function requestIdFromOrder(orderId: unknown): string | null {
  const m = String(orderId || "").match(/^VAL-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-[a-z0-9]+)?$/i);
  return m ? m[1] : null;
}
export function belongsToRequest(orderId: unknown, request: any): boolean {
  const order = String(orderId || "");
  return !!order && (order === String(request.payment_reference || "") || requestIdFromOrder(order) === String(request.id));
}

// Aplica el resultado de un cargo verificado con Openpay a la solicitud. Devuelve el estado resultante.
export async function applyCharge(admin: Admin, request: any, charge: any, eventType = ""): Promise<PaymentOutcome> {
  if (!belongsToRequest(charge?.order_id, request)) throw new Error("El cargo no corresponde a esta solicitud");
  if (Number(charge.amount) !== Number(request.payment_amount) || String(charge.currency || "MXN").toUpperCase() !== String(request.payment_currency)) throw new Error("Monto o moneda no coinciden");
  const transactionId = String(charge.id || "");
  const outcome = chargeOutcome(charge, eventType);
  await admin.from("payment_events").upsert({ organization_id: request.organization_id, request_id: request.id, provider: "openpay", provider_event_id: `${eventType || charge.status || "sync"}:${transactionId}`, event_type: eventType || charge.status, amount: charge.amount, currency_code: charge.currency || "MXN", raw_payload: { verified_charge: charge } }, { onConflict: "provider,provider_event_id" });
  if (request.payment_status === "paid" && outcome !== "refunded") return "paid";
  if (outcome === "paid") {
    const updated = await admin.from("service_requests").update({ payment_status: "paid", status: "paid", payment_transaction_id: transactionId, payment_method: charge.payment_method?.type || charge.method || null, payment_paid_at: charge.operation_date || new Date().toISOString(), payment_error: null, document_status: "queued", invoice_status: request.invoice_requested ? "pending_configuration" : "not_requested" }).eq("id", request.id).neq("payment_status", "paid").select("id");
    if (updated.error) throw updated.error;
    if ((updated.data || []).length) {
      const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const task = fetch(`${url}/functions/v1/generate-commercial-report`, { method: "POST", headers: { Authorization: `Bearer ${service}`, "Content-Type": "application/json" }, body: JSON.stringify({ request_id: request.id }) }).then(async r => { if (!r.ok) console.error("generate-commercial-report", await r.text()) }).catch(console.error);
      // @ts-ignore
      if (globalThis.EdgeRuntime?.waitUntil) globalThis.EdgeRuntime.waitUntil(task); else await task;
    }
  } else if (outcome === "failed") {
    await admin.from("service_requests").update({ payment_status: "failed", payment_transaction_id: transactionId, payment_error: declineMessage(charge.error_code, charge.error_message) }).eq("id", request.id).neq("payment_status", "paid");
  } else if (outcome === "cancelled") {
    await admin.from("service_requests").update({ payment_status: "cancelled", payment_error: "Transacción cancelada – El pago no se completó. Puedes intentar de nuevo." }).eq("id", request.id).neq("payment_status", "paid");
  } else if (outcome === "refunded") {
    await admin.from("service_requests").update({ payment_status: "refunded", invoice_status: request.invoice_requested ? "cancelled" : "not_requested" }).eq("id", request.id);
  }
  return outcome;
}
