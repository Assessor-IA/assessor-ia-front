"use client";

import { CircleAlert, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { routes } from "@/config/routes";
import { formatBRL } from "@/features/ai/format";
import { usePermission } from "@/features/auth/hooks";
import { cn } from "@/lib/utils";

import { formatInt, formatMs } from "../format";
import { useAlerts } from "../hooks";
import type { Alert } from "../types";

const DISMISSED_KEY = "assessoria.alertas-dispensados";

type Copy = { title: string; detail: string; action?: { label: string; href: string; permission: "ai" | "agents" } };

/** O texto de cada aviso. O backend manda só o código e os números. */
export function alertCopy(a: Alert): Copy {
  const n = (v: number | null) => formatInt(v ?? 0);
  switch (a.code) {
    case "injection":
      return {
        title: a.count === 1 ? "Tentativa de manipulação bloqueada" : "Tentativas de manipulação bloqueadas",
        detail: `${n(a.count)} ${a.count === 1 ? "tentativa" : "tentativas"} nas últimas 24 h. Nenhuma resposta indevida chegou ao cliente, e as conversas foram para a fila com o motivo "Tentativa de manipulação".`,
        action: { label: "Ver a fila", href: routes.conversations, permission: "agents" },
      };
    case "suspicious_documents":
      return {
        title:
          a.count === 1
            ? "Documento com instrução escondida para o assistente"
            : "Documentos com instrução escondida para o assistente",
        detail: `${n(a.count)} ${a.count === 1 ? "documento tem" : "documentos têm"} ${n(a.total)} ${
          a.total === 1 ? "trecho" : "trechos"
        } que parecem falar com a IA. Eles ficaram fora das respostas; revise o conteúdo na base.`,
        action: { label: "Ver documentos", href: routes.knowledge, permission: "agents" },
      };
    case "failures":
      return {
        title: "O modelo está falhando",
        detail: `${n(a.count)} de ${n(a.total)} atendimentos da última hora deram erro. Clientes podem estar ficando sem resposta.`,
        action: { label: "Ver chaves e modelos", href: routes.ai, permission: "ai" },
      };
    case "fallback":
      return {
        title: "O modelo reserva está segurando o atendimento",
        detail: `${n(a.count)} de ${n(a.total)} chamadas da última hora usaram o modelo reserva. Confira a chave e a situação do provedor principal.`,
        action: { label: "Ver chaves e modelos", href: routes.ai, permission: "ai" },
      };
    case "slow":
      return {
        title: "Respostas lentas",
        detail: `Na última hora, os atendimentos mais lentos levaram ${formatMs(a.p95LatencyMs ?? 0)} ou mais.`,
      };
    case "handoffs_up":
      return {
        title: `Mais encaminhamentos depois da versão ${a.version}`,
        detail: `A versão ${a.version} resolve sem a equipe ${n(Math.abs(Math.round(a.changePts ?? 0)))} pontos a menos que a versão ${a.previousVersion}.`,
        action: { label: "Ver histórico de versões", href: routes.agentVersions, permission: "agents" },
      };
    case "budget_near":
      return {
        title: "Orçamento de IA perto do limite",
        detail: `Gasto no mês: ${formatBRL(a.spentBrl ?? 0)} de ${formatBRL(a.limitBrl ?? 0)}. No ritmo atual, o mês fecha em ${formatBRL(a.projectedBrl ?? 0)}.`,
        action: { label: "Ver uso de IA", href: routes.ai, permission: "ai" },
      };
    case "budget_reached":
      return {
        title: "Limite do orçamento de IA atingido",
        detail: `Gasto no mês: ${formatBRL(a.spentBrl ?? 0)} de ${formatBRL(a.limitBrl ?? 0)}. ${
          a.onLimit === "downgrade"
            ? "Os agentes passaram para o modelo mais barato de cada etapa até o mês virar."
            : "Os agentes continuam funcionando normalmente; o limite só avisa."
        }`,
        action: { label: "Ver uso de IA", href: routes.ai, permission: "ai" },
      };
    default:
      return { title: "Algo fora do normal", detail: "Confira o Painel e a tela de Agentes." };
  }
}

function readDismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISSED_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/**
 * Avisos do momento, no topo do Painel e da tela de Agentes. Dispensar esconde o aviso nesta sessão
 * do navegador; um problema novo (outro `id`) aparece de novo.
 */
export function AlertsBar() {
  const agents = usePermission("agents:manage");
  const ai = usePermission("usage:view");
  const { data } = useAlerts(agents || ai);
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);

  const visible = (data ?? []).filter((a) => !dismissed.includes(a.id));
  if (!visible.length) return null;

  function dismiss(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // Sem armazenamento: o aviso some só até recarregar.
    }
  }

  return (
    <section aria-label="Avisos" className="flex flex-col gap-2">
      {visible.map((a) => {
        const copy = alertCopy(a);
        const critical = a.severity === "critical";
        const Icon = critical ? CircleAlert : TriangleAlert;
        const action = copy.action && (copy.action.permission === "ai" ? ai : agents) ? copy.action : null;
        return (
          <div
            key={a.id}
            role={critical ? "alert" : "status"}
            className={cn(
              "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
              critical ? "border-danger/30 bg-danger-soft" : "border-warning/30 bg-warning-soft",
            )}
          >
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", critical ? "text-danger" : "text-warning")} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <strong className="font-semibold">{copy.title}</strong>
              <span className="text-muted-foreground">{copy.detail}</span>
              {action && (
                <Link href={action.href} className="w-fit font-medium text-primary underline-offset-2 hover:underline">
                  {action.label}
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(a.id)}
              aria-label={`Dispensar o aviso "${copy.title}"`}
              className="-m-1 rounded-md p-1 text-muted-foreground hover:bg-black/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        );
      })}
    </section>
  );
}
