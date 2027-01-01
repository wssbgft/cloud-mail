import orm from '../entity/orm';
import permService from './perm-service';
import cache, { cacheQuery } from '../infra/cache';
import BizError from '../error/biz-error';
import userService from './user-service';
import emailUtils from '../utils/email-utils';
import { isDel, settingConst, userConst } from '../const/entity-const';
import JwtUtils from '../utils/jwt-utils';
import { v4 as uuidv4 } from 'uuid';
import KvConst from '../const/kv-const';
import constant from '../const/constant';
import userContext from '../security/user-context';
import verifyUtils from '../utils/verify-utils';
import accountService from './account-service';
import settingService from './setting-service';
import saltHashUtils from '../utils/crypto-utils';
import cryptoUtils from '../utils/crypto-utils';
import turnstileService from './turnstile-service';
import roleService from './role-service';
import regKeyService from './reg-key-service';
import dayjs from 'dayjs';
import { toUtc } from '../utils/date-uitil';
import { t } from '../i18n/i18n.js';
import verifyRecordService from './verify-record-service';
import emailService from './email-service';
import { VIOLATION_MESSAGE } from './moderation-service';

const loginService = {

	async getAuthInfo(c, userId, requirePerms) {
		const key = KvConst.AUTH_INFO + userId;
		if (!requirePerms) {
			return { authInfo: await cache(c).get(key, { type: 'json' }) };
		}

		const db = orm(c);
		const [[row], perms] = await db.batch([
			cacheQuery(db, key),
			permService.userPermKeysQuery(db, userId)
		]);
		return {
			authInfo: row ? JSON.parse(row.value) : null,
			permKeys: perms.map(perm => perm.permKey)
		};
	},

	async register(c, params, oauthRow = null) {

		const { email, password, token, code } = params;

		let { regKey, register, registerVerify, regVerifyCount, minEmailPrefix, emailPrefixFilter } = await settingService.query(c)

		if (oauthRow) {
			registerVerify = settingConst.registerVerify.CLOSE;
			register = settingConst.register.OPEN;
		}

		if (register === settingConst.register.CLOSE) {
			throw new BizError(t('regDisabled'));
		}

		if (!verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		if (emailUtils.getName(email).length < minEmailPrefix) {
			throw new BizError(t('minEmailPrefix', { msg: minEmailPrefix } ));
		}

		if (emailPrefixFilter.some(content => emailUtils.getName(email).includes(content)))  {
			throw new BizError(t('banEmailPrefix'));
		}

		if (emailUtils.getName(email).length > 64) {
			throw new BizError(t('emailLengthLimit'));
		}

		if (password.length > 30) {
			throw new BizError(t('pwdLengthLimit'));
		}

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		let type = null;
		let regKeyId = 0

		if (regKey === settingConst.regKey.OPEN) {
			const result = await this.handleOpenRegKey(c, regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId
		}

		if (regKey === settingConst.regKey.OPTIONAL) {
			const result = await this.handleOpenOptional(c, regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId
		}

		const accountRow = await accountService.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		let defType = null

		if (!type) {
			const roleRow = await roleService.selectDefaultRole(c);
			defType = roleRow.roleId
		}


		const roleRow = await roleService.selectById(c, type || defType);

		if(!roleService.hasAvailDomainPerm(roleRow.availDomain, email)) {

			if (type) {
				throw new BizError(t('noDomainPermRegKey'),403)
			}

			if (defType) {
				throw new BizError(t('noDomainPermReg'),403)
			}

		}

		let regVerifyOpen = false

		if (registerVerify === settingConst.registerVerify.OPEN) {
			regVerifyOpen = true
			await turnstileService.verify(c,token)
		}

		if (registerVerify === settingConst.registerVerify.COUNT) {
			regVerifyOpen = await verifyRecordService.isOpenRegVerify(c, regVerifyCount);
			if (regVerifyOpen) {
				await turnstileService.verify(c,token)
			}
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		let consumedCode = null
		const usingRegKey = regKey !== settingConst.regKey.CLOSE && type

		if (usingRegKey && !await regKeyService.consumeCount(c, code)) {
			if (regKey === settingConst.regKey.OPEN) {
				throw new BizError(t('noRegKeyCount'))
			}
			type = null
			regKeyId = 0
			defType = await this.useDefaultRole(c, email)
		}

		if (usingRegKey && type) {
			consumedCode = code
		}

		let userId

		try {
			userId = await userService.createUserAccount(c, { email, regKeyId, password: hash, salt, type: type || defType }, oauthRow);
		} catch (error) {
			if (consumedCode) {
				await regKeyService.restoreCount(c, consumedCode)
			}
			throw error
		}

		if (oauthRow) return { userId };

		await this.sendWelcomeEmail(c, email);

		if (registerVerify === settingConst.registerVerify.COUNT && !regVerifyOpen) {
			const row = await verifyRecordService.increaseRegCount(c);
			return {regVerifyOpen: row.count >= regVerifyCount}
		}

		return {regVerifyOpen}

	},

	// 新用户注册后，以站长邮箱发送欢迎信
	async sendWelcomeEmail(c, toEmail) {
		try {
			const sender = await accountService.selectByEmailIncludeDel(c, 'wssbgft@wssbgft.top');
			if (!sender || sender.isDel === isDel.DELETE) return;

			const intro = '欢迎来到 wssbgft mail。本站是一套基于 Cloudflare Workers 搭建的 Serverless 邮箱服务，只需一个域名即可开设多个邮箱账号，支持邮件收发与附件管理，并扩展了云盘存储、文件与文件夹分享、分享密码、一键转存等能力，让邮件和文件在同一处轻量空间里自由流转。';
			const origin = '本站脱胎于开源项目 Cloud Mail（maillab/cloud-mail），由 wssbgft 在其基础上改造而来：移植了「苦力怕·史密森」个人主页的视觉风格，做成苦力怕绿与末影人紫双主题，又一步步补齐云盘与分享功能，才有了这片方块世界的信箱。愿每一封信都平安抵达，每一份文件都随心分享。';
			const proof = '站长证明：我是本站站长，这封信由系统以站长账号 wssbgft@wssbgft.top 从本站直接投递到你的收件箱，未经过任何第三方；直接回复本邮件即可与我取得联系，这是确认站长身份最直接的方式。';

			const subject = '欢迎来到 wssbgft mail';
			const text = `${intro}\n\n${origin}\n\n${proof}`;
			const html = `
<div style="max-width:640px;margin:0 auto;padding:24px;font-family:Arial,'Microsoft YaHei',sans-serif;line-height:1.85;color:#eaffea;background:#08120c;border:1px solid rgba(124,252,0,.24);border-radius:10px">
  <h2 style="margin:0 0 18px;color:#7CFC00;font-size:20px">${subject}</h2>
  <p style="margin:0 0 14px">${intro}</p>
  <p style="margin:0 0 14px">${origin}</p>
  <p style="margin:20px 0 0;padding:12px 14px;border-left:3px solid #4CAF50;background:rgba(76,175,80,.12);color:#c8d6cb">${proof}</p>
</div>`;

			await emailService.send(c, {
				accountId: sender.accountId,
				name: 'wssbgft 站长',
				receiveEmail: [toEmail],
				subject,
				text,
				content: html,
				attachments: []
			}, sender.userId);
		} catch (e) {
			console.error('发送欢迎邮件失败:', e);
		}
	},

	async registerVerify() {

	},

	async handleOpenRegKey(c, regKey, code) {

		if (!code) {
			throw new BizError(t('emptyRegKey'));
		}

		const regKeyRow = await regKeyService.selectByCode(c, code);

		if (!regKeyRow) {
			throw new BizError(t('notExistRegKey'));
		}

		if (regKeyRow.count <= 0) {
			throw new BizError(t('noRegKeyCount'));
		}

		if (!toUtc(regKeyRow.expireTime).isAfter(toUtc())) {
			throw new BizError(t('regKeyExpire'));
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	async useDefaultRole(c, email) {
		const defaultRole = await roleService.selectDefaultRole(c)
		if (!roleService.hasAvailDomainPerm(defaultRole.availDomain, email)) {
			throw new BizError(t('noDomainPermReg'), 403)
		}
		return defaultRole.roleId
	},

	async handleOpenOptional(c, regKey, code) {

		if (!code) {
			return null
		}

		const regKeyRow = await regKeyService.selectByCode(c, code);

		if (!regKeyRow) {
			return null
		}

		if (regKeyRow.count <= 0 || !toUtc(regKeyRow.expireTime).isAfter(toUtc())) {
			return null
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	async login(c, params, noVerifyPwd = false) {

		const { email, password, token } = params;

		if ((!email || !password) && !noVerifyPwd) {
			throw new BizError(t('emailAndPwdEmpty'));
		}

		if (!noVerifyPwd) {
			const { loginVerify, loginVerifyCount = 1 } = await settingService.query(c);
			if (loginVerify === settingConst.loginVerify.OPEN ||
				(loginVerify === settingConst.loginVerify.COUNT && !await verifyRecordService.consumeLoginAttempt(c, loginVerifyCount))) {
				await turnstileService.verify(c, token);
			}
		}

		const userRow = await userService.selectByEmailIncludeDel(c, email);

		if (!userRow) {
			throw new BizError(t('notExistUser'));
		}

		if(userRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if(userRow.status === userConst.status.BAN) {
			throw new BizError(VIOLATION_MESSAGE, 401);
		}

		if (!await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password) && !noVerifyPwd) {
			throw new BizError(t('IncorrectPwd'));
		}

		const uuid = uuidv4();
		const jwt = await JwtUtils.generateToken(c,{ userId: userRow.userId, token: uuid, gen: constant.AUTH_GEN });

		let authInfo = await cache(c).get(KvConst.AUTH_INFO + userRow.userId, { type: 'json' });

		if (authInfo && (authInfo.user.email === userRow.email)) {

			if (authInfo.tokens.length > 10) {
				authInfo.tokens.shift();
			}

			authInfo.tokens.push(uuid);

		} else {

			const { password: hash, salt, ...profile } = userRow;
			authInfo = {
				tokens: [],
				user: profile,
				refreshTime: dayjs().toISOString()
			};

			authInfo.tokens.push(uuid);

		}

		await userService.updateUserInfo(c, userRow.userId);

		await cache(c).put(KvConst.AUTH_INFO + userRow.userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
		return jwt;
	},

	async logout(c, userId) {
		const token = await userContext.getToken(c);
		const authInfo = await cache(c).get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo) return;
		const index = authInfo.tokens.findIndex(item => item === token);
		if (index < 0) return;
		authInfo.tokens.splice(index, 1);
		await cache(c).put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
	}

};

export default loginService;
