// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GardenTry } from "../src/components/public-site/tryout/GardenTry";
import { SignQuiz } from "../src/components/public-site/tryout/SignQuiz";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const show = (node: ReactNode) => act(() => root.render(node));
const label = (item: Element) => item.getAttribute("aria-label") ?? item.textContent ?? "";
const button = (name: RegExp) => [...host.querySelectorAll("button")].find((item) => name.test(label(item)))!;
const click = (name: RegExp) => act(() => button(name).click());

it("gieo, tưới rồi hái thì có Xu và ô đất trống lại", () => {
  const plot = /^Ô đất 1:/;
  show(<GardenTry />);
  click(plot);
  // Bấm khi mầm chưa lên không làm hỏng lượt gieo.
  click(plot);
  act(() => void vi.advanceTimersByTime(700));
  expect(label(button(plot))).toContain("Bấm để tưới");
  click(plot);
  act(() => void vi.advanceTimersByTime(1400));
  click(plot);
  expect(host.querySelector("[role=status]")!.textContent).toContain("bán được 10 Xu");
  expect(label(button(plot))).toContain("trống");
});

it("thi thử: mỗi câu trả lời một lần, dưới 4 câu là trượt, thi lại được", () => {
  show(<SignQuiz />);
  for (let i = 0; i < 5; i++) {
    click(/^Biển 3$/);
    expect(button(/^Biển 1$/).disabled).toBe(true);
    click(/Câu tiếp|Xem kết quả/);
  }
  expect(host.textContent).toContain("Trượt");
  expect(host.textContent).toContain("Đúng 1 trên 5 câu");
  click(/Thi lại/);
  expect(host.textContent).toContain("Câu 1 trên 5");
});
