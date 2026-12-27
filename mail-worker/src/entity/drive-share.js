import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const driveShare = sqliteTable('drive_share', {
	shareId: integer('share_id').primaryKey({ autoIncrement: true }),
	code: text('code').notNull().unique(),
	driveId: integer('drive_id').notNull(),
	userId: integer('user_id').notNull(),
	downloadCount: integer('download_count').notNull().default(0),
	password: text('password').notNull().default(''),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export default driveShare;
