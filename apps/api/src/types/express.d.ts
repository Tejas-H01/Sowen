export interface AuthContext {
  userId: string;
  email: string;
  displayName: string;
  timezone: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
