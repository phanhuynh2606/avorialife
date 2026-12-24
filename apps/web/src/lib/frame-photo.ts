export async function framePhoto(blob: Blob | null) {
  if (!blob) throw new Error("Không có ảnh");
  const badge = new Image();
  badge.src = "/brand/xomvuon-logo.webp";
  await badge.decode();
  const photo = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  const { width, height } = photo;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  try {
    if (!ctx) throw new Error("Không thể tạo khung ảnh");
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#14242b");
    bg.addColorStop(0.65, "#33515a");
    bg.addColorStop(0.66, "#684121");
    bg.addColorStop(1, "#311909");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(photo, 0, 0);
    const gap = Math.max(2, Math.round(Math.min(width, height) * 0.012));
    ctx.strokeStyle = "#f6cf84";
    ctx.lineWidth = Math.max(1, gap / 4);
    ctx.strokeRect(gap, gap, width - gap * 2, height - gap * 2);
    const w = Math.min(width * 0.18, height * 0.34),
      h = (w * badge.height) / badge.width;
    ctx.drawImage(badge, width - w - 2 * gap, height - h - 2 * gap, w, h);
  } finally {
    photo.close();
  }
  const result = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!result) throw new Error("Không thể lưu PNG");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(result);
  link.download = `XomVuon-${Date.now()}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
