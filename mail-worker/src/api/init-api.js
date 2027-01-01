import app from '../hono/hono';
import { dbInit } from '../init/init';

app.get('/init/:secret', async (c) => {
	if (c.req.param('secret') !== c.env.jwt_secret) {
		return c.text('❌ JWT secret mismatch', 403);
	}
	await dbInit.init(c);
	return c.text('success');
})
