import { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function WhatsAppIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="currentColor"
    >
      <path
        fillRule="evenodd"
        d="M12 1a11 11 0 1 1-5.36 20.61L1 23l1.5-5.45A11 11 0 0 1 12 1Zm0 2a9 9 0 0 0-7.39 14.14l-.8 3.08 3.15-.79A9 9 0 1 0 12 3Z"
      />
      <path d="M7.3 6.9c.45-.45 1.65-.52 1.9.1l1.06 2.47c.27.66-.47 1.25-.92 1.83a8.2 8.2 0 0 0 3.88 3.43c.48-.5 1.09-1.66 1.7-1.4l2.56 1.2c.67.32.26 1.76-.18 2.24-1.42 1.5-3.56.98-5.48-.02-2.63-1.37-5.55-4.43-5.7-6.95-.08-1.15.42-2.17 1.18-2.9Z" />
    </svg>
  );
}

function phoneNumber(value: string) {
  const digits = value
    .trim()
    .replace(/[\s().-]/g, "")
    .replace(/^\+/, "");
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : "";
}

export function WhatsAppShare({
  userId,
  text,
  justSent,
  close,
}: {
  userId: number;
  text: string;
  justSent: boolean;
  close: () => void;
}) {
  const key = `chatask.whatsapp.lastNumber.${userId}`;
  const [last, setLast] = useState(() => {
    try {
      return phoneNumber(localStorage.getItem(key) ?? "");
    } catch {
      return "";
    }
  });
  const [phone, setPhone] = useState("");
  const [remember, setRemember] = useState(false);
  const number = phoneNumber(phone);
  const link = (recipient = "") =>
    "https://wa.me/" + recipient + "?text=" + encodeURIComponent(text);
  function storeNumber(value: string) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      setLast(value);
    } catch {
      toast.error("Não foi possível atualizar o atalho neste navegador.");
    }
  }
  function destination(label: string, recipient = "", save = false) {
    return (
      <Button
        asChild
        className="h-auto w-full min-w-0 whitespace-normal break-words bg-[#107747] py-3 text-white hover:bg-[#095f37]"
      >
        <a
          href={link(recipient)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            if (save) storeNumber(recipient);
            close();
          }}
        >
          <WhatsAppIcon />
          {label}
        </a>
      </Button>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] grid-cols-1 overflow-y-auto sm:max-w-md"
        onOpenAutoFocus={e => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Compartilhar pelo WhatsApp</DialogTitle>
          <DialogDescription>
            {justSent && "Mensagem enviada no ChaTask. "}Escolha o destino e
            confirme o envio no WhatsApp.
          </DialogDescription>
        </DialogHeader>
        <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-100 p-3 text-sm">
          {text}
        </p>
        {last && (
          <div>
            <p className="mb-1 text-xs text-slate-600">Último número salvo</p>
            <div className="grid grid-cols-[minmax(0,1fr)_20px] items-center gap-3">
              {destination("+" + last, last)}
              <button
                type="button"
                aria-label="Remover número salvo"
                className="icon-action text-slate-500"
                onClick={() => storeNumber("")}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        )}
        {destination("Escolher contato ou grupo")}
        <details>
          <summary className="cursor-pointer text-sm font-medium text-teal-700">
            Usar um número de telefone
          </summary>
          <div className="mt-3 space-y-3">
            <label className="block text-sm">
              Número com código do país e DDD
              <Input
                type="tel"
                autoComplete="off"
                placeholder="+55 11 99999-9999"
                value={phone}
                onChange={e => setPhone(e.target.value)}
              />
            </label>
            {phone && !number && (
              <p role="alert" className="text-sm text-red-600">
                Confira o número com o código do país.
              </p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={remember}
                onChange={e => setRemember(e.target.checked)}
              />
              Salvar como atalho neste navegador
            </label>
            {number &&
              destination("Abrir conversa com +" + number, number, remember)}
          </div>
        </details>
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              toast.success("Mensagem copiada");
            } catch {
              toast.error("Selecione o texto acima e copie manualmente.");
            }
          }}
        >
          <Copy /> Copiar mensagem
        </Button>
      </DialogContent>
    </Dialog>
  );
}
