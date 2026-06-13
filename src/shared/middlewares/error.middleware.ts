import type { ErrorRequestHandler } from "express";
import { ApiError } from "../utils/http.js";

export const errorMiddleware: ErrorRequestHandler = (error, _req, res) => {
  if (error instanceof ApiError) {
    res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    return;
  }

  res.status(500).json({
    success: false,
    code: "INTERNAL_SERVER_ERROR",
    message: "Unexpected server error",
    detail: process.env.NODE_ENV === "production" ? undefined : error.message
  });
};
