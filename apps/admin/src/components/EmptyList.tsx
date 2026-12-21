import { Button } from "./ui";

export function EmptyList({
  filters,
  clear,
  loading,
  error,
  disabled,
  denied,
}: {
  filters?: string;
  clear?: () => void;
  loading?: boolean;
  error?: string;
  disabled?: boolean;
  denied?: boolean;
}) {
  return (
    <div className="grid justify-items-center gap-2 p-3 text-center text-sm text-muted-foreground">
      <span role={error ? "alert" : "status"}>
        {loading
          ? "Đang tải…"
          : denied
            ? "Bạn không có quyền xem danh sách này."
            : error
              ? "Lỗi tải dữ liệu. " + error
              : filters
                ? "Không khớp bộ lọc."
                : "Chưa có dữ liệu."}
      </span>
      {filters && <span className="break-all">Đang lọc theo {filters}</span>}
      {filters && clear && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={clear}
        >
          Bỏ lọc
        </Button>
      )}
    </div>
  );
}
