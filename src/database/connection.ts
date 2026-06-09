import mongoose from "mongoose";
import { env } from "../config/env.js";

export const connectDatabase = async (uri?: string) => {
  const mongoUri = uri ?? env.mongoUri;
  if (!mongoUri) {
    throw new Error("MONGODB_URI environment variable must be defined to connect to MongoDB.");
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUri);
};

export const disconnectDatabase = async () => {
  await mongoose.disconnect();
};
