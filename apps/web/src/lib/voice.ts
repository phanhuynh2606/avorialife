import {
  RealtimeEvents as E,
  type VoiceSignal,
  type VoicePeer,
} from "@avoria/contracts";
import { SOCIAL_AUDIO } from "@avoria/game-config";
import type { Socket } from "socket.io-client";

export function listen(
  socket: Socket,
  channel: string,
  show: (peers: VoicePeer[]) => void,
  speaking: (names: string[]) => void,
  talking: (on: boolean) => void,
  exit: () => void,
  toast: (msg: string) => void,
) {
  const audio = new AudioContext();
  void audio.resume().catch(() => toast("Không thể bật âm thanh"));
  const iceServers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
  const links = new Map<string, ReturnType<typeof connect>>();
  let mic: MediaStreamTrack | undefined,
    generation = 0,
    closed = false,
    timeout = 0;
  function connect(p: VoicePeer) {
    const pc = new RTCPeerConnection({ iceServers });
    const { sender } = pc.addTransceiver("audio", { direction: "sendrecv" });
    const gain = audio.createGain(),
      meter = audio.createAnalyser();
    gain.gain.value = p.volume;
    gain.connect(meter).connect(audio.destination);
    // Chromium needs a media element to start remote track playout into Web Audio.
    const sink = new Audio();
    sink.muted = true;
    sink.autoplay = true;
    pc.ontrack = ({ track }) => {
      if (track.kind !== "audio") return;
      const stream = new MediaStream([track]);
      sink.srcObject = stream;
      audio.createMediaStreamSource(stream).connect(gain);
    };
    const failed = () => {
      if (!closed && pc.signalingState !== "closed")
        toast("Không nối được âm thanh. Hãy tắt nghe và thử lại.");
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") failed();
    };
    let sent = false;
    function send() {
      const d = pc.localDescription;
      if (!sent && socket.connected && d && pc.signalingState !== "closed") {
        sent = true;
        socket.emit(E.VOICE_SIGNAL, {
          peer: p.peer,
          link: p.link,
          sdp: d.sdp,
          type: d.type,
        });
      }
    }
    async function negotiate(signal?: VoiceSignal) {
      try {
        if (signal) await pc.setRemoteDescription(signal);
        if (signal?.type === "answer") return;
        pc.onicecandidate = (e) => {
          if (!e.candidate) send();
        };
        await pc.setLocalDescription();
        if (pc.iceGatheringState === "complete") send();
        else window.setTimeout(send, 5000);
      } catch {
        failed();
      }
    }
    if (mic) void sender.replaceTrack(mic).catch(failed);
    if (p.offer) void negotiate();
    return {
      pc,
      sender,
      gain,
      meter,
      negotiate,
      p,
      close() {
        sink.srcObject = null;
        pc.close();
        gain.disconnect();
        meter.disconnect();
      },
    };
  }
  function update(peers: VoicePeer[] | null) {
    if (!peers) {
      exit();
      return;
    }
    for (const [id, link] of links)
      if (!peers.some((p) => p.link === id)) {
        link.close();
        links.delete(id);
      }
    for (const p of peers) {
      const link = links.get(p.link);
      if (!link) links.set(p.link, connect(p));
      else {
        link.p = p;
        if (!muted.has(p.peer)) link.gain.gain.value = p.volume;
      }
    }
    for (const link of links.values())
      if (muted.has(link.p.peer)) link.gain.gain.value = 0;
    show(peers);
  }
  const muted = new Set<string>();
  const data = new Uint8Array(2048);
  const poll = setInterval(() => {
    const ids = [];
    for (const l of links.values()) {
      l.meter.getByteTimeDomainData(data);
      if (data.some((n) => Math.abs(n - 128) > 5)) ids.push(l.p.peer);
    }
    speaking(ids);
  }, 180);
  function receive(s: VoiceSignal) {
    const l = links.get(s.link);
    if (l && l.p.peer === s.peer) void l.negotiate(s);
  }
  function stop() {
    generation++;
    clearTimeout(timeout);
    mic?.stop();
    mic = undefined;
    for (const l of links.values())
      void l.sender.replaceTrack(null).catch(() => {});
    talking(false);
  }
  socket
    .on(E.VOICE_PEERS, update)
    .on(E.VOICE_SIGNAL, receive)
    .on("disconnect", exit);
  socket.emit(E.VOICE_CHANNEL, channel, (server: RTCIceServer | null) => {
    if (server) iceServers.push(server);
  });
  window.addEventListener("blur", stop);
  window.addEventListener("pagehide", exit);
  return {
    async start() {
      if (mic || closed) return;
      const token = ++generation;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        if (token !== generation || closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mic = stream.getAudioTracks()[0]!;
        mic.onended = stop;
        timeout = window.setTimeout(stop, SOCIAL_AUDIO.holdSeconds * 1000);
        talking(true);
        await Promise.all(
          [...links.values()].map((l) => l.sender.replaceTrack(mic ?? null)),
        );
      } catch {
        if (token === generation) {
          stop();
          toast(
            "Không mở được mic. Kiểm tra quyền micro và HTTPS. Bạn vẫn có thể nghe.",
          );
        }
      }
    },
    stop,
    mute(id: string, on: boolean) {
      if (on) muted.add(id);
      else muted.delete(id);
      for (const l of links.values())
        if (l.p.peer === id) l.gain.gain.value = on ? 0 : l.p.volume;
    },
    close() {
      closed = true;
      stop();
      clearInterval(poll);
      window.removeEventListener("blur", stop);
      window.removeEventListener("pagehide", exit);
      socket
        .off(E.VOICE_PEERS, update)
        .off(E.VOICE_SIGNAL, receive)
        .off("disconnect", exit);
      if (socket.connected) socket.emit(E.VOICE_CHANNEL, null);
      for (const l of links.values()) l.close();
      void audio.close();
    },
  };
}
