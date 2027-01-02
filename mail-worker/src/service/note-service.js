import { eq, and, or, sql, asc, desc } from 'drizzle-orm';
import orm from '../entity/orm';
import note from '../entity/note';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

const MAX_NOTES = 200;
const MAX_TITLE = 100;
const MAX_CONTENT = 50000;
const NOTE_COLORS = ['green', 'purple', 'gold', 'blue', 'red', 'gray'];

function cleanText(v, max) {
	return String(v ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').trim().slice(0, max);
}

const noteService = {

	async list(c, userId, keyword = '') {
		const kw = String(keyword || '').trim();
		const conditions = [eq(note.userId, userId)];
		if (kw) {
			const pattern = `%${kw}%`;
			conditions.push(or(
				sql`${note.title} COLLATE NOCASE LIKE ${pattern}`,
				sql`${note.content} COLLATE NOCASE LIKE ${pattern}`
			));
		}
		const list = await orm(c)
			.select({
				noteId: note.noteId,
				title: note.title,
				content: sql`substr(content, 1, 240)`,
				color: note.color,
				pinned: note.pinned,
				createTime: note.createTime,
				updateTime: note.updateTime
			})
			.from(note)
			.where(and(...conditions))
			.orderBy(desc(note.pinned), desc(note.updateTime), asc(note.noteId))
			.limit(MAX_NOTES)
			.all();
		return { list, total: list.length };
	},

	async get(c, userId, noteId) {
		const row = await orm(c)
			.select()
			.from(note)
			.where(and(eq(note.noteId, Number(noteId)), eq(note.userId, userId)))
			.get();
		if (!row) {
			throw new BizError(t('noteNotFound'), 404);
		}
		return row;
	},

	validate(params) {
		const title = cleanText(params.title, MAX_TITLE);
		const content = cleanText(params.content, MAX_CONTENT);
		if (!title) {
			throw new BizError(t('noteTitleEmpty'));
		}
		const color = NOTE_COLORS.includes(params.color) ? params.color : 'green';
		return { title, content, color };
	},

	async add(c, userId, params) {
		const { title, content, color } = this.validate(params);
		const { count } = await orm(c)
			.select({ count: sql`count(*)` })
			.from(note)
			.where(eq(note.userId, userId))
			.get();
		if (Number(count) >= MAX_NOTES) {
			throw new BizError(t('noteLimit', { count: MAX_NOTES }));
		}
		return await orm(c).insert(note).values({ userId, title, content, color }).returning().get();
	},

	async update(c, userId, params) {
		const noteId = Number(params.noteId);
		const { title, content, color } = this.validate(params);
		const row = await orm(c)
			.update(note)
			.set({ title, content, color, updateTime: sql`CURRENT_TIMESTAMP` })
			.where(and(eq(note.noteId, noteId), eq(note.userId, userId)))
			.returning({ noteId: note.noteId })
			.get();
		if (!row) {
			throw new BizError(t('noteNotFound'), 404);
		}
	},

	async togglePin(c, userId, noteId) {
		const row = await orm(c)
			.select({ pinned: note.pinned }).from(note)
			.where(and(eq(note.noteId, Number(noteId)), eq(note.userId, userId)))
			.get();
		if (!row) {
			throw new BizError(t('noteNotFound'), 404);
		}
		await orm(c)
			.update(note)
			.set({ pinned: row.pinned ? 0 : 1 })
			.where(and(eq(note.noteId, Number(noteId)), eq(note.userId, userId)))
			.run();
	},

	async del(c, userId, noteId) {
		await orm(c)
			.delete(note)
			.where(and(eq(note.noteId, Number(noteId)), eq(note.userId, userId)))
			.run();
	}
};

export default noteService;
