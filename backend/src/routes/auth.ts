import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router, type CookieOptions, type Request, type Response, type NextFunction } from "express";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import { z } from "zod";
import { User } from "../models/user.js";
import { logger } from "../logger.js";

const router = Router();
const cookieName = "doculens_token";
const tokenLifetimeSeconds = 7 * 24 * 60 * 60;
const bcryptSaltRounds = 12;

const registerSchema = z
  .object({
    email: z.email().max(254),
    name: z.string().trim().min(1).max(100),
    password: z.string().min(8).max(72),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(1).max(72),
  })
  .strict();

const profileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: z.string().trim().min(1).max(80).optional(),
    organization: z.string().trim().max(120).optional(),
    bio: z.string().trim().max(240).optional(),
    preferredTheme: z.enum(["cream", "dark"]).optional(),
  })
  .strict()
  .refine((profile) => Object.keys(profile).length > 0);

function toSanitizedUser(user: {
  _id: Types.ObjectId;
  email: string;
  name: string;
  role?: string;
  organization?: string;
  bio?: string;
  preferredTheme?: "cream" | "dark";
}) {
  return {
    id: user._id.toHexString(),
    email: user.email,
    name: user.name,
    role: user.role ?? "Product Builder",
    organization: user.organization ?? "",
    bio: user.bio ?? "",
    preferredTheme: user.preferredTheme ?? "cream",
  };
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret === undefined || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 bytes.");
  }
  return secret;
}

export function validateJwtSecret(): void {
  getJwtSecret();
}

function getCookieOptions(): CookieOptions {
  const production = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    path: "/",
    maxAge: tokenLifetimeSeconds * 1000,
  };
}

function setAuthCookie(response: Response, userId: Types.ObjectId): void {
  const token = jwt.sign(
    { sub: userId.toHexString(), nonce: randomBytes(16).toString("hex") },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: tokenLifetimeSeconds },
  );
  response.cookie(cookieName, token, getCookieOptions());
}

function requireTrustedOrigin(request: Request, response: Response, next: NextFunction): void {
  const origin = request.get("origin");
  if (origin === undefined) {
    next();
    return;
  }

  const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
  try {
    if (new URL(origin).origin === new URL(frontendUrl).origin) {
      next();
      return;
    }
  } catch {
    response.status(403).json({ error: "Request origin is not allowed." });
    return;
  }

  response.status(403).json({ error: "Request origin is not allowed." });
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export function requireAuth(request: Request, response: Response, next: NextFunction): void {
  const token: unknown = request.cookies?.[cookieName];
  if (typeof token !== "string") {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (
      typeof payload !== "object" ||
      payload === null ||
      typeof payload.sub !== "string" ||
      !Types.ObjectId.isValid(payload.sub)
    ) {
      response.status(401).json({ error: "Invalid authentication token." });
      return;
    }

    request.userId = new Types.ObjectId(payload.sub);
    next();
  } catch (error: unknown) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      response.status(401).json({ error: "Invalid or expired authentication token." });
      return;
    }
    next(error);
  }
}

router.post("/register", requireTrustedOrigin, async (request: Request, response: Response) => {
  const body: unknown = request.body;
  const result = registerSchema.safeParse(body);
  if (!result.success) {
    response.status(400).json({ error: "Invalid registration details.", issues: result.error.issues });
    return;
  }

  const email = result.data.email.trim().toLowerCase();
  if (Buffer.byteLength(result.data.password, "utf8") > 72) {
    response.status(400).json({ error: "Password must not exceed 72 UTF-8 bytes." });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(result.data.password, bcryptSaltRounds);
    const user = await User.create({ email, name: result.data.name, passwordHash });
    setAuthCookie(response, user._id);
    response.status(201).json({ user: toSanitizedUser(user) });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      response.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    throw error;
  }
});

router.post("/login", requireTrustedOrigin, async (request: Request, response: Response) => {
  const body: unknown = request.body;
  const result = loginSchema.safeParse(body);
  if (!result.success) {
    response.status(400).json({ error: "Invalid login details.", issues: result.error.issues });
    return;
  }

  const email = result.data.email.trim().toLowerCase();
  const user = await User.findOne({ email }).select("+passwordHash");
  if (user === null || !(await bcrypt.compare(result.data.password, user.passwordHash))) {
    response.status(401).json({ error: "Invalid email or password." });
    return;
  }

  setAuthCookie(response, user._id);
  response.status(200).json({ user: toSanitizedUser(user) });
});

router.post("/logout", requireTrustedOrigin, (_request: Request, response: Response) => {
  response.clearCookie(cookieName, getCookieOptions());
  response.status(204).end();
});

router.get("/me", requireAuth, async (request: Request, response: Response) => {
  if (request.userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const user = await User.findById(request.userId).select(
    "email name role organization bio preferredTheme",
  );
  if (user === null) {
    response.clearCookie(cookieName, getCookieOptions());
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  response.status(200).json({ user: toSanitizedUser(user) });
});

router.patch("/profile", requireTrustedOrigin, requireAuth, async (request: Request, response: Response) => {
  if (request.userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const body: unknown = request.body;
  const result = profileSchema.safeParse(body);
  if (!result.success) {
    response.status(400).json({ error: "Invalid profile details.", issues: result.error.issues });
    return;
  }

  const user = await User.findByIdAndUpdate(
    request.userId,
    { $set: result.data },
    { new: true, runValidators: true },
  ).select("email name role organization bio preferredTheme");

  if (user === null) {
    response.clearCookie(cookieName, getCookieOptions());
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  response.status(200).json({ user: toSanitizedUser(user) });
});

router.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  logger.error({ err: error }, "Authentication route failed");
  response.status(500).json({ error: "An unexpected authentication error occurred." });
});

export default router;
