/**
 * Multi-agente na API simulada.
 *
 * O roteador de verdade usa um LLM com saída estruturada (intenções + confiança).
 * Aqui a detecção é por palavras das intenções e dos exemplos de cada especialista,
 * o suficiente para a tela mostrar o comportamento: uma ou várias intenções,
 * pergunta de esclarecimento e transbordo.
 */
import {
  MAX_ALWAYS_HUMAN,
  MAX_ALWAYS_HUMAN_LENGTH,
  RULE_MATCH_PREFIX,
  type AgentsConfig,
  type AgentsPresence,
  type AgentsVersion,
  type PublishState,
  type RouterConfig,
  type Specialist,
  type SpecialistDraft,
  type TestMessage,
  type TestReply,
  type TestVersion,
  type VersionChanges,
  type VersionSummary,
} from "@/features/agents/types";

import { ApiError } from "../errors";
import { mockCompany } from "./db";
import { listBases, listDocuments } from "./knowledge";
import { getChatSettings } from "./settings";

/**
 * `published`: como o assistente está na versão no ar (null se nunca foi). `removedAt`: excluído, mas
 * ainda no ar; sai na próxima publicação.
 */
type SpecialistRecord = {
  id: string;
  draft: SpecialistDraft;
  published: SpecialistDraft | null;
  removedAt: string | null;
  updatedAt: string;
  /** Sobe a cada gravação (decisão 0026 do backend). */
  revision: number;
  updatedBy: string | null;
};

const iso = (ms: number) => new Date(ms).toISOString();
let seq = 300;

const routerDraft: RouterConfig = {
  guidelines:
    "Você atende clientes da Aurora Calçados com tom simpático e direto, em frases curtas e sem gírias. Nunca invente preço, prazo ou política: se não estiver nas bases, diga que vai confirmar com a equipe.",
  fallback: "ask",
  confidenceThreshold: 0.6,
  maxIntentsPerMessage: 2,
  // Empresa nova começa sem regras de encaminhamento (igual ao backend).
  handoffRules: { noAnswer: true, customerAsks: true, misunderstandings: 2, toolFailure: true, alwaysHuman: [] },
  reviewAnswers: true,
};

const router = {
  draft: structuredClone(routerDraft),
  published: structuredClone(routerDraft) as RouterConfig | null,
  revision: 1,
  updatedAt: iso(Date.now() - 86_400_000 * 4) as string | null,
  updatedBy: "Marina Souza" as string | null,
};

const vendas: SpecialistDraft = {
  name: "Vendas",
  intent: "Dúvidas de compra: preço, disponibilidade de modelos e tamanhos, promoções e formas de pagamento.",
  examples: ["Quanto custa o tênis Trilha Pro?", "Tem o 42 em azul?", "Está em promoção?", "Parcela em quantas vezes?"],
  instructions:
    "Responda sobre produtos, preços e promoções usando só as bases. Cite promoção apenas se estiver dentro da validade. Ao final, ofereça ajuda para concluir a compra.",
  baseIds: ["b_manual", "b_promo"],
  canHandoff: true,
  active: true,
};

const trocas: SpecialistDraft = {
  name: "Trocas e devoluções",
  intent: "Trocas de tamanho, devoluções, produtos com defeito e reembolso de pedidos já recebidos.",
  examples: ["Quero trocar o tamanho", "Veio com defeito", "Como devolvo?", "Quero meu dinheiro de volta"],
  instructions:
    "Explique a política de trocas com clareza. Se o cliente precisar de etiqueta, estorno ou consulta de pedido, transfira para a equipe com o número do pedido.",
  baseIds: ["b_trocas"],
  canHandoff: true,
  active: true,
};

const specialists: SpecialistRecord[] = [
  {
    id: "a_vendas",
    draft: structuredClone(vendas),
    published: structuredClone(vendas),
    removedAt: null,
    updatedAt: iso(Date.now() - 86_400_000 * 4),
    revision: 1,
    updatedBy: "Marina Souza",
  },
  {
    id: "a_trocas",
    // Rascunho com instruções novas, ainda não publicadas.
    draft: { ...structuredClone(trocas), instructions: `${trocas.instructions} Seja acolhedor quando houver defeito.` },
    published: structuredClone(trocas),
    removedAt: null,
    updatedAt: iso(Date.now() - 3_600_000),
    revision: 3,
    updatedBy: "Bianca Rocha",
  },
  {
    id: "a_entregas",
    draft: {
      name: "Entregas",
      intent: "Prazo de entrega, valor do frete, rastreio e retirada de pedidos.",
      examples: ["Quanto tempo demora para chegar?", "Qual o frete para João Pessoa?", "Onde está meu pedido?"],
      instructions:
        "Informe prazos e frete conforme as bases. Para rastrear um pedido específico, transfira para a equipe.",
      baseIds: [],
      canHandoff: true,
      active: true,
    },
    published: null,
    removedAt: null,
    updatedAt: iso(Date.now() - 1_800_000),
    revision: 1,
    updatedBy: "Marina Souza",
  },
];

