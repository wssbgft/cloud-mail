import app from '../hono/hono';
import contactService from '../service/contact-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/contact/list', async (c) => {
	const data = await contactService.list(c, userContext.getUserId(c), c.req.query('keyword'));
	return c.json(result.ok(data));
});

app.post('/contact/add', async (c) => {
	const data = await contactService.add(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok(data));
});

app.put('/contact/update', async (c) => {
	await contactService.update(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok());
});

app.delete('/contact/delete', async (c) => {
	await contactService.del(c, userContext.getUserId(c), c.req.query('id'));
	return c.json(result.ok());
});
