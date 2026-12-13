import { describe, expect, it } from "@jest/globals";

import { handoffInputSchema, handoffSchema } from "@/features/conversations/types";

describe("contrato de transbordo", () => {
  const validInput = {
    reason: "customer_requested",
    note: "Precisa falar com a equipe",
    assignTo: "queue",
    notifyCustomer: true,
  };

  it("aceita motivo e destino válidos", () => {
    expect(handoffInputSchema.safeParse(validInput).success).toBe(true);
  });

  it("rejeita motivo desconhecido e observação acima do limite", () => {
    expect(handoffInputSchema.safeParse({ ...validInput, reason: "unknown" }).success).toBe(false);
    expect(handoffInputSchema.safeParse({ ...validInput, note: "x".repeat(281) }).success).toBe(false);
  });

  it("motivos do atendimento automático não entram no transbordo manual", () => {
    for (const reason of ["rule", "security"]) {
      expect(handoffInputSchema.safeParse({ ...validInput, reason }).success).toBe(false);
    }
    // Mas chegam do backend no transbordo automático.
    const auto = { origin: "auto", reason: "security", note: "Tentativa de manipulação", requestedBy: null };
    expect(handoffSchema.safeParse({ ...auto, at: "2026-12-12T12:00:00.000Z" }).success).toBe(true);
  });
});
