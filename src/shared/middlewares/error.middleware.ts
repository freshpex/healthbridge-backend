import type { ErrorRequestHandler } from "express";
import { ApiError } from "../utils/http.js";

export const errorMiddleware: ErrorRequestHandler = (error, _req, res) => {
  if (error instanceof ApiError) {
    res.status(error.statusCode).json({ message: error.message, code: error.code });
    return;
  }

  res.status(500).json({
    message: "Unexpected server error",
    code: "INTERNAL_SERVER_ERROR",
    detail: process.env.NODE_ENV === "production" ? undefined : error.message
  });
};
