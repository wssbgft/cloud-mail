import app from '../hono/hono';
import driveShareService from '../service/drive-share-service';
import userContext from '../security/user-context';
import result from '../model/result';

app.post('/drive/share', async (c) => {
	const body = await c.req.json();
	const data = await driveShareService.create(c, body, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/drive-share/info', async (c) => {
	const data = await driveShareService.info(c, c.req.query('code'), c.req.query('pwd'));
	return c.json(result.ok(data));
});

app.get('/drive-share/download', async (c) => {
	const inline = c.req.query('inline') === '1';
	return await driveShareService.download(c, c.req.query('code'), inline, c.req.query('id'), c.req.query('pwd'));
});
