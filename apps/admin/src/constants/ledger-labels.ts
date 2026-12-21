import { LEDGER_LABELS } from "@avoria/contracts";

export { LEDGER_LABELS };

export function ledgerLabel(code: string) {
  return Object.hasOwn(LEDGER_LABELS, code)
    ? LEDGER_LABELS[code as keyof typeof LEDGER_LABELS]
    : "Giao dịch khác";
}

export function currencyLabel(code: string) {
  switch (code.toUpperCase()) {
    case "GOLD":
    case "XU":
      return "Xu";
    case "GEMS":
    case "RUBY":
    case "LƯỢNG":
      return "Lượng";
    case "TICKET":
    case "PHIẾU":
      return "Phiếu";
    default:
      return "Chưa xác định";
  }
}
