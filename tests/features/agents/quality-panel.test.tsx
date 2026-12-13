import "@test/mock-api";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "@jest/globals";

import AgentsPage from "@/app/(app)/agentes/page";
import { mockRequest } from "@/lib/api/mock";
import { loginAs, renderApp } from "@test/render";

const panel = () => screen.getByRole("region", { name: "Como cada assistente está indo" });

describe("qualidade por assistente na tela de Agentes", () => {
  it("mostra resolução, motivos, tempo e custo de cada assistente", async () => {
    const { user } = await renderApp(<AgentsPage />, { as: "marina" });
    const table = await within(
      await screen.findByRole("region", { name: "Como cada assistente está indo" }),
    ).findByRole("table");
    const vendas = within(table).getByRole("row", { name: /^Vendas/ });
    expect(within(vendas).getByRole("link", { name: "Vendas" })).toHaveAttribute(
      "href",
      "/agentes/assistentes/a_vendas",
    );
    expect(within(vendas).getByText("86%")).toBeInTheDocument();
    expect(within(vendas).getByText("subiu 5 pontos em relação aos 7 dias anteriores")).toBeInTheDocument();
    expect(within(vendas).getByText(/Mais comum: não achou a resposta nas bases/)).toBeInTheDocument();
    expect(within(vendas).getByText("2 falhas do modelo")).toBeInTheDocument();
    expect(within(vendas).getByText("R$ 0,031 por atendimento")).toBeInTheDocument();

    const trocas = within(table).getByRole("row", { name: /^Trocas e devoluções/ });
    expect(within(trocas).getByText("caiu 7 pontos em relação aos 7 dias anteriores")).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /^Recepção sozinha/ })).toHaveTextContent("51 cumprimentos");

    // 30 dias: um assistente que saiu do ar, sem link para editar.
    await user.click(within(panel()).getByRole("button", { name: "30 dias" }));
    expect(within(panel()).getByRole("button", { name: "30 dias" })).toHaveAttribute("aria-pressed", "true");
    const frete = await within(panel()).findByRole("row", { name: /^Frete/ });
    expect(within(frete).getByText("Fora do ar")).toBeInTheDocument();
    expect(within(frete).queryByRole("link")).not.toBeInTheDocument();

    // Hoje: poucos atendimentos de Trocas, sem tendência.
    await user.click(within(panel()).getByRole("button", { name: "Hoje" }));
    const fewRow = await within(panel()).findByRole("row", { name: /^Trocas e devoluções/ });
    await within(fewRow).findByText("Poucos atendimentos para concluir");
    expect(within(fewRow).queryByText(/pontos em relação/)).not.toBeInTheDocument();
  });

  it("só para quem edita os agentes", async () => {
    await loginAs("carlos");
    await expect(mockRequest({ method: "GET", path: "/reports/agents" })).rejects.toMatchObject({ status: 403 });
  });
});
