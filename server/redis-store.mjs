import { createClient } from 'redis';
import { dailyWindow } from './store.mjs';

const FEEDBACK_SEQ_KEY = 'saybetter:{feedback}:seq';
const FEEDBACK_IDS_KEY = 'saybetter:{feedback}:ids';
const CONNECT_WAIT_MS = 5000;
const HEALTH_TIMEOUT_MS = 2000;

const feedbackItemKey = (id) => `saybetter:{feedback}:item:${id}`;

const TAKE_DAILY_SCRIPT = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
local amount = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
if used + amount > limit then
  return {0, used}
end
local nextUsed = redis.call('INCRBY', KEYS[1], amount)
if used == 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
end
return {1, nextUsed}
`;

const ADD_FEEDBACK_SCRIPT = `
local id = redis.call('INCR', KEYS[1])
local itemKey = KEYS[2] .. id
redis.call('HSET', itemKey, 'created_at', ARGV[1], 'helpful', ARGV[2], 'note', ARGV[3], 'source', ARGV[4], 'target', ARGV[5], 'category', ARGV[6])
redis.call('SADD', KEYS[3], tostring(id))
return id
`;

const UPDATE_FEEDBACK_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  return 0
end
redis.call('HSET', KEYS[1], 'note', ARGV[1])
return 1
`;

// Shared store backed by Redis. Every API server that uses the same REDIS_URL shares these values.
export async function createRedisStore(redisUrl) {
  const client = createClient({
    url: redisUrl,
    // Reject commands during an outage instead of waiting. Each request must fail closed.
    disableOfflineQueue: true,
    socket: {
      connectTimeout: CONNECT_WAIT_MS,
      reconnectStrategy: (retries) => Math.min(250 * (retries + 1), 2000),
    },
  });
  // The client emits one error for each failed reconnect attempt. Request handlers report failures.
  let lastError;
  client.on('error', (error) => {
    lastError = error;
  });

  // The client keeps retrying on its own, so cap the wait at startup and stop it on failure.
  const connecting = (async () => {
    await client.connect();
    await client.ping();
  })();
  let timer;
  try {
    await Promise.race([
      connecting,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(lastError || new Error('Redis connection timed out.')), CONNECT_WAIT_MS);
      }),
    ]);
  } catch (error) {
    connecting.catch(() => {});
    client.destroy();
    throw error;
  } finally {
    clearTimeout(timer);
  }

  return {
    kind: 'redis',

    async isHealthy() {
      if (!client.isReady) return false;
      let timer;
      try {
        const reply = await Promise.race([
          client.ping(),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Redis health check timed out.')), HEALTH_TIMEOUT_MS);
          }),
        ]);
        return reply === 'PONG';
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    },

    async takeDaily(name, limit, amount, now = Date.now()) {
      const { day, retryAfterSeconds } = dailyWindow(now);
      const key = `saybetter:daily:${name}:${day}`;
      // Keep the key a little past midnight so a slow clock never ends a day early. The day is in the key.
      const ttlSeconds = retryAfterSeconds + 3600;
      const result = await client.eval(TAKE_DAILY_SCRIPT, {
        keys: [key],
        arguments: [String(amount), String(limit), String(ttlSeconds)],
      });
      return { allowed: Number(result?.[0]) === 1, retryAfterSeconds };
    },

    async addFeedback({ helpful, note = '', source = 'builtin', target = '', category = '' }) {
      const id = await client.eval(ADD_FEEDBACK_SCRIPT, {
        keys: [FEEDBACK_SEQ_KEY, 'saybetter:{feedback}:item:', FEEDBACK_IDS_KEY],
        arguments: [new Date().toISOString(), helpful ? '1' : '0', note, source, target, category],
      });
      return Number(id);
    },

    async updateFeedbackNote(id, note) {
      const changed = await client.eval(UPDATE_FEEDBACK_SCRIPT, {
        keys: [feedbackItemKey(id)],
        arguments: [note],
      });
      return Number(changed) === 1;
    },

    async listFeedback() {
      const ids = await client.sMembers(FEEDBACK_IDS_KEY);
      const entries = [];
      for (const rawId of ids) {
        const fields = await client.hGetAll(feedbackItemKey(rawId));
        if (!fields?.created_at) continue;
        entries.push({
          id: Number(rawId),
          created_at: fields.created_at,
          helpful: fields.helpful === '1',
          note: fields.note || '',
          source: fields.source || 'builtin',
          target: fields.target || '',
          category: fields.category || '',
        });
      }
      entries.sort((a, b) => a.id - b.id);
      return entries;
    },

    async close() {
      try {
        await client.close();
      } catch {
        client.destroy();
      }
    },
  };
}
