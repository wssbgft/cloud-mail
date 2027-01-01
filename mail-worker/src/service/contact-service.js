import { eq, and, or, sql, asc } from 'drizzle-orm';
import orm from '../entity/orm';
import contact from '../entity/contact';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

const MAX_CONTACTS = 500;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const contactService = {
	async list(c, userId, keyword = '') {
		const kw = String(keyword || '').trim();
		const conditions = [eq(contact.userId, userId)];
		if (kw) {
			const pattern = `%${kw}%`;
			conditions.push(or(
				sql`${contact.email} COLLATE NOCASE LIKE ${pattern}`,
				sql`${contact.name} COLLATE NOCASE LIKE ${pattern}`
			));
		}
		const list = await orm(c)
			.select()
			.from(contact)
			.where(and(...conditions))
			.orderBy(asc(contact.name), asc(contact.email))
			.limit(MAX_CONTACTS);
		return { list, total: list.length };
	},

	async add(c, userId, params) {
		const email = String(params.email || '').trim().toLowerCase();
		const name = String(params.name || '').trim();
		if (!EMAIL_RE.test(email)) {
			throw new BizError(t('contactInvalidEmail'));
		}
		const exist = await orm(c)
			.select({ contactId: contact.contactId })
			.from(contact)
			.where(and(eq(contact.userId, userId), sql`${contact.email} COLLATE NOCASE = ${email}`))
			.get();
		if (exist) {
			throw new BizError(t('contactExists'));
		}
		const { count } = await orm(c)
			.select({ count: sql`count(*)` })
			.from(contact)
			.where(eq(contact.userId, userId))
			.get();
		if (Number(count) >= MAX_CONTACTS) {
			throw new BizError(t('contactLimit', { count: MAX_CONTACTS }));
		}
		return await orm(c).insert(contact).values({ userId, email, name }).returning().get();
	},

	async update(c, userId, params) {
		const contactId = Number(params.contactId);
		const email = String(params.email || '').trim().toLowerCase();
		const name = String(params.name || '').trim();
		if (!EMAIL_RE.test(email)) {
			throw new BizError(t('contactInvalidEmail'));
		}
		const exist = await orm(c)
			.select({ contactId: contact.contactId })
			.from(contact)
			.where(and(
				eq(contact.userId, userId),
				sql`${contact.email} COLLATE NOCASE = ${email}`,
				sql`${contact.contactId} != ${contactId}`
			))
			.get();
		if (exist) {
			throw new BizError(t('contactExists'));
		}
		const row = await orm(c)
			.update(contact)
			.set({ email, name })
			.where(and(eq(contact.contactId, contactId), eq(contact.userId, userId)))
			.returning({ contactId: contact.contactId })
			.get();
		if (!row) {
			throw new BizError(t('contactNotFound'));
		}
	},

	async del(c, userId, contactId) {
		await orm(c)
			.delete(contact)
			.where(and(eq(contact.contactId, Number(contactId)), eq(contact.userId, userId)))
			.run();
	}
};

export default contactService;
