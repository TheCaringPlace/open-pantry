import assert from "node:assert/strict";
import Fastify from "fastify";
import { test } from "vitest";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";

test("sendProblem derives the title from the status when omitted", async () => {
  const app = Fastify();
  void app.get("/maintenance", (_request, reply) =>
    sendProblem(reply, 503, "Maintenance is in progress."),
  );

  try {
    const response = await app.inject("/maintenance");

    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), {
      type: "about:blank",
      status: 503,
      title: "Service Unavailable",
      detail: "Maintenance is in progress.",
      instance: "/maintenance",
    });
  } finally {
    await app.close();
  }
});

test("sendProblem accepts a custom title when it differs from the status default", async () => {
  const app = Fastify();
  void app.get("/invalid", (_request, reply) =>
    sendProblem(reply, 400, "Check the submitted values.", "Invalid Input"),
  );

  try {
    const response = await app.inject("/invalid");

    assert.deepEqual(response.json(), {
      type: "about:blank",
      status: 400,
      title: "Invalid Input",
      detail: "Check the submitted values.",
      instance: "/invalid",
    });
  } finally {
    await app.close();
  }
});
