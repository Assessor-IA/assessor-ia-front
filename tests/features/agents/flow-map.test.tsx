import "@test/mock-api";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "@jest/globals";

import AgentsPage from "@/app/(app)/agentes/page";
import { createSpecialist, getConfig, saveRouter, saveSpecialist } from "@/lib/api/mock/agents";
import { renderApp } from "@test/render";

const draft = (name: string) => ({
  name,
  intent: `Assuntos de ${name}`,
  examples: [],
  instructions: "Responda com cordialidade.",
  baseIds: ["b_manual"],
  canHandoff: true,
  active: true,
});

describe("fluxograma com muitos assistentes", () => {
  it("mostra busca, desativados, singular/plural e regras de transbordo", async () => {
    for (const name of ["Financeiro", "Agendamento", "Garantia", "Atacado"]) createSpecialist(draft(name));
    // Deixa só um ativo para cair no singular.
    for (const s of getConfig().specialists) if (s.name !== "Vendas") saveSpecialist(s.id, { ...s, active: false });
    // Sem a revisão: o teste grava direto, como um cliente antigo.
    const { revision: _revision, ...router } = getConfig().router;
    saveRouter({
      ...router,
      handoffRules: { ...router.handoffRules, customerAsks: true, noAnswer: false, toolFailure: false },
    });

    const { user } = await renderApp(<AgentsPage />, { as: "marina" });
    expect(await screen.findByText(/1 ativo$/)).toBeInTheDocument();
    expect(screen.getAllByText("Desativado").length).toBeGreaterThan(0);
    expect(screen.getByText(/Acontece em 1 situação/)).toBeInTheDocument();

    const search = screen.getByLabelText("Buscar assistente");
    await user.type(search, "garantia");
    const grid = screen.getByRole("heading", { name: /Assistentes/ }).closest("div")!.parentElement!;
    expect(within(grid).getByRole("button", { name: /Garantia/ })).toBeInTheDocument();
    expect(within(grid).queryByRole("button", { name: /Vendas/ })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText(/Nenhum assistente encontrado/)).toBeInTheDocument();

    saveRouter({
      ...router,
      handoffRules: { ...router.handoffRules, customerAsks: false, noAnswer: false, toolFailure: false },
    });
  });
});
