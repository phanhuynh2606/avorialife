// Làm thêm ngoài phố (28.7, task 62): không tốn Thể lực, không XP, trần ca và Xu mỗi ngày cộng chung mọi việc.

export const JOB_CODES = ["cleanup", "paper"] as const;
export type JobCode = (typeof JOB_CODES)[number];

export const JOBS_CONFIG = {
  unlockLevel: 10,
  shiftsPerDay: 3,
  dailyXuCap: 240,
  /** Dọn rác: túi rác rải quanh tâm khu, đi ngang qua là nhặt. */
  cleanup: {
    name: "Dọn rác",
    bags: 15,
    xu: 40,
    timeLimitSec: 180,
    pickRadius: 1.6,
    // bán kính rải túi quanh tâm khu (m)
    spread: 22,
    // các khu dọn: tâm lấy theo POI ngoài phố
    areas: ["cong_vien", "quang_truong", "khu_cau_ca", "ben_tau"],
  },
  /** Phát báo: nhận ở Nhà Văn Hóa, giao lần lượt 8 điểm do server chọn; nhanh thì được nhiều Xu hơn. */
  paper: {
    name: "Phát báo",
    poi: "nha_van_hoa",
    stops: 8,
    // chọn ngẫu nhiên trong ngần này POI gần Nhà Văn Hóa nhất để tuyến không quá xa
    pool: 14,
    xuMin: 40,
    xuMax: 80,
    stopRadius: 4,
    // tốc độ chuẩn (m/s, xe đạp) để tính giờ chuẩn; quá giờ chuẩn thì Xu giảm dần, quá limitRatio × chuẩn là hết ca
    parSpeed: 3.5,
    limitRatio: 2.5,
  },
} as const;
