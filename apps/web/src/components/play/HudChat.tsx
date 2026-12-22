"use client";

import { chatHandle } from "../hud-drag";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { ChatMessageEvent } from "@avoria/contracts";
import {
  CHAT_PROTOCOL_MAX_LENGTH,
  EMOTES,
  UNLOCKABLE_EMOTES,
  type EmoteCode,
} from "@avoria/game-config";
import type { Profile } from "../Hud";
import { GiMicrophone, Icon } from "../icons";
import { FlagIcon } from "../svgIcons";
import mapHud from "../city-map-hud.module.css";

const QUICK_PHRASES = ["Xin chào", "Cảm ơn", "Xin lỗi", "Haha"];
const MIC_NOTICE_MS = 4000;

// Web Speech API chưa có trong lib.dom: chỉ khai báo phần đang dùng.
interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: { length: number; [index: number]: { isFinal: boolean; [index: number]: { transcript: string } } };
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** Lớp nhận dạng giọng nói của trình duyệt; null khi không hỗ trợ. */
export function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export interface HudChatProps {
  active: boolean;
  messages: ChatMessageEvent[];
  incomingId?: string;
  pending?: boolean;
  error?: string | null;
  onSend: (text: string) => void;
  onEmote: (code: EmoteCode) => void;
  onReport: (msg: ChatMessageEvent) => void;
}

interface HudChatViewProps {
  chat?: HudChatProps;
  profile: Pick<Profile, "id" | "username" | "unlockedEmotes">;
  chatSize: number;
  chatOpen?: boolean;
  showChatDot?: boolean;
  embedded?: boolean;
  onToggle?: () => void;
  onRead?: (id?: string) => void;
}