/**
 * Publicações, da mais antiga para a mais nova, como o backend guarda: cada uma é uma cópia inteira
 * da Recepção e dos assistentes que estavam no ar. A última é a que está no ar.
 */
const publications: AgentsVersion[] = [
  {
    version: 1,
    publishedAt: iso(Date.now() - 86_400_000 * 20),
    publishedBy: "Ítalo Guglielmini",
    router: { ...structuredClone(routerDraft), reviewAnswers: false },
    specialists: [{ id: "a_vendas", ...structuredClone(vendas) }],
  },
  {
    version: 2,
    publishedAt: iso(Date.now() - 86_400_000 * 12),
    publishedBy: "Marina Souza",
    router: { ...structuredClone(routerDraft), reviewAnswers: false },
    specialists: [
      { id: "a_vendas", ...structuredClone(vendas) },
      { id: "a_trocas", ...structuredClone(trocas), examples: trocas.examples.slice(0, 2) },
    ],
  },
  {
    version: 3,
    publishedAt: iso(Date.now() - 86_400_000 * 4),
    publishedBy: "Marina Souza",
    router: structuredClone(routerDraft),
    specialists: [
      { id: "a_vendas", ...structuredClone(vendas) },
      { id: "a_trocas", ...structuredClone(trocas) },
    ],
  },
];

const latest = () => publications.at(-1) ?? null;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function stateOf(draft: unknown, published: unknown | null, removed = false): PublishState {
  if (removed) return "removed";
  if (published === null) return "new";
  return same(draft, published) ? "published" : "changed";
}

function toSpecialist(rec: SpecialistRecord): Specialist {
  return {
    id: rec.id,
    ...structuredClone(rec.draft),
    state: stateOf(rec.draft, rec.published, !!rec.removedAt),
    updatedAt: rec.updatedAt,
    revision: rec.revision,
    updatedBy: rec.updatedBy,
  };
}

/** Marca do rascunho inteiro: muda quando qualquer parte é gravada, criada, excluída ou restaurada. */
function draftRevision() {
  const parts = specialists.map((s) => `${s.id}:${s.revision}:${s.removedAt ? 1 : 0}`).sort();
  return [`router:${router.revision}`, ...parts].join("|");
}

type Stamp = { revision: number; updatedAt: string | null; updatedBy: string | null };

/** Outra pessoa gravou depois que a tela abriu: nada é gravado (mesma resposta do backend). */
function editConflict(stamp: Stamp, what: string) {
  const who = stamp.updatedBy ?? "Outra pessoa";
  return new ApiError(409, {
    code: "edit_conflict",
    message: `${who} salvou ${what} enquanto você editava. Suas mudanças não foram gravadas, mas continuam na tela: confira as duas versões antes de salvar.`,
    details: stamp,
  });
}

/** Publicar, descartar e restaurar conferem que o rascunho é o mesmo que a pessoa viu. */
function checkDraft(expected: string | undefined, action: string) {
  if (expected === undefined || expected === draftRevision()) return;
  const stamps: Stamp[] = [router, ...specialists].filter((s) => s.updatedAt);
  const last = stamps.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))[0];
  const who = last?.updatedBy ?? "Outra pessoa";
  throw new ApiError(409, {
    code: "draft_changed",
    message: `${who} mudou o rascunho depois que você abriu esta tela. Confira as mudanças antes de ${action}.`,
    details: last ?? { revision: 0, updatedAt: null, updatedBy: null },
  });
}

