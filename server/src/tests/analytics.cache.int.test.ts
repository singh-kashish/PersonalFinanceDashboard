import request from 'supertest';
import app from '../app';
import prisma from '../infra/prisma';
import { getRedis } from '../infra/redis';
import { generateAccessToken } from '../utils/jwt';
import bcrypt from 'bcryptjs';
import { getUserAnalyticsVersion } from '../utils/redis/analyticsCacheVersion';

describe('Analytics cache integration tests', () => {
  let user1Token: string;
  let user2Token: string;
  let user1Id: number;
  let user2Id: number;

  const cleanupUserKeys = async (userId: number) => {
    const client = getRedis();
    const version = await getUserAnalyticsVersion(userId);
    const pattern = `analytics:*:v${version}:user:${userId}:*`;
    const keys = await client.keys(pattern);
    if (keys.length > 0) {
      await client.del(keys);
    }
  };

  beforeEach(async () => {
    const hashedPassword = await bcrypt.hash('test123', 10);
    const user1 = await prisma.user.create({
      data: { email: `u1_${Date.now()}_${Math.random()}@test.com`, password: hashedPassword },
    });
    user1Id = user1.id;
    user1Token = generateAccessToken({ userId: user1.id, email: user1.email });

    const user2 = await prisma.user.create({
      data: { email: `u2_${Date.now()}_${Math.random()}@test.com`, password: hashedPassword },
    });
    user2Id = user2.id;
    user2Token = generateAccessToken({ userId: user2.id, email: user2.email });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  afterEach(async () => {
    await cleanupUserKeys(user1Id);
    await cleanupUserKeys(user2Id);
  });

  describe('Summary cache', () => {
    it('first call caches, second call served from cache with s2 schema', async () => {
      const res1 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.status).toBe(200);

      const client = getRedis();
      const version = await getUserAnalyticsVersion(user1Id);
      const keys = await client.keys(`analytics:s2:v${version}:user:${user1Id}:summary:*`);
      expect(keys.length).toBe(1);

      const res2 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.status).toBe(200);
      expect(res2.body.data.totalIncome).toBe(res1.body.data.totalIncome);
      expect(res2.body.data.totalExpense).toBe(res1.body.data.totalExpense);
      expect(res2.body.data.balance).toBe(res1.body.data.balance);
    });

    it('create transaction invalidates cache', async () => {
      const res1 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.body.data.totalIncome).toBe('0.00');

      await request(app)
        .post('/transactions')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ amount: '100.00', type: 'INCOME', category: 'A', date: new Date().toISOString() });

      const res2 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.body.data.totalIncome).toBe('100.00');
    });

    it('update transaction invalidates cache', async () => {
      const create = await request(app)
        .post('/transactions')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ amount: '100.00', type: 'INCOME', category: 'A', date: new Date().toISOString() });
      const txId = create.body.data.id;

      const res1 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.body.data.totalIncome).toBe('100.00');

      await request(app)
        .patch(`/transactions/${txId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ amount: '200.00' });

      const res2 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.body.data.totalIncome).toBe('200.00');
    });

    it('delete transaction invalidates cache', async () => {
      const create = await request(app)
        .post('/transactions')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ amount: '100.00', type: 'INCOME', category: 'A', date: new Date().toISOString() });
      const txId = create.body.data.id;

      const res1 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.body.data.totalIncome).toBe('100.00');

      await request(app)
        .delete(`/transactions/${txId}`)
        .set('Authorization', `Bearer ${user1Token}`);

      const res2 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.body.data.totalIncome).toBe('0.00');
    });

    it('per-user isolation', async () => {
      await request(app)
        .post('/transactions')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ amount: '100.00', type: 'INCOME', category: 'A', date: new Date().toISOString() });

      const res1 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.body.data.totalIncome).toBe('100.00');

      const res2 = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user2Token}`);
      expect(res2.body.data.totalIncome).toBe('0.00');
    });

    it('stale old-shape entry is ignored', async () => {
      const client = getRedis();
      const version = await getUserAnalyticsVersion(user1Id);
      // Insert old-format cache with number-shaped data
      const oldKey = `analytics:v${version}:user:${user1Id}:summary:from:2024-01-01T00:00:00.000Z:to:2024-12-31T23:59:59.000Z:type:ALL`;
      await client.set(oldKey, JSON.stringify({
        totalIncome: 100.5,   // number, not string
        totalExpense: 50.0,
        balance: 50.5,
        recentTransactions: []
      }), { EX: 120 });

      const res = await request(app)
        .get('/analytics/summary')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res.status).toBe(200);
      // Response should be fresh string-shaped data, not the old cached numbers
      expect(typeof res.body.data.totalIncome).toBe('string');
      expect(res.body.data.totalIncome).toBe('0.00');
    });
  });

  describe('Categories cache', () => {
    it('first call caches with s2 schema', async () => {
      const res1 = await request(app)
        .get('/analytics/categories')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.status).toBe(200);

      const client = getRedis();
      const version = await getUserAnalyticsVersion(user1Id);
      const keys = await client.keys(`analytics:s2:v${version}:user:${user1Id}:categories:*`);
      expect(keys.length).toBe(1);

      const res2 = await request(app)
        .get('/analytics/categories')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.body.data.categories).toEqual(res1.body.data.categories);
    });
  });

  describe('Monthly cache', () => {
    it('first call caches with s2 schema', async () => {
      const res1 = await request(app)
        .get('/analytics/monthly')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.status).toBe(200);

      const client = getRedis();
      const version = await getUserAnalyticsVersion(user1Id);
      const keys = await client.keys(`analytics:s2:v${version}:user:${user1Id}:monthly:*`);
      expect(keys.length).toBe(1);

      const res2 = await request(app)
        .get('/analytics/monthly')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.body.data.monthly).toEqual(res1.body.data.monthly);
    });
  });

  describe('Category trends cache', () => {
    it('first call caches with s2 schema', async () => {
      const res1 = await request(app)
        .get('/analytics/category-trends')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res1.status).toBe(200);

      const client = getRedis();
      const version = await getUserAnalyticsVersion(user1Id);
      const keys = await client.keys(`analytics:s2:v${version}:user:${user1Id}:category-trends:*`);
      expect(keys.length).toBe(1);

      const res2 = await request(app)
        .get('/analytics/category-trends')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res2.body.data).toEqual(res1.body.data);
    });
  });
});
