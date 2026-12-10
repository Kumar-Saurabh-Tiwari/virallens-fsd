import { model, Schema, type HydratedDocument } from "mongoose";

export interface UserRecord {
  email: string;
  name: string;
  passwordHash: string;
  createdAt: Date;
}

export type UserDocument = HydratedDocument<UserRecord>;

const userSchema = new Schema<UserRecord>({
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    unique: true,
    index: true,
  },
  name: { type: String, required: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

export const User = model<UserRecord>("User", userSchema);
