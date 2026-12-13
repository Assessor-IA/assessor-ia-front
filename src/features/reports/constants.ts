/** Por que um atendimento passou para a equipe (códigos do backend, `HandoffKind`). */
export const handoffKindLabels: Record<string, string> = {
  customer_asked: "o cliente pediu uma pessoa",
  unclear: "não entendeu o assunto",
  misunderstood: "não entendeu várias vezes seguidas",
  no_answer: "não achou a resposta nas bases",
  specialist_asked: "as instruções do assistente mandam passar",
  tool_failure: "uma ferramenta ou o modelo falhou",
  rules: "a revisão barrou a resposta",
  rule_match: "uma regra de encaminhamento bateu",
  injection: "a mensagem tentou manipular o bot",
  leak: "a resposta repetia as instruções internas",
};

export const handoffKindLabel = (code: string) => handoffKindLabels[code] ?? code;
