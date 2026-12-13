import "@test/mock-api";
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "@jest/globals";

import OverviewPage from "@/app/(app)/painel/page";
import { alertCopy } from "@/features/reports/components/alerts-bar";
import type { Alert } from "@/features/reports/types";
import { renderApp } from "@test/render";

beforeEach(() => sessionStorage.clear());

const base: Alert = {
  code: "",
  severity: "warning",
  id: "x",
  count: null,
  total: null,
  p95LatencyMs: null,
  version: null,
  previousVersion: null,
  changePts: null,
  spentBrl: null,
  limitBrl: null,
  projectedBrl: null,
  onLimit: null,
};

describe("avisos", () => {
  it("escreve cada aviso a partir dos números", () => {
    expect(alertCopy({ ...base, code: "failures", count: 3, total: 10 }).detail).toMatch(/^3 de 10 atendimentos/);
    expect(alertCopy({ ...base, code: "slow", p95LatencyMs: 16_000 }).detail).toMatch(/16,0 s|16 s/);
    expect(alertCopy({ ...base, code: "handoffs_up", version: 4, previousVersion: 3, changePts: -12.4 })).toMatchObject(
      {
        title: "Mais encaminhamentos depois da versão 4",
        detail: "A versão 4 resolve sem a equipe 12 pontos a menos que a versão 3.",
      },
    );
    const reached = { ...base, code: "budget_reached", spentBrl: 50, limitBrl: 50 };
    expect(alertCopy({ ...reached, onLimit: "downgrade" }).detail).toMatch(/modelo mais barato/);
    expect(alertCopy({ ...reached, onLimit: "alert" }).detail).toMatch(/o limite só avisa/);
    expect(alertCopy({ ...base, code: "novo" }).title).toBe("Algo fora do normal");
    expect(alertCopy({ ...base, code: "suspicious_documents", count: 1, total: 2 })).toMatchObject({
      title: "Documento com instrução escondida para o assistente",
      detail: expect.stringMatching(/^1 documento tem 2 trechos que parecem falar com a IA/),
    });
    expect(alertCopy({ ...base, code: "injection", count: 3 })).toMatchObject({
      title: "Tentativas de manipulação bloqueadas",
      detail: expect.stringMatching(/^3 tentativas nas últimas 24 h/),
    });
  });

  it("mostra os avisos no Painel e lembra quando a pessoa dispensa", async () => {
    let view = await renderApp(<OverviewPage />, { as: "admin" });
    const region = await screen.findByRole("region", { name: "Avisos" });
    expect(within(region).getByText("Orçamento de IA perto do limite")).toBeInTheDocument();
    expect(within(region).getByText("O modelo reserva está segurando o atendimento")).toBeInTheDocument();
    expect(within(region).getAllByRole("link", { name: /Ver uso de IA|Ver chaves e modelos/ })).toHaveLength(2);
    expect(within(region).getByText("Tentativa de manipulação bloqueada")).toBeInTheDocument();

    await view.user.click(
      within(region).getByRole("button", { name: 'Dispensar o aviso "Orçamento de IA perto do limite"' }),
    );
    expect(within(region).queryByText("Orçamento de IA perto do limite")).not.toBeInTheDocument();
    view.unmount();

    // Dispensado continua dispensado na mesma sessão.
    view = await renderApp(<OverviewPage />, { as: "admin" });
    await screen.findByText("O modelo reserva está segurando o atendimento");
    expect(screen.queryByText("Orçamento de IA perto do limite")).not.toBeInTheDocument();
  });

  it("cada pessoa vê o que pode resolver", async () => {
    // Gerente: só os de funcionamento, sem link para a tela de IA (que ele não acessa).
    let view = await renderApp(<OverviewPage />, { as: "marina" });
    const region = await screen.findByRole("region", { name: "Avisos" });
    expect(within(region).getByText("O modelo reserva está segurando o atendimento")).toBeInTheDocument();
    expect(within(region).queryByText("Orçamento de IA perto do limite")).not.toBeInTheDocument();
    expect(within(region).getByText("Tentativa de manipulação bloqueada")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Ver a fila" })).toHaveAttribute("href", "/conversas");
    expect(within(region).queryByRole("link", { name: /Ver uso de IA|Ver chaves e modelos/ })).not.toBeInTheDocument();
    view.unmount();

    // Funcionário: nenhum aviso.
    view = await renderApp(<OverviewPage />, { as: "carlos" });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("region", { name: "Avisos" })).not.toBeInTheDocument();
  });
});
