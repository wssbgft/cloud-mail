import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const note = sqliteTable('note', {
	noteId: integer('note_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	title: text('title').notNull(),
	content: text('content').notNull().default(''),
	color: text('color').notNull().default('green'),
	pinned: integer('pinned').notNull().default(0),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export default note;
