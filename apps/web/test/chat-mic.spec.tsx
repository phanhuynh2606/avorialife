// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { HudChat, speechRecognitionCtor } from "../src/components/play/HudChat";

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = "";
  interimResults = false;
  continuous = false;
  started = 0;
  stopped = 0;
  aborted = 0;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.started++;
  }
  stop() {
    this.stopped++;
  }
  abort() {
    this.aborted++;
  }
}

const chat = { active: true, messages: [], onSend: vi.fn(), onEmote: vi.fn(), onReport: vi.fn() };

async function mountChat() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<HudChat chat={chat} profile={{ id: "p1", username: "Bé Mạ", unlockedEmotes: [] }} chatSize={12} />));
  const mic = () => host.querySelector<HTMLButtonElement>(".hd2-chat-mic");
  const input = () => host.querySelector<HTMLInputElement>("input:not([disabled])")!;
  return { root, host, mic, input };
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    // Qua setter gốc để React không dùng giá trị đã nhớ mà bỏ qua sự kiện input.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function heard(rec: FakeRecognition, resultIndex: number, ...lines: [string, boolean][]) {
  const results: { length: number; [index: number]: { isFinal: boolean; [index: number]: { transcript: string } } } = { length: 0 };
  lines.forEach(([transcript, isFinal], offset) => {
    results[resultIndex + offset] = { isFinal, 0: { transcript } };
  });
  results.length = resultIndex + lines.length;
  act(() => rec.onresult?.({ resultIndex, results }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeRecognition.instances = [];
});

it("ẩn nút mic khi trình duyệt không hỗ trợ nhận dạng giọng nói", async () => {
  expect(speechRecognitionCtor()).toBeNull();
  // HTML render ở server chưa biết trình duyệt có hỗ trợ nên chưa có nút, tránh lệch khi hydrate.
  const server = renderToStaticMarkup(<HudChat chat={chat} profile={{ id: "p1", username: "Bé Mạ", unlockedEmotes: [] }} chatSize={12} />);
  expect(server).not.toContain("hd2-chat-mic");
  const { root, mic, input } = await mountChat();
  try {
    expect(mic()).toBeNull();
    expect(input().getAttribute("aria-label")).toBe("Tin nhắn chat");
  } finally {
    await act(async () => root.unmount());
  }
});

it("nghe tiếng Việt với kết quả tạm thời, chèn vào ô nhập và không tự gửi", async () => {
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  const { root, mic, input } = await mountChat();
  try {
    await type(input(), "Chào ");
    await act(async () => mic()!.click());
    const rec = FakeRecognition.instances[0]!;
    expect([rec.lang, rec.interimResults, rec.continuous, rec.started]).toEqual(["vi-VN", true, true, 1]);
    expect(mic()!.getAttribute("aria-pressed")).toBe("true");

    heard(rec, 0, ["xín", false]);
    expect(input().value).toBe("Chào xín");
    heard(rec, 0, ["xin chào", true]);
    heard(rec, 1, ["bạn", false]);
    expect(input().value).toBe("Chào xin chào bạn");
    expect(chat.onSend).not.toHaveBeenCalled();

    await act(async () => mic()!.click());
    expect(rec.stopped).toBe(1);
    act(() => rec.onend?.());
    expect(mic()!.getAttribute("aria-pressed")).toBe("false");
  } finally {
    await act(async () => root.unmount());
  }
});

it("báo ngắn khi chưa cho phép dùng micro", async () => {
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  const { root, host, mic } = await mountChat();
  try {
    await act(async () => mic()!.click());
    const rec = FakeRecognition.instances[0]!;
    act(() => rec.onerror?.({ error: "not-allowed" }));
    expect(host.textContent).toContain("Chưa cho phép dùng micro");
    act(() => rec.onerror?.({ error: "no-speech" }));
    expect(host.textContent).toContain("Chưa cho phép dùng micro");
  } finally {
    await act(async () => root.unmount());
  }
});

it("dừng nghe khi gửi tin và báo khi không bật được micro", async () => {
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  const { root, host, mic, input } = await mountChat();
  try {
    await act(async () => mic()!.click());
    const rec = FakeRecognition.instances[0]!;
    await type(input(), "xin chào");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(chat.onSend).toHaveBeenCalledWith("xin chào");
    expect(rec.stopped).toBe(1);
    act(() => rec.onend?.());

    const original = FakeRecognition.prototype.start;
    FakeRecognition.prototype.start = function () {
      throw new Error("not-allowed");
    };
    await act(async () => mic()!.click());
    FakeRecognition.prototype.start = original;
    expect(mic()!.getAttribute("aria-pressed")).toBe("false");
    expect(host.textContent).toContain("Chưa cho phép dùng micro");
  } finally {
    await act(async () => root.unmount());
  }
});
