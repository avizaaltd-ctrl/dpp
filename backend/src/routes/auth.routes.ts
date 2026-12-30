import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { UserRepository } from '../db/repositories/userRepository.js';
import { isPlatformAdminEmail } from '../domain/rbac.js';
import { authenticateRequired, signAccessToken } from '../middleware/auth.js';

const RegisterTenantSchema = z.object({
  tenantName: z.string().min(2).max(200),
  tenantSlug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'tenantSlug must be lowercase alphanumeric and hyphens'),
  eoriNumber: z.string().max(64).optional().nullable(),
  adminEmail: z.string().email(),
  password: z.string().min(8).max(128),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export function createAuthRouter(userRepo: UserRepository, env: AppEnv): Router {
  const router = Router();

  router.post('/register-tenant', async (req, res, next) => {
    try {
      const body = RegisterTenantSchema.parse(req.body);
      const { tenant, user } = await userRepo.createTenantWithAdmin(body);
      const isPlatformAdmin =
        user.role === 'PLATFORM_ADMIN' ||
        isPlatformAdminEmail(user.email, env.PLATFORM_ADMIN_EMAILS);

      const token = signAccessToken(
        {
          sub: user.id,
          tenantId: user.tenantId,
          role: user.role,
          accessTier: user.accessTier,
          email: user.email,
          organizationName: user.organizationName,
        },
        env,
      );

      res.status(201).json({
        token,
        tenant,
        user: {
          id: user.id,
          tenantId: user.tenantId,
          email: user.email,
          role: user.role,
          accessTier: user.accessTier,
          organizationName: user.organizationName,
          isPlatformAdmin,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const body = LoginSchema.parse(req.body);
      const user = await userRepo.findByEmail(body.email);

      if (!user || !(await userRepo.verifyPassword(user, body.password))) {
        res.status(401).json({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        });
        return;
      }

      if (!user.isVerified) {
        res.status(403).json({
          error: 'ACCOUNT_NOT_VERIFIED',
          message: 'Account accreditation has not been verified yet.',
        });
        return;
      }

      const isPlatformAdmin =
        user.role === 'PLATFORM_ADMIN' ||
        isPlatformAdminEmail(user.email, env.PLATFORM_ADMIN_EMAILS);

      const token = signAccessToken(
        {
          sub: user.id,
          tenantId: user.tenantId,
          role: user.role,
          accessTier: user.accessTier,
          email: user.email,
          organizationName: user.organizationName,
        },
        env,
      );

      res.json({
        token,
        user: {
          id: user.id,
          tenantId: user.tenantId,
          email: user.email,
          role: user.role,
          accessTier: user.accessTier,
          organizationName: user.organizationName,
          isPlatformAdmin,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', authenticateRequired(env), (req, res) => {
    res.json({
      user: {
        id: req.auth.userId,
        tenantId: req.auth.tenantId,
        email: req.auth.email,
        role: req.auth.role,
        accessTier: req.auth.accessTier,
        organizationName: req.auth.organizationName,
        isPlatformAdmin: Boolean(req.auth.isPlatformAdmin),
      },
    });
  });

  router.post('/change-password', authenticateRequired(env), async (req, res, next) => {
    try {
      if (!req.auth.userId || !req.auth.email) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Password change requires interactive user sign-in.' });
        return;
      }
      const body = ChangePasswordSchema.parse(req.body);
      const user = await userRepo.findByEmail(req.auth.email);
      if (!user || !(await userRepo.verifyPassword(user, body.currentPassword))) {
        res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Current password is incorrect.' });
        return;
      }
      await userRepo.updatePassword(user.id, body.newPassword);
      res.json({ updated: true, message: 'Password updated successfully.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
