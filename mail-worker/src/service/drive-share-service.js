import orm from '../entity/orm';
import drive from '../entity/drive';
import driveShare from '../entity/drive-share';
import { and, eq, inArray } from 'drizzle-orm';
import r2Service from './r2-service';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import driveService, { KV_MAX_FILE_SIZE, OBJ_MAX_FILE_SIZE } from './drive-service';
import { v4 as uuidv4 } from 'uuid';

const MAX_SHARE_ITEMS = 500;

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

function parsePassword(params) {
	const raw = params && typeof params === 'object' ? (params.password ?? '') : '';
	return String(raw).trim().slice(0, 30);
}

function pwdOk(share, pwd) {
	return !share.password || String(pwd ?? '') === share.password;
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
				SELECT si.is_folder AS isFolder, si.path AS path,
				       d.drive_id AS driveId, d.name AS name, d.size AS size, d.mime_type AS mimeType,
				       d.create_time AS createTime, d.storage_key AS storageKey
				FROM drive_share_item si
				JOIN drive d ON d.drive_id = si.drive_id
				WHERE si.share_id = ?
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
					isFolder: 0,
					path: row.name,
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
		const password = parsePassword(params);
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
		if (idList.length > MAX_SHARE_ITEMS) {
			throw new BizError(t('shareTooMany', { count: MAX_SHARE_ITEMS }));
		}

		const foundMap = new Map();
		for (let i = 0; i < idList.length; i += 50) {
			const rows = await orm(c).select().from(drive).where(
				and(eq(drive.userId, userId), inArray(drive.driveId, idList.slice(i, i + 50)))
			).all();
			for (const r of rows) {
				if (r.isFolder === 1 || r.storageKey) foundMap.set(r.driveId, r);
			}
		}
		if (!foundMap.size) {
			throw new BizError(t('driveFileNotExist'), 404);
		}

		// 单文件保持原有去重逻辑：同一文件重复分享返回同一链接，并同步更新密码设置
		if (foundMap.size === 1) {
			const only = foundMap.values().next().value;
			if (only.isFolder !== 1) {
				const exist = await orm(c).select().from(driveShare).where(
					and(eq(driveShare.driveId, only.driveId), eq(driveShare.userId, userId))
				).get();
				if (exist) {
					await orm(c).update(driveShare).set({ password }).where(eq(driveShare.shareId, exist.shareId)).run();
					return { code: exist.code, createTime: exist.createTime };
				}
			}
		}

		// 递归展开文件夹：文件夹存 is_folder=1 + path（相对路径，含根文件夹名），文件存 path
		const folderItems = [];
		const fileItems = [];
		const visited = new Set();
		const stack = [...foundMap.values()].map(r => ({ row: r, path: r.isFolder === 1 ? r.name : '' }));
		while (stack.length) {
			const { row, path } = stack.pop();
			if (visited.has(row.driveId)) continue;
			visited.add(row.driveId);
			if (row.isFolder === 1) {
				folderItems.push({ driveId: row.driveId, path });
				const children = await orm(c).select().from(drive).where(
					and(eq(drive.userId, userId), eq(drive.parentId, row.driveId))
				).all();
				for (const ch of children) {
					if (visited.has(ch.driveId)) continue;
					if (folderItems.length + fileItems.length + stack.length >= MAX_SHARE_ITEMS * 2) {
						throw new BizError(t('shareTooMany', { count: MAX_SHARE_ITEMS }));
					}
					stack.push({ row: ch, path: `${path}/${ch.name}` });
				}
			} else if (row.storageKey) {
				fileItems.push({ driveId: row.driveId, path });
				if (fileItems.length > MAX_SHARE_ITEMS) {
					throw new BizError(t('shareTooMany', { count: MAX_SHARE_ITEMS }));
				}
			}
		}

		let code = makeCode();
		for (let i = 0; i < 5; i++) {
			const dup = await orm(c).select({ shareId: driveShare.shareId }).from(driveShare).where(eq(driveShare.code, code)).get();
			if (!dup) break;
			code = makeCode();
		}

		// 单文件存 drive_id 便于兼容与去重；其余 drive_id 存 0，明细存 drive_share_item
		const singleFileId = foundMap.size === 1 && fileItems.length === 1 && !folderItems.length
			? fileItems[0].driveId : 0;
		const created = await orm(c).insert(driveShare).values({
			code,
			driveId: singleFileId,
			userId,
			password
		}).returning({ shareId: driveShare.shareId, code: driveShare.code, createTime: driveShare.createTime }).get();

		const stmts = [
			...folderItems.map(f => c.env.db.prepare(
				'INSERT OR IGNORE INTO drive_share_item (share_id, drive_id, is_folder, path) VALUES (?, ?, 1, ?)'
			).bind(created.shareId, f.driveId, f.path)),
			...fileItems.map(f => c.env.db.prepare(
				'INSERT OR IGNORE INTO drive_share_item (share_id, drive_id, is_folder, path) VALUES (?, ?, 0, ?)'
			).bind(created.shareId, f.driveId, f.path))
		];
		for (let i = 0; i < stmts.length; i += 100) {
			await c.env.db.batch(stmts.slice(i, i + 100));
		}

		return { code: created.code, createTime: created.createTime };
	},

	async info(c, code, pwd) {
		const { share, items } = await this.findShareItems(c, code);
		// 有密码且未通过校验时，不返回任何文件元数据
		if (!pwdOk(share, pwd)) {
			return { needPassword: true };
		}
		const fileRows = items.filter(i => !Number(i.isFolder));
		const folderRows = items.filter(i => Number(i.isFolder) === 1);
		const files = fileRows.map(i => ({
			driveId: i.driveId,
			name: i.name,
			size: i.size || 0,
			mimeType: i.mimeType || 'application/octet-stream',
			createTime: i.createTime,
			path: i.path || ''
		}));
		const first = files[0];
		const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0);
		const topName = folderRows.length > 0
			? String(folderRows[0].path || folderRows[0].name).split('/')[0]
			: (first ? first.name : '');

		return {
			code: share.code,
			isMultiple: files.length > 1,
			isFolderShare: folderRows.length > 0,
			files,
			fileCount: files.length,
			totalSize,
			// 保留单文件顶层字段兼容旧逻辑
			name: topName,
			size: first ? first.size : 0,
			mimeType: first ? first.mimeType : '',
			createTime: first ? first.createTime : share.createTime,
			downloadCount: share.downloadCount || 0,
			shareTime: share.createTime
		};
	},

	async download(c, code, inline, driveIdParam, pwd) {
		const { share, items } = await this.findShareItems(c, code);
		if (!pwdOk(share, pwd)) {
			throw new BizError(t('sharePwdError'), 403);
		}
		const fileRows = items.filter(i => !Number(i.isFolder));
		let target = fileRows[0];
		const reqId = Number(driveIdParam || 0);
		if (reqId > 0) {
			target = fileRows.find(i => Number(i.driveId) === reqId);
			if (!target) {
				throw new BizError(t('shareNotFound'), 404);
			}
		}
		if (!target) {
			throw new BizError(t('driveFileMissing'), 404);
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

		const { items, share } = await this.findShareItems(c, code);
		if (!pwdOk(share, params?.pwd)) {
			throw new BizError(t('sharePwdError'), 403);
		}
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

		// 按相对路径逐级创建/复用目录，还原分享时的文件夹结构
		const dirCache = new Map();
		const ensureDir = async (segments) => {
			let cur = cleanParentId;
			let key = '';
			for (const seg of segments) {
				key = key ? `${key}/${seg}` : seg;
				if (dirCache.has(key)) {
					cur = dirCache.get(key);
					continue;
				}
				let name;
				try {
					name = driveService.validateName(seg);
				} catch (e) {
					name = 'folder';
				}
				let row = await orm(c).select().from(drive).where(
					and(eq(drive.userId, userId), eq(drive.parentId, cur), eq(drive.isFolder, 1), eq(drive.name, name))
				).get();
				if (!row) {
					row = await orm(c).insert(drive).values({
						userId,
						name,
						parentId: cur,
						isFolder: 1,
						size: 0
					}).returning({ driveId: drive.driveId, name: drive.name, size: drive.size, parentId: drive.parentId }).get();
					saved.push(row);
				}
				dirCache.set(key, row.driveId);
				cur = row.driveId;
			}
			return cur;
		};

		// 空文件夹分享：没有文件时按文件夹条目创建目录树
		const selectedFiles = selected.filter(i => !Number(i.isFolder));
		if (!selectedFiles.length) {
			for (const f of selected.filter(i => Number(i.isFolder) === 1)) {
				try {
					const segs = String(f.path || '').split('/').filter(Boolean);
					if (segs.length) await ensureDir(segs);
				} catch (err) {
					if (!firstError) firstError = err;
				}
			}
			if (!saved.length && !firstError) {
				return { saved, failed };
			}
			if (!saved.length) {
				throw firstError || new BizError(t('driveFileMissing'), 404);
			}
			return { saved, failed };
		}

		for (const item of selectedFiles) {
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

				// path 最后一段是文件名本身，前面的段是目录
				const segs = String(item.path || '').split('/').filter(Boolean);
				if (segs.length > 1) segs.pop();
				else segs.length = 0;
				const targetDir = segs.length ? await ensureDir(segs) : cleanParentId;

				const finalName = await driveService.uniqueFileName(c, userId, targetDir, safeName);
				const mimeType = item.mimeType || 'application/octet-stream';
				const storageKey = `drive/${userId}/${uuidv4()}`;

				await r2Service.putObj(c, storageKey, buff, {
					contentType: mimeType,
					contentDisposition: contentDisposition('inline', finalName)
				});

				const row = await orm(c).insert(drive).values({
					userId,
					name: finalName,
					parentId: targetDir,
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
