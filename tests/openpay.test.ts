import test from "node:test";
import assert from "node:assert/strict";
import { declineMessage, chargeOutcome, requestIdFromOrder, belongsToRequest } from "../worker/shared/openpay.ts";

test("mensajes de rechazo del checklist de Openpay", () => {
  assert.match(declineMessage("3001"), /^Tarjeta rechazada – /);
  assert.match(declineMessage("3002"), /^Tarjeta vencida – /);
  assert.match(declineMessage(3003), /^Fondos insuficientes – .*otra tarjeta/);
  assert.match(declineMessage("3004"), /banco/);
  assert.match(declineMessage("3005"), /banco/);
  assert.match(declineMessage("", "La tarjeta no tiene fondos suficientes."), /^Fondos insuficientes/);
  assert.match(declineMessage("9999", "algo raro"), /^Transacción fallida – Ocurrió un error, intenta de nuevo o comunícate con tu banco/);
});

test("estado del cargo", () => {
  assert.equal(chargeOutcome({ status: "completed" }), "paid");
  assert.equal(chargeOutcome({ status: "charge_pending" }), "pending");
  assert.equal(chargeOutcome({ status: "in_progress" }), "pending");
  assert.equal(chargeOutcome({ status: "failed" }), "failed");
  assert.equal(chargeOutcome({ status: "in_progress" }, "charge.failed"), "failed");
  assert.equal(chargeOutcome({ status: "cancelled" }), "cancelled");
  assert.equal(chargeOutcome({ status: "refunded" }), "refunded");
});

test("órdenes de reintento pertenecen a la misma solicitud", () => {
  const id = "02125a04-5b81-4616-9ea8-1ebe00ff07e3";
  assert.equal(requestIdFromOrder(`VAL-${id}`), id);
  assert.equal(requestIdFromOrder(`VAL-${id}-mbz3k2`), id);
  assert.equal(requestIdFromOrder("ADMIN-x"), null);
  assert.ok(belongsToRequest(`VAL-${id}-abc`, { id, payment_reference: `VAL-${id}` }));
  assert.ok(!belongsToRequest(`VAL-11111111-1111-1111-1111-111111111111`, { id, payment_reference: `VAL-${id}` }));
});
