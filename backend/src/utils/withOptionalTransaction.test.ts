import assert from "node:assert/strict";
import test from "node:test";
import mongoose, { type ClientSession } from "mongoose";
import { withOptionalTransaction } from "./withOptionalTransaction.js";

test("uses a transaction when supported and falls back on standalone MongoDB", async () => {
  const originalStartSession = mongoose.startSession;
  const unsupportedError = Object.assign(
    new Error("Transaction numbers are only allowed on a replica set member or mongos"),
    { code: 20 },
  );
  let endedSessions = 0;
  let transactionCallbacks = 0;
  let standaloneCalls = 0;
  const sessions: ClientSession[] = [
    {
      withTransaction: async () => {
        transactionCallbacks += 1;
        throw unsupportedError;
      },
      endSession: async () => {
        endedSessions += 1;
      },
    } as unknown as ClientSession,
    {
      withTransaction: async (callback: () => Promise<unknown>) => {
        transactionCallbacks += 1;
        await callback();
      },
      endSession: async () => {
        endedSessions += 1;
      },
    } as unknown as ClientSession,
  ];

  mongoose.startSession = async () => {
    const session = sessions.shift();
    if (session === undefined) {
      throw new Error("Unexpected session request.");
    }
    return session;
  };

  try {
    const standaloneResult = await withOptionalTransaction(async (session) => {
      if (session === undefined) {
        standaloneCalls += 1;
        return "standalone";
      }
      throw unsupportedError;
    });
    assert.equal(standaloneResult, "standalone");
    assert.equal(standaloneCalls, 1);

    const replicaSetResult = await withOptionalTransaction(async (session) => {
      assert.ok(session);
      return "transactional";
    });
    assert.equal(replicaSetResult, "transactional");
    assert.equal(transactionCallbacks, 2);
    assert.equal(endedSessions, 2);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});
