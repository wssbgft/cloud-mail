import BizError from '../error/biz-error';
import { userConst } from '../const/entity-const';
import MODERATION_WORDS from '../const/moderation-words';
import userService from './user-service';

export const VIOLATION_MESSAGE = '此账号因邮件发送或云盘上传违规内容被自动封禁';

const NOISE_CHARS = /[\s.,*\-_·|\/\\:+~`'\"()\[\]{}<>!?，。、；：！？（）【】《》“”‘’]/g;

function normalize(text) {
	if (!text) return '';
	return String(text)
		.replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
		.replace(/\u3000/g, ' ')
		.toLowerCase()
		.replace(NOISE_CHARS, '');
}

function stripHtml(html) {
	if (!html) return '';
	return String(html)
		.replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<script[\s\S]*?<\/script>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>');
}

const moderationService = {

	findViolation(texts) {
		const normalizedWords = MODERATION_WORDS.map(w => normalize(w));
		for (const raw of texts) {
			if (!raw) continue;
			const text = normalize(raw);
			if (!text) continue;
			for (let i = 0; i < normalizedWords.length; i++) {
				if (normalizedWords[i] && text.includes(normalizedWords[i])) {
					return MODERATION_WORDS[i];
				}
			}
		}
		return null;
	},

	checkText(text) {
		return this.findViolation([text]);
	},

	stripHtml,

	async banForViolation(c, userId, reason = VIOLATION_MESSAGE) {
		await userService.setStatus(c, { userId, status: userConst.status.BAN, banReason: reason });
		throw new BizError(VIOLATION_MESSAGE, 401);
	},

	async banIfViolation(c, userId, texts) {
		const hit = this.findViolation(texts);
		if (hit) {
			await this.banForViolation(c, userId, `邮件发送或云盘上传违规内容（命中：${hit}）`);
		}
	}
};

export default moderationService;
