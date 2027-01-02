import { Capacitor } from "@capacitor/core";
import { trpc } from "@/lib/trpc";
import { MessageCircle } from "lucide-react";
export function WaLink() {
  const supported = ["web", "ios"].includes(Capacitor.getPlatform());
  const pilot = trpc.wa.available.useQuery(undefined, {
    enabled: supported,
    gcTime: 0,
    retry: false,
  });
  return supported && pilot.data ? (
    <a
      className="my-2 flex items-center gap-2 w-full rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900"
      href="/whatsapp"
    >
      <MessageCircle size={17} />
      WhatsApp IA
    </a>
  ) : null;
}