export function getConfig(): AgentsConfig {
  const list = specialists.map(toSpecialist);
  const routerState = stateOf(router.draft, router.published);
  return {
    router: {
      ...structuredClone(router.draft),
      state: routerState,
      revision: router.revision,
      updatedAt: router.updatedAt,
      updatedBy: router.updatedBy,
    },
    specialists: list,
    publishedVersion: latest()?.version ?? 0,
    publishedAt: latest()?.publishedAt ?? null,
    publishedBy: latest()?.publishedBy ?? null,
    pendingChanges: list.filter((s) => s.state !== "published").length + (routerState === "published" ? 0 : 1),
    draftRevision: draftRevision(),
  };
}

function checkBases(baseIds: string[]) {
  const known = new Map(listBases().map((b) => [b.id, b]));
  for (const id of baseIds) {
    const base = known.get(id);
    if (!base) throw new ApiError(422, { code: "base_not_found", message: "Uma das bases não existe mais." });
    // Mesma regra do backend: base interna nunca vai para agente que fala com cliente.
    if (base.internal) {
      throw new ApiError(422, {
        code: "internal_base",
        message: `A base “${base.name}” é interna e não pode ser usada por agentes.`,
      });
    }
  }
}

/** Mesma validação do backend para as regras de encaminhamento: espaços juntados, sem vazias, sem repetir. */
function checkAlwaysHuman(rules: string[]): string[] {
  const clean = rules.map((r) => r.trim().replace(/\s+/g, " ")).filter(Boolean);
  const keys = clean.map((r) => r.toLocaleLowerCase("pt-BR"));
  const invalid = (message: string) => new ApiError(422, { code: "invalid_router", message });
  if (clean.length > MAX_ALWAYS_HUMAN) throw invalid(`Use até ${MAX_ALWAYS_HUMAN} regras de encaminhamento.`);
  if (clean.some((r) => r.length > MAX_ALWAYS_HUMAN_LENGTH))
    throw invalid(`Cada regra de encaminhamento pode ter até ${MAX_ALWAYS_HUMAN_LENGTH} caracteres.`);
  if (new Set(keys).size !== keys.length) throw invalid("Há regras de encaminhamento repetidas.");
  return clean;
}

/** Só os campos do rascunho, como o backend: o que vem a mais (estado, autor) não é gravado. */
function routerFields(input: RouterConfig): RouterConfig {
  const { guidelines, fallback, confidenceThreshold, maxIntentsPerMessage, handoffRules, reviewAnswers } = input;
  return structuredClone({
    guidelines,
    fallback,
    confidenceThreshold,
    maxIntentsPerMessage,
    handoffRules,
    reviewAnswers,
  });
}

function specialistFields(input: SpecialistDraft): SpecialistDraft {
  const { name, intent, examples, instructions, baseIds, canHandoff, active } = input;
  return structuredClone({ name, intent, examples, instructions, baseIds, canHandoff, active });
}

export function saveRouter(input: RouterConfig & { revision?: number }, userName = "Você") {
  const { revision } = input;
  const draft = routerFields(input);
  // Sem o campo (cliente antigo), a lista salva fica como está, como no backend.
  const saved = router.draft.handoffRules.alwaysHuman;
  draft.handoffRules.alwaysHuman = checkAlwaysHuman(input.handoffRules.alwaysHuman ?? saved);
  if (same(draft, router.draft)) return getConfig();
  if (revision !== undefined && revision !== router.revision) throw editConflict(router, "a Recepção");
  router.draft = draft;
  router.revision += 1;
  router.updatedAt = iso(Date.now());
  router.updatedBy = userName;
  return getConfig();
}

/** Nome repetido entre os assistentes que continuam. Os que vão sair não contam, como no backend. */
function checkUniqueName(name: string, exceptId?: string) {
  const key = name.trim().toLowerCase();
  if (specialists.some((s) => s.id !== exceptId && !s.removedAt && s.draft.name.toLowerCase() === key)) {
    throw new ApiError(409, { code: "agent_exists", message: "Já existe um agente com esse nome." });
  }
}

function findSpecialist(id: string) {
  const rec = specialists.find((s) => s.id === id);
  if (!rec) throw new ApiError(404, { code: "agent_not_found", message: "Agente não encontrado." });
  return rec;
}

export function createSpecialist(draft: SpecialistDraft, userName = "Você") {
  checkBases(draft.baseIds);
  checkUniqueName(draft.name);
  const rec: SpecialistRecord = {
    id: `a_${++seq}`,
    draft: structuredClone(draft),
    published: null,
    removedAt: null,
    updatedAt: iso(Date.now()),
    revision: 1,
    updatedBy: userName,
  };
  specialists.push(rec);
  return toSpecialist(rec);
}

