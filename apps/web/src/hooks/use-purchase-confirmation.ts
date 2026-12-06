import { useState } from "react";
import { shouldConfirmBigSpend, useSetting } from "../lib/settings";

export function usePurchaseConfirmation() {
  const enabled = useSetting("confirmBigSpend");
  const [pending, setPending] = useState<{
    message: string;
    buy: () => void;
  }>();
  const request = (
    item: string,
    total: number,
    gems: boolean,
    buy: () => void,
  ) => {
    if (enabled && shouldConfirmBigSpend(total, gems)) {
      setPending({
        message: `Mua ${item} với tổng giá ${total.toLocaleString("vi-VN")} ${gems ? "Ngọc" : "Xu"}?`,
        buy,
      });
    } else {
      buy();
    }
  };
  return {
    request,
    dialog: pending && {
      title: "Xác nhận mua hàng",
      message: pending.message,
      cancel: "Hủy",
      action: "Xác nhận mua",
      onCancel: () => setPending(undefined),
      onAction: () => {
        setPending(undefined);
        pending.buy();
      },
    },
  };
}
