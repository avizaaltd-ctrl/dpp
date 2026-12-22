import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { PassportRepository } from '../db/repositories/passportRepository.js';
import { authenticateOptional } from '../middleware/auth.js';
import type { ExternalLlmClient } from '../services/llmClient.js';
import { validateGs1Segments } from '../services/qrService.js';
import { answerRepairDisposalQuestion } from '../services/repairChatService.js';

const ChatRequestSchema = z.object({
  message: z.string().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(1500),
      }),
    )
    .max(12)
    .optional(),
});

export function createChatRouter(
  passportRepo: PassportRepository,
  llmClient: ExternalLlmClient,
  env: AppEnv,
): Router {
  const router = Router();

  router.post(
    '/passports/:gtin/:batch/:serial/chat',
    authenticateOptional(env),
    async (req, res, next) => {
      try {
        const gtin = String(req.params.gtin);
        const batch = String(req.params.batch);
        const serial = String(req.params.serial);
        const check = validateGs1Segments(gtin, batch, serial);
        if (!check.valid) {
          res.status(400).json({ error: 'INVALID_GS1_LINK', message: check.message });
          return;
        }

        const body = ChatRequestSchema.parse(req.body);
        const passport = await passportRepo.findPublishedByGs1(gtin, batch, serial);
        if (!passport) {
          res.status(404).json({
            error: 'PASSPORT_NOT_FOUND',
            message: 'Published battery passport not found.',
          });
          return;
        }

        // Strict SQL + serializer RBAC filter before passing context to LLM
        const authorizedFields = await passportRepo.getFieldsForCaller(
          passport.tenantId,
          passport.id,
          req.auth,
          { includeDormant: false },
        );

        const chatResponse = await answerRepairDisposalQuestion({
          passport,
          fields: authorizedFields,
          auth: req.auth,
          message: body.message,
          history: body.history,
          llmClient,
        });

        res.json(chatResponse);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
