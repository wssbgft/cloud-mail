import app from '../hono/hono';
import driveService from '../service/drive-service';
import driveShareService from '../service/drive-share-service';
import userContext from '../security/user-context';
import result from '../model/result';

app.get('/drive/folders', async (c) => {
	const data = await driveService.listFolders(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/drive/list', async (c) => {
	const data = await driveService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/drive/mkdir', async (c) => {
	const data = await driveService.mkdir(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/drive/rename', async (c) => {
	await driveService.rename(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/drive/upload', async (c) => {
	const body = await c.req.parseBody();
	const file = body.file;
	const parentId = Number(body.parentId || 0);
	const data = await driveService.upload(c, file, parentId, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/drive/download', async (c) => {
	const id = Number(c.req.query('id'));
	const inline = c.req.query('inline') === '1';
	return await driveService.download(c, id, inline, userContext.getUserId(c));
});

app.delete('/drive/delete', async (c) => {
	const ids = c.req.query('ids');
	const data = await driveService.remove(c, ids, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/drive/save-share', async (c) => {
	const body = await c.req.json();
	const data = await driveShareService.saveToDrive(c, body, userContext.getUserId(c));
	return c.json(result.ok(data));
});
