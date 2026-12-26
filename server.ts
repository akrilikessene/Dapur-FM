import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({limit: '2mb'}));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ok: true});
});

app.post('/api/analyze', async (req, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'API key Gemini belum dikonfigurasi di Settings > Secrets. Fitur kasir offline tetap berjalan penuh.',
      });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const summary = req.body?.summary;

    if (!question) {
      res.status(400).json({error: 'Pertanyaan analisis tidak boleh kosong.'});
      return;
    }

    if (!summary || typeof summary !== 'object') {
      res.status(400).json({error: 'Data ringkasan keuangan tidak valid.'});
      return;
    }

    const sanitizedPayload = JSON.stringify(summary).slice(0, 24000);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Anda adalah konsultan manajemen keuangan dan operasional UMKM kuliner spesialis usaha dimsum di Indonesia (Dapur FM). ' +
        'Jawab dalam Bahasa Indonesia yang jelas, ringkas, taktis, dan berbasis angka nyata dari data kasir yang diberikan. ' +
        'Gunakan struktur poin singkat (Ringkasan Temuan, Akar Masalah/Peluang, dan 3 Langkah Aksi Konkret). ' +
        'Jangan mengarang angka yang tidak ada di data; jika data transaksi masih sedikit, jelaskan keterbatasannya dan tetap beri panduan praktis.',
      input:
        `Berikut ringkasan data operasional & keuangan Dapur FM:\n${sanitizedPayload}\n\n` +
        `Pertanyaan Owner:\n${question}`,
      generation_config: {
        thinking_level: 'high',
      },
      store: false,
    });

    const thoughtParts: string[] = [];
    if (Array.isArray(interaction.steps)) {
      for (const step of interaction.steps) {
        if (step.type === 'thought' && Array.isArray(step.summary)) {
          const text = step.summary
            .filter((block): block is {type: 'text'; text: string} => block.type === 'text' && typeof block.text === 'string')
            .map((block) => block.text)
            .join('\n')
            .trim();
          if (text) thoughtParts.push(text);
        }
      }
    }

    const answer = interaction.output_text?.trim() || 'Tidak ada jawaban yang dihasilkan. Silakan coba pertanyaan lain.';

    res.json({
      answer,
      thoughtSummary: thoughtParts.join('\n\n'),
      model: 'gemini-helium',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan analisis.';
    const lower = message.toLowerCase();
    let status = 500;
    let userMessage = 'Terjadi kendala saat menganalisis data. Silakan coba lagi sebentar.';

    if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
      status = 403;
      userMessage = 'API key tidak valid atau belum memiliki akses. Periksa pengaturan di Settings > Secrets.';
    } else if (lower.includes('resource_exhausted') || lower.includes('429')) {
      status = 429;
      userMessage = 'Kuota permintaan sedang penuh. Tunggu beberapa saat lalu coba kembali.';
    }

    console.error('[api/analyze]', message);
    res.status(status).json({error: userMessage});
  }
});

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || (fs.existsSync(path.join(distDir, 'index.html')) && process.env.npm_lifecycle_event === 'start');

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({error: 'Endpoint tidak ditemukan.'});
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dapur FM server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
