import { useState } from "react";
import { ArrowDown, Link2, ListTodo, MessageCirclePlus } from "lucide-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface WelcomeProps {
  createRoom: () => void;
  createTask: () => void;
}

export function Welcome({ createRoom, createTask }: WelcomeProps) {
  const [, navigate] = useLocation();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState(false);

  return (
    <section className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <h2 className="text-xl font-semibold tracking-tight text-slate-900">
        Boas-vindas ao ChaTask
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Converse com a equipe em uma sala ou organize suas tarefas pessoais em
        particular.
      </p>
      <div className="my-5 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide">
          Exemplo de conversa
        </p>
        <p>“Ana, pode revisar a proposta até sexta?”</p>
        <ArrowDown aria-hidden className="my-2 size-5 text-teal-700" />
        <p className="font-semibold">Tarefa que a IA pode identificar</p>
        <p>Revisar a proposta · Ana · sexta-feira</p>
      </div>
      <div className="grid gap-2">
        <Button
          className="h-auto whitespace-normal bg-teal-700 py-3 text-white hover:bg-teal-800"
          onClick={createRoom}
        >
          <MessageCirclePlus /> Criar minha primeira sala
        </Button>
        <Button
          variant="outline"
          className="h-auto whitespace-normal py-3"
          aria-expanded={joining}
          onClick={() => setJoining(!joining)}
        >
          <Link2 /> Entrar por convite
        </Button>
        {joining && (
          <form
            className="space-y-2 py-2"
            onSubmit={event => {
              event.preventDefault();
              const value = String(
                new FormData(event.currentTarget).get("invite")
              ).trim();
              // Only navigate to the local invite page, never to a pasted host.
              const match = value.match(
                /^(?:https?:\/\/[^/]+)?\/convite\/([\w-]{8,128})\/?(?:[?#].*)?$/
              );
              if (match) navigate("/convite/" + match[1]);
              else setError(true);
            }}
          >
            <label className="text-sm font-medium" htmlFor="invite">
              Cole o link enviado pela equipe
            </label>
            <Input
              id="invite"
              name="invite"
              autoFocus
              required
              onChange={() => setError(false)}
            />
            {error && (
              <p role="alert" className="text-sm text-red-600">
                Confira o link de convite e tente de novo.
              </p>
            )}
            <Button className="w-full bg-teal-700 text-white">
              Abrir convite
            </Button>
          </form>
        )}
        <Button
          variant="ghost"
          className="h-auto whitespace-normal py-3 text-teal-700"
          onClick={createTask}
        >
          <ListTodo /> Criar tarefa pessoal
        </Button>
      </div>
    </section>
  );
}
