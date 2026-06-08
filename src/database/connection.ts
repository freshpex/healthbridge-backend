import mongoose from "mongoose";
import { env } from "../config/env.js";

export const connectDatabase = async (uri = env.mongoUri) => {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
};

export const disconnectDatabase = async () => {
  await mongoose.disconnect();
};
