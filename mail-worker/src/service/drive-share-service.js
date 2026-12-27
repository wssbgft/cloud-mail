import orm from '../entity/orm';
import drive from '../entity/drive';
import driveShare from '../entity/drive-share';
import { and, eq } from 'drizzle-orm';
import r2Service from './r2-service';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import driveService, { KV_MAX_FILE_SIZE, OBJ_MAX_FILE_SIZE } from './drive-service';
import { v4 as uuidv4 } from 'uuid';

function contentDisposition(dispositionType, filename) {
	const safeAscii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
	return `${dispositionType}; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function makeCode(len = 16) {
	const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	const bytes = crypto.getRandomValues(new Uint8Array(len));
	let out = '';
	for (const b of bytes) out += chars[b % chars.length];
	return out;
}

const driveShareService = {

	async findFileByCode(c, code) {
		code = String(code || '').trim();
		if (!code || code.length > 64) {
			throw new BizError(t('shareNotFound'), 404);
		}
		const share = await orm(c).select().from(driveShare).where(eq(driveShare.code, code)).get();
		if (!share) {
			throw new BizError(t('shareNotFound'), 404);
		}
		const row = await orm(c).select().from(drive).where(eq(drive.driveId, share.driveId)).get();
		if (!row || row.isFolder === 1 || !row.storageKey) {
			throw new BizError(t('shareNotFound'), 404);
		}
		return { share, row };
	},

	async create(c, driveId, userId) {
		driveId = Number(driveId);
		if (!Number.isInteger(driveId) || driveId <= 0) {
			throw new BizError(t('driveFileRequired'));
		}
		const row = await orm(c).select().from(drive).where(and(eq(drive.driveId, driveId), eq(drive.userId, userId))).get();
		if (!row || row.isFolder === 1 || !row.storageKey) {
			throw new BizError(t('driveFileNotExist'), 404);
		}

		const exist = await orm(c).select().from(driveShare).where(
			and(eq(driveShare.driveId, driveId), eq(driveShare.userId, userId))
		).get();
		if (exist) {
			return { code: exist.code, createTime: exist.createTime };
		}

		let code = makeCode();
		for (let i = 0; i < 5; i++) {
			const dup = await orm(c).select({ shareId: driveShare.shareId }).from(driveShare).where(eq(driveShare.code, code)).get();
			if (!dup) break;
			code = makeCode();
		}

		const created = await orm(c).insert(driveShare).values({
			code,
			driveId,
			userId
		}).returning({ code: driveShare.code, createTime: driveShare.createTime }).get();

		return created;
	},

	async info(c, code) {
		const { share, row } = await this.findFileByCode(c, code);
		return {
			code: share.code,
			name: row.name,
			size: row.size || 0,
			mimeType: row.mimeType || 'application/octet-stream',
			createTime: row.createTime,
			downloadCount: share.downloadCount || 0,
			shareTime: share.createTime
		};
	},

	async download(c, code, inline) {
		const { share, row } = await this.findFileByCode(c, code);
		const obj = await r2Service.getObj(c, row.storageKey);
		if (!obj || !obj.body) {
			throw new BizError(t('driveFileMissing'), 404);
		}

		await c.env.db.prepare('UPDATE drive_share SET download_count = download_count + 1 WHERE share_id = ?')
			.bind(share.shareId).run();

		const headers = {
			'Content-Type': row.mimeType || obj.httpMetadata?.contentType || 'application/octet-stream',
			'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', row.name),
			'Cache-Control': 'public, max-age=3600'
		};

		return new Response(obj.body, { status: 200, headers });
	},

	async saveToDrive(c, code, parentId, userId) {
		const { row } = await this.findFileByCode(c, code);
		const cleanParentId = await driveService.checkParent(c, userId, parentId);

		const storageType = await r2Service.storageType(c);
		const maxSize = storageType === 'KV' ? KV_MAX_FILE_SIZE : OBJ_MAX_FILE_SIZE;
		if ((row.size || 0) > maxSize) {
			throw new BizError(t('driveFileTooLarge', { size: Math.round(maxSize / 1024 / 1024) }));
		}

		const obj = await r2Service.getObj(c, row.storageKey);
		if (!obj || obj.body === null || obj.body === undefined) {
			throw new BizError(t('driveFileMissing'), 404);
		}
		const buff = await new Response(obj.body).arrayBuffer();
		if (buff.byteLength > maxSize) {
			throw new BizError(t('driveFileTooLarge', { size: Math.round(maxSize / 1024 / 1024) }));
		}

		const rawName = row.name || 'file';
		let safeName;
		try {
			safeName = driveService.validateName(rawName);
		} catch (e) {
			safeName = 'file';
		}
		const finalName = await driveService.uniqueFileName(c, userId, cleanParentId, safeName);
		const mimeType = row.mimeType || 'application/octet-stream';
		const storageKey = `drive/${userId}/${uuidv4()}`;

		await r2Service.putObj(c, storageKey, buff, {
			contentType: mimeType,
			contentDisposition: contentDisposition('inline', finalName)
		});

		const saved = await orm(c).insert(drive).values({
			userId,
			name: finalName,
			parentId: cleanParentId,
			isFolder: 0,
			size: buff.byteLength,
			mimeType,
			storageKey
		}).returning({ driveId: drive.driveId, name: drive.name, size: drive.size, parentId: drive.parentId }).get();

		return saved;
	}
};

export default driveShareService;
