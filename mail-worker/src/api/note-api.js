import app from '../hono/hono';
import noteService from '../service/note-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/note/list', async (c) => {
	const data = await noteService.list(c, userContext.getUserId(c), c.req.query('keyword'));
	return c.json(result.ok(data));
});

app.get('/note/detail', async (c) => {
	const data = await noteService.get(c, userContext.getUserId(c), c.req.query('id'));
	return c.json(result.ok(data));
});

app.post('/note/add', async (c) => {
	const data = await noteService.add(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok(data));
});

app.put('/note/update', async (c) => {
	await noteService.update(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok());
});

app.put('/note/pin', async (c) => {
	await noteService.togglePin(c, userContext.getUserId(c), (await c.req.json()).noteId);
	return c.json(result.ok());
});

app.delete('/note/delete', async (c) => {
	await noteService.del(c, userContext.getUserId(c), c.req.query('id'));
	return c.json(result.ok());
});
