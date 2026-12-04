import { useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/text";

/** A Roblox error code typed or pasted, explained. */
export function ErrorLookup() {
  const t = useT();
  const [code, setCode] = useState("");
  const n = Number(code.replace(/\D/g, ""));
  return (
    <div className="kit-card error-lookup">
      <label htmlFor="error-code">{t.errorLookup}</label>
      <input id="error-code" value={code} inputMode="numeric" placeholder={t.errorPlaceholder} onChange={(e) => setCode(e.target.value)} />
      {n > 0 && <span className="small error-answer">{errorText(n, t)}</span>}
    </div>
  );
}