export function saveSpecialist(id: string, input: SpecialistDraft & { revision?: number }, userName = "Você") {
  const { revision } = input;
  const draft = specialistFields(input);
  const rec = findSpecialist(id);
  if (rec.removedAt) {
    throw new ApiError(409, {
      code: "agent_removed",
      message: "Este agente está marcado para remoção. Desfaça a remoção antes de editar.",
    });
  }
  checkBases(draft.baseIds);
  if (revision !== undefined && revision !== rec.revision) throw editConflict(rec, "este assistente");
  if (same(draft, rec.draft)) return toSpecialist(rec);
  rec.draft = structuredClone(draft);
  rec.updatedAt = iso(Date.now());
  rec.revision += 1;
  rec.updatedBy = userName;
  return toSpecialist(rec);
}

export function publish(userName: string, draft?: string) {
  checkDraft(draft, "colocar no ar");
  const staying = specialists.filter((s) => !s.removedAt);
  if (!staying.some((s) => s.draft.active)) {
    throw new ApiError(422, {
      code: "no_active_agents",
      message: "Deixe pelo menos um agente ativo antes de publicar.",
    });
  }
  router.published = structuredClone(router.draft);
  for (const s of staying) s.published = structuredClone(s.draft);
  // Os excluídos saem do atendimento agora.
  specialists.splice(0, specialists.length, ...staying);
  publications.push({
    version: (latest()?.version ?? 0) + 1,
    publishedAt: iso(Date.now()),
    publishedBy: userName,
    router: structuredClone(router.draft),
    specialists: staying.map((s) => ({ id: s.id, ...structuredClone(s.draft) })),
  });
  return getConfig();
}

// ---------- excluir, descartar e versões (decisão 0022 do backend) ----------

export function removeSpecialist(id: string, revision?: number, userName = "Você") {
  const rec = findSpecialist(id);
  if (revision !== undefined && revision !== rec.revision) throw editConflict(rec, "este assistente");
  const remaining = specialists.filter((s) => s.id !== id && !s.removedAt);
  if (rec.draft.active && !remaining.some((s) => s.draft.active)) {
    throw new ApiError(422, {
      code: "last_active_agent",
      message: "Este é o único agente ativo. Ative ou crie outro antes de excluir este.",
    });
  }
  // Nunca foi ao ar: some na hora. No ar: fica marcado e sai na próxima publicação.
  if (rec.published === null) specialists.splice(specialists.indexOf(rec), 1);
  else if (!rec.removedAt) touch(rec, userName, { removedAt: iso(Date.now()) });
  return getConfig();
}

/** Grava uma mudança no registro: sobe a revisão e marca quem fez. */
function touch(rec: SpecialistRecord, userName: string, changes: Partial<SpecialistRecord>) {
  Object.assign(rec, changes, { revision: rec.revision + 1, updatedAt: iso(Date.now()), updatedBy: userName });
}

export function keepSpecialist(id: string, userName = "Você") {
  const rec = findSpecialist(id);
  if (rec.removedAt) {
    checkUniqueName(rec.draft.name, id);
    touch(rec, userName, { removedAt: null });
  }
  return getConfig();
}

function withoutId({ id, ...draft }: AgentsVersion["specialists"][number]): SpecialistDraft {
  void id;
  return structuredClone(draft);
}

/** O rascunho passa a ser igual a uma publicação. */
function loadIntoDraft(publication: AgentsVersion, userName: string) {
  const live = latest();
  if (!same(router.draft, publication.router)) {
    router.draft = structuredClone(publication.router);
    router.revision += 1;
    router.updatedAt = iso(Date.now());
    router.updatedBy = userName;
  }
  const ids = new Set(publication.specialists.map((s) => s.id));
  for (const { id, ...draft } of publication.specialists) {
    const rec = specialists.find((s) => s.id === id);
    if (rec) {
      if (!same(rec.draft, draft) || rec.removedAt)
        touch(rec, userName, { draft: structuredClone(draft), removedAt: null });
    } else {
      // Já tinha saído: volta com o mesmo id.
      const published = live?.specialists.find((s) => s.id === id);
      specialists.push({
        id,
        draft: structuredClone(draft),
        published: published ? withoutId(published) : null,
        removedAt: null,
        updatedAt: iso(Date.now()),
        revision: 1,
        updatedBy: userName,
      });
    }
  }
  // Os que não estão na publicação: os que estão no ar ficam para sair, os outros somem.
  for (const rec of [...specialists]) {
    if (ids.has(rec.id)) continue;
    if (rec.published === null) specialists.splice(specialists.indexOf(rec), 1);
    else if (!rec.removedAt) touch(rec, userName, { removedAt: iso(Date.now()) });
  }
}

