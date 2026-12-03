import { z } from "zod";

export const csrfHeaderName = "x-csrf-token";
export const sessionCookieName = "eco_session";

export const userRoleSchema = z.enum(["user", "admin"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const userStatusSchema = z.enum(["active", "disabled"]);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const authUserSchema = z.object({
  id: z.string().uuid(),
  username: z.string().min(3).max(32),
  displayName: z.string().min(1).max(80),
  role: userRoleSchema,
  status: userStatusSchema,
  mustChangePassword: z.boolean()
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const loginRequestSchema = z.object({
  username: z.string().trim().min(3).max(32),
  password: z.string().min(10).max(128)
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const authSessionSchema = z.object({
  user: authUserSchema,
  csrfToken: z.string().min(20),
  expiresAt: z.string().datetime({ offset: true }),
  absoluteExpiresAt: z.string().datetime({ offset: true })
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const profileUpdateRequestSchema = z.object({
  displayName: z
    .string()
    .trim()
    .refine((value) => Array.from(value).length >= 1 && Array.from(value).length <= 64, {
      message: "显示名称长度需要在 1 至 64 个字符之间"
    })
});
export type ProfileUpdateRequest = z.infer<typeof profileUpdateRequestSchema>;

export const passwordChangeRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z
    .string()
    .refine((value) => Array.from(value).length >= 10 && Array.from(value).length <= 128, {
      message: "密码长度需要在 10 至 128 个字符之间"
    })
});
export type PasswordChangeRequest = z.infer<typeof passwordChangeRequestSchema>;

export const profileUpdateResponseSchema = z.object({
  user: authUserSchema
});
export type ProfileUpdateResponse = z.infer<typeof profileUpdateResponseSchema>;

export const authAuditEventSchema = z.object({
  id: z.string().uuid(),
  action: z.string().min(1),
  targetType: z.enum(["user", "product", "asset", "job", "output"]).nullable(),
  targetId: z.string().uuid().nullable(),
  result: z.enum(["success", "failure"]),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime({ offset: true })
});
export type AuthAuditEvent = z.infer<typeof authAuditEventSchema>;

export const authAuditPageSchema = z.object({
  items: z.array(authAuditEventSchema),
  nextCursor: z.string().nullable()
});
export type AuthAuditPage = z.infer<typeof authAuditPageSchema>;

export const createUserRequestSchema = z.object({
  username: z.string().trim().min(3).max(32),
  displayName: z.string().trim().min(1).max(80),
  password: z.string().min(10).max(128)
});
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

export const createUserResponseSchema = z.object({
  user: authUserSchema
});
export type CreateUserResponse = z.infer<typeof createUserResponseSchema>;
