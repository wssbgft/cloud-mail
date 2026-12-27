import orm from '../entity/orm';
import drive from '../entity/drive';
import driveShare from '../entity/drive-share';
import { and, eq, inArray } from 'drizzle-orm';
import r2Service from './r2-service';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import driveService, { KV_MAX_FILE_SIZE, OBJ_MAX_FILE_SIZE } from './drive-service';
import { v4 as uuidv4 } from 'uuid';

const MAX_SHARE_FILES = 100;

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

	async findShareItems(c, code) {
		code = String(code || '').trim();
		if (!code || code.length > 64) {
			throw new BizError(t('shareNotFound'), 404);
		}
		const share = await orm(c).select().from(driveShare).where(eq(driveShare.code, code)).get();
		if (!share) {
			throw new BizError(t('shareNotFound'), 404);
		}

		let items = [];
		try {
			const res = await c.env.db.prepare(`
				SELECT d.drive_id AS driveId, d.name AS name, d.size AS size, d.mime_type AS mimeType,
				       d.create_time AS createTime, d.storage_key AS storageKey
				FROM drive_share_item si
				JOIN drive d ON d.drive_id = si.drive_id
				WHERE si.share_id = ? AND d.is_folder = 0 AND d.storage_key IS NOT NULL
				ORDER BY si.item_id ASC
			`).bind(share.shareId).all();
			items = res.results || [];
		} catch (e) {
			items = [];
		}

		// 兼容旧数据或未跑迁移前刚创建的单文件分享
		if (!items.length && share.driveId > 0) {
			const row = await orm(c).select().from(drive).where(eq(drive.driveId, share.driveId)).get();
			if (row && row.isFolder !== 1 && row.storageKey) {
				items = [{
					driveId: row.driveId,
					name: row.name,
					size: row.size || 0,
					mimeType: row.mimeType,
					createTime: row.createTime,
					storageKey: row.storageKey
				}];
			}
		}

		if (!items.length) {
			throw new BizError(t('shareNotFound'), 404);
		}
		return { share, items };
	},

	async findFileByCode(c, code) {
		const { share, items } = await this.findShareItems(c, code);
		return { share, row: items[0] };
	},

	async create(c, params, userId) {
		// 兼容 create(c, id, userId) 单数字调用
		let rawIds = [];
		if (typeof params === 'number' || typeof params === 'string') {
			rawIds = [params];
		} else if (params && typeof params === 'object') {
			if (Array.isArray(params.ids) && params.ids.length) {
				rawIds = params.ids;
			} else if (params.id) {
				rawIds = [params.id];
			}
		}
		const idList = [...new Set(rawIds.map(Number).filter(n => Number.isInteger(n) && n > 0))];
		if (!idList.length) {
			throw new BizError(t('driveFileRequired'));
		}
		if (idList.length > MAX_SHARE_FILES) {
			throw new BizError(t('shareTooMany', { count: MAX_SHARE_FILES }));
		}

		const foundMap = new Map();
		for (let i = 0; i < idList.length; i += 50) {
			const rows = await orm(c).select().from(drive).where(
				and(eq(drive.userId, userId), eq(drive.isFolder, 0), inArray(drive.driveId, idList.slice(i, i + 50)))
			).all();
			for (const r of rows) {
				if (r.storageKey) foundMap.set(r.driveId, r);
			}
		}
		const validIds = idList.filter(id => foundMap.has(id));
		if (!validIds.length) {
			throw new BizError(t('driveFileNotExist'), 404);
		}

		// 单文件保持原有去重逻辑：同一文件重复分享返回同一链接
		if (validIds.length === 1) {
			const exist = await orm(c).select().from(driveShare).where(
				and(eq(driveShare.driveId, validIds[0]), eq(driveShare.userId, userId))
			).get();
			if (exist) {
				return { code: exist.code, createTime: exist.createTime };
			}
		}

		let code = makeCode();
		for (let i = 0; i < 5; i++) {
			const dup = await orm(c).select({ shareId: driveShare.shareId }).from(driveShare).where(eq(driveShare.code, code)).get();
			if (!dup) break;
			code = makeCode();
		}

		// 单文件存 drive_id 便于兼容与去重；多文件 drive_id 存 0，明细存 drive_share_item
		const created = await orm(c).insert(driveShare).values({
			code,
			driveId: validIds.length === 1 ? validIds[0] : 0,
			userId
		}).returning({ shareId: driveShare.shareId, code: driveShare.code, createTime: driveShare.createTime }).get();

		const stmts = validIds.map(id =>
			c.env.db.prepare('INSERT OR IGNORE INTO drive_share_item (share_id, drive_id) VALUES (?, ?)').bind(created.shareId, id)
		);
		await c.env.db.batch(stmts);

		return { code: created.code, createTime: created.createTime };
	},

	async info(c, code) {
		const { share, items } = await this.findShareItems(c, code);
		const files = items.map(i => ({
			driveId: i.driveId,
			name: i.name,
			size: i.size || 0,
			mimeType: i.mimeType || 'application/octet-stream',
			createTime: i.createTime
		}));
		const first = files[0];
		const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0);

		return {
			code: share.code,
			isMultiple: files.length > 1,
			files,
			fileCount: files.length,
			totalSize,
			// 保留单文件顶层字段兼容旧逻辑
			name: first.name,
			size: first.size,
			mimeType: first.mimeType,
			createTime: first.createTime,
			downloadCount: share.downloadCount || 0,
			shareTime: share.createTime
		};
	},

	async download(c, code, inline, driveIdParam) {
		const { share, items } = await this.findShareItems(c, code);
		let target = items[0];
		const reqId = Number(driveIdParam || 0);
		if (reqId > 0) {
			target = items.find(i => Number(i.driveId) === reqId);
			if (!target) {
				throw new BizError(t('shareNotFound'), 404);
			}
		}

		const obj = await r2Service.getObj(c, target.storageKey);
		if (!obj || obj.body === null || obj.body === undefined) {
			throw new BizError(t('driveFileMissing'), 404);
		}

		await c.env.db.prepare('UPDATE drive_share SET download_count = download_count + 1 WHERE share_id = ?')
			.bind(share.shareId).run();

		const headers = {
			'Content-Type': target.mimeType || obj.httpMetadata?.contentType || 'application/octet-stream',
			'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', target.name),
			'Cache-Control': 'public, max-age=3600'
		};

		return new Response(obj.body, { status: 200, headers });
	},

	async saveToDrive(c, params, userId) {
		const code = params?.code;
		const parentId = params?.parentId;
		const driveIds = Array.isArray(params?.driveIds) ? params.driveIds : null;

		const { items } = await this.findShareItems(c, code);
		let selected = items;
		if (driveIds && driveIds.length) {
			const wanted = new Set(driveIds.map(Number));
			selected = items.filter(i => wanted.has(Number(i.driveId)));
		}
		if (!selected.length) {
			throw new BizError(t('driveFileNotExist'), 404);
		}

		const cleanParentId = await driveService.checkParent(c, userId, parentId);
		const storageType = await r2Service.storageType(c);
		const maxSize = storageType === 'KV' ? KV_MAX_FILE_SIZE : OBJ_MAX_FILE_SIZE;

		const saved = [];
		const failed = [];
		let firstError = null;

		for (const item of selected) {
			try {
				if ((item.size || 0) > maxSize) {
					throw new BizError(t('driveFileTooLarge', { size: Math.round(maxSize / 1024 / 1024) }));
				}
				const obj = await r2Service.getObj(c, item.storageKey);
				if (!obj || obj.body === null || obj.body === undefined) {
					throw new BizError(t('driveFileMissing'), 404);
				}
				const buff = await new Response(obj.body).arrayBuffer();
				if (buff.byteLength > maxSize) {
					throw new BizError(t('driveFileTooLarge', { size: Math.round(maxSize / 1024 / 1024) }));
				}

				let safeName;
				try {
					safeName = driveService.validateName(item.name || 'file');
				} catch (e) {
					safeName = 'file';
				}
				const finalName = await driveService.uniqueFileName(c, userId, cleanParentId, safeName);
				const mimeType = item.mimeType || 'application/octet-stream';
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
					size: buff.byteLength,
					mimeType,
					storageKey
				}).returning({ driveId: drive.driveId, name: drive.name, size: drive.size, parentId: drive.parentId }).get();

				saved.push(row);
			} catch (err) {
				if (!firstError) firstError = err;
				failed.push({ driveId: item.driveId, name: item.name, reason: err?.message || String(err) });
			}
		}

		if (!saved.length) {
			throw firstError || new BizError(t('driveFileMissing'), 404);
		}
		return { saved, failed };
	}
};

export default driveShareService;