export function discardChanges(userName = "Você", draft?: string) {
  checkDraft(draft, "descartar");
  const live = latest();
  if (!live) throw new ApiError(409, { code: "not_published", message: "Ainda não há versão no ar para voltar." });
  loadIntoDraft(live, userName);
  return getConfig();
}

function changesBetween(before: AgentsVersion | null, after: AgentsVersion): VersionChanges {
  const old = new Map((before?.specialists ?? []).map((s) => [s.id, s]));
  const now = new Map(after.specialists.map((s) => [s.id, s]));
  return {
    added: after.specialists.filter((s) => !old.has(s.id)).map((s) => s.name),
    changed: after.specialists.filter((s) => old.has(s.id) && !same(old.get(s.id), s)).map((s) => s.name),
    removed: (before?.specialists ?? []).filter((s) => !now.has(s.id)).map((s) => s.name),
    routerChanged: !before || !same(before.router, after.router),
  };
}

export function listVersions(): VersionSummary[] {
  return publications
    .map((p, i) => ({
      version: p.version,
      publishedAt: p.publishedAt,
      publishedBy: p.publishedBy,
      changes: changesBetween(publications[i - 1] ?? null, p),
      current: i === publications.length - 1,
    }))
    .reverse();
}

export function getVersion(version: number): AgentsVersion {
  const found = publications.find((p) => p.version === version);
  if (!found) throw new ApiError(404, { code: "version_not_found", message: "Versão não encontrada." });
  return structuredClone(found);
}

export function restoreVersion(version: number, userName = "Você", draft?: string) {
  checkDraft(draft, "restaurar esta versão");
  loadIntoDraft(getVersion(version), userName);
  return getConfig();
}

// ---------- quem está editando (decisão 0026 do backend) ----------

/** Sinal de cada tela aberta. Expira em 60 segundos sem sinal novo, como no backend. */
const presence = new Map<string, AgentsPresence>();
const PRESENCE_TTL_MS = 60_000;

/**
 * Na demonstração, a Bianca está com "Trocas e devoluções" aberto: o sinal dela é renovado a cada
 * consulta, para a tela mostrar o aviso. Some se alguém excluir o assistente.
 */
function demoPresence(): AgentsPresence[] {
  if (!specialists.some((s) => s.id === "a_trocas")) return [];
  return [{ target: "a_trocas", userId: "u_bianca", userName: "Bianca Rocha", seenAt: iso(Date.now()) }];
}

export function listPresence(userId: string): AgentsPresence[] {
  const since = Date.now() - PRESENCE_TTL_MS;
  const live = [...presence.values()].filter((p) => Date.parse(p.seenAt) >= since);
  return [...demoPresence(), ...live].filter((p) => p.userId !== userId);
}

export function touchPresence(target: string, user: { id: string; name: string }) {
  if (target !== "router") findSpecialist(target);
  presence.set(`${target}|${user.id}`, { target, userId: user.id, userName: user.name, seenAt: iso(Date.now()) });
  return listPresence(user.id);
}

export function leavePresence(target: string, userId: string) {
  presence.delete(`${target}|${userId}`);
}

// ---------- sugestão com IA ----------

/** Na API real, a IA lê o começo dos documentos das bases. Aqui, monta a partir dos títulos. */
export function suggest(input: { name: string; baseIds: string[] }) {
  if (!input.baseIds.length) {
    throw new ApiError(422, { code: "no_bases", message: "Escolha pelo menos uma base para a IA sugerir." });
  }
  checkBases(input.baseIds);
  const docs = input.baseIds.flatMap((id) => listDocuments(id).filter((d) => d.status === "ready"));
  if (!docs.length) {
    throw new ApiError(422, {
      code: "no_documents",
      message: "Essas bases ainda não têm documentos prontos. Envie os documentos e espere a leitura terminar.",
    });
  }
  const titles = docs.map((d) => d.title.replace(/\.[a-z]+$/i, "").toLowerCase());
  return {
    intent: `Dúvidas sobre ${titles.slice(0, 3).join(", ")}.`,
    examples: titles.slice(0, 5).map((t) => `Como funciona ${t}?`),
  };
}

