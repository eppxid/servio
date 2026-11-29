import { describe, expect, it } from "vitest";
import { payloadCultoCancelado } from "./mensagens";

describe("payloadCultoCancelado", () => {
  it("formata data e hora no fuso de São Paulo", () => {
    // 23:30 de 08/11 em São Paulo já é dia 09 em UTC
    expect(payloadCultoCancelado({ titulo: "Vigília", inicio: new Date("2026-11-09T02:30:00Z") })).toEqual({
      titulo: "Culto cancelado",
      corpo: "Vigília — 08/11 às 23:30",
      url: "/agenda",
    });
  });
});
