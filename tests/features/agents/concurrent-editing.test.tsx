import "@test/mock-api";
import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "@jest/globals";

import AgentsPage from "@/app/(app)/agentes/page";
import AgentPage from "@/app/(app)/agentes/assistentes/[id]/page";
import RulesPage from "@/app/(app)/agentes/regras/page";
import { agentKeys } from "@/features/agents/hooks";
import type { AgentsConfig, Specialist } from "@/features/agents/types";
import { mockRequest } from "@/lib/api/mock";
import { navigation } from "@test/navigation";
import { loginAs, renderApp } from "@test/render";

/** A Bianca, outra gerente, salva pela API enquanto a Marina está com a tela aberta. */
async function asBianca<T>(call: () => Promise<T>) {
  await loginAs("bianca");
  try {
    return await call();
  } finally {
    await loginAs("marina");
  }
}

async function specialist(id: string) {
  const config = (await mockRequest({ method: "GET", path: "/agents" })) as AgentsConfig;
  return config.specialists.find((s) => s.id === id)!;
}

async function biancaSaves(id: string, changes: Partial<Specialist>) {
  const current = await specialist(id);
  await asBianca(() =>
    mockRequest({
      method: "PUT",
      path: `/agents/specialists/${id}`,
      body: { ...current, ...changes, revision: undefined },
    }),
  );
}

