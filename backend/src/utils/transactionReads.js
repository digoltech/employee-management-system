import mongoose from 'mongoose';

/** MongoDB sessions do not support parallel operations within a transaction. */
export async function transactionReads(tasks) {
  if (!mongoose.transactionAsyncLocalStorage?.getStore()?.session)
    return Promise.all(tasks.map((task) => task()));
  const results = [];
  for (const task of tasks) results.push(await task());
  return results;
}
