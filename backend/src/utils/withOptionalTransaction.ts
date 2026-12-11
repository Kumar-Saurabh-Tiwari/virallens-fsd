import mongoose, { type ClientSession } from "mongoose";

type TransactionResult<T> =
  | { completed: false }
  | { completed: true; value: T };

export async function withOptionalTransaction<T>(
  operation: (session?: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    const state: { result: TransactionResult<T> | undefined } = { result: undefined };
    try {
      await session.withTransaction(async () => {
        state.result = { completed: true, value: await operation(session) };
      });
    } catch (error: unknown) {
      if (!isUnsupportedTransactionError(error)) {
        throw error;
      }
      return await operation();
    }

    if (state.result === undefined || !state.result.completed) {
      throw new Error("The database transaction completed without running its operation.");
    }
    return state.result.value;
  } finally {
    await session.endSession();
  }
}

function isUnsupportedTransactionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error) || error.code !== 20) {
    return false;
  }

  const message = error instanceof Error ? error.message : "";
  return /transaction numbers are only allowed|transactions? (?:are )?not supported/i.test(message);
}
