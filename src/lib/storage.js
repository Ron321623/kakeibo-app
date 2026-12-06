import { defaultData, normalizeData } from './schema.js';
import { todayStr } from './date.js';

const KEY = 'kakeibo-data-v1';
const BACKUP_KEY = 'kakeibo-backup-before-import';

export function loadData() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* プライベートモード等 */ }
  if (!raw) return { data: defaultData(), errors: [] };
  try {
    const res = normalizeData(JSON.parse(raw));
    // 保存済みデータに問題があっても消さずに読み込み、エラーを表示する
    return { data: res.data, errors: res.errors };
  } catch (e) {
    return { data: defaultData(), errors: [`保存データを読み込めませんでした: ${e.message}`], corruptRaw: raw };
  }
}

export function saveData(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function backupCurrent() {
  try {
    const cur = localStorage.getItem(KEY);
    if (cur) localStorage.setItem(BACKUP_KEY, cur);
  } catch { /* noop */ }
}
export function hasBackup() {
  try { return !!localStorage.getItem(BACKUP_KEY); } catch { return false; }
}
export function restoreBackup() {
  const raw = localStorage.getItem(BACKUP_KEY);
  return raw ? normalizeData(JSON.parse(raw)) : null;
}

export function downloadJson(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kakeibo-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readJsonFile(file) {
  const text = await file.text();
  let obj;
  try { obj = JSON.parse(text); } catch (e) { return { ok: false, errors: [`JSONとして読めません: ${e.message}`] }; }
  return normalizeData(obj);
}
