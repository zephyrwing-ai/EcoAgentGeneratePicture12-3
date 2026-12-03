import { z } from "zod";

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
  expiresAt: z.string().datetime({ offset: true })
});
export type AuthSession = z.infer<typeof authSessionSchema>;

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