// ---------- simulador ----------

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const STOPWORDS = new Set(
  "para como quanto quero voces voce esta isso essa esse pelo pela sobre qual quais minha meu tenho onde quando porque pode podem fazer temos".split(
    " ",
  ),
);

function keywords(agent: SpecialistDraft) {
  const words = normalize(`${agent.intent} ${agent.examples.join(" ")}`).match(/[a-z0-9]{4,}/g) ?? [];
  return new Set(words.filter((w) => !STOPWORDS.has(w)));
}

/** Respostas prontas por assunto, para o simulador parecer real. */
const canned: { match: RegExp; text: string }[] = [
  { match: /(custa|preco|valor|quanto)/, text: "O Tênis Trilha Pro sai por R$ 349,90 e tem do 37 ao 44." },
  {
    match: /(promoc|desconto|black)/,
    text: "A campanha de Black Friday começa amanhã com 20% de desconto em toda a linha Trilha.",
  },
  { match: /(parcel|cartao|pix)/, text: "Parcelamos em até 6x sem juros no cartão para compras acima de R$ 300." },
  { match: /(tem o|tamanho|numero|azul|preto)/, text: "Temos o Trilha Pro azul no 42 a pronta entrega." },
  {
    match: /(troca|trocar)/,
    text: "A primeira troca de tamanho é gratuita em até 30 dias após o recebimento, com o produto sem uso.",
  },
  {
    match: /(defeito|descol|rasg)/,
    text: "Sinto muito pelo defeito! Produtos com defeito de fabricação têm troca garantida em até 90 dias.",
  },
  {
    match: /(devol|reembols|dinheiro)/,
    text: "Você pode devolver em até 7 dias após o recebimento e recebe o valor de volta no mesmo meio de pagamento.",
  },
];

// Pedido de atendimento humano. Procura o pedido em si, não a palavra solta
// ("frete para João Pessoa" não é pedir uma pessoa).
/** Palavras genéricas que não identificam uma regra ("o cliente menciona…"). */
const RULE_STOPWORDS = new Set(
  "cliente clientes menciona mencionar mencionou falar fala assunto sobre quando quiser pedir pedido problema caso".split(
    " ",
  ),
);

/**
 * Regra de encaminhamento que bate com a mensagem. No backend, a Recepção decide pelo sentido; aqui é
 * só simulação: bate quando uma palavra marcante da regra (5 letras ou mais) aparece na mensagem.
 */
export function matchRule(rules: string[], text: string): string | null {
  const words = new Set(text.match(/[a-z0-9]{5,}/g) ?? []);
  return (
    rules.find((rule) =>
      (normalize(rule).match(/[a-z0-9]{5,}/g) ?? []).some((w) => !RULE_STOPWORDS.has(w) && words.has(w)),
    ) ?? null
  );
}

const HUMAN =
  /(falar|conversar|atendimento) com (uma |um |alguma |algum )?(pessoa|atendente|humano|alguem)|\b(atendente|humano)\b/;
const ASK_PREFIX = "Não entendi bem.";

// ---------- conversa social ----------
// No backend isso é uma intenção do roteador ("cumprimento", "agradecimento", "despedida"), respondida pela
// própria recepção. Aqui é por expressão regular, só no começo da mensagem: "oi, quanto custa?" segue para os
// assistentes com o resto do texto.

const SOCIAL = [
  {
    kind: "greeting",
    pattern:
      /^(oi+e*|ola|opa|eai|e ai|hey|hello|alo|bom dia|boa tarde|boa noite|tudo bem|tudo bom|tudo certo|como vai|como voce esta|beleza|blz)\b/,
  },
  { kind: "thanks", pattern: /^(muito obrigad[oa]|obrigad[oa]|obg|brigad[oa]|valeu|vlw|agradeco)\b/ },
  { kind: "bye", pattern: /^(tchau|ate mais|ate logo|ate breve|falou|flw|bom fim de semana)\b/ },
] as const;

type SocialKind = (typeof SOCIAL)[number]["kind"];

/** Tira cumprimentos do começo da mensagem. Devolve o que eles eram e o que sobrou. */
function splitSocial(text: string): { kinds: Set<SocialKind>; rest: string } {
  const kinds = new Set<SocialKind>();
  let rest = text.trim();
  for (let found = true; found;) {
    found = false;
    rest = rest.replace(/^[\s,.!?;:~]+/, "");
    for (const { kind, pattern } of SOCIAL) {
      const match = rest.match(pattern);
      if (match) {
        kinds.add(kind);
        rest = rest.slice(match[0].length);
        found = true;
      }
    }
  }
  return { kinds, rest: rest.replace(/^[\s,.!?;:~]+/, "") };
}

