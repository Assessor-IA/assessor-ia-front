import "@test/mock-api";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "@jest/globals";

import VersionsPage from "@/app/(app)/agentes/versoes/page";
import { timeLive } from "@/features/agents/components/versions-screen";
import { navigation } from "@test/navigation";
import { renderApp } from "@test/render";

describe("histórico de versões dos agentes", () => {
  it("mostra as versões, o conteúdo de uma delas e volta para ela", async () => {
    const { user } = await renderApp(<VersionsPage />, { as: "marina" });
    expect(await screen.findByRole("heading", { name: "Histórico de versões", level: 1 })).toBeInTheDocument();

    const list = await screen.findByRole("list", { name: "Versões" });
    const items = within(list)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement === list);
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText("No ar")).toBeInTheDocument();
    expect(within(items[0]).getByText("Mudou Trocas e devoluções.")).toBeInTheDocument();
    expect(within(items[2]).getByText("Primeira versão colocada no ar.")).toBeInTheDocument();

    // Como cada versão se saiu no ar.
    expect(await within(items[1]).findByText("81%")).toBeInTheDocument();
    expect(within(items[1]).getByText("subiu 9 pontos em relação à versão anterior")).toBeInTheDocument();
    expect(within(items[1]).getByText(/Mais comum: não achou a resposta nas bases/)).toBeInTheDocument();
    expect(within(items[1]).getByText(/ficou no ar 8 dias/)).toBeInTheDocument();
    expect(within(items[0]).getByText("Ainda é cedo para comparar: 14 atendimentos.")).toBeInTheDocument();
    expect(within(items[0]).getByText(/no ar há 4 dias/)).toBeInTheDocument();
    expect(within(items[2]).queryByText(/pontos em relação/)).not.toBeInTheDocument();
    // A versão no ar não tem "voltar".
    expect(screen.queryByRole("button", { name: "Voltar para a versão 3" })).not.toBeInTheDocument();

    // Ver uma versão antiga: comparada bloco a bloco com a que está no ar.
    await user.click(screen.getByRole("button", { name: "Ver a versão 1" }));
    let dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Colocada no ar em .* por Ítalo Guglielmini/)).toBeInTheDocument();
    expect(await within(dialog).findByText("Igual ao que está no ar")).toBeInTheDocument();
    expect(within(dialog).getByText("Diferente do que está no ar")).toBeInTheDocument();
    expect(within(dialog).getByText(/No ar agora, mas não nesta versão: Trocas e devoluções/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // A versão no ar não é comparada com ela mesma.
    await user.click(screen.getByRole("button", { name: "Ver a versão 3" }));
    dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Vendas")).toBeInTheDocument();
    expect(within(dialog).queryByText("Igual ao que está no ar")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Voltar avisa das mudanças que ainda não foram ao ar e leva para a tela de Agentes.
    await user.click(screen.getByRole("button", { name: "Voltar para a versão 2" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Há 2 mudanças que ainda não foram ao ar/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Voltar para a versão 2" }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Voltar para esta versão" }));
    await waitFor(() => expect(navigation.router.push).toHaveBeenLastCalledWith("/agentes"));
  });

  it("diz há quanto tempo cada versão ficou no ar", () => {
    const at = "2026-12-01T12:00:00.000Z";
    const plus = (h: number) => new Date(Date.parse(at) + h * 3_600_000).toISOString();
    expect(timeLive(at, plus(0.5))).toBe("ficou no ar menos de 1 hora");
    expect(timeLive(at, plus(1))).toBe("ficou no ar 1 hora");
    expect(timeLive(at, plus(30))).toBe("ficou no ar 1 dia");
    expect(timeLive(at, null, Date.parse(plus(5)))).toBe("no ar há 5 horas");
  });
});
