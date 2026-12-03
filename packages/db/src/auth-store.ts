import {
  Prisma,
  type AuditResult,
  type AuditTargetType,
  type UserRole,
  type UserStatus
} from "@prisma/client";
import type { DatabaseClient } from "./index.js";

export type AuthUserRecord = {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  passwordExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SessionRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  csrfTokenHash: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  user: AuthUserRecord;
};

export type AuditInput = {
  actorUserId: string | null;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  result: AuditResult;
  metadata?: Record<string, unknown>;
};

export type AuditRecord = {
  id: string;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  result: AuditResult;
  metadata: Prisma.JsonValue;
  createdAt: Date;
};

function toUserRecord(row: {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  passwordExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): AuthUserRecord {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    passwordHash: row.passwordHash,
    role: row.role,
    status: row.status,
    mustChangePassword: row.mustChangePassword,
    passwordExpiresAt: row.passwordExpiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export class PrismaAuthStore {
  readonly #database: DatabaseClient;

  constructor(database: DatabaseClient) {
    this.#database = database;
  }

  async findUserByUsername(username: string): Promise<AuthUserRecord | null> {
    const row = await this.#database.user.findUnique({
      where: { username: username.toLowerCase() }
    });
    return row === null ? null : toUserRecord(row);
  }

  async findUserById(userId: string): Promise<AuthUserRecord | null> {
    const row = await this.#database.user.findUnique({
      where: { id: userId }
    });
    return row === null ? null : toUserRecord(row);
  }

  async countEnabledAdmins(): Promise<number> {
    return this.#database.user.count({
      where: {
        role: "admin",
        status: "active"
      }
    });
  }

  async createUser(input: {
    username: string;
    displayName: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<AuthUserRecord> {
    const row = await this.#database.user.create({
      data: {
        username: input.username.toLowerCase(),
        displayName: input.displayName,
        passwordHash: input.passwordHash,
        role: input.role,
        status: "active"
      }
    });
    return toUserRecord(row);
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    csrfTokenHash: string;
    lastSeenAt: Date;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    const row = await this.#database.session.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        lastSeenAt: input.lastSeenAt,
        expiresAt: input.expiresAt
      },
      include: { user: true }
    });

    return {
      ...row,
      user: toUserRecord(row.user)
    };
  }

  async findSessionByTokenHash(
    tokenHash: string
  ): Promise<SessionRecord | null> {
    const row = await this.#database.session.findUnique({
      where: { tokenHash },
      include: { user: true }
    });
    return row === null
      ? null
      : {
          ...row,
          user: toUserRecord(row.user)
        };
  }

  async touchSession(
    sessionId: string,
    lastSeenAt: Date,
    expiresAt: Date
  ): Promise<void> {
    await this.#database.session.update({
      where: { id: sessionId },
      data: { lastSeenAt, expiresAt }
    });
  }

  async revokeSession(sessionId: string, revokedAt: Date): Promise<void> {
    await this.#database.session.updateMany({
      where: {
        id: sessionId,
        revokedAt: null
      },
      data: { revokedAt }
    });
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<void> {
    await this.#database.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt }
    });
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionId: string,
    revokedAt: Date
  ): Promise<void> {
    await this.#database.session.updateMany({
      where: {
        userId,
        id: { not: currentSessionId },
        revokedAt: null
      },
      data: { revokedAt }
    });
  }

  async updateDisplayName(
    userId: string,
    displayName: string
  ): Promise<AuthUserRecord> {
    const row = await this.#database.user.update({
      where: { id: userId },
      data: { displayName }
    });
    return toUserRecord(row);
  }

  async updatePassword(
    userId: string,
    passwordHash: string
  ): Promise<AuthUserRecord> {
    const row = await this.#database.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: false,
        passwordExpiresAt: null
      }
    });
    return toUserRecord(row);
  }

  async listAuditEventsForUser(
    userId: string,
    limit: number
  ): Promise<AuditRecord[]> {
    const rows = await this.#database.auditEvent.findMany({
      where: {
        OR: [
          { actorUserId: userId },
          {
            targetType: "user",
            targetId: userId
          }
        ]
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit
    });

    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      result: row.result,
      metadata: row.metadataJson,
      createdAt: row.createdAt
    }));
  }

  async appendAudit(input: AuditInput): Promise<void> {
    await this.#database.auditEvent.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        result: input.result,
        metadataJson: (input.metadata ?? {}) as Prisma.InputJsonValue
      }
    });
  }
}
