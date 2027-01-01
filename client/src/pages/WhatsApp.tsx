import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { ArrowLeft, MessageCircle, RefreshCw } from "lucide-react";
type Data = inferRouterOutputs<AppRouter>["wa"]["state"];
type Report = Data["reports"][number];
const stages = {
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  blocked: "Com pendência",
  completed: "Concluída",
};
const primary =
  "rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40";
const secondary =
  "rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700";
const field =
  "w-full rounded-xl border border-slate-300 p-3 bg-white text-base";
const box =
  "space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm";
function Suggestion({
  data,
  report,
  index,
  reload,
}: {
  data: Data;
  report: Report;
  index: number;
  reload: () => void;
}) {
  const item = report.items[index];
  const [person, setPerson] = useState(item.person);
  const [stage, setStage] = useState(item.stage);
  const [description, setText] = useState(item.description);
  const mutation = trpc.wa.decide.useMutation({ onSuccess: reload });
  const decide = (approve: boolean) =>
    mutation.mutate({
      approve,
      index,
      description,
      person,
      stage,
      end: report.end,
      token: data.link!.token,
    });
  return (
    <article className={box + " break-words"}>
      <h3 className="font-semibold">
        {item.title || "Criar tarefa"} {item.decision && " · " + item.decision}
      </h3>
      <fieldset
        disabled={!!item.decision || mutation.isPending}
        className="min-w-0 space-y-3"
      >
        {item.task ? (
          <label className="block">
            De {stages[item.before as keyof typeof stages]} para
            <select
              className={field}
              value={stage || ""}
              onChange={e => setStage(e.target.value as typeof stage)}
            >
              {Object.entries(stages).map(([k, n]) => (
                <option key={k} value={k} disabled={k === item.before}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block">
            Responsável na sala
            <select
              className={field}
              value={person || ""}
              onChange={e => setPerson(Number(e.target.value) || null)}
            >
              <option value="">Selecione o responsável</option>
              {data.people.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} · #{p.id}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          {item.task ? "Motivo para o histórico" : "Descrição e contexto"}
          <textarea
            className={field}
            rows={5}
            maxLength={1900}
            value={description}
            onChange={e => setText(e.target.value)}
          />
        </label>
      </fieldset>
      <details>
        <summary className="cursor-pointer font-medium text-teal-800">
          Conferir trechos do grupo
        </summary>
        {item.quotes.map((q, i) => (
          <p className="mt-2 rounded-lg bg-slate-50 p-3" key={i}>
            {q}
          </p>
        ))}
      </details>
      {mutation.error && <p role="alert">{mutation.error.message}</p>}
      {!item.decision && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            className={secondary}
            disabled={mutation.isPending}
            onClick={() => decide(false)}
          >
            Recusar
          </button>
          <button
            className={primary}
            disabled={
              mutation.isPending ||
              !description.trim() ||
              (!item.task && !person)
            }
            onClick={() => decide(true)}
          >
            {item.task ? "Aprovar alteração" : "Aprovar criação"}
          </button>
        </div>
      )}
    </article>
  );
}
function Review({ data, reload }: { data: Data; reload: () => void }) {
  const [day, date] = useState(0),
    [tab, select] = useState(0);
  const report = data.reports.find(r => r.end === day) || data.reports[0];
  if (!report)
    return (
      <p className={box}>
        A primeira análise aparecerá aqui após as 19h05 de Brasília. Só entram
        textos disponíveis a partir do vínculo.
      </p>
    );
  const buckets = [0, 1, 2].map(k =>
    report.items
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => (x.decision ? 2 : x.task ? 1 : 0) === k)
  );
  return (
    <>
      <select
        aria-label="Dia do resumo"
        className={field}
        value={report.end}
        onChange={e => date(+e.target.value)}
      >
        {data.reports.map(r => (
          <option key={r.end} value={r.end}>
            {new Date(r.end * 1000).toLocaleDateString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}{" "}
            · {r.count} mensagens · {r.items.filter(x => !x.decision).length}{" "}
            pendentes
          </option>
        ))}
      </select>
      <section className="rounded-2xl bg-teal-50 p-5 text-teal-950 break-words">
        <h2 className="font-bold mb-2">Resumo diário</h2>
        {report.summary}
      </section>
      <nav className="flex flex-wrap gap-2">
        {["Novas tarefas", "Kanban", "Decisões"].map((v, i) => (
          <button
            key={i}
            className={tab === i ? primary : secondary}
            onClick={() => select(i)}
          >
            {v} · {buckets[i].length}
          </button>
        ))}
      </nav>
      {buckets[tab].map(({ x, i }) => (
        <Suggestion
          key={report.end + "-" + i + "-" + x.decision}
          data={data}
          report={report}
          index={i}
          reload={reload}
        />
      ))}
      {!buckets[tab].length && <p>Nenhum item nesta aba.</p>}
    </>
  );
}
export default function WhatsApp() {
  const { user, loading } = useAuth();
  const [room, choose] = useState(0),
    [group, pick] = useState(""),
    [accepted, accept] = useState(false),
    [qr, image] = useState(""),
    [pairing, start] = useState(false);
  const web = !Capacitor.isNativePlatform();
  const [code, setCode] = useState("");
  const access = trpc.wa.available.useQuery(undefined, {
    enabled: !!user && web,
    retry: false,
    gcTime: 0,
  });
  const activate = trpc.wa.activate.useMutation({
    onSuccess: () => {
      setCode("");
      void access.refetch();
    },
  });
  const q = trpc.wa.state.useQuery(undefined, {
    enabled: !!user && web && !!access.data,
    retry: false,
    gcTime: 0,
    refetchInterval: pairing ? 3500 : 60000,
  });
  const d = q.data,
    connected = d?.status === "WORKING";
  const reload = () => {
    void q.refetch();
  };
  const connect = trpc.wa.connect.useMutation({
    onSuccess: r => {
      image(r || "");
      start(true);
      reload();
    },
  });
  const disconnect = trpc.wa.disconnect.useMutation({
    onSuccess: () => {
      image("");
      start(false);
      choose(0);
      pick("");
      accept(false);
      reload();
    },
  });
  const bind = trpc.wa.bind.useMutation({
    onSuccess: () => {
      accept(false);
      reload();
    },
  });
  useEffect(() => {
    if (connected) {
      image("");
      start(false);
    }
  }, [connected]);
  useEffect(() => {
    if (
      !pairing ||
      d?.status !== "SCAN_QR_CODE" ||
      connect.isPending ||
      connect.error
    )
      return;
    const timer = setTimeout(() => connect.mutate(), qr ? 16000 : 100);
    return () => clearTimeout(timer);
  }, [pairing, d?.status, qr, connect.isPending, connect.error]);
  const error =
    activate.error ||
    access.error ||
    disconnect.error ||
    connect.error ||
    bind.error ||
    q.error;
  return (
    <div className="h-[100dvh] overflow-y-auto bg-slate-50 text-slate-900 text-sm">
      <header className="bg-teal-950 text-white">
        <div className="mx-auto max-w-3xl flex items-center justify-between p-4">
          <a href="/" className="flex gap-2 items-center">
            <ArrowLeft size={18} />
            Chatask
          </a>
          <span>Administrador · Piloto Web</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-6 pb-24">
        <div className="flex justify-between items-center">
          <h1 className="text-2xl font-bold tracking-tight flex gap-2 items-center">
            <MessageCircle className="text-teal-700" /> WhatsApp IA
          </h1>
          <button aria-label="Atualizar" onClick={reload} className={secondary}>
            <RefreshCw size={16} />
          </button>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">
            {error.message}
          </p>
        )}
        {!web ? (
          "Disponível na versão Web."
        ) : loading || access.isLoading || q.isLoading ? (
          "Carregando…"
        ) : !user ? (
          <a href="/login">Entrar no Chatask</a>
        ) : !access.data ? (
          <section className={box}>
            <h2 className="text-lg font-semibold">
              Ativar o piloto nesta conta
            </h2>
            <p>
              Você está conectado como <b>{user.email || user.name}</b>. Somente
              esta conta terá acesso à conexão. Confira o cadastro antes de
              ativar.
            </p>
            <label className="block">
              Código de ativação do Mac
              <input
                type="password"
                autoComplete="off"
                className={field}
                value={code}
                onChange={e => setCode(e.target.value.trim())}
              />
            </label>
            <button
              className={primary}
              disabled={activate.isPending || code.length !== 48}
              onClick={() => activate.mutate({ code })}
            >
              Ativar piloto
            </button>
          </section>
        ) : (
          d && (
            <>
              {d.error && (
                <p className="bg-amber-100 p-3 rounded-xl">{d.error}</p>
              )}
              {!connected && (
                <section className={box}>
                  <h2 className="text-lg font-semibold">
                    Conectar sua conta pessoal
                  </h2>
                  <p>
                    O WAHA é um dispositivo vinculado não oficial. Ele pode ter
                    acesso a outras conversas, e há risco de bloqueio da conta.
                    O Chatask solicita mensagens somente do grupo confirmado.
                  </p>
                  {pairing && d.status === "STARTING" && (
                    <p role="status">
                      Preparando QR Code… Aguarde alguns segundos.
                    </p>
                  )}
                  {qr && pairing && d.status === "SCAN_QR_CODE" ? (
                    <>
                      <img
                        className="mx-auto max-w-full"
                        width={280}
                        src={qr}
                        alt="QR de conexão do WhatsApp"
                      />
                      <p>
                        No WhatsApp, abra Aparelhos conectados → Conectar um
                        aparelho. Leia este código em outra tela. Não
                        compartilhe o QR.
                      </p>
                    </>
                  ) : null}
                  <button
                    className={primary}
                    disabled={connect.isPending}
                    onClick={() => connect.mutate()}
                  >
                    {pairing ? "Atualizar QR Code" : "Gerar QR Code"}
                  </button>
                  {d.status === "OFFLINE" && (
                    <p>Conector indisponível. Abra o piloto no Mac.</p>
                  )}
                </section>
              )}
              {connected && !d.linked && (
                <section className={box}>
                  <p className="text-teal-800 font-semibold">
                    ● WhatsApp conectado
                  </p>
                  <h2 className="text-lg font-semibold">
                    Vincular uma sala e um grupo
                  </h2>
                  <label className="block">
                    Sala do Chatask
                    <select
                      className={field}
                      value={room}
                      onChange={e => {
                        choose(+e.target.value);
                        accept(false);
                      }}
                    >
                      <option value={0}>Escolha sua sala</option>
                      {d.rooms.map(r => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    Grupo do WhatsApp
                    <select
                      className={field}
                      value={group}
                      onChange={e => {
                        pick(e.target.value);
                        accept(false);
                      }}
                    >
                      <option value="">Escolha seu grupo</option>
                      {d.groups.map(g => (
                        <option key={g.id} value={g.id}>
                          {g.name} · {g.id.split("@")[0].slice(-6)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Às 19h05, o Chatask analisa os textos disponíveis até as
                    19h, no horário de Brasília. Os trechos, os nomes dos
                    participantes e as tarefas abertas serão processados pela IA
                    via OpenRouter. Relatórios ficam por até 14 dias de
                    análises. Nada é enviado ao grupo.
                  </p>
                  <label className="flex gap-3">
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={e => accept(e.target.checked)}
                    />
                    Informei os participantes e tenho autorização para analisar
                    este grupo com IA.
                  </label>
                  <button
                    className={primary}
                    disabled={!room || !group || !accepted || bind.isPending}
                    onClick={() => bind.mutate({ room, group, consent: true })}
                  >
                    Confirmar vínculo
                  </button>
                </section>
              )}
              {d.link && (
                <>
                  <div className={box}>
                    <p className="text-teal-800 font-semibold">
                      {connected ? "Conectado" : "Desconectado"} · Análise às
                      19h05
                    </p>
                    <p className="break-words">
                      {d.link.name} →{" "}
                      {d.rooms.find(r => r.id === d.link?.room)?.name}
                    </p>
                  </div>
                  <Review data={d} reload={reload} />
                </>
              )}
              {d.linked && !d.link && (
                <p>Você não administra mais a sala vinculada.</p>
              )}
              {(d.linked || pairing || d.status !== "STOPPED") && (
                <button
                  className={secondary}
                  disabled={disconnect.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        "Desconectar e apagar os relatórios e sugestões deste vínculo? Tarefas já aprovadas serão preservadas."
                      )
                    )
                      disconnect.mutate();
                  }}
                >
                  Desconectar e remover vínculo
                </button>
              )}
            </>
          )
        )}
      </main>
    </div>
  );
}
