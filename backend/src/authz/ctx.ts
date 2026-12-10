// The authorization context every procedure and route works with.
// Built per request by authCtxFromRequest() (backend/src/auth/context.ts).
export type Role = 'admin' | 'member' | 'guest'
export type AuthCtx = { userId: string; role: Role; groupIds: Set<string> }
