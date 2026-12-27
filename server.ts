import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { DEBRIS_CATALOG_TLES, HUBBLE_TLE, ISS_TLE, STARLINK_SHELL_TLES } from './src/fixtures/index.ts';
import { PRESET_MISSIONS } from './src/fixtures/presets.ts';
import { designConstellationMock, sanitizeAndValidateDesign } from './src/lib/ai/architect.ts';
import { generateProposalMarkdownMock } from './src/lib/ai/proposal.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DEMO_FORCE_MOCK = process.env.DEMO_MODE === 'mock';
const HAS_GEMINI_KEY = Boolean(process.env.GEMINI_API_KEY) && !DEMO_FORCE_MOCK;

function getGeminiClient(): GoogleGenAI | null {
  if (!HAS_GEMINI_KEY) return null;
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const DesignRequestSchema = z.object({
  missionGoal: z.string().min(3).max(800),
});

const ProposalRequestSchema = z.object({
  config: z.any(),
  coverage: z.any(),
  constraints: z.any(),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      aiMode: HAS_GEMINI_KEY ? 'live' : 'mock',
      debrisCatalogCount: DEBRIS_CATALOG_TLES.length,
    });
  });

  app.get('/api/presets', (_req, res) => {
    res.json({ presets: PRESET_MISSIONS });
  });

  app.get('/api/tle/:satId', (req, res) => {
    const satId = String(req.params.satId).toLowerCase();
    if (satId === 'iss') return res.json({ data: ISS_TLE });
    if (satId === 'hubble' || satId === 'hst') return res.json({ data: HUBBLE_TLE });
    if (satId === 'starlink') return res.json({ data: STARLINK_SHELL_TLES });
    if (satId === 'debris') return res.json({ data: DEBRIS_CATALOG_TLES });
    return res.status(404).json({ error: `Unknown TLE dataset: ${satId}` });
  });

  app.post('/api/design', async (req, res) => {
    const parsed = DesignRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a mission goal (3–800 characters).' });
    }
    const { missionGoal } = parsed.data;

    const ai = getGeminiClient();
    if (!ai) {
      const mock = designConstellationMock(missionGoal);
      return res.json(mock);
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an astrodynamics mission architect for OrbitWeaver. Design a physics-validated pico/nano/micro-satellite constellation inside LEO bounds (altitude 300-2000 km, inclination 0-98 deg, numSats 1-50, numPlanes 1-10, sensorFOV 10-60 deg, massPerSat 0.5-50 kg, powerPerSat 1-100 W). Give concise engineering reasoning explaining the orbit regime, altitude, plane count, and revisit trade-offs.',
        input: `Design a pico-satellite constellation for this mission goal: "${missionGoal}"`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              orbitType: {
                type: 'string',
                enum: ['SSO', 'LEO-equatorial', 'LEO-polar', 'Walker-Delta'],
              },
              altitude: { type: 'number' },
              inclination: { type: 'number' },
              numSats: { type: 'integer' },
              numPlanes: { type: 'integer' },
              payload: { type: 'string' },
              sensorFOV: { type: 'number' },
              massPerSat: { type: 'number' },
              powerPerSat: { type: 'number' },
              reasoning: { type: 'string' },
            },
            required: [
              'name',
              'orbitType',
              'altitude',
              'inclination',
              'numSats',
              'numPlanes',
              'payload',
              'sensorFOV',
              'massPerSat',
              'powerPerSat',
              'reasoning',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Empty response from Gemini mission architect.' });
      }
      const rawJson = JSON.parse(rawText);
      const { design, adjustments } = sanitizeAndValidateDesign(rawJson, missionGoal);
      return res.json({
        config: {
          id: `mission-${Date.now()}`,
          goal: missionGoal,
          ...design,
          eccentricity: 0.0004,
          phaseFactor: 1,
          adjustments,
          createdAt: new Date().toISOString(),
          aiMode: 'live',
        },
        aiMode: 'live',
      });
    } catch (err) {
      console.error('Gemini /api/design error:', err);
      return res.status(502).json({
        error:
          err instanceof Error
            ? `Mission architect failed: ${err.message}`
            : 'Mission architect upstream error.',
      });
    }
  });

  app.post('/api/proposal', async (req, res) => {
    const parsed = ProposalRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid proposal payload.' });
    }
    const { config, coverage, constraints } = parsed.data;

    const ai = getGeminiClient();
    if (!ai) {
      const markdown = generateProposalMarkdownMock(config, coverage, constraints);
      return res.json({ markdown, aiMode: 'mock' });
    }

    try {
      const baseline = generateProposalMarkdownMock(config, coverage, constraints);
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an aerospace systems engineer writing a polished Markdown mission proposal for a space hackathon judging panel. Keep every exact numeric figure from the provided baseline intact, use crisp tables, and elevate the narrative prose across all 8 sections: Mission Overview, Constellation Design, Orbital Parameters, Coverage Analysis, Constraint Budgets, Risk Assessment, Cost Breakdown, Next Steps.',
        input: `Polish and elevate this verified engineering mission proposal without changing any numbers:\n\n${baseline}`,
        store: false,
      });

      const text = interaction.output_text?.trim() || baseline;
      return res.json({ markdown: text, aiMode: 'live' });
    } catch (err) {
      console.error('Gemini /api/proposal error:', err);
      return res.status(502).json({
        error:
          err instanceof Error
            ? `Proposal generator failed: ${err.message}`
            : 'Proposal generator upstream error.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `OrbitWeaver server listening on http://localhost:${PORT} (AI mode: ${HAS_GEMINI_KEY ? 'LIVE' : 'MOCK'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start OrbitWeaver server:', err);
  process.exit(1);
});