export function HudChat({
  chat,
  profile,
  chatSize,
  chatOpen = true,
  showChatDot,
  embedded = false,
  onToggle,
  onRead,
}: HudChatViewProps) {
  const [dictationError, setDictationError] = useState("");
  const dictation = useRef<{ abort(): void } | null>(null);
  useEffect(() => () => dictation.current?.abort(), []);
  function dictate() {
    type Recognition = new () => {
      lang: string;
      start(): void;
      abort(): void;
      onresult: (event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void;
      onerror: () => void;
    };
    const browser = window as Window & {
      SpeechRecognition?: Recognition;
      webkitSpeechRecognition?: Recognition;
    };
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech)
      return setDictationError("Trình duyệt chưa hỗ trợ nhập giọng nói");
    dictation.current?.abort();
    setDictationError("");
    const recognition = new Speech();
    dictation.current = recognition;
    recognition.lang = "vi-VN";
    recognition.onresult = (e) =>
      setChatInput(
        (e.results[0]?.[0]?.transcript ?? "").slice(0, CHAT_PROTOCOL_MAX_LENGTH),
      );
    recognition.onerror = () => {
      if (dictation.current === recognition)
        setDictationError("Không nhận được giọng nói. Kiểm tra quyền mic.");
    };
    try {
      recognition.start();
    } catch {
      recognition.onerror();
    }
  }
  const [chatInput, setChatInput] = useState("");
  const [emoteOpen, setEmoteOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const chatListRef = useRef<HTMLDivElement | null>(null);
  const incomingId = chat?.active ? chat.incomingId : undefined;

  useEffect(() => {
    onRead?.(incomingId);
  }, [incomingId, onRead]);

  useEffect(() => {
    const el = sectionRef.current;
    if (embedded) return;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () =>
      document.documentElement.style.setProperty(
        "--chat-h",
        `${Math.ceil(el.getBoundingClientRect().height)}px`,
      );
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty("--chat-h");
    };
  }, [chatOpen, embedded]);

  useEffect(() => {
    if (!chatOpen || !chatListRef.current) return;
    chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
  }, [chatOpen, chat?.messages.length]);

  // Nút mic chỉ hiện sau khi mount để HTML client không lệch với bản render ở server.
  const [micReady, setMicReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [micNotice, setMicNotice] = useState("");
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const typedBeforeMic = useRef("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    setMicReady(!!speechRecognitionCtor());
    return () => {
      recognition.current?.abort();
      clearTimeout(noticeTimer.current);
    };
  }, []);

  function showMicNotice() {
    setMicNotice("Chưa cho phép dùng micro");
    noticeTimer.current = setTimeout(() => setMicNotice(""), MIC_NOTICE_MS);
  }

  const submitChat = () => {
    if (!chat?.active || chat.pending) return;
    const text = chatInput.trim();
    if (!text) return;
    recognition.current?.stop();
    setChatInput("");
    chat.onSend(text);
  };

  /** Bấm để nghe tiếng Việt rồi chèn vào ô nhập; bấm lần nữa để dừng, không tự gửi. */
  function toggleMic() {
    const running = recognition.current;
    if (running) {
      running.stop();
      return;
    }
    const Ctor = speechRecognitionCtor();
    if (!Ctor) return;
    clearTimeout(noticeTimer.current);
    setMicNotice("");
    const rec = new Ctor();
    rec.lang = "vi-VN";
    rec.interimResults = true;
    rec.continuous = true;
    typedBeforeMic.current = chatInput;
    const heard: string[] = [];
    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const line = event.results[i];
        const transcript = line?.[0]?.transcript ?? "";
        if (line?.isFinal) heard.push(transcript.trim());
        else interim += transcript;
      }
      const text = `${typedBeforeMic.current} ${[...heard, interim].join(" ")}`
        .replace(/\s+/g, " ")
        .trimStart()
        .slice(0, CHAT_PROTOCOL_MAX_LENGTH);
      setChatInput(text);
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed") showMicNotice();
    };
    rec.onend = () => {
      recognition.current = null;
      setListening(false);
    };
    recognition.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      rec.onend?.();
      showMicNotice();
    }
  }

  return (
    <section
      ref={sectionRef}
      className={`hd2-chat${embedded ? " ph-area-chat" : ""}${chatOpen ? "" : " collapsed"}`}
      style={{
        ...(embedded
          ? {}
          : {
              position: "absolute",
              pointerEvents: "auto",
              left: "var(--safe-left)",
            }),
        ["--chat-fs" as string]: `${chatSize}px`,
      }}
    >
      <div className={`hd2-chat-head ${embedded ? "" : mapHud.dragHandle}`} ref={embedded ? undefined : chatHandle}>
        <span className="line dim">
          <Icon.chat />{" "}
          {showChatDot && (
            <span
              className={mapHud.chatDot}
              role="status"
              aria-label="Có tin nhắn mới"
            />
          )}
          {chat?.active
            ? "Chat khu vực"
            : chatOpen
              ? "Chat khu vực sẽ mở khi ra phố"
              : "Chat khu vực"}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {chat?.active && (
            <button
              type="button"
              className="hd2-chat-tgl"
              aria-label="Chọn biểu cảm"
              title="Biểu cảm"
              onClick={() => setEmoteOpen((v) => !v)}
            >
              <Image
                src="/icons/status/mood_happy.webp"
                alt=""
                width={16}
                height={16}
                unoptimized
              />
            </button>
          )}
          {onToggle && (
            <button
              type="button"
              className="hd2-chat-tgl"
              aria-expanded={chatOpen}
              aria-label={chatOpen ? "Thu gọn chat" : "Mở chat"}
              onClick={onToggle}
            >
              {chatOpen ? "▾" : "▴"}
            </button>
          )}
        </div>
      </div>
      {chat?.active && emoteOpen && (
        <div className="hd2-emote-bar" role="menu" aria-label="Bảng biểu cảm">
          {QUICK_PHRASES.map((text) => (
            <button
              key={text}
              type="button"
              className="hd2-emote-btn hd2-quick"
              disabled={chat.pending}
              onClick={() => {
                chat.onSend(text);
                setEmoteOpen(false);
              }}
            >
              {text}
            </button>
          ))}
          {EMOTES.filter(
            (e) =>
              !(UNLOCKABLE_EMOTES as readonly string[]).includes(e.code) ||
              profile.unlockedEmotes?.includes(e.code),
          ).map((e) => (
            <button
              key={e.code}
              type="button"
              className="hd2-emote-btn"
              title={e.label}
              aria-label={e.label}
              onClick={() => {
                chat.onEmote(e.code);
                setEmoteOpen(false);
              }}
            >
              <span>{e.icon}</span>
              <small>{e.label}</small>
            </button>
          ))}
        </div>
      )}
      {chatOpen && chat?.active && (
        <>
          <div ref={chatListRef} className="hd2-chat-list" aria-live="polite">
            {chat.messages.length === 0 ? (
              <div className="hd2-chat-empty">
                Chưa có tin nhắn nào trong khu này.
              </div>
            ) : (
              chat.messages.map((m) => (
                <div key={m.id} className="hd2-chat-row">
                  <span className="hd2-chat-msg">
                    <b>{m.senderName}:</b> {m.message}
                  </span>
                  {m.senderId !== profile.id &&
                    m.senderName !== profile.username && (
                      <button
                        type="button"
                        className="hd2-chat-rep"
                        title="Báo cáo tin nhắn"
                        aria-label={`Báo cáo ${m.senderName}`}
                        onClick={() => chat.onReport(m)}
                      >
                        <FlagIcon />
                      </button>
                    )}
                </div>
              ))
            )}
          </div>
          {chat.error && (
            <div className="hd2-chat-err" role="alert">
              {chat.error}
            </div>
          )}
          {micNotice && (
            <div className="hd2-chat-err" role="status">
              {micNotice}
            </div>
          )}
          <form
            className="hd2-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              submitChat();
            }}
          >
            {dictationError && <small role="alert">{dictationError}</small>}
            <button type="button" className="hd2-chat-send" title="Nói thành chữ" aria-label="Nói thành chữ tiếng Việt" onClick={dictate}>🎙</button>
            <input
              value={chatInput}
              maxLength={CHAT_PROTOCOL_MAX_LENGTH}
              placeholder={
                chat.pending ? "Đang gửi…" : "Nhập tin nhắn (tối đa 200 ký tự)…"
              }
              aria-label="Tin nhắn chat"
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                // Tránh Enter gửi sớm khi bộ gõ tiếng Việt/IME đang composing
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              }}
            />
            {micReady && (
              <button
                type="button"
                className="hd2-chat-mic"
                aria-pressed={listening}
                aria-label={listening ? "Dừng nhập bằng giọng nói" : "Nhập bằng giọng nói"}
                title={listening ? "Dừng nghe" : "Nói để nhập tin nhắn"}
                onClick={toggleMic}
              >
                <GiMicrophone />
              </button>
            )}
            <button
              type="submit"
              className="hd2-chat-send"
              disabled={chat.pending || !chatInput.trim()}
            >
              Gửi
            </button>
          </form>
        </>
      )}
      {chatOpen && !chat?.active && (
        <input
          disabled
          placeholder="Nhập tin nhắn…"
          aria-label="Tin nhắn chat"
        />
      )}
    </section>
  );
}
