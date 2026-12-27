import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const drive = sqliteTable('drive', {
	driveId: integer('drive_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	name: text('name').notNull(),
	parentId: integer('parent_id').notNull().default(0),
	isFolder: integer('is_folder').notNull().default(0),
	size: integer('size').notNull().default(0),
	mimeType: text('mime_type'),
	storageKey: text('storage_key'),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export default drive;
