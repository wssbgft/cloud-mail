import {getExtName} from "@/utils/file-utils.js";

export function getIconByName(filename) {
    const extName = getExtName(filename)
    if (['zip', 'rar', '7z', 'tar', 'tgz'].includes(extName)) return {
        icon: 'mdi:zip-box',
        width: '24px',
        height: '24px',
        color: 'var(--el-color-primary)'
    };
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'jfif'].includes(extName)) return {
        icon: 'mc:picture',
        width: '24px',
        height: '24px',
        color: 'var(--el-color-primary)'
    };
    if (['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv'].includes(extName)) return {
        icon: 'fluent:video-clip-20-filled',
        width: '24px',
        height: '24px',
        color: 'var(--el-color-primary)'
    };
    return {
        icon: 'ep:document',
        width: '24px',
        height: '24px',
        color: 'var(--el-color-primary)'
    };
}
