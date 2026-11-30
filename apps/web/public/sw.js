self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (typeof message?.title !== "string" || typeof message.body !== "string")
    return;
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const play = clients.find(
        (client) => new URL(client.url).pathname === "/play",
      );
      if (play) return play.focus();
      return self.clients.openWindow("/play");
    })(),
  );
});
