"use client";

import { useState } from "react";
import { FeedbackBoard } from "../feedback/FeedbackBoard";
import { FeedbackRoadmap } from "../feedback/FeedbackRoadmap";
import { Segmented } from "../ui";

const TABS = ["Góp ý", "Lộ trình"] as const;

/** App Góp ý trong điện thoại: bảng góp ý công khai và lộ trình theo trạng thái Admin đặt. */
export function PhoneFeedback() {
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS[0]);
  return (
    <>
      <Segmented label="Góp ý và Lộ trình" value={tab} options={TABS} onChange={setTab} />
      {tab === TABS[0] ? <FeedbackBoard /> : <FeedbackRoadmap />}
    </>
  );
}
