import "reflect-metadata";
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { expect, it } from "vitest";
import { configureRequestBody } from "../src/common/request-body";

class BodyFixtureController {
  public receive(body?: { value: string }) {
    return { length: body?.value.length ?? 0 };
  }
}
Controller("v1")(BodyFixtureController);
Body()(BodyFixtureController.prototype, "receive", 0);
Post(["auth/register", "feedback"])(
  BodyFixtureController.prototype,
  "receive",
  Object.getOwnPropertyDescriptor(BodyFixtureController.prototype, "receive")!,
);

class BodyFixtureModule {}
Module({ controllers: [BodyFixtureController] })(BodyFixtureModule);

it("parses registration JSON and keeps the larger body limit scoped to feedback", async () => {
  const app = await NestFactory.create(BodyFixtureModule, { logger: false });
  try {
    configureRequestBody(app);
    await app.listen(0, "127.0.0.1");
    const url = await app.getUrl();
    const post = (path: string, value: string) =>
      fetch(`${url}/v1/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value }),
      });

    const registration = await post("auth/register", "sample");
    expect(await registration.json()).toEqual({ length: 6 });

    const largeValue = "x".repeat(110_000);
    expect((await post("auth/register", largeValue)).status).toBe(413);
    const feedback = await post("feedback", largeValue);
    expect(await feedback.json()).toEqual({ length: largeValue.length });
  } finally {
    await app.close();
  }
});
