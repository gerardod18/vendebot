import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Btn, Card, ErrorText, fmtTime, inputCls, useRun } from "../components/ui";
import { useOrg } from "../lib/org";

/** Keyed by workspace: the selected conversation never survives a workspace switch. */
export function Inbox() {
  const { org } = useOrg();
  return <InboxInner key={org.orgId} />;
}

function InboxInner() {
  const { org } = useOrg();
  const list = useQuery(api.inbox.listConversations, { orgId: org.orgId });
  const [sel, setSel] = useState<Id<"conversations"> | null>(null);
  return (
    <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
      <div className="space-y-1">
        {(list ?? []).map((c) => (
          <button key={c.conversationId} onClick={() => setSel(c.conversationId)}
            className={`w-full rounded-lg border p-2 text-left ${sel === c.conversationId ? "border-brand bg-surface" : "bg-surface/60"}`}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{c.contactName}</span>
              {c.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-xs text-on-brand">{c.unread}</span>}
            </div>
            <p className="truncate text-xs text-ink-soft">{c.mode === "human" ? "👤 " : "🤖 "}{c.preview}</p>
          </button>
        ))}
        {list?.length === 0 && <p className="text-sm text-ink-soft">Aún no hay conversaciones.</p>}
      </div>
      {sel ? <Thread key={sel} conversationId={sel} /> : <Card><p className="text-sm text-ink-soft">Elige una conversación.</p></Card>}
    </div>
  );
}

/** WhatsApp only allows replies for 24h; Instagram extends it to 7 days for people (HUMAN_AGENT). */
const closedHint = (channel: "instagram" | "whatsapp") =>
  channel === "whatsapp" ? "Pasaron más de 24 horas: en WhatsApp ya no puedes responder" : "Pasaron más de 7 días: ya no puedes responder";

function Thread({ conversationId }: { conversationId: Id<"conversations"> }) {
  const { org } = useOrg();
  const data = useQuery(api.inbox.getThread, { orgId: org.orgId, conversationId });
  const markRead = useMutation(api.inbox.markRead);
  const takeOver = useMutation(api.inbox.takeOver);
  const giveBack = useMutation(api.inbox.giveBack);
  const send = useMutation(api.inbox.sendHuman);
  const [text, setText] = useState("");
  const { run, runOk, busy, error } = useRun();
  const end = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;

  useEffect(() => { void markRead({ orgId: org.orgId, conversationId }).catch(() => {}); }, [count, conversationId, markRead, org.orgId]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count]);

  if (data === undefined) return <Card>Cargando…</Card>;
  if (data === null) return <Card><p className="text-sm text-ink-soft">Esta conversación ya no está disponible en este espacio de trabajo.</p></Card>;
  const human = data.conversation.mode === "human";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await runOk(() => send({ orgId: org.orgId, conversationId, text }))) setText("");
  }

  return (
    <Card className="flex h-[70vh] flex-col">
      <div className="mb-2 flex items-center gap-2 border-b pb-2">
        <div className="flex-1">
          <p className="font-medium">{data.contact?.name ?? data.contact?.username ?? "Contacto"}</p>
          <p className="text-xs text-ink-soft">{human ? "Atiende una persona" : "Atiende el bot"}{data.contact?.tags.length ? ` · ${data.contact.tags.join(", ")}` : ""}</p>
        </div>
        {human ? <Btn variant="ghost" onClick={() => run(() => giveBack({ orgId: org.orgId, conversationId }))}>Devolver al bot</Btn>
          : <Btn onClick={() => run(() => takeOver({ orgId: org.orgId, conversationId }))}>Tomar conversación</Btn>}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto">
        {data.messages.map((m) => (
          <div key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : ""}`}>
            <div className={`max-w-[75%] rounded-lg px-3 py-1.5 text-sm ${m.direction === "out" ? (m.status === "failed" ? "bg-danger-wash" : m.source === "ai" ? "bg-brand-wash" : "bg-ink text-ground") : "bg-ground"}`}>
              {m.text ?? `[${m.kind}]`}
              <div className="mt-0.5 text-[10px] opacity-60">{m.direction === "out" ? m.source : ""} {fmtTime(m.at)}{m.status === "failed" ? ` · falló: ${m.error ?? ""}` : ""}</div>
            </div>
          </div>
        ))}
        {data.notes.map((n) => <p key={n.id} className="text-center text-xs text-warn">📝 {n.text}</p>)}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="mt-2 flex gap-2">
        <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} disabled={!data.canReply}
          placeholder={data.canReply ? "Escribe una respuesta (el bot se pausa)" : closedHint(data.channel)} maxLength={1000} />
        <Btn disabled={busy || !data.canReply || !text.trim()}>Enviar</Btn>
      </form>
      <ErrorText error={error} />
    </Card>
  );
}
