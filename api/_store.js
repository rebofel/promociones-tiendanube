import { Redis } from '@upstash/redis';

const url   = String(process.env.UPSTASH_REDIS_REST_URL || '').trim();
const token = String(process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

let redis = null;
if (url && token) {
  try { redis = new Redis({ url, token }); }
  catch (e) { console.error('[STORE] init error', e?.message); }
}

export const store = {
  async get(key) {
    try {
      if (!redis) return null;
      const v = await redis.get(key);
      if (!v) return null;
      if (typeof v === 'string') { try { return JSON.parse(v) } catch { return v } }
      return v;
    } catch (e) {
      console.error('[STORE.get] error', e?.message);
      return null;
    }
  },
  async set(key, value, opts = {}) {
    try {
      if (!redis) throw new Error('redis not configured');
      // Soporta TTL: opts.ex = segundos
      return await redis.set(key, JSON.stringify(value), opts.ex ? { ex: opts.ex } : undefined);
    } catch (e) {
      console.error('[STORE.set] error', e?.message);
      throw e;
    }
  }
};
