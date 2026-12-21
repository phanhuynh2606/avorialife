import { useState } from "react";
import { Button } from "./ui";

export function CodeDetails({
  code,
  title = "Mã gốc",
}: {
  code: string;
  title?: string;
}) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Đã sao chép");
    } catch {
      setMessage("Hãy chọn mã để sao chép thủ công.");
    }
  }
  return (
    <details
      className="text-xs font-normal text-muted-foreground"
      onClick={(event) => event.stopPropagation()}
      onToggle={() => setMessage("")}
    >
      <summary className="cursor-pointer">{title}</summary>
      <code className="select-all break-all whitespace-normal">{code}</code>
      <Button type="button" variant="ghost" size="sm" onClick={copy}>
        Sao chép
      </Button>
      <span role="status">{message}</span>
    </details>
  );
}
