const mongoose = require("mongoose");
const User = require("../models/User");
const Role = require("../models/Role");
const Permission = require("../models/Permission");

mongoose.set("transactionAsyncLocalStorage", true);

let transactionReady = false;
let mutationQueue = Promise.resolve();

function guardCollection() {
  return mongoose.connection.collection("rbac_guards");
}

async function connectDatabase(uri, production) {
  if (!uri) throw new Error("Thiếu MONGODB_URI.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  transactionReady = Boolean(topology.setName || topology.msg === "isdbgrid");
  if (production && !transactionReady) {
    throw new Error("Môi trường production yêu cầu MongoDB replica set hoặc Atlas.");
  }

  await Promise.all([User.init(), Role.init(), Permission.init()]);
  if (transactionReady) {
    await guardCollection().updateOne(
      { _id: "authorization" }, { $setOnInsert: { version: 0 } }, { upsert: true }
    );
  }
}

async function serializeMutation(operation) {
  if (transactionReady) {
    return mongoose.connection.transaction(async (session) => {
      // A shared write forces conflicting transactions to retry from a fresh snapshot.
      await guardCollection().updateOne({ _id: "authorization" }, { $inc: { version: 1 } }, { session });
      return operation();
    });
  }

  // A single-process standalone database is supported for development.
  const previous = mutationQueue;
  let done;
  mutationQueue = new Promise((resolve) => { done = resolve; });
  await previous;
  try {
    return await operation();
  } finally {
    done();
  }
}

module.exports = { connectDatabase, serializeMutation };
