import { useEffect } from "react";
import { useCompactHud } from "../../hooks/use-compact-hud";
import { StatusIcon } from "../icons";

interface PlayToastProps {
  message: string | null;
  onDismiss: (message: null) => void;
}

export function PlayToast({ message, onDismiss }: PlayToastProps) {
  const compact = useCompactHud();
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => onDismiss(null), compact ? 3000 : 3500);
    return () => clearTimeout(timer);
  }, [compact, message, onDismiss]);
  if (!message) return null;

  return (
    <div key={message} className="gt play-toast" role="alert">
      <span className="gt-ic">
        {message.startsWith("✓") ? (
          <StatusIcon.success />
        ) : (
          <StatusIcon.warning />
        )}
      </span>
      {message.replace(/^✓ /, "")}
    </div>
  );
}
