import { Router, type RequestHandler } from 'express';
import { LoginRequestSchema, RegisterRequestSchema } from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  loginUser,
  logoutAllUserSessions,
  logoutSession,
  refreshAuthSession,
  registerUser,
  type AuthRuntimeConfig,
} from '../services/auth.service.js';
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  type CookieConfig,
} from '../utils/cookies.js';
import { sendSuccess } from '../utils/http.js';

export interface AuthRouterDeps {
  authConfig: AuthRuntimeConfig;
  cookieConfig: CookieConfig;
  requireAuth: RequestHandler;
  requireCsrfOrigin: RequestHandler;
  authRateLimiter: RequestHandler;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();

  router.post('/register', deps.authRateLimiter, async (req, res) => {
    const input = RegisterRequestSchema.parse(req.body);
    const userAgent = req.header('user-agent') ?? null;
    const result = await registerUser(input, deps.authConfig, userAgent);
    setAuthCookies(res, result.refreshToken, result.csrfToken, deps.cookieConfig);
    sendSuccess(res, 201, result.sessionData);
  });

  router.post('/login', deps.authRateLimiter, async (req, res) => {
    const input = LoginRequestSchema.parse(req.body);
    const userAgent = req.header('user-agent') ?? null;
    const result = await loginUser(input, deps.authConfig, userAgent);
    setAuthCookies(res, result.refreshToken, result.csrfToken, deps.cookieConfig);
    sendSuccess(res, 200, result.sessionData);
  });

  router.post('/refresh', deps.authRateLimiter, deps.requireCsrfOrigin, async (req, res) => {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const userAgent = req.header('user-agent') ?? null;
    try {
      const result = await refreshAuthSession(rawRefresh, deps.authConfig, userAgent);
      setAuthCookies(res, result.refreshToken, result.csrfToken, deps.cookieConfig);
      sendSuccess(res, 200, result.sessionData);
    } catch (err) {
      clearAuthCookies(res, deps.cookieConfig.secure);
      throw err;
    }
  });

  router.post('/logout', deps.requireCsrfOrigin, async (req, res) => {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await logoutSession(rawRefresh);
    clearAuthCookies(res, deps.cookieConfig.secure);
    sendSuccess(res, 200, { loggedOut: true });
  });

  router.post('/logout-all', deps.requireAuth, async (req, res) => {
    if (!req.auth) {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
    }
    const revokedCount = await logoutAllUserSessions(req.auth.userId);
    clearAuthCookies(res, deps.cookieConfig.secure);
    sendSuccess(res, 200, { revokedCount });
  });

  return router;
}
