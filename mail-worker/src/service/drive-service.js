import orm from '../entity/orm';
import drive from '../entity/drive';
import { and, eq, asc, inArray, like, sql } from 'drizzle-orm';
import r2Service from './r2-service';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { v4 as uuidv4 } from 'uuid';
import moderationService from './moderation-service';

export const KV_MAX_FILE_SIZE = 20 * 1024 * 1024;
export const OBJ_MAX_FILE_SIZE = 90 * 1024 * 1024;
const MAX_BATCH_DELETE = 300;

function contentDisposition(dispositionType, filename) {
	const safeAscii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
	return `${dispositionType}; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

const driveService = {

	validateName(name) {
		if (!name || typeof name !== 'string' || !name.trim()) {
			throw new BizError(t('driveNameEmpty'));
		}
		const trimmed = name.trim();
		if (trimmed.length > 200 || /[\/\\]/.test(trimmed) || trimmed === '.' || trimmed === '..' || /[\x00-\x1F]/.test(trimmed)) {
			throw new BizError(t('driveNameInvalid'));
		}
		return trimmed;
	},

	isTextFile(name, mimeType) {
		if (mimeType && (mimeType.startsWith('text/') || ['application/json', 'application/xml', 'application/javascript'].includes(mimeType))) {
			return true;
		}
		return /\.(txt|md|html?|json|csv|xml|js|mjs|ts|css|log|sql|ya?ml|ini|conf|sh|py|java|c|cpp|h|php|go|rs|bat|cmd)$/i.test(name || '');
	},

	async checkParent(c, userId, parentId) {
		parentId = Number(parentId || 0);
		if (!parentId) return 0;
		const row = await orm(c).select().from(drive).where(
			and(eq(drive.driveId, parentId), eq(drive.userId, userId), eq(drive.isFolder, 1))
		).get();
		if (!row) {
			throw new BizError(t('driveFolderNotExist'), 404);
		}
		return row.driveId;
	},

	splitExt(name) {
		const idx = name.lastIndexOf('.');
		if (idx > 0) {
			return { base: name.slice(0, idx), ext: name.slice(idx) };
		}
		return { base: name, ext: '' };
	},

	async findDuplicate(c, userId, parentId, name, excludeId) {
		const conds = [eq(drive.userId, userId), eq(drive.parentId, parentId), eq(drive.name, name)];
		if (excludeId) conds.push(sql`${drive.driveId} != ${excludeId}`);
		return await orm(c).select({ driveId: drive.driveId }).from(drive).where(and(...conds)).get();
	},

	async uniqueFileName(c, userId, parentId, name) {
		const { base, ext } = this.splitExt(name);
		let candidate = name;
		let i = 1;
		while (await this.findDuplicate(c, userId, parentId, candidate)) {
			candidate = `${base} (${i++})${ext}`;
			if (i > 1000) {
				throw new BizError(t('driveDuplicateName'));
			}
		}
		return candidate;
	},

	async breadcrumb(c, userId, parentId) {
		const trail = [];
		let current = Number(parentId || 0);
		let depth = 0;
		while (current && depth < 20) {
			const row = await orm(c).select({ driveId: drive.driveId, name: drive.name, parentId: drive.parentId })
				.from(drive)
				.where(and(eq(drive.driveId, current), eq(drive.userId, userId), eq(drive.isFolder, 1)))
				.get();
			if (!row) break;
			trail.unshift({ driveId: row.driveId, name: row.name });
			current = row.parentId;
			depth++;
		}
		return trail;
	},

	async list(c, params, userId) {
		const parentId = Number(params.parentId || 0);
		const keyword = (params.keyword || '').trim();
		const storageType = await r2Service.storageType(c);

		let conds = [eq(drive.userId, userId)];
		if (keyword) {
			conds.push(like(drive.name, `%${keyword}%`));
		} else {
			await this.checkParent(c, userId, parentId);
			conds.push(eq(drive.parentId, parentId));
		}

		const list = await orm(c).select({
			driveId: drive.driveId,
			name: drive.name,
			parentId: drive.parentId,
			isFolder: drive.isFolder,
			size: drive.size,
			mimeType: drive.mimeType,
			createTime: drive.createTime
		}).from(drive).where(and(...conds))
			.orderBy(asc(sql`CASE WHEN ${drive.isFolder} = 1 THEN 0 ELSE 1 END`), asc(drive.name))
			.limit(500)
			.all();

		const statRow = await c.env.db.prepare(`SELECT COALESCE(SUM(size), 0) as totalSize, COUNT(*) as fileCount FROM drive WHERE user_id = ? AND is_folder = 0`)
			.bind(userId).first();

		const trail = keyword ? [] : await this.breadcrumb(c, userId, parentId);

		return {
			list,
			breadcrumb: trail,
			storageType,
			usedSize: Number(statRow?.totalSize || 0),
			fileCount: Number(statRow?.fileCount || 0)
		};
	},

	async listFolders(c, userId) {
		return await orm(c).select({
			driveId: drive.driveId,
			name: drive.name,
			parentId: drive.parentId
		}).from(drive)
			.where(and(eq(drive.userId, userId), eq(drive.isFolder, 1)))
			.orderBy(asc(drive.name))
			.limit(2000)
			.all();
	},

	async mkdir(c, params, userId) {
		const name = this.validateName(params.name);
		const parentId = await this.checkParent(c, userId, params.parentId);

		if (await this.findDuplicate(c, userId, parentId, name)) {
			throw new BizError(t('driveDuplicateName'));
		}

		const row = await orm(c).insert(drive).values({
			userId,
			name,
			parentId,
			isFolder: 1,
			size: 0
		}).returning({ driveId: drive.driveId }).get();

		return row;
	},

	async rename(c, params, userId) {
		const id = Number(params.id);
		const name = this.validateName(params.name);
		const row = await orm(c).select().from(drive).where(and(eq(drive.driveId, id), eq(drive.userId, userId))).get();
		if (!row) {
			throw new BizError(t('driveFileNotExist'), 404);
		}
		if (await this.findDuplicate(c, userId, row.parentId, name, id)) {
			throw new BizError(t('driveDuplicateName'));
		}
		await orm(c).update(drive).set({ name }).where(and(eq(drive.driveId, id), eq(drive.userId, userId))).run();
	},

	async upload(c, file, parentId, userId) {
		if (!file || typeof file.arrayBuffer !== 'function') {
			throw new BizError(t('driveFileRequired'));
		}

		const storageType = await r2Service.storageType(c);
		const maxSize = storageType === 'KV' ? KV_MAX_FILE_SIZE : OBJ_MAX_FILE_SIZE;
		if (file.size > maxSize) {
			throw new BizError(t('driveFileTooLarge', { size: Math.round(maxSize / 1024 / 1024) }));
		}

		const cleanParentId = await this.checkParent(c, userId, parentId);
		const rawName = file.name || 'file';
		const { ext } = this.splitExt(rawName);
		const safeBase = this.validateName(this.splitExt(rawName).base || 'file');
		const finalName = await this.uniqueFileName(c, userId, cleanParentId, safeBase + ext);

		const mimeType = file.type || 'application/octet-stream';
		const buff = await file.arrayBuffer();

		// 违规内容检测：命中即自动封禁账号并终止上传
		const textSample = this.isTextFile(rawName, mimeType)
			? new TextDecoder('utf-8', { fatal: false }).decode(buff.slice(0, 65536))
			: '';
		await moderationService.banIfViolation(c, userId, [rawName, textSample]);

		const storageKey = `drive/${userId}/${uuidv4()}`;

		await r2Service.putObj(c, storageKey, buff, {
			contentType: mimeType,
			contentDisposition: contentDisposition('inline', finalName)
		});

		const row = await orm(c).insert(drive).values({
			userId,
			name: finalName,
			parentId: cleanParentId,
			isFolder: 0,
			size: file.size,
			mimeType,
			storageKey
		}).returning({ driveId: drive.driveId }).get();

		return row;
	},

	async download(c, id, inline, userId) {
		const row = await orm(c).select().from(drive).where(and(eq(drive.driveId, id), eq(drive.userId, userId))).get();
		if (!row || row.isFolder === 1 || !row.storageKey) {
			throw new BizError(t('driveFileNotExist'), 404);
		}

		const obj = await r2Service.getObj(c, row.storageKey);
		if (!obj || !obj.body) {
			throw new BizError(t('driveFileMissing'), 404);
		}

		const headers = {
			'Content-Type': row.mimeType || obj.httpMetadata?.contentType || 'application/octet-stream',
			'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', row.name),
			'Cache-Control': 'private, max-age=3600'
		};

		return new Response(obj.body, { status: 200, headers });
	},

	async collectChildren(c, userId, folderIds) {
		const collected = [];
		let queue = [...folderIds];
		const visited = new Set(queue);
		while (queue.length) {
			const batch = queue.splice(0, 50);
			const rows = await orm(c).select().from(drive).where(
				and(eq(drive.userId, userId), inArray(drive.parentId, batch))
			).all();
			const nextIds = [];
			for (const row of rows) {
				collected.push(row);
				if (row.isFolder === 1 && !visited.has(row.driveId)) {
					visited.add(row.driveId);
					nextIds.push(row.driveId);
				}
			}
			queue.push(...nextIds);
			if (collected.length > MAX_BATCH_DELETE) {
				throw new BizError(t('driveDeleteTooMany', { count: MAX_BATCH_DELETE }));
			}
		}
		return collected;
	},

	async remove(c, idsParam, userId) {
		let ids = [];
		if (Array.isArray(idsParam)) {
			ids = idsParam;
		} else if (typeof idsParam === 'string' && idsParam) {
			ids = idsParam.split(',');
		} else if (idsParam) {
			ids = [idsParam];
		}
		ids = ids.map(Number).filter(n => Number.isInteger(n) && n > 0);
		if (!ids.length) {
			throw new BizError(t('driveFileRequired'));
		}

		const roots = await orm(c).select().from(drive).where(
			and(eq(drive.userId, userId), inArray(drive.driveId, ids))
		).all();

		if (!roots.length) {
			return { deleted: 0, freedSize: 0 };
		}

		const folderIds = roots.filter(r => r.isFolder === 1).map(r => r.driveId);
		const children = folderIds.length ? await this.collectChildren(c, userId, folderIds) : [];

		const map = new Map();
		[...roots, ...children].forEach(item => map.set(item.driveId, item));
		const all = [...map.values()];

		const keys = all.filter(i => i.isFolder === 0 && i.storageKey).map(i => i.storageKey);

		for (let i = 0; i < keys.length; i += 20) {
			await r2Service.delete(c, keys.slice(i, i + 20));
		}

		const allIds = all.map(i => i.driveId);
		for (let i = 0; i < allIds.length; i += 50) {
			const slice = allIds.slice(i, i + 50);
			await orm(c).delete(drive).where(
				and(eq(drive.userId, userId), inArray(drive.driveId, slice))
			).run();
			await c.env.db.prepare(`DELETE FROM drive_share_item WHERE drive_id IN (${slice.map(() => '?').join(',')})`)
				.bind(...slice).run().catch(() => {});
			await c.env.db.prepare(`DELETE FROM drive_share WHERE drive_id IN (${slice.map(() => '?').join(',')})`)
				.bind(...slice).run();
		}

		const freedSize = all.filter(i => i.isFolder === 0).reduce((sum, i) => sum + (i.size || 0), 0);

		return { deleted: all.length, freedSize };
	}
};

export default driveService;
