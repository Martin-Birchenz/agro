import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

/** Aviso mientras el servidor tarda en responder (suele ser que se está despertando). */
export default function ServerWakeBanner() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const onSlow = (e) => setSlow(Boolean(e.detail));
    window.addEventListener("agro:slow", onSlow);
    return () => window.removeEventListener("agro:slow", onSlow);
  }, []);
  if (!slow) return null;
  return (
    <div className="server-wake" role="status" aria-live="polite">
      <Loader2 size={15} className="spin" aria-hidden="true" />
      Conectando con el servidor… si estuvo un rato sin uso puede tardar hasta un minuto.
    </div>
  );
}
