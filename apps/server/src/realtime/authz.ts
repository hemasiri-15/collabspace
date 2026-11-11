import type { IncomingHttpHeaders } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import type { BoardRepository } from '../boards/repository';
import { sanitizeDisplayName, type Role } from '@collabspace/shared';

export interface Principal {
  /** Stable identity assigned by the server. Never taken from the client. */
  id: string;
  displayName: string;
  role: Role;
}

export interface AuthContext {
  headers: IncomingHttpHeaders;
  address: string;
  boardId: string;
  accessToken: string;
  /** Client-suggested label. Cosmetic only; never an identity or credential. */
  requestedName: string | undefined;
}

export type AuthDecision = { ok: true; principal: Principal } | { ok: false; reason: 'forbidden' };

/**
 * The authorization boundary for joining a board. A real implementation (sessions or tokens,
 * board membership, roles) replaces `LocalDevAuthorizer` without touching the socket code: it
 * decides whether the connection may join this board and with which role (`viewer` connections
 * can read but every write is rejected).
 */
export interface Authorizer {
  authorize(ctx: AuthContext): Promise<AuthDecision>;
}

/**
 * Stage 4 has no accounts. Anyone who can reach the server may join any board as an editor, so
 * this is only safe on a trusted local network (the server binds to loopback by default). The
 * identity is generated here, per connection; the client's name is used as a display label only.
 */
export class LocalDevAuthorizer implements Authorizer {
  async authorize(ctx: AuthContext): Promise<AuthDecision> {
    const id = `u_${randomBytes(6).toString('hex')}`;
    return {
      ok: true,
      principal: {
        id,
        displayName: sanitizeDisplayName(ctx.requestedName, `Guest ${id.slice(2, 6)}`),
        role: 'editor',
      },
    };
  }
}


/** Validates opaque board credentials against their stored SHA-256 hashes. */
export class BoardTokenAuthorizer implements Authorizer {
  constructor(private readonly repo: BoardRepository) {}

  async authorize(ctx: AuthContext): Promise<AuthDecision> {
    const tokenHash = createHash('sha256').update(ctx.accessToken).digest('hex');
    const access = await this.repo.findBoardAccess(tokenHash);

    if (!access || access.boardId !== ctx.boardId) {
      return { ok: false, reason: 'forbidden' };
    }

    const id = `u_${randomBytes(6).toString('hex')}`;
    return {
      ok: true,
      principal: {
        id,
        displayName: sanitizeDisplayName(ctx.requestedName, `Guest ${id.slice(2, 6)}`),
        role: access.role,
      },
    };
  }
}
