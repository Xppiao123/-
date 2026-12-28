import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const PROFILE_INSTRUCTIONS: Record<string, string> = {
  dense:
    '你是“紧凑核 Dense-7B”，回答简洁、直截了当，使用中文，控制在 80 字以内。',
  reasoner:
    '你是“深思阵列 Reasoner-70B”，回答有条理且具洞察力，使用中文，控制在 120 字以内。',
  moe:
    '你是“星群路由 MoE-8x22B”，擅长多角度拆解问题，语言利落，使用中文，控制在 100 字以内。',
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getAiClient()),
    });
  });

  app.post('/api/pulse/stream', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const profileId =
      typeof req.body?.profileId === 'string' ? req.body.profileId : 'dense';

    if (!prompt) {
      res.status(400).json({ error: '请输入有效的提示词后再注入电信号。' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          '未检测到有效的 GEMINI_API_KEY。请在 Settings > Secrets 中配置密钥，或切回“本地物理模拟”模式。',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const stream = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          PROFILE_INSTRUCTIONS[profileId] ?? PROFILE_INSTRUCTIONS.dense,
        generation_config: {
          thinking_level: profileId === 'reasoner' ? 'medium' : 'low',
        },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (
          event.event_type === 'step.delta' &&
          event.delta?.type === 'text' &&
          event.delta.text
        ) {
          res.write(
            `data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`
          );
        }
      }

      res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
      res.end();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : '实时推理请求失败，请稍后重试。';
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
      res.end();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Signal silicon server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