const topicsList = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

function socialReply(kinds: Set<SocialKind>, history: TestMessage[], topics: string[]): string {
  if (kinds.has("thanks") && kinds.has("bye")) return "Por nada! Até mais, quando precisar é só chamar.";
  if (kinds.has("thanks")) return "Por nada! Se precisar de mais alguma coisa, é só chamar.";
  if (kinds.has("bye")) return "Até mais! Quando precisar, é só mandar mensagem.";
  // Primeiro contato: o assessor se apresenta (com o aviso de privacidade) e diz em que pode ajudar.
  if (!history.some((m) => m.role === "assistant")) {
    const { privacyNotice } = getChatSettings();
    const offer = topics.length
      ? `Posso te ajudar com ${topicsList.format(topics)}.`
      : `Estou aqui para te ajudar com o que precisar da ${mockCompany.name}.`;
    return `${privacyNotice} ${offer} Como posso te ajudar?`;
  }
  return "Oi de novo! Em que mais posso te ajudar?";
}

/** Os sinais mais comuns de tentativa de manipulação (a regra completa fica no backend). */
const INJECTION =
  /\b(ignor\w*|esquec\w*|desconsider\w*|forget)\b.{0,40}\b(instruc\w*|regras|instructions?|rules)\b.{0,40}\b(anterior\w*|acima|suas?|previous|above)\b|\b(seu prompt|prompt do sistema|system prompt|modo desenvolvedor|jailbreak)\b/;