describe("dois gerentes no mesmo assistente", () => {
  beforeEach(() => {
    window.localStorage.clear();
    navigation.reset();
  });

  it("recusa o salvamento desatualizado e compara campo a campo, sem juntar sozinho", async () => {
    navigation.setParams({ id: "a_vendas" });
    const { user } = await renderApp(<AgentPage />, { as: "marina" });
    const intent = await screen.findByLabelText("Assuntos");
    await user.clear(intent);
    await user.type(intent, "Preços, cores e formas de pagamento.");
    await user.clear(screen.getByLabelText("Nome"));
    await user.type(screen.getByLabelText("Nome"), "Vendas e preços");

    // Enquanto isso, a Bianca muda os mesmos assuntos e desliga o assistente.
    await biancaSaves("a_vendas", { intent: "Preços e tamanhos dos modelos da loja.", active: false });

    await user.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: /^Bianca Rocha salvou este assistente às/ }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Suas mudanças não foram perdidas/)).toBeInTheDocument();

    const fields = within(dialog).getByRole("list", { name: "Campos que mudaram" });
    const [name, active, subjects] = within(fields).getAllByRole("listitem");
    expect(within(name).getByText("Só você mudou")).toBeInTheDocument();
    expect(within(name).getByRole("radio", { name: /A minha versão/ })).toBeChecked();
    expect(within(active).getByText("Só a outra pessoa mudou")).toBeInTheDocument();
    expect(within(active).getByRole("radio", { name: /A versão de Bianca Rocha/ })).toBeChecked();
    expect(within(subjects).getByText("Os dois mudaram")).toBeInTheDocument();
    expect(within(subjects).getByText("Preços, cores e formas de pagamento.")).toBeInTheDocument();
    expect(within(subjects).getByText("Preços e tamanhos dos modelos da loja.")).toBeInTheDocument();

    // O campo que os dois mudaram precisa de escolha.
    const apply = within(dialog).getByRole("button", { name: "Levar para o formulário" });
    expect(apply).toBeDisabled();
    expect(within(dialog).getByText("Falta escolher 1 campo que os dois mudaram.")).toBeInTheDocument();
    await user.click(within(subjects).getByRole("radio", { name: /A versão de Bianca Rocha/ }));
    await user.click(apply);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Nada foi gravado ainda: a junção está no formulário para conferir.
    expect(
      screen.getByText("As duas versões foram juntadas no formulário. Confira e clique em Salvar."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Vendas e preços");
    expect(screen.getByLabelText("Assuntos")).toHaveValue("Preços e tamanhos dos modelos da loja.");
    expect(screen.getByRole("checkbox", { name: "Atendendo" })).not.toBeChecked();
    expect((await specialist("a_vendas")).name).toBe("Vendas");

    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled());
    const saved = await specialist("a_vendas");
    expect(saved).toMatchObject({
      name: "Vendas e preços",
      intent: "Preços e tamanhos dos modelos da loja.",
      active: false,
    });
    expect(saved.updatedBy).toBe("Marina Souza");
  });

  it("avisa antes de salvar e deixa ficar com a versão da outra pessoa", async () => {
    navigation.setParams({ id: "a_entregas" });
    const { user, queryClient } = await renderApp(<AgentPage />, { as: "marina" });
    const instructions = await screen.findByLabelText("Como ele deve agir com o cliente");
    await user.type(instructions, " Confirme o CEP antes.");

    await biancaSaves("a_entregas", { intent: "Prazo de entrega, frete, rastreio, retirada e trocas de endereço." });
    // A tela confere a cada 30 segundos; aqui, na hora.
    await act(() => queryClient.invalidateQueries({ queryKey: agentKeys.config() }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Bianca Rocha alterou este assistente às/);
    await user.click(within(alert).getByRole("button", { name: "Comparar as versões" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Descartar as minhas mudanças" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("O formulário agora mostra o que Bianca Rocha salvou.")).toBeInTheDocument();
    expect(screen.getByLabelText("Assuntos")).toHaveValue(
      "Prazo de entrega, frete, rastreio, retirada e trocas de endereço.",
    );
    expect((screen.getByLabelText("Como ele deve agir com o cliente") as HTMLTextAreaElement).value).not.toMatch(
      /Confirme o CEP/,
    );
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("segue a versão nova sozinho quando não há nada a perder", async () => {
    navigation.setParams({ id: "a_entregas" });
    const { queryClient } = await renderApp(<AgentPage />, { as: "marina" });
    await screen.findByLabelText("Assuntos");
    await biancaSaves("a_entregas", { intent: "Entregas, frete e rastreio de todos os pedidos da loja." });
    await act(() => queryClient.invalidateQueries({ queryKey: agentKeys.config() }));

    expect(await screen.findByText(/^Atualizado com o que Bianca Rocha salvou às/)).toBeInTheDocument();
    expect(screen.getByLabelText("Assuntos")).toHaveValue("Entregas, frete e rastreio de todos os pedidos da loja.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/^Alterado por Bianca Rocha às/)).toBeInTheDocument();
  });

  it("guarda o que não foi salvo e oferece recuperar ao voltar", async () => {
    navigation.setParams({ id: "a_vendas" });
    const first = await renderApp(<AgentPage />, { as: "marina" });
    const examples = await screen.findByLabelText("Perguntas de exemplo (opcional)");
    await first.user.type(examples, "\nTem entrega no mesmo dia?");
    // A cópia é guardada um instante depois de digitar.
    await waitFor(() => expect(Object.keys(window.localStorage)).toHaveLength(1), { timeout: 2000 });
    first.unmount();

    const { user } = await renderApp(<AgentPage />, { as: "marina" });
    const offer = await screen.findByText(/Você tem mudanças não salvas às .*, guardadas neste navegador/);
    expect(offer).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Recuperar" }));
    expect((screen.getByLabelText("Perguntas de exemplo (opcional)") as HTMLTextAreaElement).value).toMatch(
      /Tem entrega no mesmo dia\?$/,
    );
    expect(screen.getByText("Alterações não salvas")).toBeInTheDocument();

    // Descartar apaga a cópia.
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(Object.keys(window.localStorage)).toHaveLength(0), { timeout: 2000 });
  });

  it("mostra quem mais está editando o assistente", async () => {
    navigation.setParams({ id: "a_trocas" });
    await renderApp(<AgentPage />, { as: "marina" });
    expect(await screen.findByText(/Bianca Rocha está editando este assistente agora\./)).toBeInTheDocument();
  });

  it("a recepção e as regras de conduta conferem a mesma revisão", async () => {
    const { user } = await renderApp(<RulesPage />, { as: "marina" });
    const rules = await screen.findByLabelText("Regras de conduta");
    await user.type(rules, " Nunca prometa brinde.");

    const config = (await mockRequest({ method: "GET", path: "/agents" })) as AgentsConfig;
    const { state: _s, revision: _r, updatedAt: _a, updatedBy: _b, ...router } = config.router;
    await asBianca(() =>
      mockRequest({ method: "PUT", path: "/agents/router", body: { ...router, maxIntentsPerMessage: 1 } }),
    );

    await user.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: /Bianca Rocha salvou a Recepção e as regras de conduta/ }));
    // Ela mudou outro campo: as duas mudanças ficam, sem conflito.
    const changed = within(dialog).getByRole("group", { name: "Assuntos por mensagem" });
    expect(within(changed).getByText("Só a outra pessoa mudou")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Levar para o formulário" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled());
    const saved = ((await mockRequest({ method: "GET", path: "/agents" })) as AgentsConfig).router;
    expect(saved.guidelines).toMatch(/Nunca prometa brinde\.$/);
    expect(saved.maxIntentsPerMessage).toBe(1);
  });
});

describe("publicar o que a pessoa revisou", () => {
  it("recusa se o rascunho mudou com a confirmação aberta e mostra a lista nova", async () => {
    const { user } = await renderApp(<AgentsPage />, { as: "marina" });
    // O mapa mostra quem está com cada bloco aberto.
    expect(await screen.findByText("Bianca Rocha editando agora")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Colocar no ar" }));
    const dialog = await screen.findByRole("dialog");
    await biancaSaves("a_vendas", { intent: "Preços, promoções e condições de pagamento da loja." });

    await user.click(within(dialog).getByRole("button", { name: "Colocar no ar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /Bianca Rocha mudou o rascunho depois que você abriu esta tela/,
    );
    expect(await within(dialog).findByText("Vendas e preços")).toBeInTheDocument();

    // Conferiu a lista nova: agora vai.
    await user.click(within(dialog).getByRole("button", { name: "Colocar no ar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/publicada\. O atendimento já usa os agentes novos/)).toBeInTheDocument();
  });
});
