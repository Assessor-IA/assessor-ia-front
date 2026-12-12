import "@test/mock-api";
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "@jest/globals";

import ConversationsPage from "@/app/(app)/conversas/page";
import { useConversationsUi } from "@/features/conversations/store";
import { useKnowledgeUi } from "@/features/knowledge/store";
import { formatLatency, RunInsightToggle } from "@/features/reports/components/run-insight";
import { mockRequest } from "@/lib/api/mock";
import { ApiError } from "@/lib/api/errors";
import { loginAs, renderApp } from "@test/render";

beforeEach(() => {
  useConversationsUi.getState().reset();
  useKnowledgeUi.getState().reset();
});

const thread = () => screen.getByRole("log", { name: "Mensagens" });

describe("raio-x das respostas do bot", () => {
  it("mostra por que o bot respondeu, sem o texto do cliente", async () => {
    const { user } = await renderApp(<ConversationsPage />, { as: "marina" });
    // A fila abre sozinha: Larissa.
    expect(await screen.findByRole("heading", { name: "Larissa Costa" })).toBeInTheDocument();
    const toggle = within(thread()).getByRole("button", { name: "Como a IA respondeu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = await screen.findByRole("region", { name: "Raio-x da resposta" });
    expect(within(panel).getByText("Passou para a equipe")).toBeInTheDocument();
    expect(within(panel).getByText(/as instruções do assistente mandam passar/)).toBeInTheDocument();
    expect(within(panel).getByText("v3")).toBeInTheDocument();
    expect(within(panel).getByText("2,6 s")).toBeInTheDocument();
    expect(within(panel).getByText("94% de certeza")).toBeInTheDocument();
    expect(within(panel).getByText("Chamado")).toBeInTheDocument();

    // As etapas ficam recolhidas.
    await user.click(within(panel).getByText("Etapas (2)"));
    expect(within(panel).getByText("Recepção")).toBeInTheDocument();
    expect(within(panel).getByText("Assistente · Trocas e devoluções")).toBeInTheDocument();

    // O documento leva ao Conhecimento, já com ele aberto.
    const doc = within(panel).getByRole("link", { name: "Resumo de trocas e devoluções" });
    expect(doc).toHaveAttribute("href", "/conhecimento");
    await user.click(doc);
    expect(useKnowledgeUi.getState()).toMatchObject({ baseId: "b_trocas", selectedDocId: "d_resumo_trocas" });

    await user.click(toggle);
    expect(screen.queryByRole("region", { name: "Raio-x da resposta" })).not.toBeInTheDocument();
  });

  it("mostra o modelo reserva e o documento apagado", async () => {
    const { user } = await renderApp(<ConversationsPage />, { as: "marina" });
    await screen.findByRole("heading", { name: "Larissa Costa" });
    await user.click(screen.getByRole("button", { name: /João Pedro/ }));
    await screen.findByRole("heading", { name: "João Pedro" });

    const toggles = within(thread()).getAllByRole("button", { name: "Como a IA respondeu" });
    expect(toggles).toHaveLength(2);
    await user.click(toggles[1]);
    const panel = await screen.findByRole("region", { name: "Raio-x da resposta" });
    expect(within(panel).getByText("Respondeu com as bases")).toBeInTheDocument();
    expect(within(panel).getByText("Documento removido")).toBeInTheDocument();
    await user.click(within(panel).getByText("Etapas (4)"));
    expect(within(panel).getByText("Modelo reserva")).toBeInTheDocument();
    expect(within(panel).getByText("Revisão")).toBeInTheDocument();
    expect(within(panel).getByText("Busca nas bases")).toBeInTheDocument();
  });

  it("não aparece para quem só atende", async () => {
    await renderApp(<ConversationsPage />, { as: "carlos" });
    await screen.findByRole("heading", { name: "Larissa Costa" });
    expect(within(thread()).queryByRole("button", { name: "Como a IA respondeu" })).not.toBeInTheDocument();

    // A API simulada também recusa, como o backend.
    await expect(mockRequest({ method: "GET", path: "/reports/conversations/c_joao/runs" })).rejects.toMatchObject({
      status: 403,
    });
    await loginAs("marina");
    await expect(mockRequest({ method: "GET", path: "/reports/conversations/c_nada/runs" })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(await mockRequest({ method: "GET", path: "/reports/conversations/c_rafael/runs" })).toEqual([]);
  });

  it("avisa quando não há detalhes ou a busca falha", async () => {
    let view = await renderApp(<RunInsightToggle conversationId="c_joao" runId="r_inexistente" />, { as: "marina" });
    await view.user.click(screen.getByRole("button", { name: "Como a IA respondeu" }));
    expect(await screen.findByText("Não há detalhes deste atendimento.")).toBeInTheDocument();
    view.unmount();

    view = await renderApp(<RunInsightToggle conversationId="c_nada" runId="r_1" />, { as: "marina" });
    await view.user.click(screen.getByRole("button", { name: "Como a IA respondeu" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o raio-x");
  });

  it("formata a demora", () => {
    expect(formatLatency(640)).toBe("640 ms");
    expect(formatLatency(2_640)).toBe("2,6 s");
  });
});