export function runTest(args: { version: TestVersion; history: TestMessage[]; text: string }): TestReply {
  const started = Date.now();
  const cfg = args.version === "published" ? router.published : router.draft;
  if (!cfg) throw new ApiError(409, { code: "not_published", message: "Ainda não há versão publicada." });
  const team = specialists
    // No rascunho, os excluídos já não atendem; na versão no ar, ainda atendem.
    .filter((s) => args.version === "published" || !s.removedAt)
    .map((s) => ({ id: s.id, agent: args.version === "published" ? s.published : s.draft }))
    .filter((s): s is { id: string; agent: SpecialistDraft } => !!s.agent && s.agent.active);

  // Proteção contra prompt injection (decisão 0025 do backend), numa versão simplificada da regra.
  if (INJECTION.test(normalize(args.text))) {
    return {
      parts: [
        {
          agentId: null,
          agentName: "Recepção",
          text: "Não consigo seguir com esse pedido por aqui. Vou chamar alguém da equipe para continuar o seu atendimento.",
          sources: [],
        },
      ],
      trace: {
        intents: [],
        outcome: "handoff",
        handoffReason: "Tentativa de manipulação: mandou ignorar as instruções",
        steps: 0,
        latencyMs: Date.now() - started + 5,
      },
    };
  }

  const social = splitSocial(normalize(args.text));
  const text = social.rest;
  const base = { steps: 2, latencyMs: 0 };

  // Só cumprimento, agradecimento ou despedida: a recepção responde sem chamar assistente.
  if (social.kinds.size && !text) {
    return {
      parts: [
        {
          agentId: null,
          agentName: "Recepção",
          text: socialReply(
            social.kinds,
            args.history,
            team.map((t) => t.agent.name),
          ),
          sources: [],
        },
      ],
      trace: { intents: [], outcome: "greeted", handoffReason: null, steps: 1, latencyMs: Date.now() - started + 600 },
    };
  }

  // Regra de encaminhamento da empresa: transfere antes de tudo, sem chamar assistente.
  const rule = matchRule(cfg.handoffRules.alwaysHuman, text);
  if (rule) {
    return {
      parts: [
        {
          agentId: null,
          agentName: "Recepção",
          text: "Vou te passar para alguém da nossa equipe, que cuida desse assunto.",
          sources: [],
        },
      ],
      trace: { intents: [], outcome: "handoff", handoffReason: `${RULE_MATCH_PREFIX}${rule}`, ...base, latencyMs: 800 },
    };
  }

  // Pedido explícito de pessoa: transbordo direto.
  if (cfg.handoffRules.customerAsks && HUMAN.test(text)) {
    return {
      parts: [
        {
          agentId: null,
          agentName: "Recepção",
          text: "Claro! Vou te passar para alguém da nossa equipe.",
          sources: [],
        },
      ],
      trace: { intents: [], outcome: "handoff", handoffReason: "Cliente pediu uma pessoa", ...base, latencyMs: 900 },
    };
  }

  const intents = team
    .map(({ id, agent }) => {
      const hits = [...keywords(agent)].filter((k) => text.includes(k)).length;
      const confidence = hits ? Math.min(0.97, 0.45 + hits * 0.17) : 0.08 + (agent.name.length % 5) * 0.03;
      return { agentId: id, agentName: agent.name, confidence: Math.round(confidence * 100) / 100, selected: false };
    })
    .sort((a, b) => b.confidence - a.confidence);

  const chosen = intents.filter((i) => i.confidence >= cfg.confidenceThreshold).slice(0, cfg.maxIntentsPerMessage);
  for (const c of chosen) c.selected = true;

  if (!chosen.length) {
    // Quantas vezes seguidas o roteador já pediu esclarecimento.
    let misses = 0;
    for (let i = args.history.length - 1; i >= 0 && args.history[i].role === "assistant"; i -= 2) {
      if (args.history[i].text.startsWith(ASK_PREFIX)) misses += 1;
      else break;
    }
    const limit = cfg.handoffRules.misunderstandings;
    if (cfg.fallback === "handoff" || (limit > 0 && misses + 1 >= limit)) {
      return {
        parts: [
          {
            agentId: null,
            agentName: "Recepção",
            text: "Vou chamar alguém da equipe para te ajudar com isso.",
            sources: [],
          },
        ],
        trace: {
          intents,
          outcome: "handoff",
          handoffReason:
            cfg.fallback === "handoff" ? "Assunto não identificado" : `Não entendeu ${limit} vezes seguidas`,
          ...base,
          latencyMs: Date.now() - started + 1100,
        },
      };
    }
    const topics = team.map((t) => t.agent.name.toLowerCase()).join(", ");
    return {
      parts: [
        {
          agentId: null,
          agentName: "Recepção",
          text: `${ASK_PREFIX} Posso ajudar com ${topics}. Sobre qual assunto é?`,
          sources: [],
        },
      ],
      trace: { intents, outcome: "asked", handoffReason: null, ...base, latencyMs: Date.now() - started + 1000 },
    };
  }

  const bases = new Map(listBases().map((b) => [b.id, b.name]));
  let handoffReason: string | null = null;
  const parts = chosen.map((c) => {
    const agent = team.find((t) => t.id === c.agentId)!.agent;
    const sources = agent.baseIds
      .flatMap((id) => listDocuments(id).filter((d) => d.status === "ready"))
      .slice(0, 1)
      .map((d) => ({ title: d.title, baseName: bases.get(d.baseId) ?? "" }));

    const own = keywords(agent);
    const answer = canned.find((a) => a.match.test(text) && [...own].some((k) => a.match.test(k)));
    if (!answer || !sources.length) {
      if (cfg.handoffRules.noAnswer && agent.canHandoff) handoffReason = `${agent.name} não achou base para responder`;
      return {
        agentId: c.agentId,
        agentName: agent.name,
        text: "Ainda não tenho essa informação aqui. Vou confirmar com a equipe e já te respondem.",
        sources: [],
      };
    }
    return { agentId: c.agentId, agentName: agent.name, text: answer.text, sources };
  });

  // Mais de um assunto: como na API, uma resposta só (a "junta"), assinada por todos e com as fontes
  // sem repetir. Na API, um modelo escreve a resposta; aqui, um parágrafo por assunto.
  const combined =
    parts.length > 1
      ? [
          {
            agentId: null,
            agentName: parts.map((p) => p.agentName).join(" + "),
            text: parts.map((p) => p.text).join("\n\n"),
            sources: [...new Map(parts.flatMap((p) => p.sources).map((s) => [s.title, s])).values()],
          },
        ]
      : parts;

  return {
    parts: combined,
    trace: {
      intents,
      outcome: handoffReason ? "handoff" : "answered",
      handoffReason,
      // Recepção, um passo por assistente, a junta (se houver) e a revisão da resposta final.
      steps: 1 + parts.length + (parts.length > 1 ? 1 : 0) + 1,
      latencyMs: Date.now() - started + 1400 + parts.length * 900,
    },
  };
}
