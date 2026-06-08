import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../../../../config/env.js";
import type { AuthUser } from "../../../../shared/interfaces/authenticated-request.js";

export const signAccessToken = (user: AuthUser) =>
  jwt.sign(user, env.jwtAccessSecret, { expiresIn: env.jwtAccessExpiresIn } as SignOptions);

export const signRefreshToken = (user: AuthUser) =>
  jwt.sign({ id: user.id }, env.jwtRefreshSecret, { expiresIn: env.jwtRefreshExpiresIn } as SignOptions);

export const verifyAccessToken = (token: string) => jwt.verify(token, env.jwtAccessSecret) as AuthUser;

export const verifyRefreshToken = (token: string) => jwt.verify(token, env.jwtRefreshSecret) as { id: string };
